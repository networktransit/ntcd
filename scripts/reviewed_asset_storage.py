"""Experimental protected lock and immutable record primitives, not an installer.

These primitives do not implement a deployment journal, transactions, recovery,
or target mutation. They require a trusted interpreter and imports, a stable
mount namespace, and a pre-existing root-protected directory whose own
creation is already durable. Do not use for production before review.
"""

import errno
import fcntl
import os
import re
import stat

from reviewed_asset_preflight import UnsafeInput, _check, _directory, _openat2, _parts

_LOCK = ".reviewed-assets.lock"
_RECORD = re.compile(r"[a-z0-9][a-z0-9_-]{0,63}\Z", re.ASCII)
_MAX_RECORD = 32 * 1024 * 1024


class ProtectedStorage:
    """Hold a nonblocking, cooperating lock for one protected directory.

    Every participant must use the same lock directory. This is not a global
    lock and does not exclude independent writers or privileged adversaries.
    """

    def __init__(self, directory):
        self.dir_fd = None
        self.lock_fd = None
        if os.geteuid() != 0:
            raise UnsafeInput("root required")
        self.dir_fd = _directory(_parts(directory))
        try:
            self.lock_fd = self._open_lock()
            fcntl.flock(self.lock_fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BaseException:
            self.close()
            raise

    def _open_lock(self):
        try:
            fd = os.open(_LOCK, os.O_CREAT | os.O_EXCL | os.O_RDWR |
                         os.O_CLOEXEC | os.O_NOFOLLOW, 0o600, dir_fd=self.dir_fd)
        except FileExistsError:
            probe = _openat2(self.dir_fd, _LOCK, os.O_PATH)
            try:
                info = os.fstat(probe)
                if not stat.S_ISREG(info.st_mode):
                    raise UnsafeInput("unsafe lock object")
                fd = _openat2(self.dir_fd, _LOCK, os.O_RDWR | os.O_NONBLOCK)
            finally:
                os.close(probe)
            try:
                actual = _check(fd, False)
                if (info.st_dev, info.st_ino) != (actual.st_dev, actual.st_ino):
                    raise UnsafeInput("lock object replaced while opening")
                os.fsync(fd)
                os.fsync(self.dir_fd)
            except BaseException:
                os.close(fd)
                raise
            return fd
        try:
            _check(fd, False)
            os.fsync(fd)
            os.fsync(self.dir_fd)
            return fd
        except BaseException:
            os.close(fd)
            raise

    def write_record(self, name, data):
        """Exclusively create, verify and sync a record and its directory.

        Any failure leaves the name potentially present and incomplete. The
        caller must regard it as uncommitted, never overwrite it, and must not
        mutate targets based on it. This is not an atomic journal update.
        """
        if self.lock_fd is None:
            raise UnsafeInput("storage is closed")
        if not isinstance(name, str) or not _RECORD.fullmatch(name):
            raise UnsafeInput("invalid record name")
        if not isinstance(data, bytes) or len(data) > _MAX_RECORD:
            raise UnsafeInput("invalid record bytes")
        fd = os.open(name, os.O_CREAT | os.O_EXCL | os.O_RDWR |
                     os.O_CLOEXEC | os.O_NOFOLLOW, 0o600, dir_fd=self.dir_fd)
        try:
            _check(fd, False)
            remaining = memoryview(data)
            while remaining:
                count = os.write(fd, remaining)
                if count <= 0:
                    raise OSError(errno.EIO, "short record write")
                remaining = remaining[count:]
            os.fsync(fd)
            os.lseek(fd, 0, os.SEEK_SET)
            actual = bytearray()
            while len(actual) < len(data):
                chunk = os.read(fd, min(65536, len(data) - len(actual)))
                if not chunk:
                    raise OSError(errno.EIO, "short record read")
                actual.extend(chunk)
            if bytes(actual) != data or os.read(fd, 1):
                raise OSError(errno.EIO, "record verification failed")
            _check(fd, False)
            os.fsync(self.dir_fd)
        finally:
            os.close(fd)

    def close(self):
        if self.lock_fd is not None:
            os.close(self.lock_fd)
            self.lock_fd = None
        if self.dir_fd is not None:
            os.close(self.dir_fd)
            self.dir_fd = None

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        self.close()

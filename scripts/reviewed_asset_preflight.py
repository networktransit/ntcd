"""Experimental Linux-only protected-path preflight; never installs anything.

Not independently reviewed. This is not an authorization to deploy. A
privileged caller must ensure this module, its runtime, imports and environment
are trusted. All target, candidate and manifest writers, including privileged
writers, and mount namespace changes must be quiesced before calling.
"""

import ctypes
import errno
import os
import platform
import stat

from reviewed_asset_manifest import ASSETS, matches_bytes, parse_manifest


class UnsafeInput(ValueError):
    pass


# x86-64 Linux syscall ABI only. Refuse to guess syscall numbers on other ABIs.
_SYS_OPENAT2 = 437
_RESOLVE_NO_XDEV = 0x01
_RESOLVE_NO_MAGICLINKS = 0x02
_RESOLVE_NO_SYMLINKS = 0x04
_RESOLVE_BENEATH = 0x08
_RESOLVE = (_RESOLVE_NO_XDEV | _RESOLVE_NO_MAGICLINKS |
            _RESOLVE_NO_SYMLINKS | _RESOLVE_BENEATH)
_MAX_ASSET_BYTES = 32 * 1024 * 1024


class _OpenHow(ctypes.Structure):
    _fields_ = [("flags", ctypes.c_uint64), ("mode", ctypes.c_uint64),
                ("resolve", ctypes.c_uint64)]


def _openat2(parent, name, flags):
    if platform.system() != "Linux" or platform.machine() != "x86_64":
        raise UnsafeInput("requires Linux x86-64 with openat2")
    if not name or name in (".", "..") or "/" in name or "\x00" in name:
        raise UnsafeInput("invalid path component")
    how = _OpenHow(flags | os.O_CLOEXEC | os.O_NOFOLLOW, 0, _RESOLVE)
    libc = ctypes.CDLL(None, use_errno=True)
    result = libc.syscall(ctypes.c_long(_SYS_OPENAT2), ctypes.c_int(parent),
                          ctypes.c_char_p(os.fsencode(name)), ctypes.byref(how),
                          ctypes.c_size_t(ctypes.sizeof(how)))
    if result < 0:
        code = ctypes.get_errno()
        raise OSError(code, os.strerror(code), name)
    return result


def _parts(path):
    if not isinstance(path, str) or not path.startswith("/") or "\x00" in path:
        raise UnsafeInput("absolute path required")
    parts = path.split("/")[1:]
    if not parts or any(part in ("", ".", "..") for part in parts):
        raise UnsafeInput("non-canonical path")
    return parts


def _check(fd, directory):
    info = os.fstat(fd)
    if not (stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode)):
        raise UnsafeInput("unexpected object type")
    if info.st_uid != 0 or info.st_mode & 0o022:
        raise UnsafeInput("object is not root-owned and protected from group/other writes")
    if not directory and (info.st_nlink != 1 or info.st_mode & 0o7000):
        raise UnsafeInput("hard-linked or special-mode file")
    # Reject all xattrs, including ACLs and labels, rather than pretending to
    # preserve metadata or interpreting a platform-specific ACL.
    if os.listxattr(fd):
        raise UnsafeInput("extended attributes or ACLs are unsupported")
    return info


def _root():
    fd = os.open("/", os.O_RDONLY | os.O_DIRECTORY | os.O_CLOEXEC)
    try:
        _check(fd, True)
        return fd
    except BaseException:
        os.close(fd)
        raise


def _directory(parts):
    fd = _root()
    try:
        for part in parts:
            child = _openat2(fd, part, os.O_RDONLY | os.O_DIRECTORY)
            try:
                _check(child, True)
            except BaseException:
                os.close(child)
                raise
            os.close(fd)
            fd = child
        return fd
    except BaseException:
        os.close(fd)
        raise


def _fingerprint(info):
    return (info.st_dev, info.st_ino, info.st_mode, info.st_uid, info.st_gid,
            info.st_nlink, info.st_size, info.st_mtime_ns, info.st_ctime_ns)


def _read_file(parent, name, *, absent=False, limit=_MAX_ASSET_BYTES):
    try:
        # Inspect without opening a possible device or FIFO for I/O first.
        probe = _openat2(parent, name, os.O_PATH)
    except OSError as exc:
        if absent and exc.errno == errno.ENOENT:
            return None
        raise
    try:
        probed = os.fstat(probe)
        if not stat.S_ISREG(probed.st_mode):
            raise UnsafeInput("unexpected object type")
        # A privileged writer could swap in a device before this reopen.
        # Protected parents and quiescence of all privileged writers are
        # prerequisites; later identity checks cannot undo open side effects.
        fd = _openat2(parent, name, os.O_RDONLY | os.O_NONBLOCK)
    finally:
        os.close(probe)
    try:
        before = _check(fd, False)
        if (probed.st_dev, probed.st_ino) != (before.st_dev, before.st_ino):
            raise UnsafeInput("file replaced while opening")
        if before.st_size > limit:
            raise UnsafeInput("file exceeds size limit")
        chunks = []
        size = 0
        while True:
            chunk = os.read(fd, min(65536, limit + 1 - size))
            if not chunk:
                break
            chunks.append(chunk)
            size += len(chunk)
            if size > limit:
                raise UnsafeInput("file exceeds size limit")
        after = _check(fd, False)
        if _fingerprint(before) != _fingerprint(after):
            raise UnsafeInput("file changed while reading")
        return b"".join(chunks)
    finally:
        os.close(fd)


def _read_absolute(path, limit):
    parts = _parts(path)
    parent = _directory(parts[:-1])
    try:
        return _read_file(parent, parts[-1], limit=limit)
    finally:
        os.close(parent)


def _read_asset(root, relative, *, absent):
    parts = relative.split("/")
    fd = os.dup(root)
    try:
        for part in parts[:-1]:
            child = _openat2(fd, part, os.O_RDONLY | os.O_DIRECTORY)
            try:
                _check(child, True)
            except BaseException:
                os.close(child)
                raise
            os.close(fd)
            fd = child
        return _read_file(fd, parts[-1], absent=absent)
    finally:
        os.close(fd)


def preflight(target_path, candidate_path, baseline_path, candidate_manifest_path,
              *, writers_quiesced=False):
    """Validate protected inputs and hashes without writing or authorizing deploy.

    The boolean is an operator assertion, not proof of quiescence. All target,
    candidate and manifest writers and mount changes must remain quiesced.
    Snapshot validity ends when this function returns; it is not a safe deploy
    token. Independent provenance review is required.
    """
    if os.geteuid() != 0:
        raise UnsafeInput("root required")
    if writers_quiesced is not True:
        raise UnsafeInput("explicit writer quiescence assertion required")
    target_parts = _parts(target_path)
    candidate_parts = _parts(candidate_path)
    if (target_parts[:len(candidate_parts)] == candidate_parts or
            candidate_parts[:len(target_parts)] == target_parts):
        raise UnsafeInput("candidate and target overlap")
    baseline = parse_manifest(_read_absolute(baseline_path, 16384), baseline=True)
    candidate = parse_manifest(_read_absolute(candidate_manifest_path, 16384), baseline=False)
    target_fd = _directory(target_parts)
    try:
        candidate_fd = _directory(candidate_parts)
        try:
            target_info = os.fstat(target_fd)
            candidate_info = os.fstat(candidate_fd)
            if ((target_info.st_dev, target_info.st_ino) ==
                    (candidate_info.st_dev, candidate_info.st_ino)):
                raise UnsafeInput("candidate and target are the same directory")
            for rel in ASSETS:
                original = _read_asset(target_fd, rel, absent=True)
                incoming = _read_asset(candidate_fd, rel, absent=False)
                if not matches_bytes(baseline[rel], original):
                    raise UnsafeInput("baseline mismatch: " + rel)
                if not matches_bytes(candidate[rel], incoming):
                    raise UnsafeInput("candidate mismatch: " + rel)
        finally:
            os.close(candidate_fd)
    finally:
        os.close(target_fd)

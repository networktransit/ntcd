"""Run only in a disposable Linux VM: sudo python3 -B this_file."""
import errno
import os
from pathlib import Path
import platform
import shutil
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from reviewed_asset_preflight import UnsafeInput
from reviewed_asset_storage import ProtectedStorage
import reviewed_asset_storage as storage


@unittest.skipUnless(platform.system() == "Linux" and platform.machine() == "x86_64"
                     and os.geteuid() == 0, "requires disposable Linux x86-64 root VM")
class ProtectedStorageTest(unittest.TestCase):
    def setUp(self):
        self.directory = Path(tempfile.mkdtemp(prefix="reviewed-storage-", dir="/root"))

    def tearDown(self):
        shutil.rmtree(self.directory)

    def test_exclusive_lock_contention_and_release(self):
        with ProtectedStorage(str(self.directory)):
            with self.assertRaises(BlockingIOError):
                ProtectedStorage(str(self.directory))
        with ProtectedStorage(str(self.directory)):
            pass

    def test_record_create_verify_no_overwrite(self):
        with ProtectedStorage(str(self.directory)) as store:
            store.write_record("backup-0", b"before")
            self.assertEqual((self.directory / "backup-0").read_bytes(), b"before")
            self.assertEqual((self.directory / "backup-0").stat().st_mode & 0o777, 0o600)
            with self.assertRaises(FileExistsError):
                store.write_record("backup-0", b"changed")
            for name in ("../escape", ".hidden", "a/b", ""):
                with self.subTest(name=name), self.assertRaises(UnsafeInput):
                    store.write_record(name, b"x")
        self.assertEqual((self.directory / "backup-0").read_bytes(), b"before")

    def test_injected_write_and_sync_failures_leave_no_false_success(self):
        with ProtectedStorage(str(self.directory)) as store:
            for operation in ("write", "fsync"):
                with self.subTest(operation=operation):
                    with mock.patch.object(storage.os, operation,
                                           side_effect=OSError(errno.EIO, "injected")):
                        with self.assertRaises(OSError):
                            store.write_record("failed-" + operation, b"abc")
                    with self.assertRaises(FileExistsError):
                        store.write_record("failed-" + operation, b"retry")

    def test_symlink_lock_and_untrusted_directory_rejected(self):
        (self.directory / ".reviewed-assets.lock").symlink_to("/etc/passwd")
        with self.assertRaises((OSError, UnsafeInput)):
            ProtectedStorage(str(self.directory))
        (self.directory / ".reviewed-assets.lock").unlink()
        self.directory.chmod(0o777)
        with self.assertRaises(UnsafeInput):
            ProtectedStorage(str(self.directory))
        self.directory.chmod(0o700)


if __name__ == "__main__":
    unittest.main()

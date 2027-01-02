"""Run only in a disposable Linux VM: sudo python3 -B this_file."""
import hashlib
import json
import os
from pathlib import Path
import platform
import shutil
import struct
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import reviewed_asset_preflight as preflight
from reviewed_asset_manifest import ASSETS


@unittest.skipUnless(platform.system() == "Linux" and platform.machine() == "x86_64"
                     and os.geteuid() == 0, "requires disposable Linux x86-64 root VM")
class ProtectedPreflightTest(unittest.TestCase):
    def setUp(self):
        self.temp = Path(tempfile.mkdtemp(prefix="reviewed-asset-preflight-", dir="/root"))
        self.target = self.temp / "target"
        self.candidate = self.temp / "candidate"
        self.target.mkdir()
        self.candidate.mkdir()
        baseline = {}
        candidate = {}
        for rel in ASSETS:
            for root, content in ((self.target, b"before"), (self.candidate, b"after")):
                p = root / rel
                p.parent.mkdir(parents=True, exist_ok=True)
                if root == self.target and rel == ASSETS[-1]:
                    continue
                p.write_bytes(content)
            baseline[rel] = None if rel == ASSETS[-1] else hashlib.sha256(b"before").hexdigest()
            candidate[rel] = hashlib.sha256(b"after").hexdigest()
        self.baseline = self.temp / "baseline.json"
        self.manifest = self.temp / "candidate.json"
        self.baseline.write_text(json.dumps(baseline))
        self.manifest.write_text(json.dumps(candidate))

    def tearDown(self):
        shutil.rmtree(self.temp)

    def check(self):
        return preflight.preflight(str(self.target), str(self.candidate),
                                   str(self.baseline), str(self.manifest),
                                   writers_quiesced=True)

    def test_success_absent_baseline_and_no_writes(self):
        before = {str(p.relative_to(self.temp)): (p.stat().st_ino, p.read_bytes())
                  for p in self.temp.rglob("*") if p.is_file()}
        self.assertIsNone(self.check())
        after = {str(p.relative_to(self.temp)): (p.stat().st_ino, p.read_bytes())
                 for p in self.temp.rglob("*") if p.is_file()}
        self.assertEqual(before, after)
        self.assertFalse((self.target / ASSETS[-1]).exists())

    def test_requires_quiescence_and_disjoint_paths(self):
        with self.assertRaises(preflight.UnsafeInput):
            preflight.preflight(str(self.target), str(self.candidate),
                                str(self.baseline), str(self.manifest))
        with self.assertRaises(preflight.UnsafeInput):
            preflight.preflight(str(self.target), str(self.target / "views"),
                                str(self.baseline), str(self.manifest),
                                writers_quiesced=True)

    def test_symlinked_ancestor_and_file_rejected(self):
        p = self.candidate / ASSETS[0]
        p.unlink()
        p.symlink_to(self.target / ASSETS[0])
        with self.assertRaises((OSError, preflight.UnsafeInput)):
            self.check()
        p.unlink()
        p.write_bytes(b"after")
        directory = self.candidate / "views"
        directory.rename(self.candidate / "realviews")
        directory.symlink_to("realviews")
        with self.assertRaises(OSError):
            self.check()

    def test_hardlink_and_world_writable_ancestor_rejected(self):
        p = self.target / ASSETS[0]
        os.link(p, self.temp / "hardlink")
        with self.assertRaises(preflight.UnsafeInput):
            self.check()
        (self.temp / "hardlink").unlink()
        (self.candidate / "views").chmod(0o777)
        with self.assertRaises(preflight.UnsafeInput):
            self.check()

    def test_xattr_and_drift_rejected(self):
        p = self.target / ASSETS[0]
        os.setxattr(p, "user.preflight-test", b"1")
        with self.assertRaises(preflight.UnsafeInput):
            self.check()
        os.removexattr(p, "user.preflight-test")
        p.write_bytes(b"unexpected")
        with self.assertRaises(preflight.UnsafeInput):
            self.check()

    def test_unexpected_presence_and_manifest_permissions_rejected(self):
        (self.target / ASSETS[-1]).write_bytes(b"unexpected")
        with self.assertRaises(preflight.UnsafeInput):
            self.check()
        (self.target / ASSETS[-1]).unlink()
        self.baseline.chmod(0o666)
        with self.assertRaises(preflight.UnsafeInput):
            self.check()

    def test_fifo_untrusted_owner_and_candidate_drift_rejected(self):
        p = self.candidate / ASSETS[0]
        p.unlink()
        os.mkfifo(p)
        with self.assertRaises(preflight.UnsafeInput):
            self.check()
        p.unlink()
        p.write_bytes(b"after")
        os.chown(p, 1000, 1000)
        with self.assertRaises(preflight.UnsafeInput):
            self.check()
        os.chown(p, 0, 0)
        p.write_bytes(b"wrong")
        with self.assertRaises(preflight.UnsafeInput):
            self.check()

    def test_nonroot_rejected(self):
        script = ("import reviewed_asset_preflight as p\n"
                  "try:\n p.preflight('/a','/b','/c','/d',writers_quiesced=True)\n"
                  "except p.UnsafeInput as e:\n"
                  " assert str(e) == 'root required'\n"
                  "else:\n raise AssertionError('nonroot accepted')\n")
        def demote():
            os.setgroups([])
            os.setgid(1000)
            os.setuid(1000)
        result = subprocess.run(
            [sys.executable, "-B", "-c", script], preexec_fn=demote,
            env={"PYTHONPATH": str(Path(__file__).resolve().parents[1] / "scripts")},
            capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_access_acl_rejected(self):
        p = self.candidate / ASSETS[0]
        # Linux POSIX ACL xattr: version, then (tag, permissions, qualifier).
        entries = ((1, 6, 0xffffffff), (2, 4, 1000), (4, 4, 0xffffffff),
                   (16, 4, 0xffffffff), (32, 4, 0xffffffff))
        acl = struct.pack("<I", 2) + b"".join(struct.pack("<HHI", *x) for x in entries)
        try:
            os.setxattr(p, "system.posix_acl_access", acl)
        except OSError as exc:
            self.skipTest("filesystem does not support test ACL: " + str(exc))
        with self.assertRaises(preflight.UnsafeInput):
            self.check()

    def test_bind_mount_rejected_when_available(self):
        p = self.candidate / "views"
        result = subprocess.run(["mount", "--bind", str(p), str(p)],
                                capture_output=True, text=True)
        if result.returncode:
            self.skipTest("bind mount unavailable: " + result.stderr.strip())
        try:
            with self.assertRaises(OSError):
                self.check()
        finally:
            subprocess.run(["umount", str(p)], check=True)


if __name__ == "__main__":
    unittest.main()

import importlib.util
import json
from pathlib import Path
import unittest


spec = importlib.util.spec_from_file_location(
    "reviewed_asset_manifest",
    Path(__file__).resolve().parents[1] / "scripts" / "reviewed_asset_manifest.py",
)
manifest = importlib.util.module_from_spec(spec)
spec.loader.exec_module(manifest)


class ManifestTest(unittest.TestCase):
    def setUp(self):
        self.entries = {key: "a" * 64 for key in manifest.ASSETS}

    def parse(self, entries, baseline=False):
        return manifest.parse_manifest(json.dumps(entries).encode(), baseline=baseline)

    def test_exact_candidate_and_baseline(self):
        self.assertEqual(self.parse(self.entries), self.entries)
        self.entries[manifest.ASSETS[-1]] = None
        self.assertEqual(self.parse(self.entries, baseline=True), self.entries)
        with self.assertRaises(manifest.InvalidManifest):
            self.parse(self.entries)

    def test_extra_missing_and_ten_asset_scope_rejected(self):
        for entries in (
            {**self.entries, "public/images/connect-logo.svg": "a" * 64},
            {key: value for key, value in self.entries.items() if key != manifest.ASSETS[0]},
            {**self.entries, "public/images/connect-logo.svg": "a" * 64,
             "public/images/connect-wordmark-logo.svg": "a" * 64},
        ):
            with self.subTest(entries=entries), self.assertRaises(manifest.InvalidManifest):
                self.parse(entries)

    def test_duplicate_keys_rejected_even_if_last_value_valid(self):
        key = json.dumps(manifest.ASSETS[0])
        encoded = json.dumps(self.entries).encode()
        duplicate = b"{" + key.encode() + b': null,' + encoded[1:]
        with self.assertRaises(manifest.InvalidManifest):
            manifest.parse_manifest(duplicate, baseline=True)

    def test_invalid_values_and_json_rejected(self):
        for value in ("A" * 64, "a" * 63, "g" * 64, 123, True, [], {}):
            entries = dict(self.entries)
            entries[manifest.ASSETS[0]] = value
            with self.subTest(value=value), self.assertRaises(manifest.InvalidManifest):
                self.parse(entries, baseline=True)
        for data in (b"\xff", b"{}", b"null", b"NaN", b"x" * 16385):
            with self.subTest(data=data[:20]), self.assertRaises(manifest.InvalidManifest):
                manifest.parse_manifest(data, baseline=True)

    def test_content_and_absence(self):
        digest = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        self.assertTrue(manifest.matches_bytes(digest, b"abc"))
        self.assertFalse(manifest.matches_bytes(digest, b"abd"))
        self.assertFalse(manifest.matches_bytes(digest, None))
        self.assertTrue(manifest.matches_bytes(None, None))
        self.assertFalse(manifest.matches_bytes(None, b""))
        with self.assertRaises(TypeError):
            manifest.matches_bytes(digest, "abc")


if __name__ == "__main__":
    unittest.main()

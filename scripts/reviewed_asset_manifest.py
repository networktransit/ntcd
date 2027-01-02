"""Strict data validation for the eight-asset deployment design.

This module is not a deployment helper or a trust boundary. Callers must obtain
the bytes from protected descriptors and independently establish provenance.
"""

import hashlib
import json
import re


ASSETS = (
    "public/scripts/custom.js",
    "public/styles/custom.css",
    "views/default.handlebars",
    "views/default-min.handlebars",
    "views/default3.handlebars",
    "views/default3-min.handlebars",
    "meshuser.js",
    "public/images/connect-wordmark-logo-resized.svg",
)

_HASH = re.compile(r"[0-9a-f]{64}\Z", re.ASCII)
_MAX_MANIFEST_BYTES = 16 * 1024


class InvalidManifest(ValueError):
    """The manifest does not match the exact eight-asset schema."""


def _object_without_duplicates(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise InvalidManifest("duplicate JSON key")
        result[key] = value
    return result


def parse_manifest(data, *, baseline):
    """Parse a flat JSON manifest from bytes; permit null only for a baseline."""
    if not isinstance(data, bytes) or len(data) > _MAX_MANIFEST_BYTES:
        raise InvalidManifest("manifest must be bounded bytes")
    try:
        text = data.decode("utf-8")
        obj = json.loads(
            text,
            object_pairs_hook=_object_without_duplicates,
            parse_constant=lambda _: (_ for _ in ()).throw(
                InvalidManifest("invalid JSON constant")
            ),
        )
    except (UnicodeDecodeError, json.JSONDecodeError, RecursionError) as exc:
        raise InvalidManifest("invalid JSON") from exc
    if not isinstance(obj, dict) or set(obj) != set(ASSETS):
        raise InvalidManifest("manifest must contain exactly the eight asset paths")
    for value in obj.values():
        if value is None and baseline:
            continue
        if not isinstance(value, str) or _HASH.fullmatch(value) is None:
            raise InvalidManifest("invalid SHA-256 or absent-file marker")
    return obj


def matches_bytes(expected, data):
    """Compare a validated hash or absence marker to bytes or absence.

    This checks content only; it does not check path safety, metadata, identity,
    provenance, concurrent writes, or whether a read is a consistent snapshot.
    """
    if data is None:
        return expected is None
    if not isinstance(data, bytes):
        raise TypeError("asset content must be bytes or None")
    return expected is not None and hashlib.sha256(data).hexdigest() == expected

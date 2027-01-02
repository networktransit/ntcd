# Eight-asset deployment: proposed security and recovery contract

This is a design, not an installer or an authorization to deploy. The
existing `stage-reviewed-assets.js` remains read-only and uses a different,
ten-file scope. Do not convert its successful output into deployment approval.

## Scope and inputs

The provisional candidate manifest's `baseline_sha256` and
`candidate_sha256` each identify exactly these eight paths:

* `public/scripts/custom.js`
* `public/styles/custom.css`
* `views/default.handlebars`
* `views/default-min.handlebars`
* `views/default3.handlebars`
* `views/default3-min.handlebars`
* `meshuser.js`
* `public/images/connect-wordmark-logo-resized.svg`

The other two logos in the ten-file diagnostic are not deployment candidates
merely because they appear among the provisional manifest's test fixtures.
The provisional manifest reports seven baseline hashes and one absent file;
its observations were not made under quiescence, and its status explicitly
does not authorize deployment. An administrator must independently establish
the baseline and approve the exact candidate bytes. A protected manifest
prevents unprivileged tampering but does not establish provenance.

A future helper must require protected, independently approved baseline and
candidate manifests with exactly the eight keys above, reject duplicate JSON
keys and malformed hashes, and accept `null` only in the baseline. It must
verify source bytes against the candidate hashes and the live target against
the baseline after writers are quiesced. Candidate and baseline inputs must
not be supplied through an untrusted writable path. The existing candidate
manifest is an input to review, not itself a protected approval.

## Trust boundary

Use a separately installed, root-owned Linux helper and trusted runtime, with
a sanitized environment. Pin trusted starting directories and traverse using
descriptor-relative kernel operations, prohibiting symlinks and magic links.
Define and enforce a mount policy, including bind mounts, and reject source,
target and backup overlap. Verify the opened objects and ancestors, not just
pathnames: expected type, ownership, mode, link count, and access controls.
Fail closed if the kernel, filesystem, ACL, xattr, security-label, capability,
or other metadata semantics cannot be checked or faithfully preserved.
Root ownership and mode bits alone do not demonstrate the absence of other
write access. Root-owned staging inputs must be independently prepared and
reviewed; copying an untrusted directory as root is not sufficient.

Serialize every deployment and recovery with one protected exclusive lock.
The lock only coordinates participants that honor it. Stop the service and
quiesce all other target writers under an explicit operating procedure.
Privileged adversaries, independent writers and mount namespace changes are
outside the guarantee; a hash check followed by rename is not an atomic
compare-and-swap. The helper must not claim otherwise.

## Transaction and recovery requirements

Before the first target mutation, save every original's bytes and all supported
metadata, or an explicit absence record, in a new protected transaction
directory. Verify backup content and durability and persist the complete
approved manifests and transaction identity. Refuse mutation if any backup,
metadata, or durability step fails. Do not infer absence from an I/O error.

Prepare each replacement as an exclusive new file in the pinned target
directory, with the intended supported ownership and mode. Sync its content
and metadata before making it visible. Persist intent before each namespace
mutation and sync affected directories and journal transitions in an order
defined and verified for the supported filesystem. Record enough identity,
hash, metadata, and transaction state to distinguish an original, a prepared
file and a replacement after interruption, including the interval between a
rename and its journal update. Journal updates themselves need atomic,
durable replacement and directory syncing; a successful write alone is not
durability. No individual rename makes the eight-file operation atomic.

Recovery must acquire the same lock, re-establish path trust and quiescence,
verify the transaction and backups, and inspect every target. Roll back only
where the observed identity and bytes are consistent with the transaction's
installed file; otherwise stop without overwriting and require manual
reconciliation. Originally absent files require conditional removal, not an
empty backup. An ambiguous crash state, unexpected metadata, damaged journal
or backup, or drift must fail closed with sufficient diagnostics to recover
manually. Recovery itself must be restartable after interruption, with
durable progress; it must not delete the only good backup. Since
check-then-rename and check-then-unlink are not conditional kernel
operations, this protection depends on the quiescence requirement.

No restart is part of this proposed helper. A separate operator decision is
needed after deployment or recovery; failed restart does not prove the old
service state was restored.

## Required validation before enabling

Use isolated Linux VM tests with real root ownership and the supported
filesystem, in addition to unprivileged unit tests. Cover path replacement,
symlinks, hard links, ACLs, xattrs and security labels, mount and bind-mount
boundaries, overlaps, malformed and duplicate-key manifests, untrusted
runtime and inputs, lock contention, baseline and candidate drift, absent
files, metadata preservation, and all filesystem error paths. Inject process
death and I/O failures before and after every journal, backup, sync, rename,
unlink and recovery boundary, including repeated recovery. Test adversarial
drift without claiming the lock excludes non-cooperating writers. Document
filesystem and kernel assumptions and independently review the helper and
test results before any privileged staging use.

## Experimental primitives (not deployment)

`scripts/reviewed_asset_preflight.py` is an experimental content preflight,
not a deploy authorization. Its `openat2` policy starts at `/` and uses
`RESOLVE_NO_XDEV` for every component: it rejects separate filesystems and
bind mounts anywhere below `/`, even legitimate ones. It rejects all xattrs,
including POSIX ACL xattrs and SELinux labels. Reads may update access times,
so it is not metadata-read-only. Root, the runtime, imports, independent
manifest provenance review and the operator's quiescence assertion are not
authenticated by the module.

All writers to targets, candidates and manifests, as well as mount namespace
changes, must remain quiesced. Its `O_PATH` probe prevents opening an
already-present non-regular object, but a privileged writer could swap a
device between probe and reopen. The verified protected parent excludes
unprivileged directory writers; it does not exclude root. Post-open device and
inode comparisons detect replacement only after reopen and cannot undo
device-open side effects. The primitive is not safe against such a privileged
writer. A successful preflight is only a momentary check.

`scripts/reviewed_asset_storage.py` supplies an experimental cooperating lock
and exclusive synced record creation. All participants must choose the same
protected lock directory. A failed record write may leave an incomplete file;
the primitive is not an atomic journal, backup protocol, installer, or crash
recovery mechanism. Neither primitive is independently reviewed or enabled
for staging.

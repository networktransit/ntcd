# Secure deployment helper: implementation blockers

No secure Python deployment helper is implemented or enabled. The existing
`scripts/stage-reviewed-assets.js` remains a read-only diagnostic. This
document is a review checklist, not authorization to deploy.

Descriptor-relative traversal with `O_DIRECTORY | O_NOFOLLOW` is necessary but
not sufficient for the requested privileged operation. Before implementation
can be enabled, an independently reviewed Linux design and tests must address:

* Authenticate the helper, Python interpreter, imported libraries, manifests,
  candidate files, and every ancestor from a trusted root. Root ownership and
  mode bits alone do not establish that an ACL or another access control does
  not permit untrusted writes. Define and enforce the mount and bind-mount
  policy, including mount changes and source/target/backup overlap.
* Pin each directory using descriptor-relative opens and verify object type,
  ownership, permissions, link count and metadata on the opened descriptor.
  Define how to reject unsupported ACLs, extended attributes, security labels,
  file capabilities and other metadata without silently destroying them.
* Define a durable, protected backup and recovery journal with explicit records
  for absent targets. Specify fsync ordering, backup retention, and recovery
  from process death or power loss at every step. Individual atomic renames do
  not provide an atomic multi-file transaction.
* Require cooperating deployments to take the same protected exclusive lock,
  and require other writers to be quiesced. A hash/identity check followed by
  rename or unlink is not a conditional kernel operation: an independent writer
  can change the entry between check and mutation. Conditional rollback must
  not be represented as race-free in the presence of such writers.
* Verify exact independently reviewed candidate hashes and independently
  established baseline hashes, reject malformed or duplicate manifest keys,
  snapshot file bytes safely, detect drift, and use only the fixed asset
  allowlist. Root ownership does not establish review or provenance.
* For an explicitly requested restart, use a fixed trusted absolute systemctl
  executable, a fixed service, no shell and a sanitized environment. Specify
  restart failure and recovery without assuming that a failed restart restored
  the old service state.
* Exercise real Linux root ownership, ACLs, extended attributes, hard links,
  namespace and mount behavior, service failure, lock contention, failure at
  each filesystem boundary, and recovery after interruption. Unprivileged
  temporary-directory tests and adversarial symlink swaps are useful but
  cannot prove the privileged trust boundary.

The current development environment is macOS, not a privileged Linux test
environment. No deployment, privileged preparation, restart or sudo was
performed while preparing this review.

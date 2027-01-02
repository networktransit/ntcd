# Connect UI Staging Installer

The `connect-ui-redesign-wip` branch contains an **incomplete, unverified** implementation of the Connect design. It currently covers parts of the branding, Summary, resource cards, mobile presentation, and JIT form accessibility. It does not implement the complete administrator or user redesign or the finished light/dark theme. Use this branch only on the disposable staging system, not production.

On the staging VM, obtain the branch and inspect it:

```bash
git clone --branch connect-ui-redesign-wip https://github.com/networktransit/ntcd.git ntcd-connect-ui
cd ntcd-connect-ui
```

Run the read-only compatibility check first:

```bash
./scripts/install-connect-ui.sh --check
```

The script expects MeshCentral at `/opt/meshcentral/node_modules/meshcentral`. If it is elsewhere, pass `--mesh-dir /absolute/path/to/meshcentral` to both the check and install commands. The check verifies JavaScript syntax and reconciles the installed `custom.js` and `custom.css` with the GitHub baseline commit `38b9e7d4fffff4ea823013b28f5fb07dddba1206`. The installer preserves non-conflicting local edits and stops without changing files if the changes conflict. The checkout must contain that baseline commit. Review any conflicts before proceeding.

Images are compared as whole files against the same baseline: an unchanged installed image can be updated, and a locally modified image is preserved when the incoming image is unchanged. If both differ from the baseline, or an existing image differs from the incoming image and has no baseline, the check stops without changing files. After reviewing and saving any local customization, pass `--replace-images` to both check and install to explicitly replace conflicting images. This flag does not override JavaScript or CSS conflicts. Missing installed images are installed normally.

If the check passes, install the five UI assets:

```bash
sudo ./scripts/install-connect-ui.sh
```

The installer saves the existing JavaScript and CSS and any previous Connect logo, wordmark, and distinct resized wordmark under a newly created directory in `/var/backups/ntcd/`, prints that directory, and attempts to restore them if installation is interrupted. Newly installed or replaced image assets have mode `0644` and the JavaScript asset's owner and group; images kept unchanged retain their existing permissions and ownership. The check rejects symlinked `public` or `public/images` directories, symlinked image destinations (including dangling symlinks), and non-regular existing image destinations. It does not change configuration, data, or service state and does not restart the service. Reload the staging browser to inspect the update. Depending on caching, the running service may need a separately planned restart before assets refresh.

Before each write, the installer rechecks the destination and backup against its earlier snapshot. Each asset is written to a unique temporary file in its destination directory and renamed into place only after validation; rollback bookkeeping is recorded before the rename. On failure it attempts to roll back only installer-written files that still match its output, identity, mode, owner and group. Restores are staged in the same directory with the backup's saved owner, group, and mode, and the live destination is rechecked before replacement. Inspect any skipped or failed restores and the backup manually. Rollback can itself be interrupted or fail, leaving a mixture of old and new assets; there is no transaction-wide atomicity guarantee. Temporary files are cleaned up when possible, but an uncatchable termination can leave one behind.

These shell pathname checks are not atomic with the subsequent rename, restore, or cleanup: a concurrent process can still change a path between them, and content and identity checks cannot detect every in-place change. Use a controlled staging system with no concurrent asset writers. The installer does not provide protection against adversarial writers, and is not a substitute for descriptor-based no-follow operations.

To restore manually, copy the saved `public/scripts/custom.js` and `public/styles/custom.css` from the printed backup directory back to their respective locations beneath the MeshCentral directory, preserving ownership and permissions. Restore `public/images/connect-logo.svg`, `public/images/connect-wordmark-logo.svg`, and `public/images/connect-wordmark-logo-resized.svg` if present in the backup; instead remove each installed image if its corresponding `logo-was-absent`, `wordmark-was-absent`, or `resized-wordmark-was-absent` marker exists. Reload the browser and check the service. Take care not to overwrite later changes when restoring.

The installer and unit tests do not establish browser layout correctness, feature parity, or end-to-end behavior. Test administrator, viewer, and auditor roles and desktop/mobile layouts before any release.

For a subsequent update, pass `--base` with the full commit hash of the previously installed branch version to both the check and install commands. Use the commit recorded for that installation; an incorrect base can misidentify local changes. The base must be an ancestor of the new checkout.

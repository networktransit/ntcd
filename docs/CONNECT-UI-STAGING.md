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

If the check passes, install the three UI assets:

```bash
sudo ./scripts/install-connect-ui.sh
```

The installer saves the existing JavaScript and CSS and any previous Connect logo under a newly created directory in `/var/backups/ntcd/`, prints that directory, and attempts to restore them if installation is interrupted. It does not change configuration, data, or service state and does not restart the service. Reload the staging browser to inspect the update. Depending on caching, the running service may need a separately planned restart before assets refresh.

To restore manually, copy the saved `public/scripts/custom.js` and `public/styles/custom.css` from the printed backup directory back to their respective locations beneath the MeshCentral directory, preserving ownership and permissions. Restore `public/images/connect-logo.svg` too if present in the backup; if the backup contains `logo-was-absent`, remove the installed logo. Reload the browser and check the service. Take care not to overwrite later changes when restoring.

The installer and unit tests do not establish browser layout correctness, feature parity, or end-to-end behavior. Test administrator, viewer, and auditor roles and desktop/mobile layouts before any release.

For a subsequent update, pass `--base` with the full commit hash of the previously installed branch version to both the check and install commands. Use the commit recorded for that installation; an incorrect base can misidentify local changes. The base must be an ancestor of the new checkout.

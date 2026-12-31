#!/usr/bin/env bash
# Upgrade the deployed NTCD application files from this checkout and restart MeshCentral.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "${SCRIPT_DIR}/common.sh"

require_root
step "Backing up before upgrade"
"${SCRIPT_DIR}/backup.sh"

step "Deploying updated NTCD files"
"${SCRIPT_DIR}/deploy-ntcd-files.sh"

step "Restarting meshcentral"
systemctl restart meshcentral
if ! wait_for_http "https://127.0.0.1/" 60; then
    die "meshcentral did not respond after upgrade; use scripts/restore.sh with the backup created above if needed"
fi
ok "Upgrade complete (version ${NTCD_VERSION})"

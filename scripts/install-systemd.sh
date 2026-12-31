#!/usr/bin/env bash
# Install and enable the MeshCentral systemd unit for NTCD.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "${SCRIPT_DIR}/common.sh"

require_root
require_command systemctl

step "Installing meshcentral.service"
install -m 0644 -o root -g root \
    "${NTCD_REPO_DIR}/templates/meshcentral.service" /etc/systemd/system/meshcentral.service
systemctl daemon-reload
systemctl enable meshcentral >/dev/null
ok "meshcentral.service installed and enabled"

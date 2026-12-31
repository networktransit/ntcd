#!/usr/bin/env bash
# Create the NTCD service account, install pinned MeshCentral 1.2.1 and prepare directories.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "${SCRIPT_DIR}/common.sh"

require_root
require_command node
require_command npm

step "Preparing NTCD service account and directories"
if ! id "$NTCD_SERVICE_USER" >/dev/null 2>&1; then
    useradd --create-home --home-dir "/home/${NTCD_SERVICE_USER}" \
        --shell /usr/sbin/nologin --user-group "$NTCD_SERVICE_USER"
    ok "Created service account ${NTCD_SERVICE_USER}"
else
    ok "Service account ${NTCD_SERVICE_USER} already exists"
fi

install -d -m 0755 -o "$NTCD_SERVICE_USER" -g "$NTCD_SERVICE_USER" /home/"$NTCD_SERVICE_USER"
install -d -m 0750 -o "$NTCD_SERVICE_USER" -g "$NTCD_SERVICE_USER" /home/"$NTCD_SERVICE_USER"/ntbrowser-sessions
install -d -m 0750 -o "$NTCD_SERVICE_USER" -g "$NTCD_SERVICE_USER" /home/"$NTCD_SERVICE_USER"/ntbrowser-downloads
install -d -m 0755 -o "$NTCD_SERVICE_USER" -g "$NTCD_SERVICE_USER" "$NTCD_INSTALL_DIR"
install -d -m 0750 -o "$NTCD_SERVICE_USER" -g "$NTCD_SERVICE_USER" "$NTCD_DATA_DIR"
install -d -m 0750 -o "$NTCD_SERVICE_USER" -g "$NTCD_SERVICE_USER" "$NTCD_FILES_DIR"
install -d -m 0777 -o "$NTCD_SERVICE_USER" -g "$NTCD_SERVICE_USER" "$NTCD_FILES_DIR/ntdrive"
install -d -m 0750 -o "$NTCD_SERVICE_USER" -g "$NTCD_SERVICE_USER" "$NTCD_RECORDING_DIR"
install -d -m 0750 -o root -g root "$NTCD_CONF_DIR"

step "Installing pinned MeshCentral 1.2.1 and NTCD Node dependencies"
install -m 0644 -o "$NTCD_SERVICE_USER" -g "$NTCD_SERVICE_USER" \
    "${NTCD_REPO_DIR}/templates/package.json" "${NTCD_INSTALL_DIR}/package.json"

cd "$NTCD_INSTALL_DIR"
if [[ ! -d "${NTCD_INSTALL_DIR}/node_modules/meshcentral" ]]; then
    sudo -u "$NTCD_SERVICE_USER" -H env npm_config_update_notifier=false \
        npm install --omit=dev --no-audit --no-fund
else
    ok "MeshCentral Node modules already present; keeping the installed tree"
fi

if [[ ! -f "${NTCD_INSTALL_DIR}/node_modules/meshcentral/package.json" ]]; then
    die "MeshCentral installation failed: node_modules/meshcentral is missing"
fi
version="$(node -p "require('${NTCD_INSTALL_DIR}/node_modules/meshcentral/package.json').version")"
[[ "$version" == "1.2.1" ]] || die "Expected MeshCentral 1.2.1 but found ${version}"
chown -R "$NTCD_SERVICE_USER:$NTCD_SERVICE_USER" "$NTCD_INSTALL_DIR"
ok "Installed MeshCentral ${version}"

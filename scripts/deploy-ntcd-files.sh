#!/usr/bin/env bash
# Overlay the NTCD application files, branding, settings helper and sudoers rule.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "${SCRIPT_DIR}/common.sh"

require_root
MESHDIR="${NTCD_INSTALL_DIR}/node_modules/meshcentral"
[[ -d "$MESHDIR" ]] || die "MeshCentral is not installed at ${MESHDIR}. Run install-meshcentral.sh first."
[[ -d "${NTCD_REPO_DIR}/modules/meshcentral" ]] || die "Bundled modules directory is missing"

step "Deploying NTCD application files"
backup_dir="/var/backups/ntcd/code-$(date +%Y%m%d-%H%M%S)"
install -d -m 0700 -o root -g root "$backup_dir"
# Back up only files that will be overwritten (skip if identical fresh install).
while IFS= read -r -d '' src; do
    rel="${src#${NTCD_REPO_DIR}/modules/meshcentral/}"
    dst="${MESHDIR}/${rel}"
    if [[ -f "$dst" ]] && ! cmp -s "$src" "$dst"; then
        install -d -m 0700 -o root -g root "$(dirname "${backup_dir}/${rel}")"
        cp -a "$dst" "${backup_dir}/${rel}"
    fi
done < <(find "${NTCD_REPO_DIR}/modules/meshcentral" -type f -print0)

cp -R --preserve=mode,timestamps "${NTCD_REPO_DIR}/modules/meshcentral/." "${MESHDIR}/"
chown -R "$NTCD_SERVICE_USER:$NTCD_SERVICE_USER" "$MESHDIR"
chmod 0644 "${MESHDIR}/public/favicon.ico"

install -d -m 0750 -o "$NTCD_SERVICE_USER" -g "$NTCD_SERVICE_USER" "${MESHDIR}/ntvault-rotators"
install -m 0644 -o "$NTCD_SERVICE_USER" -g "$NTCD_SERVICE_USER" \
    "${NTCD_REPO_DIR}/branding/nt01.png" "${NTCD_DATA_DIR}/nt01.png"
install -m 0644 -o "$NTCD_SERVICE_USER" -g "$NTCD_SERVICE_USER" \
    "${NTCD_REPO_DIR}/branding/nt01-login-small.png" "${NTCD_DATA_DIR}/nt01-login-small.png"

step "Installing NTCD Settings helper and scoped sudoers rule"
install -m 0755 -o root -g root "${NTCD_REPO_DIR}/scripts/ntcd-settings-helper" \
    /usr/local/sbin/ntcd-settings-helper
sed "s/^ntadmin /${NTCD_SERVICE_USER} /" "${NTCD_REPO_DIR}/templates/ntcd-settings.sudoers" \
    > /etc/sudoers.d/ntcd-settings
chown root:root /etc/sudoers.d/ntcd-settings
chmod 0440 /etc/sudoers.d/ntcd-settings
visudo -cf /etc/sudoers.d/ntcd-settings >/dev/null || die "Invalid sudoers rule for NTCD Settings helper"

ok "NTCD files deployed (previous differing files saved to ${backup_dir})"

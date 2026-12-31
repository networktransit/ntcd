#!/usr/bin/env bash
# Create a consistent backup of NTCD configuration, databases, vault and audit history.
# Recordings are intentionally excluded because of their size; back them up separately if needed.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "${SCRIPT_DIR}/common.sh"

require_root
BACKUP_ROOT="${NTCD_BACKUP_DIR:-/var/backups/ntcd}"
install -d -m 0700 -o root -g root "$BACKUP_ROOT"
stamp="$(date +%Y%m%d-%H%M%S)"
archive="${BACKUP_ROOT}/ntcd-backup-${stamp}.tar.gz"

was_active=0
if systemctl is-active --quiet meshcentral; then
    was_active=1
    info "Stopping meshcentral briefly for a consistent database snapshot..."
    systemctl stop meshcentral
fi
cleanup_restart() {
    if (( was_active )); then systemctl start meshcentral >/dev/null 2>&1 || true; fi
}
trap cleanup_restart EXIT

tmpdir="$(mktemp -d)"
cleanup_tmp() { rm -rf "$tmpdir"; }
trap 'cleanup_tmp; cleanup_restart' EXIT

mkdir -p "${tmpdir}/opt/meshcentral" "${tmpdir}/etc/ntcd" "${tmpdir}/etc/systemd/system" "${tmpdir}/opt/guacamole" "${tmpdir}/usr/local/sbin" "${tmpdir}/etc/sudoers.d"
cp -a "${NTCD_DATA_DIR}" "${tmpdir}/opt/meshcentral/meshcentral-data"
[[ -d /etc/ntcd ]] && cp -a /etc/ntcd/. "${tmpdir}/etc/ntcd/" || true
cp -a /etc/systemd/system/meshcentral.service "${tmpdir}/etc/systemd/system/" 2>/dev/null || true
cp -a /opt/guacamole/docker-compose.yml "${tmpdir}/opt/guacamole/" 2>/dev/null || true
cp -a /usr/local/sbin/ntcd-settings-helper "${tmpdir}/usr/local/sbin/" 2>/dev/null || true
cp -a /etc/sudoers.d/ntcd-settings "${tmpdir}/etc/sudoers.d/" 2>/dev/null || true

# Record a small manifest for operators.
{
    echo "NTCD backup ${stamp}"
    echo "Version: ${NTCD_VERSION}"
    echo "Hostname: $(hostname -f 2>/dev/null || hostname)"
    echo "Recording directory (not included): ${NTCD_RECORDING_DIR}"
} > "${tmpdir}/MANIFEST.txt"

tar -czf "${archive}.tmp" -C "$tmpdir" .
if [[ -n "${NTCD_BACKUP_PASSPHRASE:-}" ]]; then
    require_command openssl
    openssl enc -aes-256-cbc -pbkdf2 -salt -in "${archive}.tmp" -out "${archive}.enc" \
        -pass env:NTCD_BACKUP_PASSPHRASE
    rm -f "${archive}.tmp"
    archive="${archive}.enc"
else
    mv "${archive}.tmp" "$archive"
fi
chown root:root "$archive"
chmod 0600 "$archive"

# Rotate backups older than 14 days.
find "$BACKUP_ROOT" -maxdepth 1 -type f -name 'ntcd-backup-*' -mtime +14 -delete 2>/dev/null || true

if (( was_active )); then
    systemctl start meshcentral
    trap - EXIT
    trap cleanup_tmp EXIT
    wait_for_http "https://127.0.0.1/" 45 || warn "meshcentral did not respond after backup; check systemctl status meshcentral"
fi
ok "Backup created: ${archive}"

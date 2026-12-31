#!/usr/bin/env bash
# Restore an NTCD backup archive created by scripts/backup.sh.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "${SCRIPT_DIR}/common.sh"

require_root
ARCHIVE="${1:-}"
ASSUME_YES="${2:-}"
[[ -n "$ARCHIVE" && -f "$ARCHIVE" ]] || die "Usage: sudo $0 /path/to/ntcd-backup-*.tar.gz|.tar.gz.enc [--yes]"
if [[ "$ASSUME_YES" != "--yes" ]]; then
    confirm "Restore ${ARCHIVE}? This will replace NTCD config and databases." n || exit 1
fi

tmpdir="$(mktemp -d)"
cleanup() { rm -rf "$tmpdir"; }
trap cleanup EXIT

if [[ "$ARCHIVE" == *.enc ]]; then
    [[ -n "${NTCD_BACKUP_PASSPHRASE:-}" ]] || die "Set NTCD_BACKUP_PASSPHRASE to decrypt ${ARCHIVE}"
    require_command openssl
    openssl enc -d -aes-256-cbc -pbkdf2 -in "$ARCHIVE" -out "${tmpdir}/backup.tar.gz" \
        -pass env:NTCD_BACKUP_PASSPHRASE
    TARBALL="${tmpdir}/backup.tar.gz"
else
    TARBALL="$ARCHIVE"
fi

if tar -tzf "$TARBALL" | grep -Eq '(^/|(^|/)\.\.(/|$))'; then
    die "Refusing archive with absolute or parent-traversal paths"
fi
tar -xzf "$TARBALL" -C "$tmpdir"

[[ -d "${tmpdir}/opt/meshcentral/meshcentral-data" ]] || die "Archive does not contain opt/meshcentral/meshcentral-data"

step "Stopping meshcentral"
systemctl stop meshcentral || true

safety="/var/backups/ntcd/pre-restore-$(date +%Y%m%d-%H%M%S)"
install -d -m 0700 -o root -g root "$safety"
[[ -d "$NTCD_DATA_DIR" ]] && cp -a "$NTCD_DATA_DIR" "${safety}/meshcentral-data" || true

step "Restoring files"
rm -rf "$NTCD_DATA_DIR"
cp -a "${tmpdir}/opt/meshcentral/meshcentral-data" "$NTCD_DATA_DIR"
chown -R "$NTCD_SERVICE_USER:$NTCD_SERVICE_USER" "$NTCD_DATA_DIR"
chmod 0600 "${NTCD_DATA_DIR}/config.json" 2>/dev/null || true

if [[ -d "${tmpdir}/etc/ntcd" && -n "$(ls -A "${tmpdir}/etc/ntcd" 2>/dev/null)" ]]; then
    install -d -m 0750 -o root -g "$NTCD_SERVICE_USER" /etc/ntcd
    cp -a "${tmpdir}/etc/ntcd/." /etc/ntcd/
fi
[[ -f "${tmpdir}/etc/systemd/system/meshcentral.service" ]] && install -m 0644 -o root -g root "${tmpdir}/etc/systemd/system/meshcentral.service" /etc/systemd/system/meshcentral.service
[[ -f "${tmpdir}/opt/guacamole/docker-compose.yml" ]] && install -m 0644 -o root -g root "${tmpdir}/opt/guacamole/docker-compose.yml" /opt/guacamole/docker-compose.yml
[[ -f "${tmpdir}/usr/local/sbin/ntcd-settings-helper" ]] && install -m 0755 -o root -g root "${tmpdir}/usr/local/sbin/ntcd-settings-helper" /usr/local/sbin/ntcd-settings-helper
[[ -f "${tmpdir}/etc/sudoers.d/ntcd-settings" ]] && install -m 0440 -o root -g root "${tmpdir}/etc/sudoers.d/ntcd-settings" /etc/sudoers.d/ntcd-settings

systemctl daemon-reload
systemctl start meshcentral
wait_for_http "https://127.0.0.1/" 60 || die "meshcentral did not respond after restore"
ok "Restore complete. Safety copy of previous data: ${safety}"

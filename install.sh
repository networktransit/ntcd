#!/usr/bin/env bash
# NTCD Control Center - Ubuntu 24.04 minimal installer.
# Installs pinned MeshCentral 1.2.1, guacd 1.5.5, NTCD custom modules,
# systemd services, NTCD Settings helper, optional OS hardening and first admin.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=scripts/common.sh
source "${SCRIPT_DIR}/scripts/common.sh"

HOSTNAME_VALUE="${HOSTNAME_VALUE:-}"
ADMIN_EMAIL="${ADMIN_EMAIL:-}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-}"
RETENTION_DAYS="${RETENTION_DAYS:-90}"
QUOTA_GB="${QUOTA_GB:-}"
NETWORK_MODE="${NETWORK_MODE:-}"
NET_IFACE="${NET_IFACE:-}"
NET_CIDR="${NET_CIDR:-}"
NET_GATEWAY="${NET_GATEWAY:-}"
NET_DNS="${NET_DNS:-}"
HARDEN_SETTING="${HARDEN_SETTING:-}"
ASSUME_YES=0

usage() {
    cat <<'EOF'
NTCD Control Center installer for Ubuntu 24.04 LTS

Usage: sudo ./install.sh [options]

Interactive prompts are used for hostname, network setup, admin email, strong
admin password, retention and optional OS hardening.

Options:
  --hostname NAME            Hostname / FQDN (for example ntcd.customer.com)
  --admin-email EMAIL        Initial full administrator login/email
  --network-mode keep|static Keep current addressing or configure static IPv4
  --interface IFACE          Network interface for static mode (for example ens18)
  --ip-cidr CIDR             Static IPv4 address/prefix (for example 192.0.2.10/24)
  --gateway IPV4             Static default gateway
  --dns CSV                  Comma-separated DNS servers
  --retention-days N         Recording retention in days (default: 90)
  --recording-quota-gb N     Total recording storage quota in GB
  --harden / --no-harden     Enable or skip recommended OS hardening (default: ask)
  --yes                      Skip the final confirmation summary
  --help                     Show this help

Environment:
  NTCD_ADMIN_PASSWORD        Optional automation password (must be strong; >=13 chars,
                             upper, lower, number, symbol). If unset, the installer prompts.

Examples:
  sudo ./install.sh
  sudo ./install.sh --hostname ntcd.customer.com --network-mode keep --yes
EOF
}

while (( $# > 0 )); do
    case "$1" in
        --hostname) HOSTNAME_VALUE="${2:-}"; shift 2 ;;
        --admin-email) ADMIN_EMAIL="${2:-}"; shift 2 ;;
        --network-mode) NETWORK_MODE="${2:-}"; shift 2 ;;
        --interface) NET_IFACE="${2:-}"; shift 2 ;;
        --ip-cidr) NET_CIDR="${2:-}"; shift 2 ;;
        --gateway) NET_GATEWAY="${2:-}"; shift 2 ;;
        --dns) NET_DNS="${2:-}"; shift 2 ;;
        --retention-days) RETENTION_DAYS="${2:-}"; shift 2 ;;
        --recording-quota-gb) QUOTA_GB="${2:-}"; shift 2 ;;
        --harden) HARDEN_SETTING="yes"; shift ;;
        --no-harden) HARDEN_SETTING="no"; shift ;;
        --yes) ASSUME_YES=1; shift ;;
        --help|-h) usage; exit 0 ;;
        *) die "Unknown option: $1 (use --help)" ;;
    esac
done

require_root

# Allow automation to supply the administrator password through the environment.
if [[ -n "${NTCD_ADMIN_PASSWORD:-}" ]]; then
    ADMIN_PASSWORD="$NTCD_ADMIN_PASSWORD"
fi

if [[ -r /etc/os-release ]]; then
    # shellcheck disable=SC1091
    . /etc/os-release
    if [[ "${ID:-}" != "ubuntu" || "${VERSION_ID:-}" != 24.04* ]]; then
        die "This installer requires Ubuntu 24.04 LTS minimal (found ${PRETTY_NAME:-unknown})."
    fi
fi

printf '%s\n' "${C_CYAN}============================================================${C_RESET}"
printf '%s\n' "${C_CYAN}  NTCD Control Center Installer  v${NTCD_VERSION}${C_RESET}"
printf '%s\n' "${C_CYAN}  Ubuntu 24.04 LTS · MeshCentral 1.2.1 · guacd 1.5.5${C_RESET}"
printf '%s\n' "${C_CYAN}============================================================${C_RESET}"

# Preflight capacity warnings (do not block small test VMs unless filesystem is tiny).
root_avail_gb="$(df -Pm /opt 2>/dev/null | awk 'NR==2 {printf "%d", $4/1024}' || echo 0)"
if (( root_avail_gb > 0 && root_avail_gb < 25 )); then
    warn "Only ${root_avail_gb} GB is available on /opt. Recommended OS disk is 60-80 GB plus a separate recording volume."
fi

# ---- Interactive configuration --------------------------------------------
if [[ -z "$HOSTNAME_VALUE" && ! -t 0 ]]; then
    die "Provide --hostname when running non-interactively."
fi
while true; do
    if [[ -z "$HOSTNAME_VALUE" ]]; then
        HOSTNAME_VALUE="$(prompt_default "Hostname / FQDN for NTCD (for example ntcd.customer.com)" "")"
    fi
    if validate_hostname "$HOSTNAME_VALUE"; then
        break
    fi
    warn "Invalid hostname '${HOSTNAME_VALUE}'. Use letters, digits, hyphens and dots only."
    [[ ! -t 0 ]] && die "A valid --hostname is required."
    HOSTNAME_VALUE=""
done

det_iface="$(detect_default_interface || true)"
det_cidr="$(detect_cidr "$det_iface" 2>/dev/null || true)"
det_gateway="$(detect_gateway || true)"
det_dns="$(detect_dns_csv "$det_iface" 2>/dev/null || true)"

info "Current network: interface=${det_iface:-unknown}, address=${det_cidr:-unknown}, gateway=${det_gateway:-unknown}, DNS=${det_dns:-unknown}"
if [[ -z "$NETWORK_MODE" ]]; then
    if confirm "Keep the current network addressing (recommended)" y; then
        NETWORK_MODE="keep"
    else
        NETWORK_MODE="static"
    fi
fi
[[ "$NETWORK_MODE" == "keep" || "$NETWORK_MODE" == "static" ]] || die "Invalid network mode: ${NETWORK_MODE}"

if [[ "$NETWORK_MODE" == "static" ]]; then
    NET_IFACE="$(prompt_default "Network interface" "${NET_IFACE:-$det_iface}")"
    NET_CIDR="$(prompt_default "Static IPv4 address/prefix (CIDR)" "${NET_CIDR:-$det_cidr}")"
    NET_GATEWAY="$(prompt_default "Default gateway IPv4" "${NET_GATEWAY:-$det_gateway}")"
    NET_DNS="$(prompt_default "DNS servers (comma separated)" "${NET_DNS:-$det_dns}")"
    validate_cidr "$NET_CIDR" || die "Invalid IPv4 CIDR: ${NET_CIDR}"
    validate_ipv4 "$NET_GATEWAY" || die "Invalid gateway: ${NET_GATEWAY}"
    IFS=',' read -r -a _dns_check <<< "$NET_DNS"
    for _d in "${_dns_check[@]}"; do validate_ipv4 "$_d" || die "Invalid DNS server: ${_d}"; done
    warn "Changing IP addresses can interrupt an SSH session. Run from the VM console if possible."
else
    info "Current network addressing will be preserved and managed by NetworkManager for NTCD Settings."
fi

if [[ -z "$ADMIN_EMAIL" && ! -t 0 ]]; then
    die "Provide --admin-email when running non-interactively."
fi
while true; do
    ADMIN_EMAIL="$(prompt_default "NTCD administrator email (also the login name)" "${ADMIN_EMAIL}")"
    ADMIN_EMAIL="$(printf '%s' "$ADMIN_EMAIL" | tr '[:upper:]' '[:lower:]' | xargs)"
    if validate_email "$ADMIN_EMAIL"; then break; fi
    warn "Enter a valid administrator email address."
    [[ ! -t 0 ]] && die "A valid --admin-email is required."
    ADMIN_EMAIL=""
done

if [[ -n "$ADMIN_PASSWORD" ]]; then
    validate_strong_password "$ADMIN_PASSWORD" || die "NTCD_ADMIN_PASSWORD must be >12 characters with uppercase, lowercase, number and symbol."
else
    prompt_admin_password
fi

RETENTION_DAYS="$(prompt_default "Recording retention in days" "$RETENTION_DAYS")"
[[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] && (( RETENTION_DAYS >= 1 && RETENTION_DAYS <= 3650 )) || die "Retention must be 1-3650 days."

# Default recording quota: 80% of current free space on /opt (in GB).
default_quota_gb="$(df -Pm /opt 2>/dev/null | awk 'NR==2 {printf "%d", ($4 * 0.8) / 1024}' || echo 10)"
(( default_quota_gb < 1 )) && default_quota_gb=10
QUOTA_GB="$(prompt_default "Recording storage quota in GB (oldest recordings deleted when full)" "${QUOTA_GB:-$default_quota_gb}")"
[[ "$QUOTA_GB" =~ ^[0-9]+$ ]] && (( QUOTA_GB >= 1 && QUOTA_GB <= 10240 )) || die "Recording quota must be 1-10240 GB."
QUOTA_MB=$(( QUOTA_GB * 1024 ))

if [[ -z "$HARDEN_SETTING" ]]; then
    if confirm "Apply recommended Ubuntu OS hardening (UFW, fail2ban, automatic updates, SSH/network sysctl)" y; then
        HARDEN_SETTING="yes"
    else
        HARDEN_SETTING="no"
    fi
fi
[[ "$HARDEN_SETTING" == "yes" || "$HARDEN_SETTING" == "no" ]] || die "Invalid hardening setting"

cat <<EOF

${C_CYAN}Installation summary${C_RESET}
  Hostname / URL       : https://${HOSTNAME_VALUE}/
  Network mode         : ${NETWORK_MODE}$([[ "$NETWORK_MODE" == "static" ]] && echo " (${NET_IFACE} ${NET_CIDR} via ${NET_GATEWAY}, DNS ${NET_DNS})")
  Admin login          : ${ADMIN_EMAIL} (MFA setup required at first login)
  Recording retention  : ${RETENTION_DAYS} days
  Recording quota      : ${QUOTA_GB} GB
  OS hardening         : ${HARDEN_SETTING}
  Service user         : ${NTCD_SERVICE_USER}
  Install directory    : ${NTCD_INSTALL_DIR}

EOF

if (( ! ASSUME_YES )); then
    confirm "Proceed with installation?" y || { info "Installation cancelled."; exit 0; }
fi

# Keep a root-only copy of the installer helper so the service user can run it.
install -d -m 0755 -o root -g root /usr/local/lib/ntcd
install -m 0644 -o root -g root "${SCRIPT_DIR}/scripts/create-admin.js" /usr/local/lib/ntcd/create-admin.js

step "1/8 Install system packages and runtime dependencies"
"${SCRIPT_DIR}/scripts/install-system-packages.sh"

step "2/8 Install pinned MeshCentral 1.2.1"
"${SCRIPT_DIR}/scripts/install-meshcentral.sh"

step "3/8 Start guacd 1.5.5 container"
"${SCRIPT_DIR}/scripts/install-guacd.sh"

step "4/8 Deploy NTCD modules, branding and Settings helper"
"${SCRIPT_DIR}/scripts/deploy-ntcd-files.sh"

step "5/8 Generate NTCD configuration"
"${SCRIPT_DIR}/scripts/write-config.sh" "$HOSTNAME_VALUE" "$RETENTION_DAYS" "$QUOTA_MB"

step "6/8 Install systemd service and initialise MeshCentral"
"${SCRIPT_DIR}/scripts/install-systemd.sh"
systemctl start meshcentral
if ! wait_for_http "https://127.0.0.1/" 90; then
    journalctl -u meshcentral -n 80 --no-pager >&2 || true
    die "MeshCentral did not start correctly during initial database initialisation."
fi
ok "MeshCentral initialised database and TLS certificate"

step "7/8 Create first administrator with forced MFA enrollment"
systemctl stop meshcentral
if ! sudo -u "$NTCD_SERVICE_USER" -H env \
    NTCD_ADMIN_EMAIL="$ADMIN_EMAIL" \
    NTCD_ADMIN_PASSWORD="$ADMIN_PASSWORD" \
    NTCD_ADMIN_NAME="Administrator" \
    /usr/bin/node /usr/local/lib/ntcd/create-admin.js; then
    systemctl start meshcentral || true
    die "Failed to create initial administrator account."
fi
unset ADMIN_PASSWORD
systemctl start meshcentral
if ! wait_for_http "https://127.0.0.1/" 60; then
    journalctl -u meshcentral -n 80 --no-pager >&2 || true
    die "MeshCentral did not respond after creating the administrator."
fi
ok "Administrator created: ${ADMIN_EMAIL}"

SUMMARY_FILE="/root/ntcd-install-summary.txt"
write_install_summary() {
cat > "$SUMMARY_FILE" <<EOF
NTCD Control Center installation summary
==========================================
Version: ${NTCD_VERSION}
Installed: $(date -Is)
URL: https://${HOSTNAME_VALUE}/
Administrator login: ${ADMIN_EMAIL}
Service user: ${NTCD_SERVICE_USER}
Install directory: ${NTCD_INSTALL_DIR}
Recordings directory: ${NTCD_RECORDING_DIR}
Recording retention: ${RETENTION_DAYS} days
Recording quota: ${QUOTA_GB} GB
OS hardening applied: ${HARDEN_SETTING}
Network mode: ${NETWORK_MODE}

First login
-----------
1. Open https://${HOSTNAME_VALUE}/ in a browser.
2. Sign in using the administrator email and the password chosen during installation.
3. MeshCentral forces Multi-Factor Authentication setup. Scan the QR code with an
   authenticator app, enter the 6-digit code to activate it, and sign out when prompted.
4. Sign in again using the authenticator code, then configure Access Groups, users,
   devices and Web Applications from the console.

TLS note
--------
MeshCentral generated a self-signed TLS certificate for ${HOSTNAME_VALUE}. Browsers will
show a certificate warning until a trusted customer certificate is installed.

Useful commands
---------------
  systemctl status meshcentral
  journalctl -u meshcentral -f
  docker ps --filter name=ntcd-guacd
  sudo ${SCRIPT_DIR}/scripts/verify.sh
  sudo ${SCRIPT_DIR}/scripts/backup.sh
  sudo ${SCRIPT_DIR}/scripts/upgrade.sh

Do not store production secrets in this summary file.
EOF
chmod 0600 "$SUMMARY_FILE"
chown root:root "$SUMMARY_FILE"
}

step "8/8 Apply OS hardening, network settings and verify"
if [[ "$HARDEN_SETTING" == "yes" ]]; then
    "${SCRIPT_DIR}/scripts/harden-ubuntu.sh"
    # Re-apply Docker's forwarding rules after UFW changes and wait for guacd.
    systemctl restart docker >/dev/null 2>&1 || true
    wait_for_port 127.0.0.1 4822 30 || warn "guacd did not reopen port 4822 immediately after Docker restart"
else
    info "Skipping OS hardening as requested."
fi

# Save the summary before any network change so it exists even if SSH disconnects.
write_install_summary

# Apply network/hostname change last because it can briefly interrupt SSH.
if [[ "$NETWORK_MODE" == "static" ]]; then
    info "Applying static network configuration now. If SSH drops, reconnect using ${NET_CIDR}."
else
    info "Finalising hostname and preserving current network configuration."
fi
"${SCRIPT_DIR}/scripts/configure-network.sh" "$HOSTNAME_VALUE" "$NETWORK_MODE" \
    "${NET_IFACE:-$det_iface}" "${NET_CIDR:-$det_cidr}" "${NET_GATEWAY:-$det_gateway}" "${NET_DNS:-$det_dns}"

"${SCRIPT_DIR}/scripts/verify.sh"
write_install_summary

ok "NTCD installation complete."
printf '\n%s\n' "${C_GREEN}Open: https://${HOSTNAME_VALUE}/${C_RESET}"
printf '%s\n' "Login: ${ADMIN_EMAIL} (MFA setup will be required on first login)"
printf '%s\n' "Summary saved to: ${SUMMARY_FILE}"
printf '%s\n' "Next: sign in, enroll MFA, sign in again, then configure Access Groups, users, devices and Web Apps."

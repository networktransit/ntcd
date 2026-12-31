#!/usr/bin/env bash
# Apply sensible OS hardening for a dedicated Ubuntu 24.04 NTCD VM.
# SSH is not restricted by source IP. Password SSH login is only disabled when
# at least one non-root account already has an authorized_keys file.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "${SCRIPT_DIR}/common.sh"

require_root
export DEBIAN_FRONTEND=noninteractive

step "Enabling automatic security updates"
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
systemctl enable --now unattended-upgrades >/dev/null 2>&1 || true

step "Configuring UFW firewall"
# Docker containers need to forward traffic outbound to managed devices; keep
# host inbound default-deny while allowing Docker's forwarded networks.
if [[ -f /etc/default/ufw ]]; then
    sed -i 's/^DEFAULT_FORWARD_POLICY=.*/DEFAULT_FORWARD_POLICY="ACCEPT"/' /etc/default/ufw
fi

ssh_port="$(sshd -T 2>/dev/null | awk '$1 == "port" {print $2; exit}' || true)"
ssh_port="${ssh_port:-22}"
[[ "$ssh_port" =~ ^[0-9]+$ ]] || ssh_port=22

ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow "${ssh_port}/tcp" comment 'SSH administration' >/dev/null
ufw allow 80/tcp comment 'NTCD HTTP redirect' >/dev/null
ufw allow 443/tcp comment 'NTCD HTTPS' >/dev/null

if [[ -r "${NTCD_CONF_DIR}/docker-net.env" ]]; then
    # shellcheck disable=SC1091
    source "${NTCD_CONF_DIR}/docker-net.env"
    if [[ -n "${NTCD_DOCKER_SUBNET:-}" && -n "${NTCD_DOCKER_GATEWAY:-}" ]]; then
        # Kiosk Firefox displays use x11vnc ports 5900+DISPLAY (DISPLAY 60..75).
        ufw allow from "${NTCD_DOCKER_SUBNET}" to any port 5960:5975 proto tcp \
            comment 'NTCD internal Web Application stream' >/dev/null
    fi
fi
ufw --force enable >/dev/null
ufw reload >/dev/null
systemctl enable ufw >/dev/null 2>&1 || true
ok "UFW enabled (SSH ${ssh_port}, HTTP 80, HTTPS 443)"

step "Configuring fail2ban for SSH"
cat > /etc/fail2ban/jail.d/ntcd.local <<'EOF'
[sshd]
enabled = true
backend = systemd
maxretry = 5
findtime = 10m
bantime = 1h
EOF
systemctl enable --now fail2ban >/dev/null 2>&1 || true
systemctl restart fail2ban >/dev/null 2>&1 || true

step "Hardening SSH daemon"
SSHD_DROPIN="/etc/ssh/sshd_config.d/99-ntcd-hardening.conf"
{
    echo "# Managed by NTCD installer"
    echo "PermitRootLogin no"
    echo "X11Forwarding no"
    echo "MaxAuthTries 5"
    echo "LoginGraceTime 30"
    echo "ClientAliveInterval 300"
    echo "ClientAliveCountMax 2"
    echo "PubkeyAuthentication yes"
} > "$SSHD_DROPIN"

has_key_user=0
while IFS=: read -r uname _ uid _ _ home shell; do
    [[ "$uname" == "$NTCD_SERVICE_USER" ]] && continue
    [[ "$shell" == *nologin || "$shell" == *false ]] && continue
    if [[ "$uid" =~ ^[0-9]+$ ]] && (( uid >= 1000 )) && [[ -s "${home}/.ssh/authorized_keys" ]]; then
        has_key_user=1
        break
    fi
done < /etc/passwd

if (( has_key_user )); then
    printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\n' >> "$SSHD_DROPIN"
    ok "SSH password authentication disabled (authorized_keys found for an administrator account)"
else
    warn "No non-root account has ~/.ssh/authorized_keys yet; password SSH login will remain enabled to avoid lockout."
    warn "Add an SSH key and set 'PasswordAuthentication no' in /etc/ssh/sshd_config.d/99-ntcd-hardening.conf once ready."
fi

if sshd -t 2>/dev/null; then
    systemctl reload ssh 2>/dev/null || systemctl reload sshd 2>/dev/null || true
else
    warn "sshd configuration test failed; removing the new hardening drop-in to keep SSH reachable."
    rm -f "$SSHD_DROPIN"
fi

step "Applying kernel/network hardening sysctl settings"
cat > /etc/sysctl.d/99-ntcd-hardening.conf <<'EOF'
net.ipv4.tcp_syncookies = 1
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv6.conf.all.accept_redirects = 0
kernel.dmesg_restrict = 1
fs.suid_dumpable = 0
EOF
sysctl --system >/dev/null 2>&1 || true

step "Limiting journald storage and disabling core dumps"
install -d -m 0755 /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/99-ntcd.conf <<'EOF'
[Journal]
SystemMaxUse=500M
RuntimeMaxUse=100M
MaxRetentionSec=30day
EOF
systemctl restart systemd-journald >/dev/null 2>&1 || true
cat > /etc/security/limits.d/99-ntcd.conf <<'EOF'
* hard core 0
* soft core 0
EOF

systemctl enable --now apparmor >/dev/null 2>&1 || true
systemctl enable --now systemd-timesyncd >/dev/null 2>&1 || true
ok "OS hardening complete"

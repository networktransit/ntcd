#!/usr/bin/env bash
# Set the OS hostname and optionally apply static IPv4 network settings.
# The default mode ("keep") preserves the current DHCP/static addressing while
# making NetworkManager manage the interface so NTCD Settings can edit it later.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "${SCRIPT_DIR}/common.sh"

require_root

TARGET_HOSTNAME="${1:-}"
NETWORK_MODE="${2:-keep}"          # keep | static
TARGET_IFACE="${3:-}"
TARGET_CIDR="${4:-}"
TARGET_GATEWAY="${5:-}"
TARGET_DNS="${6:-}"

[[ -n "$TARGET_HOSTNAME" ]] || die "Hostname is required"
validate_hostname "$TARGET_HOSTNAME" || die "Invalid hostname: ${TARGET_HOSTNAME}"
[[ "$NETWORK_MODE" == "keep" || "$NETWORK_MODE" == "static" ]] || die "Network mode must be keep or static"

step "Setting hostname to ${TARGET_HOSTNAME}"
hostnamectl set-hostname "$TARGET_HOSTNAME"
python3 - "$TARGET_HOSTNAME" <<'PY'
import sys
host = sys.argv[1]
short = host.split('.')[0]
path = '/etc/hosts'
try:
    lines = open(path, encoding='utf-8').read().splitlines()
except FileNotFoundError:
    lines = ['127.0.0.1 localhost']
lines = [line for line in lines if not line.lstrip().startswith('127.0.1.1')]
lines.append('127.0.1.1 %s %s' % (host, short))
with open(path, 'w', encoding='utf-8') as f:
    f.write('\n'.join(lines) + '\n')
PY

if [[ "$NETWORK_MODE" == "static" ]]; then
    TARGET_IFACE="${TARGET_IFACE:-$(detect_default_interface)}"
    TARGET_CIDR="${TARGET_CIDR:-$(detect_cidr "$TARGET_IFACE" || true)}"
    TARGET_GATEWAY="${TARGET_GATEWAY:-$(detect_gateway)}"
    TARGET_DNS="${TARGET_DNS:-1.1.1.1,8.8.8.8}"
    [[ -n "$TARGET_IFACE" ]] || die "Could not detect network interface"
    validate_cidr "$TARGET_CIDR" || die "Invalid IPv4 CIDR: ${TARGET_CIDR}"
    validate_ipv4 "$TARGET_GATEWAY" || die "Invalid gateway: ${TARGET_GATEWAY}"
    IFS=',' read -r -a dns_arr <<< "$TARGET_DNS"
    for d in "${dns_arr[@]}"; do validate_ipv4 "$d" || die "Invalid DNS server: ${d}"; done
fi

# Fast path: NetworkManager is already active and has an active connection for
# the interface. Keep mode does nothing; static mode updates that connection.
if systemctl is-active --quiet NetworkManager 2>/dev/null; then
    current_iface="$(detect_default_interface || true)"
    if [[ -n "$current_iface" ]]; then
        active_conn="$(nmcli -g GENERAL.CONNECTION device show "$current_iface" 2>/dev/null || true)"
        if [[ -n "$active_conn" && "$active_conn" != "--" ]]; then
            if [[ "$NETWORK_MODE" == "keep" ]]; then
                ok "Keeping existing NetworkManager connection '${active_conn}' on ${current_iface}"
                exit 0
            fi
            if [[ "$current_iface" == "$TARGET_IFACE" ]]; then
                info "Updating NetworkManager connection '${active_conn}' to ${TARGET_CIDR} via ${TARGET_GATEWAY}"
                nmcli connection modify "$active_conn" ipv4.method manual \
                    ipv4.addresses "$TARGET_CIDR" ipv4.gateway "$TARGET_GATEWAY" \
                    ipv4.dns "$(printf '%s' "$TARGET_DNS" | tr ',' ' ')"
                nmcli connection up "$active_conn"
                sleep 2
                ok "Network settings applied to ${TARGET_IFACE}"
                exit 0
            fi
        fi
    fi
fi

step "Switching the interface to NetworkManager with the requested IPv4 settings"
APPLY_IFACE="$TARGET_IFACE"
[[ -n "$APPLY_IFACE" ]] || APPLY_IFACE="$(detect_default_interface || true)"
[[ -n "$APPLY_IFACE" ]] || die "Could not detect the default network interface"

USE_DHCP=0
if [[ "$NETWORK_MODE" == "keep" ]]; then
    APPLY_CIDR="$(detect_cidr "$APPLY_IFACE" || true)"
    APPLY_GATEWAY="$(detect_gateway || true)"
    APPLY_DNS="$(detect_dns_csv "$APPLY_IFACE")"
    # Preserve DHCP when the current netplan configuration is DHCP-based.
    if grep -RqsE '^[[:space:]]*dhcp4:[[:space:]]*true' /etc/netplan/*.yaml 2>/dev/null; then
        USE_DHCP=1
    fi
else
    APPLY_CIDR="$TARGET_CIDR"
    APPLY_GATEWAY="$TARGET_GATEWAY"
    APPLY_DNS="$TARGET_DNS"
fi

if (( ! USE_DHCP )); then
    [[ -n "$APPLY_CIDR" ]] || die "Could not determine IPv4 CIDR for ${APPLY_IFACE}"
    validate_cidr "$APPLY_CIDR" || die "Invalid IPv4 CIDR: ${APPLY_CIDR}"
    [[ -n "$APPLY_GATEWAY" ]] || die "Could not determine default gateway"
    validate_ipv4 "$APPLY_GATEWAY" || die "Invalid gateway: ${APPLY_GATEWAY}"
fi

backup_root="/var/lib/ntcd/install-backups/netplan-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$backup_root"
chmod 0700 "$backup_root"
cp -a /etc/netplan/. "$backup_root"/
cloud_cfg="/etc/cloud/cloud.cfg.d/99-disable-network-config.cfg"
cloud_cfg_existed=0
if [[ -f "$cloud_cfg" ]]; then
    cloud_cfg_existed=1
    cp -a "$cloud_cfg" "${backup_root}/$(basename "$cloud_cfg")"
fi

# Remove old top-level netplan YAML files; the full copy is kept in backup_root.
find /etc/netplan -maxdepth 1 -type f -name '*.yaml' -delete

if [[ -d /etc/cloud/cloud.cfg.d ]]; then
    cat > "$cloud_cfg" <<'EOF'
# Managed by the NTCD installer: keep cloud-init from replacing the network config.
network: {config: disabled}
EOF
    chmod 0644 "$cloud_cfg"
fi

NETPLAN_FILE="/etc/netplan/01-ntcd-network.yaml"
if (( USE_DHCP )); then
    cat > "$NETPLAN_FILE" <<EOF
network:
  version: 2
  renderer: NetworkManager
  ethernets:
    ${APPLY_IFACE}:
      dhcp4: true
      optional: true
EOF
else
    {
        echo "network:"
        echo "  version: 2"
        echo "  renderer: NetworkManager"
        echo "  ethernets:"
        echo "    ${APPLY_IFACE}:"
        echo "      dhcp4: false"
        echo "      addresses:"
        echo "        - ${APPLY_CIDR}"
        echo "      routes:"
        echo "        - to: default"
        echo "          via: ${APPLY_GATEWAY}"
        echo "      nameservers:"
        echo "        addresses:"
        IFS=',' read -r -a dns_list <<< "$APPLY_DNS"
        for d in "${dns_list[@]}"; do echo "          - ${d}"; done
    } > "$NETPLAN_FILE"
fi
chmod 0600 "$NETPLAN_FILE"
chown root:root "$NETPLAN_FILE"

if ! netplan generate; then
    cp -a "${backup_root}/." /etc/netplan/
    die "netplan generate failed; previous /etc/netplan files restored"
fi

systemctl enable NetworkManager >/dev/null 2>&1 || true
netplan apply || true
systemctl restart NetworkManager >/dev/null 2>&1 || true
sleep 4

# If the profile has not come up automatically, try to activate it explicitly.
if ! ip -4 route show default 2>/dev/null | grep -q .; then
    conn="$(nmcli -g GENERAL.CONNECTION device show "$APPLY_IFACE" 2>/dev/null || true)"
    if [[ -n "$conn" && "$conn" != "--" ]]; then
        nmcli connection up "$conn" >/dev/null 2>&1 || true
    else
        nmcli device connect "$APPLY_IFACE" >/dev/null 2>&1 || true
    fi
    sleep 3
fi

if ! ip -4 route show default 2>/dev/null | grep -q .; then
    # Restore previous configuration if networking did not come back.
    warn "New network configuration did not produce a default route; restoring previous netplan files."
    rm -f "$NETPLAN_FILE"
    find /etc/netplan -maxdepth 1 -type f -name '*.yaml' -delete
    cp -a "${backup_root}/." /etc/netplan/
    if (( cloud_cfg_existed )); then
        cp -a "${backup_root}/$(basename "$cloud_cfg")" "$cloud_cfg"
    else
        rm -f "$cloud_cfg"
    fi
    systemctl restart systemd-networkd >/dev/null 2>&1 || true
    systemctl restart NetworkManager >/dev/null 2>&1 || true
    netplan apply >/dev/null 2>&1 || true
    die "Network configuration failed; previous settings restored. Backup: ${backup_root}"
fi

ok "Network configured on ${APPLY_IFACE}: $(ip -4 -o addr show dev "$APPLY_IFACE" | awk '{print $4}' | tr '\n' ' ')"
ok "NetworkManager is active; previous netplan files backed up at ${backup_root}"

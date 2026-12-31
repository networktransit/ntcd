#!/usr/bin/env bash
# Shared helpers for the NTCD installer and maintenance scripts.
# shellcheck shell=bash

set -euo pipefail

NTCD_SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NTCD_REPO_DIR="$(cd "${NTCD_SCRIPT_DIR}/.." && pwd)"
NTCD_VERSION="$(cat "${NTCD_REPO_DIR}/VERSION" 2>/dev/null || echo unknown)"
NTCD_SERVICE_USER="${NTCD_SERVICE_USER:-ntadmin}"
NTCD_INSTALL_DIR="${NTCD_INSTALL_DIR:-/opt/meshcentral}"
NTCD_DATA_DIR="${NTCD_INSTALL_DIR}/meshcentral-data"
NTCD_RECORDING_DIR="${NTCD_RECORDING_DIR:-${NTCD_INSTALL_DIR}/meshcentral-recordings}"
NTCD_FILES_DIR="${NTCD_INSTALL_DIR}/meshcentral-files"
NTCD_CONF_DIR="/etc/ntcd"

if [[ -t 1 ]]; then
    C_RESET=$'\033[0m'; C_BLUE=$'\033[1;34m'; C_GREEN=$'\033[1;32m'
    C_YELLOW=$'\033[1;33m'; C_RED=$'\033[1;31m'; C_CYAN=$'\033[1;36m'
else
    C_RESET=''; C_BLUE=''; C_GREEN=''; C_YELLOW=''; C_RED=''; C_CYAN=''
fi

info()  { printf '%s[NTCD]%s %s\n' "$C_BLUE" "$C_RESET" "$*"; }
ok()    { printf '%s[ OK ]%s %s\n' "$C_GREEN" "$C_RESET" "$*"; }
warn()  { printf '%s[WARN]%s %s\n' "$C_YELLOW" "$C_RESET" "$*" >&2; }
err()   { printf '%s[FAIL]%s %s\n' "$C_RED" "$C_RESET" "$*" >&2; }
die()   { err "$*"; exit 1; }
step()  { printf '\n%s==> %s%s\n' "$C_CYAN" "$*" "$C_RESET"; }

require_root() {
    if [[ ${EUID:-$(id -u)} -ne 0 ]]; then
        die "Run this installer as root: sudo ./install.sh"
    fi
}

require_command() {
    command -v "$1" >/dev/null 2>&1 || die "Required command not found: $1"
}

confirm() {
    local prompt="${1:-Continue?}" default="${2:-n}" reply
    if [[ "$default" == "y" ]]; then prompt="$prompt [Y/n]"; else prompt="$prompt [y/N]"; fi
    printf '%s ' "$prompt" >&2
    read -r reply || true
    reply="${reply:-$default}"
    [[ "$reply" =~ ^[Yy]$ ]]
}

prompt_default() {
    # prompt_default "Question" "default" -> prints result; use local var="$(...)"
    local prompt="$1" default="${2:-}" reply
    if [[ -n "$default" ]]; then
        printf '%s [%s]: ' "$prompt" "$default" >&2
    else
        printf '%s: ' "$prompt" >&2
    fi
    read -r reply || true
    reply="${reply:-$default}"
    printf '%s' "$reply"
}

validate_hostname() {
    local h="$1"
    [[ ${#h} -ge 1 && ${#h} -le 253 ]] || return 1
    [[ "$h" =~ ^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$ ]] || return 1
    [[ "$h" != *..* && "$h" != *.-* && "$h" != *-.* ]]
}

validate_email() {
    local e="$1"
    [[ "$e" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]]
}

validate_ipv4() {
    local ip="$1" o
    [[ "$ip" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]] || return 1
    IFS=. read -r -a o <<< "$ip"
    for n in "${o[@]}"; do (( n <= 255 )) || return 1; done
    return 0
}

validate_cidr() {
    local cidr="$1" ip prefix
    [[ "$cidr" == */* ]] || return 1
    ip="${cidr%/*}"; prefix="${cidr#*/}"
    validate_ipv4 "$ip" || return 1
    [[ "$prefix" =~ ^[0-9]{1,2}$ ]] && (( prefix >= 1 && prefix <= 32 ))
}

validate_strong_password() {
    local pw="$1"
    [[ ${#pw} -gt 12 ]] || return 1
    [[ "$pw" =~ [A-Z] ]] || return 1
    [[ "$pw" =~ [a-z] ]] || return 1
    [[ "$pw" =~ [0-9] ]] || return 1
    [[ "$pw" =~ [^A-Za-z0-9] ]] || return 1
    return 0
}

read_secret() {
    local prompt="$1" value=""
    while true; do
        read -rsp "$prompt: " value || true
        printf '\n' >&2
        if [[ -n "$value" ]]; then
            SECRET_VALUE="$value"
            return 0
        fi
        warn "Value cannot be empty."
    done
}

prompt_admin_password() {
    local pw1 pw2
    while true; do
        read_secret "Admin password"
        pw1="$SECRET_VALUE"
        if ! validate_strong_password "$pw1"; then
            warn "Password must be at least 13 characters and include uppercase, lowercase, number and symbol."
            continue
        fi
        read_secret "Confirm admin password"
        pw2="$SECRET_VALUE"
        if [[ "$pw1" != "$pw2" ]]; then
            warn "Passwords do not match."
            continue
        fi
        ADMIN_PASSWORD="$pw1"
        return 0
    done
}

random_hex() {
    local bytes="${1:-32}"
    openssl rand -hex "$bytes"
}

detect_default_interface() {
    ip -4 route show default 2>/dev/null | awk '{for (i=1;i<=NF;i++) if ($i=="dev") {print $(i+1); exit}}'
}

detect_gateway() {
    ip -4 route show default 2>/dev/null | awk '{for (i=1;i<=NF;i++) if ($i=="via") {print $(i+1); exit}}'
}

detect_cidr() {
    local iface="${1:-}" ipaddr prefix
    [[ -n "$iface" ]] || iface="$(detect_default_interface)"
    [[ -n "$iface" ]] || return 1
    ipaddr="$(ip -o -4 addr show dev "$iface" 2>/dev/null | awk '$3=="inet" {print $4; exit}')"
    [[ -n "$ipaddr" ]] || return 1
    ip="${ipaddr%/*}"; prefix="${ipaddr#*/}"
    printf '%s/%s' "$ip" "$prefix"
}

detect_dns_csv() {
    local iface="${1:-}" out=""
    out="$(resolvectl dns "$iface" 2>/dev/null | sed -E 's/^[^:]*: *//' | tr ' ' ',' | sed -E 's/^,+|,+$//g' || true)"
    if [[ -z "$out" && -r /etc/resolv.conf ]]; then
        out="$(awk '$1=="nameserver" && $2 !~ /^127\./ {printf "%s%s", sep, $2; sep=","}' /etc/resolv.conf 2>/dev/null || true)"
    fi
    [[ -n "$out" ]] || out="1.1.1.1,8.8.8.8"
    printf '%s' "$out"
}

wait_for_port() {
    local host="$1" port="$2" timeout="${3:-30}" elapsed=0
    while (( elapsed < timeout )); do
        if (echo > "/dev/tcp/${host}/${port}") >/dev/null 2>&1; then
            return 0
        fi
        sleep 1
        elapsed=$((elapsed + 1))
    done
    return 1
}

wait_for_http() {
    local url="$1" timeout="${2:-60}" elapsed=0 code
    while (( elapsed < timeout )); do
        code="$(curl -ks -o /dev/null -w '%{http_code}' --max-time 5 "$url" 2>/dev/null || true)"
        if [[ "$code" =~ ^[23][0-9][0-9]$ ]]; then
            return 0
        fi
        sleep 1
        elapsed=$((elapsed + 1))
    done
    return 1
}

ensure_root_dir() {
    install -d -m 0750 -o root -g root "$1"
}

apache_style_quote() {
    printf '%s' "$1"
}

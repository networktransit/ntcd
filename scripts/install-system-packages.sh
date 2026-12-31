#!/usr/bin/env bash
# Install operating-system dependencies for NTCD on Ubuntu 24.04 LTS.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "${SCRIPT_DIR}/common.sh"

require_root
export DEBIAN_FRONTEND=noninteractive
export NEEDRESTART_MODE=a

if [[ -r /etc/os-release ]]; then
    # shellcheck disable=SC1091
    . /etc/os-release
    if [[ "${ID:-}" != "ubuntu" || "${VERSION_ID:-}" != 24.04* ]]; then
        die "This installer targets Ubuntu 24.04 LTS (found ${PRETTY_NAME:-unknown})."
    fi
fi

step "Updating Ubuntu package index"
apt-get update -y

BASE_PACKAGES=(
    ca-certificates curl gnupg lsb-release apt-transport-https
    python3 openssl sudo rsync iproute2 procps
    unattended-upgrades ufw fail2ban network-manager
    xvfb x11vnc xauth tesseract-ocr tesseract-ocr-eng
    fonts-dejavu-core fonts-liberation fonts-noto-color-emoji
    docker.io
)

step "Installing OS packages"
apt-get install -y --no-install-recommends "${BASE_PACKAGES[@]}"

# Firefox on Ubuntu 24.04 is provided through snap; install it with recommends so snapd is available.
step "Installing Firefox for streamed Web Applications"
apt-get install -y firefox
if command -v snap >/dev/null 2>&1; then
    snap wait system seed.loaded 2>/dev/null || true
fi

# Docker Compose v2 is packaged as docker-compose-v2 on Ubuntu 24.04.
if ! docker compose version >/dev/null 2>&1; then
    step "Installing Docker Compose v2"
    if apt-get install -y docker-compose-v2; then
        :
    elif apt-get install -y docker-compose-plugin; then
        :
    else
        die "Could not install Docker Compose v2. Install docker-compose-v2 manually and rerun."
    fi
fi

systemctl enable --now docker >/dev/null 2>&1 || true

# Node.js 22 LTS is required by MeshCentral 1.2.1 and the NTCD modules.
need_node=1
if command -v node >/dev/null 2>&1; then
    node_major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
    if [[ "$node_major" == "22" ]]; then
        need_node=0
    fi
fi
if (( need_node )); then
    step "Installing Node.js 22 LTS"
    install -d -m 0755 /etc/apt/keyrings
    curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
        | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
    chmod 0644 /etc/apt/keyrings/nodesource.gpg
    cat > /etc/apt/sources.list.d/nodesource.list <<'EOF'
deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main
EOF
    apt-get update -y
    apt-get install -y nodejs
fi

if [[ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" != "22" ]]; then
    die "Node.js 22 is required but was not installed correctly."
fi
if ! command -v npm >/dev/null 2>&1; then
    die "npm is required but was not installed with Node.js."
fi

for tool in firefox Xvfb x11vnc tesseract; do
    command -v "$tool" >/dev/null 2>&1 || die "Required runtime tool '${tool}' was not installed correctly."
done

ok "System packages installed: Node $(node -v), npm $(npm -v), Docker $(docker --version | awk '{print $3}' | tr -d ,)"

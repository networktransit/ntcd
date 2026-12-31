#!/usr/bin/env bash
# Deploy the pinned guacd 1.5.5 container used for agentless RDP and Web Applications.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "${SCRIPT_DIR}/common.sh"

require_root
require_command docker
require_command curl

docker compose version >/dev/null 2>&1 || die "Docker Compose v2 is required"

step "Preparing guacd container configuration"
install -d -m 0755 -o root -g root /opt/guacamole
install -d -m 0750 -o root -g "$NTCD_SERVICE_USER" "$NTCD_CONF_DIR"
install -m 0644 -o root -g root \
    "${NTCD_REPO_DIR}/templates/guacd-compose.yml" /opt/guacamole/docker-compose.yml

install -d -m 0777 -o "$NTCD_SERVICE_USER" -g "$NTCD_SERVICE_USER" \
    "${NTCD_FILES_DIR}/ntdrive"

step "Pulling and starting guacd 1.5.5"
docker compose -p ntcd -f /opt/guacamole/docker-compose.yml up -d

if ! wait_for_port 127.0.0.1 4822 60; then
    docker logs ntcd-guacd --tail 80 >&2 || true
    die "guacd did not open 127.0.0.1:4822 within 60 seconds"
fi

network_name="$(docker inspect ntcd-guacd --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{"\n"}}{{end}}' | head -n1)"
[[ -n "$network_name" ]] || die "Could not determine the guacd Docker network"
network_info="$(docker network inspect "$network_name" --format '{{range .IPAM.Config}}{{.Gateway}} {{.Subnet}}{{"\n"}}{{end}}' | head -n1)"
read -r docker_gateway docker_subnet <<< "$network_info" || true
[[ -n "${docker_gateway:-}" && -n "${docker_subnet:-}" ]] || die "Could not determine Docker network gateway/subnet"

cat > "${NTCD_CONF_DIR}/docker-net.env" <<EOF
NTCD_DOCKER_NETWORK=${network_name}
NTCD_DOCKER_SUBNET=${docker_subnet}
NTCD_DOCKER_GATEWAY=${docker_gateway}
EOF
chmod 0640 "${NTCD_CONF_DIR}/docker-net.env"
chown root:"$NTCD_SERVICE_USER" "${NTCD_CONF_DIR}/docker-net.env"

# ntBrowser binds x11vnc on the host-side Docker bridge gateway so guacd can reach
# each kiosk Firefox display over the container network.
cat > "${NTCD_CONF_DIR}/ntcd.env" <<EOF
NTBROWSER_VNC_HOST=${docker_gateway}
EOF
chmod 0640 "${NTCD_CONF_DIR}/ntcd.env"
chown root:"$NTCD_SERVICE_USER" "${NTCD_CONF_DIR}/ntcd.env"

ok "guacd is listening on 127.0.0.1:4822 (network ${network_name}, gateway ${docker_gateway}, subnet ${docker_subnet})"

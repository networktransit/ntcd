#!/usr/bin/env bash
# Verify the installed NTCD services and key files.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "${SCRIPT_DIR}/common.sh"

require_root
failures=0
check_ok() { ok "$1"; }
check_fail() { err "$1"; failures=$((failures + 1)); }

step "Verifying NTCD installation"

if systemctl is-active --quiet meshcentral; then check_ok "meshcentral.service is active"; else check_fail "meshcentral.service is not active"; fi

if command -v docker >/dev/null 2>&1 && docker inspect -f '{{.State.Running}}' ntcd-guacd 2>/dev/null | grep -q true; then
    check_ok "guacd container ntcd-guacd is running"
else
    check_fail "guacd container ntcd-guacd is not running"
fi

if wait_for_port 127.0.0.1 4822 5; then check_ok "guacd is listening on 127.0.0.1:4822"; else check_fail "guacd is not listening on 127.0.0.1:4822"; fi
if wait_for_port 127.0.0.1 443 5; then check_ok "HTTPS port 443 is listening"; else check_fail "HTTPS port 443 is not listening"; fi
if wait_for_port 127.0.0.1 80 5; then check_ok "HTTP redirect port 80 is listening"; else check_fail "HTTP redirect port 80 is not listening"; fi

if wait_for_http "https://127.0.0.1/" 10; then
    check_ok "MeshCentral web interface responds over HTTPS"
else
    check_fail "MeshCentral web interface did not return HTTP 2xx/3xx on https://127.0.0.1/"
fi

MESHDIR="${NTCD_INSTALL_DIR}/node_modules/meshcentral"
for rel in webserver.js meshuser.js guacdrelay.js apprelays.js meshrelay.js common.js db.js meshagent.js ntsettings.js ntbrowser.js ntvault.js public/scripts/custom.js public/styles/custom.css public/guacamole.htm views/default3.handlebars; do
    if [[ -f "${MESHDIR}/${rel}" ]]; then
        check_ok "Application file present: ${rel}"
    else
        check_fail "Missing application file: ${rel}"
    fi
done

if [[ -f "${NTCD_DATA_DIR}/config.json" ]] && python3 -m json.tool "${NTCD_DATA_DIR}/config.json" >/dev/null 2>&1; then
    check_ok "config.json is valid JSON"
else
    check_fail "config.json is missing or invalid"
fi

if [[ -x /usr/local/sbin/ntcd-settings-helper && -f /etc/sudoers.d/ntcd-settings ]]; then
    check_ok "NTCD Settings helper and sudoers rule are installed"
else
    check_fail "NTCD Settings helper or sudoers rule is missing"
fi

if sudo -u "$NTCD_SERVICE_USER" -n /usr/local/sbin/ntcd-settings-helper network-status >/dev/null 2>&1; then
    check_ok "NTCD Settings helper responds for ${NTCD_SERVICE_USER}"
else
    warn "NTCD Settings helper network-status check failed (the Settings page may report a network-manager issue)."
fi

if [[ -f /etc/systemd/system/meshcentral.service ]] && systemctl is-enabled --quiet meshcentral 2>/dev/null; then
    check_ok "meshcentral.service is enabled at boot"
else
    check_fail "meshcentral.service is not enabled at boot"
fi

if (( failures > 0 )); then
    err "${failures} verification check(s) failed."
    exit 1
fi
ok "All NTCD verification checks passed."

#!/usr/bin/env bash
# Render the MeshCentral config.json from the bundled template.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=common.sh
source "${SCRIPT_DIR}/common.sh"

require_root
HOSTNAME_VALUE="${1:-}"
RETENTION_DAYS="${2:-90}"
RECORDING_QUOTA_MB="${3:-}"
[[ -n "$HOSTNAME_VALUE" ]] || die "hostname is required"
validate_hostname "$HOSTNAME_VALUE" || die "Invalid hostname: ${HOSTNAME_VALUE}"
[[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] && (( RETENTION_DAYS >= 1 && RETENTION_DAYS <= 3650 )) || die "Invalid retention days"
[[ "$RECORDING_QUOTA_MB" =~ ^[0-9]+$ ]] && (( RECORDING_QUOTA_MB >= 1 )) || die "Invalid recording quota"

session_key="$(random_hex 32)"
out="${NTCD_DATA_DIR}/config.json"
python3 - "$NTCD_REPO_DIR/templates/config.json.tmpl" "$out" "$HOSTNAME_VALUE" "$session_key" "$RETENTION_DAYS" "$RECORDING_QUOTA_MB" <<'PY'
import json, sys
src, dst, host, key, days, quota = sys.argv[1:7]
text = open(src, encoding='utf-8').read()
text = text.replace('__HOSTNAME__', host)
text = text.replace('__SESSION_KEY__', key)
text = text.replace('__RETENTION_DAYS__', str(int(days)))
text = text.replace('__RECORDING_QUOTA_MB__', str(int(quota)))
obj = json.loads(text)
with open(dst, 'w', encoding='utf-8') as f:
    json.dump(obj, f, indent=2)
    f.write('\n')
PY
chown "$NTCD_SERVICE_USER:$NTCD_SERVICE_USER" "$out"
chmod 0600 "$out"
ok "Wrote ${out} (hostname=${HOSTNAME_VALUE}, retention=${RETENTION_DAYS}d, recording quota=${RECORDING_QUOTA_MB} MB)"

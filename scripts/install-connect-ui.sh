#!/usr/bin/env bash
# Install the work-in-progress Connect UI on a compatible NTCD staging system.
set -euo pipefail

repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
mesh_dir="${NTCD_MESH_DIR:-/opt/meshcentral/node_modules/meshcentral}"
mode=install
baseline_commit=38b9e7d4fffff4ea823013b28f5fb07dddba1206
usage() { printf 'Usage: %s [--check] [--mesh-dir PATH] [--base COMMIT]\n' "$0"; }
while (($#)); do
    case "$1" in
        --check) mode=check; shift ;;
        --mesh-dir) [[ $# -ge 2 ]] || { usage >&2; exit 2; }; mesh_dir=$2; shift 2 ;;
        --base) [[ $# -ge 2 ]] || { usage >&2; exit 2; }; baseline_commit=$2; shift 2 ;;
        -h|--help) usage; exit 0 ;;
        *) usage >&2; exit 2 ;;
    esac
done
fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
command -v sha256sum >/dev/null || fail 'sha256sum is required.'
command -v node >/dev/null || fail 'node is required for the JavaScript syntax check.'
command -v git >/dev/null || fail 'git is required to reconcile existing UI files.'
js_rel=public/scripts/custom.js
css_rel=public/styles/custom.css
logo_rel=public/images/connect-logo.svg
for rel in "$js_rel" "$css_rel" "$logo_rel"; do
    [[ -f "$repo_dir/modules/meshcentral/$rel" ]] || fail "Missing source file: $rel"
done
for rel in "$js_rel" "$css_rel"; do
    [[ -f "$mesh_dir/$rel" && ! -L "$mesh_dir/$rel" ]] || fail "Missing or symlinked target file: $mesh_dir/$rel"
done
[[ ! -L "$mesh_dir/$logo_rel" ]] || fail 'The destination logo is a symlink; inspect it before installing.'
# Reconcile changes against the exact, verified repository baseline. Never
# overwrite local edits when both sides touch the same lines.
tmp_dir=$(mktemp -d)
cleanup() { rm -rf "$tmp_dir"; }
trap cleanup EXIT
[[ "$baseline_commit" =~ ^[0-9a-f]{40}$ ]] || fail 'The baseline must be a full commit hash.'
git -C "$repo_dir" merge-base --is-ancestor "$baseline_commit" HEAD || fail 'The baseline must be an ancestor of this checkout.'
prepare_file() {
    local rel=$1 expected=$2 name=$3 actual
    git -C "$repo_dir" show "$baseline_commit:modules/meshcentral/$rel" > "$tmp_dir/$name.base" || fail "Cannot read the baseline for $rel."
    actual=$(sha256sum "$tmp_dir/$name.base")
    if [[ "$baseline_commit" == 38b9e7d4fffff4ea823013b28f5fb07dddba1206 ]]; then
        [[ ${actual%% *} == "$expected" ]] || fail "Unexpected baseline for $rel."
    fi
    cp "$mesh_dir/$rel" "$tmp_dir/$name.installed"
    if ! git merge-file -p "$tmp_dir/$name.installed" "$tmp_dir/$name.base" "$repo_dir/modules/meshcentral/$rel" > "$tmp_dir/$name.merged"; then
        fail "Local changes conflict with the redesign in $rel. No files changed."
    fi
}
prepare_file "$js_rel" b6514b981a276f49a13a8b891111e6cd39b97fd1d5969136a53c4b76785fbdb9 js
prepare_file "$css_rel" f7aee571f36da1c3506c0083ecf9919556c6e5a43f9ecc8448efbb060f9ad3c6 css
node --check < "$tmp_dir/js.merged" || fail 'Merged JavaScript syntax validation failed.'
printf 'Compatibility and syntax checks passed for %s.\n' "$mesh_dir"
if [[ "$mode" == check ]]; then exit 0; fi
cmp -s "$tmp_dir/js.installed" "$mesh_dir/$js_rel" || fail 'Installed JavaScript changed during the check; retry.'
cmp -s "$tmp_dir/css.installed" "$mesh_dir/$css_rel" || fail 'Installed stylesheet changed during the check; retry.'
[[ $EUID -eq 0 ]] || fail 'Run the installer as root, for example with sudo.'
backup_root=/var/backups/ntcd
mkdir -p -m 0700 "$backup_root"
backup_dir=$(mktemp -d "$backup_root/connect-ui-XXXXXXXX")
chmod 0700 "$backup_dir"
mkdir -p "$backup_dir/public/scripts" "$backup_dir/public/styles" "$backup_dir/public/images"
cp -p "$mesh_dir/$js_rel" "$backup_dir/$js_rel"
cp -p "$mesh_dir/$css_rel" "$backup_dir/$css_rel"
logo_existed=0
if [[ -e "$mesh_dir/$logo_rel" ]]; then
    [[ -f "$mesh_dir/$logo_rel" ]] || fail 'The destination logo is not a regular file.'
    cp -p "$mesh_dir/$logo_rel" "$backup_dir/$logo_rel"
    logo_existed=1
else
    touch "$backup_dir/logo-was-absent"
fi
rollback() {
    local exit_code=$?
    trap - ERR INT TERM
    printf 'Installation interrupted; restoring backed-up files from %s.\n' "$backup_dir" >&2
    cp -p "$backup_dir/$js_rel" "$mesh_dir/$js_rel" || true
    cp -p "$backup_dir/$css_rel" "$mesh_dir/$css_rel" || true
    if [[ $logo_existed -eq 1 ]]; then cp -p "$backup_dir/$logo_rel" "$mesh_dir/$logo_rel" || true; else rm -f "$mesh_dir/$logo_rel"; fi
    exit "$exit_code"
}
trap rollback ERR INT TERM
# Preserve the owner and group of the existing application assets.
js_owner=$(stat -c '%u:%g' "$mesh_dir/$js_rel")
css_owner=$(stat -c '%u:%g' "$mesh_dir/$css_rel")
mkdir -p "$mesh_dir/public/images"
install -m 0644 "$tmp_dir/js.merged" "$mesh_dir/$js_rel"
chown "$js_owner" "$mesh_dir/$js_rel"
install -m 0644 "$tmp_dir/css.merged" "$mesh_dir/$css_rel"
chown "$css_owner" "$mesh_dir/$css_rel"
install -m 0644 "$repo_dir/modules/meshcentral/$logo_rel" "$mesh_dir/$logo_rel"
chown "$js_owner" "$mesh_dir/$logo_rel"
trap - ERR INT TERM
printf 'Installed the work-in-progress Connect UI. Backup: %s\n' "$backup_dir"
printf 'No service restart was performed. Reload the browser and verify the staging console.\n'
printf 'To restore, copy the backed-up custom.js and custom.css to their original locations; restore or remove the logo as appropriate.\n'

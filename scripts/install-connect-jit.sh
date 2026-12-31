#!/usr/bin/env bash
# Merge the tested NTCD agent-JIT server changes into a staging installation.
set -euo pipefail
repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
mesh_dir="${NTCD_MESH_DIR:-/opt/meshcentral/node_modules/meshcentral}"
mode=install
base=''
while (($#)); do
    case "$1" in
        --check) mode=check; shift ;;
        --mesh-dir) [[ $# -ge 2 ]] || exit 2; mesh_dir=$2; shift 2 ;;
        --base) [[ $# -ge 2 ]] || exit 2; base=$2; shift 2 ;;
        *) printf 'Usage: %s --base FULL_COMMIT [--check] [--mesh-dir PATH]\n' "$0" >&2; exit 2 ;;
    esac
done
[[ "$base" =~ ^[0-9a-f]{40}$ ]] || { printf 'A full baseline commit is required.\n' >&2; exit 1; }
git -C "$repo_dir" merge-base --is-ancestor "$base" HEAD || { printf 'Baseline is not an ancestor.\n' >&2; exit 1; }
command -v node >/dev/null && command -v git >/dev/null || exit 1
files=(meshuser.js meshrelay.js webserver.js meshdesktopmultiplex.js)
tmp_dir=$(mktemp -d)
trap 'rm -rf "$tmp_dir"' EXIT
for file in "${files[@]}"; do
    [[ -f "$mesh_dir/$file" && ! -L "$mesh_dir/$file" ]] || { printf 'Missing or symlinked server file: %s\n' "$file" >&2; exit 1; }
    if [[ "$file" == meshdesktopmultiplex.js ]]; then
        cp "$repo_dir/scripts/baselines/meshdesktopmultiplex-1.2.1.js" "$tmp_dir/$file.base"
        [[ "$(sha256sum "$tmp_dir/$file.base" | cut -d' ' -f1)" == d5ffcf66396c10299b4c35949027c8e7c1627d8ed4b1c4c51cd2415d8ee2ef14 ]] || { printf 'Invalid multiplex baseline.\n' >&2; exit 1; }
    else
        git -C "$repo_dir" show "$base:modules/meshcentral/$file" > "$tmp_dir/$file.base"
    fi
    cp "$mesh_dir/$file" "$tmp_dir/$file.installed"
    if ! git merge-file -p "$tmp_dir/$file.installed" "$tmp_dir/$file.base" "$repo_dir/modules/meshcentral/$file" > "$tmp_dir/$file.merged"; then
        printf 'Conflicting local changes in %s. No files changed.\n' "$file" >&2; exit 1
    fi
    node --check < "$tmp_dir/$file.merged"
done
printf 'Server merge and syntax checks passed.\n'
[[ "$mode" != check ]] || exit 0
[[ $EUID -eq 0 ]] || { printf 'Run with sudo.\n' >&2; exit 1; }
for file in "${files[@]}"; do cmp -s "$tmp_dir/$file.installed" "$mesh_dir/$file" || { printf '%s changed during the check.\n' "$file" >&2; exit 1; }; done
mkdir -p -m 0700 /var/backups/ntcd
backup_dir=$(mktemp -d /var/backups/ntcd/connect-jit-XXXXXXXX)
chmod 0700 "$backup_dir"
for file in "${files[@]}"; do cp -p "$mesh_dir/$file" "$backup_dir/$file"; done
rollback() {
    local status=$?
    trap - ERR INT TERM
    for file in "${files[@]}"; do cp -p "$backup_dir/$file" "$mesh_dir/$file" || true; done
    printf 'Install failed; restored backup from %s.\n' "$backup_dir" >&2
    exit "$status"
}
trap rollback ERR INT TERM
for file in "${files[@]}"; do
    owner=$(stat -c '%u:%g' "$mesh_dir/$file")
    install -m 0644 "$tmp_dir/$file.merged" "$mesh_dir/$file"
    chown "$owner" "$mesh_dir/$file"
done
trap - ERR INT TERM
printf 'Installed server changes. Backup: %s\n' "$backup_dir"
printf 'A service restart is required before testing.\n'

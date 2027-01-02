#!/usr/bin/env bash
# Install the work-in-progress Connect UI on a compatible NTCD staging system.
set -Eeuo pipefail

repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
mesh_dir="${NTCD_MESH_DIR:-/opt/meshcentral/node_modules/meshcentral}"
mode=install
replace_images=0
baseline_commit=38b9e7d4fffff4ea823013b28f5fb07dddba1206
usage() { printf 'Usage: %s [--check] [--mesh-dir PATH] [--base COMMIT] [--replace-images]\n' "$0"; }
while (($#)); do
    case "$1" in
        --check) mode=check; shift ;;
        --replace-images) replace_images=1; shift ;;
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
wordmark_rel=public/images/connect-wordmark-logo.svg
resized_wordmark_rel=public/images/connect-wordmark-logo-resized.svg
for rel in "$js_rel" "$css_rel" "$logo_rel" "$wordmark_rel" "$resized_wordmark_rel"; do
    [[ -f "$repo_dir/modules/meshcentral/$rel" ]] || fail "Missing source file: $rel"
done
for rel in "$js_rel" "$css_rel"; do
    [[ -f "$mesh_dir/$rel" && ! -L "$mesh_dir/$rel" ]] || fail "Missing or symlinked target file: $mesh_dir/$rel"
    parent=${rel%/*}
    [[ -d "$mesh_dir/$parent" && ! -L "$mesh_dir/$parent" ]] || fail "Missing or symlinked target directory: $mesh_dir/$parent"
done
check_images() {
    [[ -d "$mesh_dir/public" && ! -L "$mesh_dir/public" ]] || fail 'The public directory is missing or symlinked.'
    [[ ! -L "$mesh_dir/public/images" ]] || fail 'The images directory is a symlink; inspect it before installing.'
    [[ ! -e "$mesh_dir/public/images" || -d "$mesh_dir/public/images" ]] || fail 'The images destination is not a directory.'
    local rel
    for rel in "$logo_rel" "$wordmark_rel" "$resized_wordmark_rel"; do
        [[ ! -L "$mesh_dir/$rel" ]] || fail "The destination is a symlink: $mesh_dir/$rel"
        [[ ! -e "$mesh_dir/$rel" || -f "$mesh_dir/$rel" ]] || fail "The destination is not a regular file: $mesh_dir/$rel"
    done
}
check_images
fingerprint() {
    node -e 'const s = require("fs").lstatSync(process.argv[1], {bigint:true}); console.log([s.dev,s.ino,s.mode,s.uid,s.gid,s.size,s.mtimeNs,s.ctimeNs].join(":"));' "$1"
}
file_identity() {
    node -e 'const s = require("fs").lstatSync(process.argv[1], {bigint:true}); console.log([s.dev,s.ino].join(":"));' "$1"
}
file_metadata() {
    node -e 'const s = require("fs").lstatSync(process.argv[1], {bigint:true}); console.log([s.mode,s.uid,s.gid].join(":"));' "$1"
}
# Reconcile changes against the exact, verified repository baseline. Never
# overwrite local edits when both sides touch the same lines.
tmp_dir=$(mktemp -d)
stage_path=
stage_id=
stage_rel=
cleanup_stage() {
    if [[ -n "$stage_path" && -n "$stage_id" &&
          -n "$stage_rel" ]] && safe_path "$stage_rel" &&
       [[
          -f "$stage_path" && ! -L "$stage_path" ]] &&
       [[ $(file_identity "$stage_path" 2>/dev/null) == "$stage_id" ]]; then
        rm -f "$stage_path" || printf 'Could not remove staging file: %s\n' "$stage_path" >&2
    fi
    stage_path= stage_id= stage_rel=
}
cleanup() {
    cleanup_stage
    rm -rf "$tmp_dir"
}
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
    fingerprint "$mesh_dir/$rel" > "$tmp_dir/$name.original-id"
    file_metadata "$mesh_dir/$rel" > "$tmp_dir/$name.original-meta"
    if ! git merge-file -p "$tmp_dir/$name.installed" "$tmp_dir/$name.base" "$repo_dir/modules/meshcentral/$rel" > "$tmp_dir/$name.merged"; then
        fail "Local changes conflict with the redesign in $rel. No files changed."
    fi
}
prepare_file "$js_rel" b6514b981a276f49a13a8b891111e6cd39b97fd1d5969136a53c4b76785fbdb9 js
prepare_file "$css_rel" f7aee571f36da1c3506c0083ecf9919556c6e5a43f9ecc8448efbb060f9ad3c6 css
prepare_image() {
    local rel=$1 name=$2 source="$repo_dir/modules/meshcentral/$1"
    local base="$tmp_dir/$2.base" installed="$tmp_dir/$2.installed"
    local base_exists=0
    cp "$source" "$tmp_dir/$name.incoming"
    source="$tmp_dir/$name.incoming"
    if git -C "$repo_dir" cat-file -e "$baseline_commit:modules/meshcentral/$rel" 2>/dev/null; then
        git -C "$repo_dir" show "$baseline_commit:modules/meshcentral/$rel" > "$base" || fail "Cannot read the baseline for $rel."
        base_exists=1
    fi
    if [[ ! -e "$mesh_dir/$rel" ]]; then
        touch "$tmp_dir/$name.absent"
    else
        cp -p "$mesh_dir/$rel" "$installed"
        fingerprint "$mesh_dir/$rel" > "$tmp_dir/$name.original-id"
        file_metadata "$mesh_dir/$rel" > "$tmp_dir/$name.original-meta"
        if cmp -s "$installed" "$source"; then
            touch "$tmp_dir/$name.keep"
        elif [[ $base_exists -eq 1 ]] && cmp -s "$source" "$base"; then
            # Only the installed image changed: preserve the local customization.
            touch "$tmp_dir/$name.keep"
            printf 'Preserving locally customized image: %s\n' "$rel"
        elif [[ $base_exists -eq 0 ]] || ! cmp -s "$installed" "$base"; then
            [[ $replace_images -eq 1 ]] || fail "Image conflict in $rel. Review it and use --replace-images to replace it."
            printf 'Replacing conflicting image by explicit request: %s\n' "$rel"
        fi
    fi
}
prepare_image "$logo_rel" logo
prepare_image "$wordmark_rel" wordmark
prepare_image "$resized_wordmark_rel" resized_wordmark
node --check < "$tmp_dir/js.merged" || fail 'Merged JavaScript syntax validation failed.'
printf 'Compatibility and syntax checks passed for %s.\n' "$mesh_dir"
if [[ "$mode" == check ]]; then exit 0; fi
cmp -s "$tmp_dir/js.installed" "$mesh_dir/$js_rel" || fail 'Installed JavaScript changed during the check; retry.'
cmp -s "$tmp_dir/css.installed" "$mesh_dir/$css_rel" || fail 'Installed stylesheet changed during the check; retry.'
check_images
for name in logo wordmark resized_wordmark; do
    case "$name" in
        logo) rel=$logo_rel ;; wordmark) rel=$wordmark_rel ;;
        resized_wordmark) rel=$resized_wordmark_rel ;;
    esac
    if [[ -e "$tmp_dir/$name.absent" ]]; then
        [[ ! -e "$mesh_dir/$rel" ]] || fail "Installed image changed during the check: $rel; retry."
    else
        cmp -s "$tmp_dir/$name.installed" "$mesh_dir/$rel" || fail "Installed image changed during the check: $rel; retry."
    fi
done
[[ $EUID -eq 0 ]] || fail 'Run the installer as root, for example with sudo.'
backup_root=/var/backups/ntcd
mkdir -p -m 0700 "$backup_root"
backup_dir=$(mktemp -d "$backup_root/connect-ui-XXXXXXXX")
chmod 0700 "$backup_dir"
mkdir -p "$backup_dir/public/scripts" "$backup_dir/public/styles" "$backup_dir/public/images"
cp -p "$mesh_dir/$js_rel" "$backup_dir/$js_rel"
cp -p "$mesh_dir/$css_rel" "$backup_dir/$css_rel"
for rel in "$logo_rel" "$wordmark_rel" "$resized_wordmark_rel"; do
    if [[ -e "$mesh_dir/$rel" ]]; then
        cp -p "$mesh_dir/$rel" "$backup_dir/$rel"
    else
        case "$rel" in
            "$logo_rel") touch "$backup_dir/logo-was-absent" ;;
            "$wordmark_rel") touch "$backup_dir/wordmark-was-absent" ;;
            "$resized_wordmark_rel") touch "$backup_dir/resized-wordmark-was-absent" ;;
        esac
    fi
done
rollback() {
    local exit_code=$1 rel name
    trap - ERR INT TERM
    printf 'Installation interrupted; attempting conditional restore from %s.\n' "$backup_dir" >&2
    cleanup_stage
    for name in js css logo wordmark resized_wordmark; do
        [[ -e "$tmp_dir/$name.written" ]] || continue
        case "$name" in
            js) rel=$js_rel ;; css) rel=$css_rel ;;
            logo) rel=$logo_rel ;; wordmark) rel=$wordmark_rel ;;
            resized_wordmark) rel=$resized_wordmark_rel ;;
        esac
        if written_matches "$rel" "$name"; then
            if [[ -e "$tmp_dir/$name.absent" ]]; then
                if written_matches "$rel" "$name"; then
                    rm -f "$mesh_dir/$rel" || printf 'Could not remove %s\n' "$rel" >&2
                fi
            else
                if stage_restore "$rel" "$name"; then
                    :
                else
                    printf 'Could not safely restore %s; backup retained.\n' "$rel" >&2
                fi
                cleanup_stage
            fi
        else
            printf 'Skipped rollback of changed or unsafe destination: %s\n' "$rel" >&2
        fi
    done
    exit "$exit_code"
}
safe_path() {
    local rel=$1 parent
    parent=${rel%/*}
    [[ -d "$mesh_dir/public" && ! -L "$mesh_dir/public" &&
       -d "$mesh_dir/$parent" && ! -L "$mesh_dir/$parent" ]]
}
written_matches() {
    local rel=$1 name=$2
    safe_path "$rel" && [[ -f "$mesh_dir/$rel" && ! -L "$mesh_dir/$rel" ]] &&
        [[ $(file_identity "$mesh_dir/$rel" 2>/dev/null) == "$(cat "$tmp_dir/$name.written-identity" 2>/dev/null)" ]] &&
        [[ $(file_metadata "$mesh_dir/$rel" 2>/dev/null) == "$(cat "$tmp_dir/$name.written-meta" 2>/dev/null)" ]] &&
        cmp -s "$tmp_dir/$name.output" "$mesh_dir/$rel"
}
stage_restore() {
    local rel=$1 name=$2
    safe_path "$rel" || return 1
    stage_rel=$rel
    stage_path=$(mktemp "$mesh_dir/${rel%/*}/.${rel##*/}.restore.XXXXXXXX") || return 1
    stage_id=$(file_identity "$stage_path") || return 1
    [[ -f "$backup_dir/$rel" && ! -L "$backup_dir/$rel" ]] || return 1
    cmp -s "$tmp_dir/$name.installed" "$backup_dir/$rel" || return 1
    [[ $(file_metadata "$backup_dir/$rel") == "$(cat "$tmp_dir/$name.original-meta")" ]] || return 1
    cp -p "$backup_dir/$rel" "$stage_path" || return 1
    [[ -f "$stage_path" && ! -L "$stage_path" ]] || return 1
    [[ $(file_identity "$stage_path") == "$stage_id" ]] || return 1
    cmp -s "$stage_path" "$backup_dir/$rel" || return 1
    [[ $(file_metadata "$stage_path") == "$(cat "$tmp_dir/$name.original-meta")" ]] || return 1
    written_matches "$rel" "$name" || return 1
    mv -f "$stage_path" "$mesh_dir/$rel" || return 1
    stage_path= stage_id= stage_rel=
}
verify_original() {
    local rel=$1 name=$2
    safe_path "$rel" && [[ ! -L "$mesh_dir/$rel" ]] || return 1
    if [[ -e "$tmp_dir/$name.absent" ]]; then
        [[ ! -e "$mesh_dir/$rel" ]]
    else
        [[ -f "$mesh_dir/$rel" ]] &&
            [[ $(fingerprint "$mesh_dir/$rel" 2>/dev/null) == "$(cat "$tmp_dir/$name.original-id")" ]] &&
            cmp -s "$tmp_dir/$name.installed" "$mesh_dir/$rel" &&
            cmp -s "$tmp_dir/$name.installed" "$backup_dir/$rel" &&
            [[ $(file_metadata "$backup_dir/$rel" 2>/dev/null) == "$(cat "$tmp_dir/$name.original-meta")" ]]
    fi
}
write_asset() {
    local rel=$1 name=$2 source=$3 owner=$4
    cp "$source" "$tmp_dir/$name.output"
    # The random temporary name lives on the destination filesystem.
    safe_path "$rel" || { printf 'Unsafe asset directory: %s\n' "$rel" >&2; rollback 1; }
    stage_rel=$rel
    stage_path=$(mktemp "$mesh_dir/${rel%/*}/.${rel##*/}.XXXXXXXX")
    stage_id=$(file_identity "$stage_path")
    cat "$tmp_dir/$name.output" > "$stage_path"
    chmod 0644 "$stage_path"
    chown "$owner" "$stage_path"
    if [[ -L "$stage_path" || ! -f "$stage_path" ]] ||
       [[ $(file_identity "$stage_path" 2>/dev/null) != "$stage_id" ]] ||
       ! cmp -s "$tmp_dir/$name.output" "$stage_path" ||
       ! verify_original "$rel" "$name"; then
        printf 'Destination or backup changed before installation, or staged file changed: %s\n' "$rel" >&2
        rollback 1
    fi
    # Record the staged inode before rename so a signal immediately after it is
    # still recoverable. Before rename it cannot match the destination inode.
    printf '%s\n' "$stage_id" > "$tmp_dir/$name.written-identity"
    file_metadata "$stage_path" > "$tmp_dir/$name.written-meta"
    touch "$tmp_dir/$name.written"
    mv -f "$stage_path" "$mesh_dir/$rel"
    stage_path= stage_id= stage_rel=
}
trap 'rollback $?' ERR
trap 'rollback 130' INT
trap 'rollback 143' TERM
# Preserve the owner and group of the existing application assets.
js_owner=$(stat -c '%u:%g' "$mesh_dir/$js_rel")
css_owner=$(stat -c '%u:%g' "$mesh_dir/$css_rel")
check_images
mkdir -p "$mesh_dir/public/images"
write_asset "$js_rel" js "$tmp_dir/js.merged" "$js_owner"
write_asset "$css_rel" css "$tmp_dir/css.merged" "$css_owner"
if [[ ! -e "$tmp_dir/logo.keep" ]]; then
    write_asset "$logo_rel" logo "$tmp_dir/logo.incoming" "$js_owner"
fi
if [[ ! -e "$tmp_dir/wordmark.keep" ]]; then
    write_asset "$wordmark_rel" wordmark "$tmp_dir/wordmark.incoming" "$js_owner"
fi
if [[ ! -e "$tmp_dir/resized_wordmark.keep" ]]; then
    write_asset "$resized_wordmark_rel" resized_wordmark "$tmp_dir/resized_wordmark.incoming" "$js_owner"
fi
trap - ERR INT TERM
printf 'Installed the work-in-progress Connect UI. Backup: %s\n' "$backup_dir"
printf 'No service restart was performed. Reload the browser and verify the staging console.\n'
printf 'To restore, copy the backed-up custom.js and custom.css to their original locations; restore or remove each logo as appropriate.\n'

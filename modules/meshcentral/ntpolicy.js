// NT Session Policy - Wallix-style session policy engine for NT Control Center.
//
// Stores policies in <datapath>/nt-policies.json:
// {
//   "global":  { ...policy fields... },                 // default for all sessions
//   "devices": { "<nodeid>": { ...policy fields... } }, // per-device override (absolute values)
//   "groups":  { "<ugrpid>": { "priority": 100, "policy": { ...policy fields... } } }
// }
//
// Policy fields:
//   idleEnabled      - true/false: force-disconnect when no input activity
//   idleMinutes      - idle timeout in minutes (applies when idleEnabled)
//   warnSeconds      - show a countdown warning this many seconds before disconnect
//   blockedCombos    - key combinations blocked during the session, e.g.
//                      "ctrl+shift+esc" (Task Manager), "win", "win+r", "alt+tab", "alt+f4"
//   clipboard        - allow copy/paste between the local and remote machine
//   processBlacklist - restrict apps: process names that may not run during the
//                      session (e.g. "taskmgr", "cmd", "powershell"). Enforced by
//                      an in-session watchdog: agent devices via the MeshAgent,
//                      agentless Linux via a temporary SSH watchdog.
//
// This module is dependency-free and shared by the relays (guacdrelay.js,
// apprelays.js) and the meshuser command handlers (ntGetPolicy / ntSetPolicy).

'use strict';

const fs = require('fs');
const path = require('path');

// Guacamole key modifier keysyms (X11 keysym numbers).
const KEYMODS = { 65507: 'ctrl', 65508: 'ctrl', 65505: 'shift', 65506: 'shift', 65513: 'alt', 65514: 'alt', 65511: 'win', 65512: 'win', 65515: 'win', 65516: 'win' };
const NAMED_KEYS = { esc: 65307, tab: 65289, enter: 65293, del: 65535, space: 32, end: 65367, backspace: 65288 };

const DEFAULTS = {
    idleEnabled: true,
    idleMinutes: 15,
    warnSeconds: 5,
    blockedCombos: ['ctrl+shift+esc', 'ctrl+esc', 'win'],
    clipboard: false,
    processBlacklist: []
};

const COMBO_DESCRIPTIONS = {
    'ctrl+shift+esc': 'Task Manager (Ctrl+Shift+Esc)',
    'ctrl+esc': 'Start menu / Task Manager (Ctrl+Esc)',
    'win': 'Windows key',
    'win+r': 'Run dialog (Win+R)',
    'win+e': 'File Explorer (Win+E)',
    'alt+tab': 'Task switcher (Alt+Tab)',
    'alt+f4': 'Close window (Alt+F4)',
    'ctrl+alt+end': 'Security screen (Ctrl+Alt+End)',
    'ctrl+alt+del': 'Security screen (Ctrl+Alt+Del)'
};

function fileOf(datapath) { return path.join(datapath, 'nt-policies.json'); }

function sanitize(policy, base) {
    const out = Object.assign({}, DEFAULTS, base || {});
    if ((policy == null) || (typeof policy !== 'object')) return out;
    if (typeof policy.idleEnabled === 'boolean') out.idleEnabled = policy.idleEnabled;
    if ((typeof policy.idleMinutes === 'number') && (policy.idleMinutes >= 0) && (policy.idleMinutes <= 1440)) out.idleMinutes = Math.floor(policy.idleMinutes);
    if ((typeof policy.warnSeconds === 'number') && (policy.warnSeconds >= 0) && (policy.warnSeconds <= 3600)) out.warnSeconds = Math.floor(policy.warnSeconds);
    if (Array.isArray(policy.blockedCombos)) out.blockedCombos = policy.blockedCombos.filter(function (c) { return (typeof c === 'string') && (c.length > 0) && (c.length <= 64); }).slice(0, 32);
    if (typeof policy.clipboard === 'boolean') out.clipboard = policy.clipboard;
    if (Array.isArray(policy.processBlacklist)) out.processBlacklist = policy.processBlacklist.filter(function (c) { return (typeof c === 'string') && (c.length > 0) && (c.length <= 128); }).slice(0, 64);
    return out;
}

function sanitizePriority(value, fallback) {
    const fallbackValue = (fallback == null) ? 100 : fallback;
    const n = Number(value);
    if (!isFinite(n)) return fallbackValue;
    const rounded = Math.floor(n);
    if (rounded < 0) return 0;
    if (rounded > 10000) return 10000;
    return rounded;
}

function load(datapath) {
    try {
        const j = JSON.parse(fs.readFileSync(fileOf(datapath), 'utf8'));
        const groups = {};
        if ((typeof j.groups === 'object') && (j.groups != null)) {
            for (const gid in j.groups) {
                const entry = j.groups[gid];
                if ((entry == null) || (typeof entry !== 'object')) continue;
                const pol = (entry.policy != null) ? entry.policy : entry;
                groups[gid] = {
                    priority: sanitizePriority(entry.priority, 100),
                    policy: sanitize(pol, null)
                };
            }
        }
        return {
            global: sanitize(j.global, null),
            devices: ((typeof j.devices === 'object') && (j.devices != null)) ? j.devices : {},
            groups: groups
        };
    } catch (ex) {
        return { global: sanitize(null, null), devices: {}, groups: {} };
    }
}

function save(datapath, data) {
    fs.writeFileSync(fileOf(datapath), JSON.stringify({
        global: data.global,
        devices: data.devices || {},
        groups: data.groups || {}
    }, null, 2));
}

// Effective policy for a device: per-device override > matching group policy
// (highest priority, then group name) > global default.
function resolve(datapath, nodeid, groupRefs) {
    const data = load(datapath);
    if ((typeof nodeid === 'string') && (data.devices[nodeid] != null)) {
        return sanitize(data.devices[nodeid], data.global);
    }
    if (Array.isArray(groupRefs) && (groupRefs.length > 0)) {
        const matches = [];
        for (const ref of groupRefs) {
            const gid = (typeof ref === 'string') ? ref : ((ref && typeof ref.id === 'string') ? ref.id : null);
            if ((gid == null) || (data.groups[gid] == null)) continue;
            matches.push({
                id: gid,
                name: (ref && typeof ref.name === 'string' && ref.name) ? ref.name : gid,
                entry: data.groups[gid]
            });
        }
        if (matches.length > 0) {
            matches.sort(function (a, b) {
                const pa = Number(a.entry.priority) || 0, pb = Number(b.entry.priority) || 0;
                if (pa !== pb) return pb - pa;
                const na = String(a.name || a.id).toLowerCase(), nb = String(b.name || b.id).toLowerCase();
                if (na !== nb) return na.localeCompare(nb);
                return String(a.id).localeCompare(String(b.id));
            });
            return sanitize(matches[0].entry.policy, data.global);
        }
    }
    return data.global;
}

// Resolve the Access Group IDs currently containing a device from MeshCentral's
// in-memory userGroups map. Handles both raw and escaped link keys.
function groupsForNode(userGroups, common, nodeid) {
    const out = [];
    if ((userGroups == null) || (typeof userGroups !== 'object') || (typeof nodeid !== 'string') || (nodeid === '')) return out;
    let escaped = nodeid;
    try {
        if (common && (typeof common.escapeFieldName === 'function')) escaped = common.escapeFieldName(nodeid);
    } catch (ex) { }
    for (const gid in userGroups) {
        const g = userGroups[gid];
        if ((g == null) || (g.links == null) || (typeof g.links !== 'object')) continue;
        if ((g.links[nodeid] != null) || ((escaped !== nodeid) && (g.links[escaped] != null))) {
            out.push({ id: gid, name: (typeof g.name === 'string' && g.name) ? g.name : gid });
        }
    }
    return out;
}

function resolveForNode(datapath, userGroups, common, nodeid) {
    return resolve(datapath, nodeid, groupsForNode(userGroups, common, nodeid));
}

function setGlobal(datapath, patch) {
    const data = load(datapath);
    data.global = sanitize(patch, data.global);
    save(datapath, data);
    return data.global;
}

// Per-device overrides store absolute values (not merged with global at write time).
function setDevice(datapath, nodeid, patch) {
    if ((typeof nodeid !== 'string') || (nodeid.length === 0) || (nodeid.length > 256)) throw new Error('Invalid nodeid');
    const data = load(datapath);
    const cleaned = sanitize(patch, {});
    data.devices[nodeid] = cleaned;
    save(datapath, data);
    return cleaned;
}

function clearDevice(datapath, nodeid) {
    if (typeof nodeid !== 'string') throw new Error('Invalid nodeid');
    const data = load(datapath);
    delete data.devices[nodeid];
    save(datapath, data);
}

// Group policies store absolute policy values plus a priority (higher wins
// when a device belongs to multiple groups with policies).
function setGroup(datapath, ugrpid, policy, priority) {
    if ((typeof ugrpid !== 'string') || (ugrpid.length < 6) || (ugrpid.length > 1024) || (ugrpid.indexOf('ugrp/') !== 0)) throw new Error('Invalid group id');
    if ((policy == null) || (typeof policy !== 'object')) throw new Error('Invalid policy');
    const data = load(datapath);
    const cleaned = sanitize(policy, {});
    const previous = data.groups[ugrpid];
    const pri = sanitizePriority(priority, (previous != null) ? previous.priority : 100);
    data.groups[ugrpid] = { priority: pri, policy: cleaned };
    save(datapath, data);
    return data.groups[ugrpid];
}

function clearGroup(datapath, ugrpid) {
    if (typeof ugrpid !== 'string') throw new Error('Invalid group id');
    const data = load(datapath);
    delete data.groups[ugrpid];
    save(datapath, data);
}

function pruneGroups(datapath, validGroupIds) {
    const ids = {};
    if (Array.isArray(validGroupIds)) {
        for (const id of validGroupIds) { if (typeof id === 'string') ids[id] = true; }
    }
    const data = load(datapath);
    let changed = false;
    for (const gid in data.groups) {
        if (ids[gid] !== true) { delete data.groups[gid]; changed = true; }
    }
    if (changed) save(datapath, data);
    return changed;
}

// Parse a combo string ("ctrl+shift+esc", "win", "win+r", "f4") into a matcher.
// Returns { trigger: keysym|null, mods: {ctrl,shift,alt,win}, label } or null.
function parseCombo(str) {
    const mods = { ctrl: false, shift: false, alt: false, win: false };
    let triggerTok = null;
    const toks = String(str || '').toLowerCase().replace(/\s+/g, '').split('+').filter(function (t) { return t.length > 0; });
    for (const t of toks) {
        if ((t === 'ctrl') || (t === 'control')) { mods.ctrl = true; }
        else if (t === 'shift') { mods.shift = true; }
        else if (t === 'alt') { mods.alt = true; }
        else if ((t === 'win') || (t === 'super') || (t === 'meta')) { mods.win = true; }
        else { triggerTok = t; }
    }
    if (toks.length === 0) return null;
    let trigger = null;
    if (triggerTok != null) {
        trigger = keysymOf(triggerTok);
        if (trigger == null) return null;
    } else if (!mods.win) {
        // Modifier-only combos are only meaningful for the Windows key (there is
        // no useful "just ctrl" keystroke to block).
        return null;
    }
    const label = COMBO_DESCRIPTIONS[String(str || '').toLowerCase().replace(/\s+/g, '')] || ('Blocked (' + String(str) + ')');
    return { trigger: trigger, mods: mods, label: label };
}

function keysymOf(tok) {
    if (NAMED_KEYS[tok] != null) return NAMED_KEYS[tok];
    const fmatch = /^f([1-9]|1[0-2])$/.exec(tok);
    if (fmatch != null) return 65469 + parseInt(fmatch[1], 10);
    if (tok.length === 1) {
        const code = tok.charCodeAt(0);
        if ((code >= 97) && (code <= 122)) return code; // a-z
        if ((code >= 48) && (code <= 57)) return code; // 0-9
    }
    if (/^\d+$/.test(tok)) {
        const n = parseInt(tok, 10);
        if ((n > 0) && (n < 65536)) return n;
    }
    return null;
}

// Convert a policy's blockedCombos strings into matcher objects for the relays.
function combosOf(policy) {
    const out = [];
    const combos = (policy != null && policy.blockedCombos != null) ? policy.blockedCombos : [];
    for (const c of combos) {
        const parsed = parseCombo(c);
        if (parsed != null) out.push(parsed);
    }
    return out;
}

// ---- Restrict-apps (process blacklist) watchdog builders ----
// The relays spawn a short-lived watchdog on the TARGET device for the lifetime
// of a remote session. Each watchdog periodically force-kills blacklisted
// processes. Every instance is namespaced by the session id so concurrent
// sessions to the same device do not interfere, and cleanup removes exactly
// one watchdog instance.

// Windows watchdog (MeshAgent command type 2 = PowerShell).
// Returns { script, startCmd, killCmd }. script is written to %ProgramData%\nt-pwatch\<safe-session>.ps1 by startCmd.
function windowsWatchdog(sessionId, names) {
    const safeSession = String(sessionId || 'session').replace(/[^A-Za-z0-9@$_-]/g, '_').substring(0, 40);
    const dir = '$env:ProgramData\\nt-pwatch';
    const scriptPath = dir + '\\' + safeSession + '.ps1';
    const pidPath = dir + '\\' + safeSession + '.pid';
    const list = names.map(function (n) { return "'" + String(n).replace(/'/g, "''") + "'"; }).join(',');
    const script = [
        "$ntmark = 'NT-PWATCH'",
        'Set-Content -Path ' + pidPath + ' -Value $PID',
        'for ($i = 0; $i -lt 21600; $i++) {',
        '  Get-Process | Where-Object { @(' + list + ') -contains $_.ProcessName -and $_.Id -ne $PID } | Stop-Process -Force -ErrorAction SilentlyContinue',
        '  Start-Sleep -Seconds 2',
        '}'
    ].join('\r\n');
    const startCmd =
        "New-Item -ItemType Directory -Force -Path " + dir + " | Out-Null; " +
        "Set-Content -Path " + scriptPath + " -Value @'\r\n" + script + "\r\n'@; " +
        "Start-Process powershell.exe -WindowStyle Hidden -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File'," + scriptPath + ")";
    const killCmd =
        "$p = Get-Content -Path " + pidPath + " -ErrorAction SilentlyContinue; " +
        "if ($p) { Stop-Process -Id $p -Force -ErrorAction SilentlyContinue; Remove-Item -Path " + pidPath + " -Force -ErrorAction SilentlyContinue }";
    return { script: script, scriptPath: scriptPath, startCmd: startCmd, killCmd: killCmd };
}

// Linux/macOS watchdog (SSH exec or MeshAgent command type 3).
function linuxWatchdog(sessionId, names) {
    const safeSession = String(sessionId || 'session').replace(/[^A-Za-z0-9@$_-]/g, '_').substring(0, 40);
    const pidPath = '/tmp/nt-pwatch-' + safeSession + '.pid';
    const list = names.map(function (n) { return "'" + String(n).replace(/'/g, "'\\''") + "'"; }).join(' ');
    const startCmd = "nohup bash -c 'echo $$ > " + pidPath + "; for i in $(seq 1 21600); do for p in " + list + "; do pkill -9 -x \"$p\" 2>/dev/null; done; sleep 2; done' >/dev/null 2>&1 &";
    const killCmd = "kill $(cat " + pidPath + " 2>/dev/null) 2>/dev/null; rm -f " + pidPath;
    return { startCmd: startCmd, killCmd: killCmd };
}

module.exports = {
    DEFAULTS: DEFAULTS,
    KEYMODS: KEYMODS,
    COMBO_DESCRIPTIONS: COMBO_DESCRIPTIONS,
    fileOf: fileOf,
    load: load,
    save: save,
    resolve: resolve,
    setGlobal: setGlobal,
    setDevice: setDevice,
    clearDevice: clearDevice,
    setGroup: setGroup,
    clearGroup: clearGroup,
    pruneGroups: pruneGroups,
    groupsForNode: groupsForNode,
    resolveForNode: resolveForNode,
    sanitizePriority: sanitizePriority,
    sanitize: sanitize,
    parseCombo: parseCombo,
    combosOf: combosOf,
    windowsWatchdog: windowsWatchdog,
    linuxWatchdog: linuxWatchdog
};

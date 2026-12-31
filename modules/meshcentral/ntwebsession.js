// Session state + audit log for NTCD proxied web applications.
//
// Each operator's web-app session is tracked in memory for idle-policy
// enforcement and audited to a JSONL file:
//   { ev:"start" }   first proxied request of a session
//   { ev:"request" } one line per proxied request (method, path, status, bytes)
//   { ev:"end" }     disconnect summary (reason, duration, requests, bytes)
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const sessions = {}; // "userid|appid" -> session

function key(userid, appid) { return String(userid) + '|' + String(appid); }

function summary(s, reason) {
    const now = Date.now();
    return {
        t: now, ev: 'end', u: s.userid, a: s.appid, sid: s.id, reason: reason || 'idle',
        dur: now - s.started, req: s.requests, bo: s.bytesOut, bi: s.bytesIn,
        ip: s.ip, ua: s.ua, start: s.started
    };
}

// Update the last-activity time. Returns:
//   { allowed:false, ended:<summary> }  when the idle limit was exceeded
//   { allowed:true, isNew, session }    otherwise
function touch(userid, appid, idleMs, meta) {
    const k = key(userid, appid);
    cancelClose(userid, appid);
    const now = Date.now();
    let s = sessions[k];
    let isNew = false;
    if (s == null) {
        s = sessions[k] = {
            id: crypto.randomBytes(8).toString('hex'), userid: userid, appid: appid,
            started: now, last: now, requests: 0, bytesOut: 0, bytesIn: 0,
            ip: (meta && meta.ip) || '', ua: String((meta && meta.ua) || '').substring(0, 200)
        };
        isNew = true;
    }
    if ((idleMs > 0) && ((now - s.last) > idleMs)) {
        const ended = summary(s, 'idle');
        delete sessions[k];
        return { allowed: false, ended: ended };
    }
    s.last = now;
    s.idleMs = idleMs;
    s.requests++;
    if (meta && meta.ip) s.ip = meta.ip;
    return { allowed: true, isNew: isNew, session: s };
}

function addBytes(userid, appid, bytesOut, bytesIn) {
    const s = sessions[key(userid, appid)];
    if (s == null) return;
    s.bytesOut += (bytesOut || 0);
    s.bytesIn += (bytesIn || 0);
}

// Periodically close sessions that have been idle past their policy limit, so
// the audit gets an end record even if the operator simply closed the tab.
function sweep(datapath) {
    const now = Date.now();
    const ended = [];
    for (const k in sessions) {
        const s = sessions[k];
        if ((s.idleMs > 0) && ((now - s.last) > s.idleMs)) { ended.push(summary(s, 'idle')); delete sessions[k]; }
    }
    ended.forEach(function (e) { logActivity(datapath, e); });
    return ended.length;
}

function end(userid, appid, reason) {
    const k = key(userid, appid);
    cancelClose(userid, appid);
    const s = sessions[k];
    if (s == null) return null;
    delete sessions[k];
    return summary(s, reason || 'closed');
}

// A page-close beacon is not proof of disconnect on its own (navigation also
// fires it), so schedule the end and let the next request cancel it.
const pendingClose = {}; // "userid|appid" -> { timer, sid }

function beginClose(userid, appid, sid, datapath, delayMs) {
    const k = key(userid, appid);
    if (pendingClose[k]) clearTimeout(pendingClose[k].timer);
    const timer = setTimeout(function () {
        delete pendingClose[k];
        const s = sessions[k];
        if ((s != null) && ((sid === '') || (s.id === sid))) {
            const ended = summary(s, 'browser-closed');
            delete sessions[k];
            logActivity(datapath, ended);
        }
    }, delayMs || 10000);
    if (timer.unref) timer.unref();
    pendingClose[k] = { timer: timer, sid: sid };
}

function cancelClose(userid, appid) {
    const k = key(userid, appid);
    if (pendingClose[k]) { clearTimeout(pendingClose[k].timer); delete pendingClose[k]; }
}

function endAll(appid, reason) {
    const out = [];
    for (const k in sessions) {
        if (sessions[k].appid === appid) { out.push(summary(sessions[k], reason || 'app-deleted')); delete sessions[k]; }
    }
    return out;
}

function active(appid) {
    const out = [];
    for (const k in sessions) {
        const s = sessions[k];
        if ((appid == null) || (s.appid === appid)) out.push({ sid: s.id, u: s.userid, a: s.appid, start: s.started, last: s.last, req: s.requests, ip: s.ip });
    }
    return out;
}

function activityFile(datapath) { return path.join(datapath, 'ntwebapp-activity.jsonl'); }

function logActivity(datapath, entry) {
    try {
        const file = activityFile(datapath);
        try { if (fs.statSync(file).size > (5 * 1024 * 1024)) { fs.renameSync(file, file + '.1'); } } catch (e) { }
        fs.appendFileSync(file, JSON.stringify(entry) + '\n');
    } catch (e) { }
}

// One row per session (grouped by session id) for the summary audit view.
function readSessions(datapath, appid, limit) {
    const map = {};
    try {
        const lines = fs.readFileSync(activityFile(datapath), 'utf8').split('\n');
        for (const line of lines) {
            if (!line) continue;
            let e;
            try { e = JSON.parse(line); } catch (ex) { continue; }
            if ((appid != null) && (e.a !== appid)) continue;
            if (!e.sid) continue;
            const s = map[e.sid] || (map[e.sid] = { sid: e.sid, u: e.u, a: e.a, start: 0, last: 0, end: 0, reason: '', dur: 0, reqCount: 0, boSum: 0, biSum: 0, req: 0, bo: 0, bi: 0, ip: '', ua: '', beacon: 0 });
            if (e.u) s.u = e.u;
            if (e.a) s.a = e.a;
            if (e.ip) s.ip = e.ip;
            if (e.ua) s.ua = e.ua;
            if (e.t > s.last) s.last = e.t;
            if (e.ev === 'start') { s.start = e.t; }
            else if (e.ev === 'request') { s.reqCount++; s.boSum += (e.bo || 0); s.biSum += (e.bi || 0); if (!s.start) s.start = e.t; }
            else if (e.ev === 'beacon') { s.beacon = e.t; }
            else if (e.ev === 'end') { s.end = e.t; s.reason = e.reason || 'closed'; s.dur = e.dur || 0; s.req = e.req || 0; s.bo = e.bo || 0; s.bi = e.bi || 0; }
        }
    } catch (e) { }
    const out = Object.keys(map).map(function (k) {
        const s = map[k];
        if (!s.req) { s.req = s.reqCount; s.bo = s.boSum; s.bi = s.biSum; }
        if (!s.dur && s.last && s.start) s.dur = s.last - s.start;
        delete s.reqCount; delete s.boSum; delete s.biSum;
        return s;
    });
    out.sort(function (a, b) { return (b.last || 0) - (a.last || 0); });
    return out.slice(0, Math.max(1, Math.min(200, limit || 50)));
}

function readActivity(datapath, appid, limit) {
    const out = [];
    const max = Math.max(1, Math.min(500, limit || 100));
    try {
        const lines = fs.readFileSync(activityFile(datapath), 'utf8').split('\n');
        for (let i = lines.length - 1; (i >= 0) && (out.length < max); i--) {
            if (!lines[i]) continue;
            try {
                const entry = JSON.parse(lines[i]);
                if ((appid == null) || (entry.a === appid)) out.push(entry);
            } catch (e) { }
        }
    } catch (e) { }
    return out;
}

module.exports = {
    touch: touch,
    addBytes: addBytes,
    end: end,
    beginClose: beginClose,
    cancelClose: cancelClose,
    sweep: sweep,
    endAll: endAll,
    active: active,
    logActivity: logActivity,
    readActivity: readActivity,
    readSessions: readSessions,
    activityFile: activityFile
};

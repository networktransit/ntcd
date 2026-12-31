// NTCD Phase 3: Just-in-Time Access (policies, requests, approvals, grants,
// break-glass) with connect-time enforcement for agentless targets.
//
// Model:
//   - Access Groups (MeshCentral native ugrp, ntgroups.js) remain the base ACL.
//   - A JIT policy (access_policies) can be attached to a group, a device, a
//     web application, or globally. Policies are DISABLED by default: nothing
//     changes until an administrator enables a policy.
//   - When a target is gated, a user needs an active time-bound grant
//     (access_grants) to connect. A grant comes from an approved request
//     (single or dual admin approval; requester cannot approve their own
//     request), an auto-approve rule, or admin break-glass (post-hoc review).
//   - Active sessions opened under a grant are registered here so expiry or
//     revocation can disconnect them immediately (sweepExpired / revokeGrant).
//
// Storage lives in nt-vault.db (schema v3 added by ntvault.js). All times are
// ms since epoch. No MFA and no outbound notifications in this version.

'use strict';

const crypto = require('crypto');
const ntv = require('./ntvault.js');

const SCOPE_KINDS = { node: 'device', webapp: 'webapp' };
const DEFAULT_DURATIONS = [15, 60, 240, 480, 1440];

function nowMs() { return Date.now(); }
function asInt(v) { const n = parseInt(v, 10); return isNaN(n) ? null : n; }
function truncate(s, n) { s = String(s == null ? '' : s); return (s.length > n) ? (s.substring(0, n) + '…') : s; }
function parseJson(s, def) { try { const v = JSON.parse(s); return (v == null) ? def : v; } catch (e) { return def; } }
function unescapeLink(s) { return String(s || '').replace(/%25/g, '%').replace(/%2E/g, '.').replace(/%24/g, '$').replace(/%2C/g, ','); }

// ---------------------------------------------------------------------------
// Identity / Access Group helpers
// ---------------------------------------------------------------------------
function isFullAdmin(user) {
    return (user != null) && (user.siteadmin != null) && (Number(user.siteadmin) === 0xFFFFFFFF);
}
function normalizeId(id) { return unescapeLink(id); }
function userGroupIds(user) {
    const out = [];
    if ((user == null) || (user.links == null) || (typeof user.links !== 'object')) return out;
    for (const k in user.links) { if ((typeof k === 'string') && (k.indexOf('ugrp/') === 0)) { const n = normalizeId(k); if (out.indexOf(n) < 0) out.push(n); } }
    return out;
}
function groupHasNode(group, nodeId) {
    if ((group == null) || (group.links == null)) return false;
    const target = normalizeId(nodeId);
    for (const k in group.links) { if (normalizeId(k) === target) return true; }
    return false;
}
function groupHasUser(group, userId) {
    if ((group == null) || (group.links == null)) return false;
    const target = normalizeId(userId);
    for (const k in group.links) { if (normalizeId(k) === target) return true; }
    return false;
}
function groupHasApp(groupId, app) {
    if ((app == null) || !Array.isArray(app.groups)) return false;
    const g = normalizeId(groupId);
    for (let i = 0; i < app.groups.length; i++) { if (normalizeId(app.groups[i]) === g) return true; }
    return false;
}
// Access Groups that contain a target (node or web app).
function targetGroupIds(userGroups, targetKind, targetRef, app) {
    const out = [];
    if (userGroups == null) return out;
    for (const gid in userGroups) {
        const g = userGroups[gid];
        if ((g == null) || ((g.type != null) && (g.type !== 'ugrp'))) continue;
        let has = false;
        if (targetKind === 'node') has = groupHasNode(g, targetRef);
        else if (targetKind === 'webapp') has = groupHasApp(gid, app);
        if (has) { const n = normalizeId(gid); if (out.indexOf(n) < 0) out.push(n); }
    }
    return out;
}

// ---------------------------------------------------------------------------
// Policies
// ---------------------------------------------------------------------------
function defaultPolicy() {
    return { enabled: false, approvalMode: 'single', maxDurationMinutes: 1440, durations: DEFAULT_DURATIONS.slice(), autoApprove: false, autoApproveMaxMinutes: 60, breakGlass: true, reviewHours: 24, ticketRequired: false };
}
function policyRow(r) {
    if (r == null) return null;
    let durations = parseJson(r.durations, DEFAULT_DURATIONS);
    if (!Array.isArray(durations) || durations.length === 0) durations = DEFAULT_DURATIONS.slice();
    durations = durations.map(function (x) { return asInt(x); }).filter(function (x) { return (x != null) && (x > 0); }).sort(function (a, b) { return a - b; });
    return {
        scope: r.scope, ref: r.ref, enabled: r.enabled === 1, approvalMode: (r.approval_mode === 'dual') ? 'dual' : 'single',
        maxDurationMinutes: r.max_duration_minutes, durations: durations,
        autoApprove: r.auto_approve === 1, autoApproveMaxMinutes: r.auto_approve_max_minutes,
        breakGlass: r.break_glass === 1, reviewHours: r.review_hours, ticketRequired: r.ticket_required === 1,
        updatedAt: r.updated_at || 0, updatedBy: r.updated_by || ''
    };
}
function getPolicy(datapath, scope, ref) {
    const db = ntv.open(datapath).db;
    const r = db.prepare('SELECT * FROM access_policies WHERE scope = ? AND ref = ?').get(String(scope), String(ref || ''));
    return policyRow(r);
}
function listPolicies(datapath) {
    const db = ntv.open(datapath).db;
    return db.prepare('SELECT * FROM access_policies ORDER BY scope, ref').all().map(policyRow);
}
function parseBool(v) { return (v === true) || (v === 1) || (v === '1') || (v === 'true') || (v === 'on'); }

function setPolicy(datapath, scope, ref, patch, actor) {
    actor = actor || {};
    if (['global', 'group', 'device', 'webapp'].indexOf(scope) < 0) throw new Error('Invalid policy scope');
    ref = String((scope === 'global') ? '' : (ref || ''));
    if ((scope !== 'global') && (ref === '')) throw new Error('Policy target reference is required');
    const db = ntv.open(datapath).db;
    const cur = getPolicy(datapath, scope, ref) || Object.assign({ scope: scope, ref: ref }, defaultPolicy());
    patch = patch || {};
    const out = Object.assign({}, cur);
    if (patch.enabled !== undefined) out.enabled = parseBool(patch.enabled);
    if (patch.approvalMode !== undefined) { if (['single', 'dual'].indexOf(patch.approvalMode) < 0) throw new Error('approvalMode must be single or dual'); out.approvalMode = patch.approvalMode; }
    if (patch.maxDurationMinutes !== undefined) {
        const n = asInt(patch.maxDurationMinutes); if ((n == null) || (n < 5) || (n > 10080)) throw new Error('maxDurationMinutes must be 5..10080');
        out.maxDurationMinutes = n;
    }
    if (patch.durations !== undefined) {
        let arr = Array.isArray(patch.durations) ? patch.durations : String(patch.durations).split(',');
        arr = arr.map(function (x) { return asInt(x); }).filter(function (x) { return (x != null) && (x > 0) && (x <= out.maxDurationMinutes); });
        arr = arr.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
        if (arr.length === 0) throw new Error('durations must contain at least one positive value (<= maxDurationMinutes)');
        out.durations = arr;
    } else if (out.durations) {
        out.durations = out.durations.filter(function (x) { return x <= out.maxDurationMinutes; });
        if (out.durations.length === 0) out.durations = [Math.min(60, out.maxDurationMinutes)];
    }
    if (patch.autoApprove !== undefined) out.autoApprove = parseBool(patch.autoApprove);
    if (patch.autoApproveMaxMinutes !== undefined) {
        const n = asInt(patch.autoApproveMaxMinutes); if ((n == null) || (n < 1) || (n > out.maxDurationMinutes)) throw new Error('autoApproveMaxMinutes must be 1..maxDurationMinutes');
        out.autoApproveMaxMinutes = n;
    }
    if (patch.breakGlass !== undefined) out.breakGlass = parseBool(patch.breakGlass);
    if (patch.reviewHours !== undefined) {
        const n = asInt(patch.reviewHours); if ((n == null) || (n < 1) || (n > 720)) throw new Error('reviewHours must be 1..720');
        out.reviewHours = n;
    }
    if (patch.ticketRequired !== undefined) out.ticketRequired = parseBool(patch.ticketRequired);
    const t = nowMs();
    db.prepare('INSERT INTO access_policies(scope, ref, enabled, approval_mode, max_duration_minutes, durations, auto_approve, auto_approve_max_minutes, break_glass, review_hours, ticket_required, updated_at, updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ' +
        'ON CONFLICT(scope, ref) DO UPDATE SET enabled=excluded.enabled, approval_mode=excluded.approval_mode, max_duration_minutes=excluded.max_duration_minutes, durations=excluded.durations, auto_approve=excluded.auto_approve, auto_approve_max_minutes=excluded.auto_approve_max_minutes, break_glass=excluded.break_glass, review_hours=excluded.review_hours, ticket_required=excluded.ticket_required, updated_at=excluded.updated_at, updated_by=excluded.updated_by')
        .run(scope, ref, out.enabled ? 1 : 0, out.approvalMode, out.maxDurationMinutes, JSON.stringify(out.durations), out.autoApprove ? 1 : 0, out.autoApproveMaxMinutes, out.breakGlass ? 1 : 0, out.reviewHours, out.ticketRequired ? 1 : 0, t, actor.actor || '');
    try {
        ntv.writeAudit(datapath, { action: 'access-policy', actor: actor.actor, actorName: actor.actorName, ip: actor.ip, kind: (scope === 'global') ? null : scope, ref: (scope === 'global') ? null : ref, detail: { enabled: out.enabled, approvalMode: out.approvalMode, maxDurationMinutes: out.maxDurationMinutes, autoApprove: out.autoApprove, breakGlass: out.breakGlass } });
    } catch (e) { }
    return getPolicy(datapath, scope, ref);
}

// deletePolicy: remove a policy row entirely (target returns to normal Access Group behaviour).
function deletePolicy(datapath, scope, ref, actor) {
    actor = actor || {};
    if (['global', 'group', 'device', 'webapp'].indexOf(scope) < 0) throw new Error('Invalid policy scope');
    ref = String((scope === 'global') ? '' : (ref || ''));
    if ((scope !== 'global') && (ref === '')) throw new Error('Policy target reference is required');
    const db = ntv.open(datapath).db;
    const existing = getPolicy(datapath, scope, ref);
    const info = db.prepare('DELETE FROM access_policies WHERE scope = ? AND ref = ?').run(String(scope), ref);
    try {
        ntv.writeAudit(datapath, { action: 'access-policy', actor: actor.actor, actorName: actor.actorName, ip: actor.ip, kind: (scope === 'global') ? null : scope, ref: (scope === 'global') ? null : ref, detail: { deleted: true, existed: existing != null, previous: existing ? { enabled: existing.enabled, approvalMode: existing.approvalMode, maxDurationMinutes: existing.maxDurationMinutes } : null } });
    } catch (e) { }
    return { deleted: Number(info && info.changes || 0) > 0, existed: existing != null, scope: scope, ref: ref };
}

// Resolve whether a user+target is gated, and by which policy.
// ctx: { user, userGroups, targetKind: 'node'|'webapp', targetRef, app }
function resolveAccess(datapath, ctx) {
    const user = ctx.user, userGroups = ctx.userGroups || {}, targetKind = ctx.targetKind, targetRef = ctx.targetRef, app = ctx.app || null;
    const admin = isFullAdmin(user);
    // 1. Direct target override (device / webapp): always wins.
    const scope = SCOPE_KINDS[targetKind];
    if (scope == null) return { gated: false, policy: null, source: 'none' };
    const direct = getPolicy(datapath, scope, targetRef);
    if (direct != null) {
        if (!direct.enabled) return { gated: false, policy: null, source: 'target-disabled' };
        return { gated: true, policy: direct, source: scope };
    }
    // 2. Group policies applicable to this user + target.
    const tg = targetGroupIds(userGroups, targetKind, targetRef, app);
    let applicable = [];
    if (tg.length > 0) {
        const mine = admin ? null : userGroupIds(user);
        const db = ntv.open(datapath).db;
        const rows = db.prepare("SELECT * FROM access_policies WHERE scope = 'group'").all();
        for (const r of rows) {
            if (r.enabled !== 1) continue;
            const gid = normalizeId(r.ref);
            if (tg.indexOf(gid) < 0) continue;
            if (!admin) {
                let member = (mine != null) && (mine.indexOf(gid) < 0) ? false : true;
                // double-check against the group's links (tolerates escaped user ids)
                let grp = null;
                for (const k in userGroups) { if (normalizeId(k) === gid) { grp = userGroups[k]; break; } }
                if ((mine == null) || (mine.indexOf(gid) < 0)) member = (grp != null) && groupHasUser(grp, user._id);
                if (!member) continue;
            }
            const p = policyRow(r);
            if (p != null) { p._groupId = gid; applicable.push(p); }
        }
    }
    if (applicable.length > 0) {
        // Most restrictive wins: dual before single, shorter max duration, then newest.
        applicable.sort(function (a, b) {
            const ad = (a.approvalMode === 'dual') ? 0 : 1, bd = (b.approvalMode === 'dual') ? 0 : 1;
            if (ad !== bd) return ad - bd;
            if (a.maxDurationMinutes !== b.maxDurationMinutes) return a.maxDurationMinutes - b.maxDurationMinutes;
            return (b.updatedAt || 0) - (a.updatedAt || 0);
        });
        const p = applicable[0];
        const source = 'group';
        return { gated: true, policy: p, source: source, groupId: p._groupId };
    }
    // 3. Global policy.
    const glob = getPolicy(datapath, 'global', '');
    if ((glob != null) && glob.enabled) return { gated: true, policy: glob, source: 'global' };
    return { gated: false, policy: null, source: 'none' };
}

// ---------------------------------------------------------------------------
// Row mappers
// ---------------------------------------------------------------------------
function requestRow(r) {
    if (r == null) return null;
    return {
        id: r.id, targetKind: r.target_kind, targetRef: r.target_ref, targetName: r.target_name || '',
        userId: r.user_id, userName: r.user_name || '', durationMinutes: r.duration_minutes,
        reason: r.reason || '', ticket: r.ticket || '', status: r.status, approvalMode: r.approval_mode || 'single',
        approvals: parseJson(r.approvals, []), createdAt: r.created_at, decidedAt: r.decided_at == null ? null : r.decided_at,
        decidedBy: r.decided_by || '', decidedByName: r.decided_by_name || '', decisionComment: r.decision_comment || '',
        expiresAt: r.expires_at == null ? null : r.expires_at, requestedIp: r.requested_ip || ''
    };
}
function grantRow(r) {
    if (r == null) return null;
    return {
        id: r.id, requestId: r.request_id == null ? null : r.request_id, userId: r.user_id, userName: r.user_name || '',
        targetKind: r.target_kind, targetRef: r.target_ref, targetName: r.target_name || '',
        grantedBy: r.granted_by || '', grantedByName: r.granted_by_name || '', grantType: r.grant_type || 'approval',
        reason: r.reason || '', createdAt: r.created_at, expiresAt: r.expires_at,
        revokedAt: r.revoked_at == null ? null : r.revoked_at, revokedBy: r.revoked_by || '',
        reviewRequired: r.review_required === 1, reviewedAt: r.reviewed_at == null ? null : r.reviewed_at,
        reviewedBy: r.reviewed_by || '', reviewNote: r.review_note || '', reviewDueAt: r.review_due_at == null ? null : r.review_due_at,
        active: (r.revoked_at == null) && (r.expires_at > nowMs())
    };
}

// ---------------------------------------------------------------------------
// Grants / requests queries
// ---------------------------------------------------------------------------
function activeGrant(datapath, userId, targetKind, targetRef, now) {
    const db = ntv.open(datapath).db;
    const t = (now == null) ? nowMs() : now;
    const r = db.prepare('SELECT * FROM access_grants WHERE user_id = ? AND target_kind = ? AND target_ref = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY expires_at DESC LIMIT 1').get(String(userId), String(targetKind), String(targetRef), t);
    return grantRow(r);
}
function isGrantActive(datapath, grantId, now) {
    const db = ntv.open(datapath).db;
    const r = db.prepare('SELECT * FROM access_grants WHERE id = ?').get(Number(grantId));
    if (r == null) return false;
    return (r.revoked_at == null) && (r.expires_at > ((now == null) ? nowMs() : now));
}
function getRequest(datapath, id) {
    const db = ntv.open(datapath).db;
    return requestRow(db.prepare('SELECT * FROM access_requests WHERE id = ?').get(Number(id)));
}
function getGrant(datapath, id) {
    const db = ntv.open(datapath).db;
    return grantRow(db.prepare('SELECT * FROM access_grants WHERE id = ?').get(Number(id)));
}
function pendingRequestFor(datapath, userId, targetKind, targetRef) {
    const db = ntv.open(datapath).db;
    const r = db.prepare("SELECT * FROM access_requests WHERE user_id = ? AND target_kind = ? AND target_ref = ? AND status = 'pending' ORDER BY id DESC LIMIT 1").get(String(userId), String(targetKind), String(targetRef));
    return requestRow(r);
}
function listRequests(datapath, opts) {
    opts = opts || {};
    const db = ntv.open(datapath).db;
    let limit = asInt(opts.limit); if ((limit == null) || (limit < 1)) limit = 100; if (limit > 500) limit = 500;
    const where = [], params = [];
    if (opts.userId) { where.push('user_id = ?'); params.push(String(opts.userId)); }
    if (opts.status) { where.push('status = ?'); params.push(String(opts.status)); }
    if (opts.targetKind) { where.push('target_kind = ?'); params.push(String(opts.targetKind)); }
    if (opts.targetRef) { where.push('target_ref = ?'); params.push(String(opts.targetRef)); }
    const sql = 'SELECT * FROM access_requests' + (where.length ? (' WHERE ' + where.join(' AND ')) : '') + ' ORDER BY id DESC LIMIT ?';
    params.push(limit);
    return db.prepare(sql).all(...params).map(requestRow);
}
function listGrants(datapath, opts) {
    opts = opts || {};
    const db = ntv.open(datapath).db;
    let limit = asInt(opts.limit); if ((limit == null) || (limit < 1)) limit = 100; if (limit > 500) limit = 500;
    const t = nowMs();
    const where = [], params = [];
    if (opts.userId) { where.push('user_id = ?'); params.push(String(opts.userId)); }
    if (opts.activeOnly === true) { where.push('revoked_at IS NULL AND expires_at > ?'); params.push(t); }
    if (opts.reviewRequired === true) { where.push('review_required = 1'); }
    if (opts.unreviewedOnly === true) { where.push('review_required = 1 AND reviewed_at IS NULL'); }
    if (opts.grantType) { where.push('grant_type = ?'); params.push(String(opts.grantType)); }
    const sql = 'SELECT * FROM access_grants' + (where.length ? (' WHERE ' + where.join(' AND ')) : '') + ' ORDER BY id DESC LIMIT ?';
    params.push(limit);
    return db.prepare(sql).all(...params).map(grantRow);
}

function validateDuration(policy, durationMinutes) {
    const dur = asInt(durationMinutes);
    if ((dur == null) || (dur <= 0)) throw new Error('A valid duration is required');
    if ((policy != null) && (Array.isArray(policy.durations)) && (policy.durations.length > 0) && (policy.durations.indexOf(dur) < 0)) {
        throw new Error('Duration must be one of the allowed options (' + policy.durations.join(', ') + ' minutes)');
    }
    const maxD = (policy != null) ? policy.maxDurationMinutes : 1440;
    if (dur > maxD) throw new Error('Duration exceeds the maximum allowed (' + maxD + ' minutes)');
    return dur;
}

function insertGrant(db, g) {
    const res = db.prepare('INSERT INTO access_grants(request_id, user_id, user_name, target_kind, target_ref, target_name, granted_by, granted_by_name, grant_type, reason, created_at, expires_at, review_required, review_due_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run((g.requestId == null) ? null : g.requestId, g.userId, g.userName || '', g.targetKind, g.targetRef, g.targetName || '', g.grantedBy || '', g.grantedByName || '', g.grantType || 'approval', g.reason || '', g.createdAt, g.expiresAt, g.reviewRequired ? 1 : 0, g.reviewDueAt || null);
    return Number(res.lastInsertRowid);
}

// createRequest: called after the caller verified the user has base access
// (via Access Groups / MeshCentral) and resolved the gating policy.
function createRequest(datapath, input) {
    input = input || {};
    const policy = input.policy || defaultPolicy();
    const targetKind = input.targetKind, targetRef = input.targetRef, targetName = truncate(input.targetName || targetRef, 200);
    if ((targetKind !== 'node') && (targetKind !== 'webapp')) throw new Error('Invalid target kind');
    if (!targetRef) throw new Error('Missing target');
    const user = input.user || {};
    const userId = input.userId || user._id, userName = input.userName || user.name || userId;
    if (!userId) throw new Error('Missing user');
    const duration = validateDuration(policy || defaultPolicy(), input.durationMinutes);
    const reason = truncate(String(input.reason || '').trim(), 500);
    if (reason === '') throw new Error('A reason is required for the access request');
    const ticket = truncate(String(input.ticket || '').trim(), 128);
    if ((policy != null) && policy.ticketRequired && (ticket === '')) throw new Error('A ticket reference is required by policy');
    const db = ntv.open(datapath).db;
    const now = nowMs();
    const existingPending = pendingRequestFor(datapath, userId, targetKind, targetRef);
    if (existingPending != null) throw new Error('You already have a pending request for this target (#' + existingPending.id + ')');
    const existingGrant = activeGrant(datapath, userId, targetKind, targetRef, now);
    if (existingGrant != null) throw new Error('You already have active access to this target (grant #' + existingGrant.id + ')');

    const auto = (policy != null) && (policy.autoApprove === true) && (duration <= (policy.autoApproveMaxMinutes || 0));
    const approvals = auto ? [{ actor: 'system:auto-approve', actorName: 'Auto-approve policy', at: now, comment: 'auto-approved by policy' }] : [];
    const status = auto ? 'approved' : 'pending';
    const expiresAt = auto ? (now + duration * 60000) : null;
    try {
        db.exec('BEGIN IMMEDIATE');
        const res = db.prepare('INSERT INTO access_requests(target_kind, target_ref, target_name, user_id, user_name, duration_minutes, reason, ticket, status, approval_mode, approvals, created_at, decided_at, decided_by, decided_by_name, decision_comment, expires_at, requested_ip) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
            .run(targetKind, targetRef, targetName, userId, userName, duration, reason, ticket, status, policy.approvalMode || 'single', JSON.stringify(approvals), now, auto ? now : null, auto ? 'system:auto-approve' : '', auto ? 'Auto-approve policy' : '', auto ? 'Auto-approved by policy' : '', expiresAt, truncate(input.ip || '', 64));
        const requestId = Number(res.lastInsertRowid);
        let grantId = null;
        if (auto) {
            grantId = insertGrant(db, { requestId: requestId, userId: userId, userName: userName, targetKind: targetKind, targetRef: targetRef, targetName: targetName, grantedBy: 'system:auto-approve', grantedByName: 'Auto-approve policy', grantType: 'auto', reason: reason, createdAt: now, expiresAt: expiresAt });
        }
        db.exec('COMMIT');
        try {
            ntv.writeAudit(datapath, { action: 'access-request', actor: userId, actorName: userName, ip: input.ip || '', kind: targetKind, ref: targetRef, detail: { requestId: requestId, durationMinutes: duration, reason: reason, ticket: ticket, autoApproved: auto } });
            if (auto) ntv.writeAudit(datapath, { action: 'access-grant', actor: 'system:auto-approve', actorName: 'Auto-approve policy', ip: input.ip || '', kind: targetKind, ref: targetRef, detail: { requestId: requestId, grantId: grantId, userId: userId, grantType: 'auto', expiresAt: expiresAt } });
        } catch (e) { }
        return { request: getRequest(datapath, requestId), grant: (grantId != null) ? getGrant(datapath, grantId) : null, autoApproved: auto };
    } catch (e) {
        try { db.exec('ROLLBACK'); } catch (e2) { }
        throw e;
    }
}

// approveRequest: admin action; separation of duties enforced (requester can
// never approve their own request; dual mode needs two distinct approvers).
function approveRequest(datapath, requestId, actor, comment, ip) {
    actor = actor || {};
    const db = ntv.open(datapath).db;
    const row = db.prepare('SELECT * FROM access_requests WHERE id = ?').get(Number(requestId));
    if (row == null) throw new Error('Access request not found');
    const req = requestRow(row);
    if (req.status !== 'pending') throw new Error('Request #' + req.id + ' is no longer pending (' + req.status + ')');
    if (!actor.id) throw new Error('Missing approver');
    if (req.userId === actor.id) throw new Error('The requester cannot approve their own request');
    const approvals = req.approvals || [];
    if (approvals.some(function (a) { return a.actor === actor.id; })) throw new Error('You have already approved this request');
    const now = nowMs();
    approvals.push({ actor: actor.id, actorName: actor.name || actor.id, at: now, comment: truncate(comment || '', 300) });
    const needed = (req.approvalMode === 'dual') ? 2 : 1;
    try {
        db.exec('BEGIN IMMEDIATE');
        if (approvals.length < needed) {
            db.prepare("UPDATE access_requests SET approvals = ? WHERE id = ? AND status = 'pending'").run(JSON.stringify(approvals), req.id);
            db.exec('COMMIT');
            try { ntv.writeAudit(datapath, { action: 'access-approve', actor: actor.id, actorName: actor.name || '', ip: ip || '', kind: req.targetKind, ref: req.targetRef, detail: { requestId: req.id, userId: req.userId, partial: true, approvals: approvals.length, needed: needed } }); } catch (e) { }
            return { status: 'pending', request: getRequest(datapath, req.id), grant: null };
        }
        const expiresAt = now + req.durationMinutes * 60000;
        db.prepare("UPDATE access_requests SET status = 'approved', approvals = ?, decided_at = ?, decided_by = ?, decided_by_name = ?, decision_comment = ?, expires_at = ? WHERE id = ?")
            .run(JSON.stringify(approvals), now, actor.id, actor.name || '', truncate(comment || '', 300), expiresAt, req.id);
        const grantId = insertGrant(db, { requestId: req.id, userId: req.userId, userName: req.userName, targetKind: req.targetKind, targetRef: req.targetRef, targetName: req.targetName, grantedBy: actor.id, grantedByName: actor.name || '', grantType: 'approval', reason: req.reason, createdAt: now, expiresAt: expiresAt });
        db.exec('COMMIT');
        try {
            ntv.writeAudit(datapath, { action: 'access-approve', actor: actor.id, actorName: actor.name || '', ip: ip || '', kind: req.targetKind, ref: req.targetRef, detail: { requestId: req.id, userId: req.userId, approvals: approvals.length, needed: needed } });
            ntv.writeAudit(datapath, { action: 'access-grant', actor: actor.id, actorName: actor.name || '', ip: ip || '', kind: req.targetKind, ref: req.targetRef, detail: { requestId: req.id, grantId: grantId, userId: req.userId, grantType: 'approval', expiresAt: expiresAt } });
        } catch (e) { }
        return { status: 'approved', request: getRequest(datapath, req.id), grant: getGrant(datapath, grantId) };
    } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) { } throw e; }
}

function denyRequest(datapath, requestId, actor, comment, ip) {
    actor = actor || {};
    const db = ntv.open(datapath).db;
    const row = db.prepare('SELECT * FROM access_requests WHERE id = ?').get(Number(requestId));
    if (row == null) throw new Error('Access request not found');
    const req = requestRow(row);
    if (req.status !== 'pending') throw new Error('Request #' + req.id + ' is no longer pending (' + req.status + ')');
    if (req.userId === actor.id) throw new Error('Use cancel to withdraw your own request');
    const now = nowMs();
    db.prepare("UPDATE access_requests SET status = 'denied', decided_at = ?, decided_by = ?, decided_by_name = ?, decision_comment = ? WHERE id = ? AND status = 'pending'").run(now, actor.id || '', actor.name || '', truncate(comment || '', 300), req.id);
    try { ntv.writeAudit(datapath, { action: 'access-deny', actor: actor.id, actorName: actor.name || '', ip: ip || '', kind: req.targetKind, ref: req.targetRef, detail: { requestId: req.id, userId: req.userId, comment: truncate(comment || '', 200) } }); } catch (e) { }
    return getRequest(datapath, req.id);
}

function cancelRequest(datapath, requestId, actor, ip) {
    actor = actor || {};
    const db = ntv.open(datapath).db;
    const row = db.prepare('SELECT * FROM access_requests WHERE id = ?').get(Number(requestId));
    if (row == null) throw new Error('Access request not found');
    const req = requestRow(row);
    if (req.status !== 'pending') throw new Error('Only pending requests can be cancelled (request is ' + req.status + ')');
    if ((actor.id !== req.userId) && (actor.isAdmin !== true)) throw new Error('Permission denied');
    const now = nowMs();
    db.prepare("UPDATE access_requests SET status = 'cancelled', decided_at = ?, decided_by = ?, decided_by_name = ?, decision_comment = 'cancelled by requester' WHERE id = ? AND status = 'pending'").run(now, actor.id || '', actor.name || '', req.id);
    try { ntv.writeAudit(datapath, { action: 'access-cancel', actor: actor.id, actorName: actor.name || '', ip: ip || '', kind: req.targetKind, ref: req.targetRef, detail: { requestId: req.id, userId: req.userId } }); } catch (e) { }
    return getRequest(datapath, req.id);
}

// breakGlass: admin emergency access -> immediate short-lived grant, review required.
function breakGlass(datapath, input) {
    input = input || {};
    const actor = input.actor || {};
    const policy = input.policy;
    if ((policy == null) || (policy.breakGlass !== true)) throw new Error('Break-glass is not enabled for this target policy');
    const reason = truncate(String(input.reason || '').trim(), 500);
    if (reason.length < 5) throw new Error('A reason is required for break-glass access');
    const maxD = (policy.maxDurationMinutes != null) ? policy.maxDurationMinutes : 1440;
    let duration = asInt(input.durationMinutes);
    if ((duration == null) || (duration <= 0)) duration = Math.min(30, maxD);
    if (duration > maxD) throw new Error('Break-glass duration exceeds maximum allowed (' + maxD + ' minutes)');
    const targetKind = input.targetKind, targetRef = input.targetRef, targetName = truncate(input.targetName || targetRef, 200);
    if ((targetKind !== 'node') && (targetKind !== 'webapp')) throw new Error('Invalid target kind');
    if (!targetRef) throw new Error('Missing target');
    const userId = input.userId || actor.id, userName = input.userName || actor.name || userId;
    const db = ntv.open(datapath).db;
    const now = nowMs();
    const expiresAt = now + duration * 60000;
    const reviewHours = (policy.reviewHours != null) ? policy.reviewHours : 24;
    const approvals = [{ actor: actor.id || '', actorName: actor.name || '', at: now, comment: 'BREAK-GLASS: ' + reason }];
    try {
        db.exec('BEGIN IMMEDIATE');
        const res = db.prepare('INSERT INTO access_requests(target_kind, target_ref, target_name, user_id, user_name, duration_minutes, reason, ticket, status, approval_mode, approvals, created_at, decided_at, decided_by, decided_by_name, decision_comment, expires_at, requested_ip) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
            .run(targetKind, targetRef, targetName, userId, userName, duration, reason, truncate(input.ticket || '', 128), 'approved', 'break-glass', JSON.stringify(approvals), now, now, actor.id || '', actor.name || '', 'BREAK-GLASS', expiresAt, truncate(input.ip || '', 64));
        const requestId = Number(res.lastInsertRowid);
        const grantId = insertGrant(db, { requestId: requestId, userId: userId, userName: userName, targetKind: targetKind, targetRef: targetRef, targetName: targetName, grantedBy: actor.id || '', grantedByName: actor.name || '', grantType: 'break-glass', reason: reason, createdAt: now, expiresAt: expiresAt, reviewRequired: true, reviewDueAt: now + reviewHours * 3600000 });
        db.exec('COMMIT');
        try {
            ntv.writeAudit(datapath, { action: 'access-breakglass', actor: actor.id, actorName: actor.name || '', ip: input.ip || '', kind: targetKind, ref: targetRef, detail: { requestId: requestId, grantId: grantId, userId: userId, durationMinutes: duration, reason: reason, reviewDueAt: now + reviewHours * 3600000 } });
        } catch (e) { }
        return { request: getRequest(datapath, requestId), grant: getGrant(datapath, grantId) };
    } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) { } throw e; }
}

// revokeGrant: admin early revoke; linked request becomes 'revoked'; kicks live sessions.
function revokeGrant(datapath, grantId, actor, reason, ip) {
    actor = actor || {};
    const db = ntv.open(datapath).db;
    const row = db.prepare('SELECT * FROM access_grants WHERE id = ?').get(Number(grantId));
    if (row == null) throw new Error('Grant not found');
    const grant = grantRow(row);
    if (grant.revokedAt != null) throw new Error('Grant #' + grant.id + ' is already inactive');
    if (grant.expiresAt <= nowMs()) throw new Error('Grant #' + grant.id + ' has already expired');
    const now = nowMs();
    db.prepare('UPDATE access_grants SET revoked_at = ?, revoked_by = ? WHERE id = ?').run(now, actor.id || 'system', grant.id);
    if (grant.requestId != null) {
        try { db.prepare("UPDATE access_requests SET status = 'revoked', decision_comment = CASE WHEN ? != '' THEN ? ELSE decision_comment END WHERE id = ? AND status = 'approved'").run(truncate(reason || '', 200), truncate(reason || '', 200), grant.requestId); } catch (e) { }
    }
    try { ntv.writeAudit(datapath, { action: 'access-revoke', actor: actor.id, actorName: actor.name || '', ip: ip || '', kind: grant.targetKind, ref: grant.targetRef, detail: { grantId: grant.id, userId: grant.userId, reason: truncate(reason || '', 200) } }); } catch (e) { }
    const kicked = kickForGrant(datapath, grant, 'Access grant revoked' + (reason ? (': ' + truncate(reason, 120)) : ''), true);
    return { grant: getGrant(datapath, grant.id), kicked: kicked };
}

// sweepExpired: expire elapsed grants, mark requests expired, kick sessions.
function sweepExpired(datapath, now) {
    const db = ntv.open(datapath).db;
    const t = (now == null) ? nowMs() : now;
    const rows = db.prepare('SELECT * FROM access_grants WHERE revoked_at IS NULL AND expires_at <= ?').all(t);
    const out = { expired: 0, kicked: 0, grants: [] };
    if (rows.length === 0) return out;
    for (const r of rows) {
        db.prepare('UPDATE access_grants SET revoked_at = ?, revoked_by = ? WHERE id = ? AND revoked_at IS NULL').run(t, 'system:expiry', r.id);
        if (r.request_id != null) { try { db.prepare("UPDATE access_requests SET status = 'expired' WHERE id = ? AND status = 'approved'").run(r.request_id); } catch (e) { } }
        const g = grantRow(r);
        g.revokedAt = t; g.revokedBy = 'system:expiry'; g.active = false;
        out.expired++;
        out.grants.push({ id: g.id, userId: g.userId, userName: g.userName, targetKind: g.targetKind, targetRef: g.targetRef, targetName: g.targetName, grantType: g.grantType, expiresAt: g.expiresAt });
        try { ntv.writeAudit(datapath, { action: 'access-expire', actor: 'system:expiry', actorName: 'scheduler', kind: g.targetKind, ref: g.targetRef, detail: { grantId: g.id, userId: g.userId, targetName: g.targetName, grantType: g.grantType } }); } catch (e) { }
        out.kicked += kickForGrant(datapath, g, 'Access grant expired', false);
    }
    return out;
}

// reviewGrant: post-hoc review of a break-glass grant by an administrator.
function reviewGrant(datapath, grantId, actor, note, opts) {
    actor = actor || {};
    opts = opts || {};
    const db = ntv.open(datapath).db;
    const row = db.prepare('SELECT * FROM access_grants WHERE id = ?').get(Number(grantId));
    if (row == null) throw new Error('Grant not found');
    const g = grantRow(row);
    if (!g.reviewRequired) throw new Error('Grant #' + g.id + ' does not require a post-hoc review');
    if (g.reviewedAt != null) throw new Error('Grant #' + g.id + ' has already been reviewed');
    if ((g.userId === actor.id) && (opts.otherAdminExists === true)) throw new Error('Another administrator must review this break-glass access');
    const now = nowMs();
    db.prepare('UPDATE access_grants SET reviewed_at = ?, reviewed_by = ?, review_note = ? WHERE id = ?').run(now, actor.id || '', truncate(note || '', 500), g.id);
    try { ntv.writeAudit(datapath, { action: 'access-review', actor: actor.id, actorName: actor.name || '', ip: opts.ip || '', kind: g.targetKind, ref: g.targetRef, detail: { grantId: g.id, userId: g.userId, note: truncate(note || '', 200) } }); } catch (e) { }
    return getGrant(datapath, g.id);
}

// ---------------------------------------------------------------------------
// checkAccess: connect-time decision used by relays / proxy / API.
// ctx: { user, userGroups, targetKind, targetRef, app, targetName, audit }
// ---------------------------------------------------------------------------
function checkAccess(datapath, ctx) {
    const user = ctx.user;
    if (user == null) return { allowed: false, gated: false, reason: 'unauthenticated', message: 'Not signed in.' };
    const res = resolveAccess(datapath, ctx);
    if (!res.gated) return { allowed: true, gated: false, grant: null, policy: null, source: res.source };
    const now = nowMs();
    const grant = activeGrant(datapath, user._id, ctx.targetKind, ctx.targetRef, now);
    if (grant != null) return { allowed: true, gated: true, grant: grant, policy: res.policy, source: res.source };
    const pending = pendingRequestFor(datapath, user._id, ctx.targetKind, ctx.targetRef);
    let message;
    if (pending != null) message = 'Your access request is pending approval (request #' + pending.id + ').';
    else message = 'Access requires an approved, time-bound grant. Request access to continue.';
    if (ctx.audit !== false) {
        try { ntv.writeAudit(datapath, { action: 'access-blocked', actor: user._id, actorName: user.name || '', ip: ctx.ip || '', kind: ctx.targetKind, ref: ctx.targetRef, detail: { targetName: ctx.targetName || ctx.targetRef, reason: pending ? 'pending-request' : 'no-grant' } }); } catch (e) { }
    }
    return { allowed: false, gated: true, grant: null, policy: res.policy, source: res.source, pending: pending ? { id: pending.id, createdAt: pending.createdAt } : null, reason: pending ? 'pending-request' : 'no-grant', message: message };
}

// ---------------------------------------------------------------------------
// Live session registry: expiry/revocation can disconnect active sessions.
// ---------------------------------------------------------------------------
const SESSIONS = new Map(); // token -> {token, userId, userName, targetKind, targetRef, targetName, grantId, startedAt, close}
function registerSession(info) {
    info = info || {};
    const token = 'as_' + crypto.randomBytes(8).toString('hex');
    SESSIONS.set(token, {
        token: token, userId: info.userId || '', userName: info.userName || '',
        targetKind: info.targetKind || '', targetRef: info.targetRef || '', targetName: info.targetName || '',
        grantId: info.grantId || null, ntbSid: info.ntbSid || null, startedAt: nowMs(), close: (typeof info.close === 'function') ? info.close : null
    });
    return token;
}
function unregisterSession(token) { if (token != null) SESSIONS.delete(token); }
function sessionCount() { return SESSIONS.size; }
function pruneSessions(pred) {
    let n = 0;
    if (typeof pred !== 'function') return 0;
    for (const token of Array.from(SESSIONS.keys())) {
        const s = SESSIONS.get(token);
        try { if ((s != null) && (pred(s) === true)) { SESSIONS.delete(token); n++; } } catch (e) { }
    }
    return n;
}

function kickForGrant(datapath, grant, reason, isRevoke) {
    let kicked = 0;
    const now = nowMs();
    const keys = Array.from(SESSIONS.keys());
    for (const token of keys) {
        const s = SESSIONS.get(token);
        if (s == null) continue;
        let match = false;
        if ((s.grantId != null) && (Number(s.grantId) === Number(grant.id))) match = true;
        else if ((s.userId === grant.userId) && (s.targetKind === grant.targetKind) && (s.targetRef === grant.targetRef)) {
            // Session not tied to a specific grant id: only kick if the user has
            // no other active grant for the same target.
            const other = (datapath != null) ? activeGrant(datapath, s.userId, s.targetKind, s.targetRef, now) : null;
            match = (other == null);
        }
        if (!match) continue;
        try { if (typeof s.close === 'function') s.close(reason || 'Access grant ended'); } catch (e) { }
        SESSIONS.delete(token);
        kicked++;
    }
    return kicked;
}

// ---------------------------------------------------------------------------
// Summary for the UI / API (caller supplies admin flag and names lookup)
// ---------------------------------------------------------------------------
function viewFor(datapath, user, opts) {
    opts = opts || {};
    const admin = isFullAdmin(user);
    const userId = user._id, userName = user.name || userId;
    const now = nowMs();
    const out = {
        serverTime: now,
        me: { id: userId, name: userName, isAdmin: admin },
        myRequests: listRequests(datapath, { userId: userId, limit: 50 }),
        myGrants: listGrants(datapath, { userId: userId, limit: 50 }),
        pending: [], grants: [], reviews: [], policies: null
    };
    if (admin) {
        out.pending = listRequests(datapath, { status: 'pending', limit: 200 });
        out.grants = listGrants(datapath, { limit: 200 });
        out.reviews = listGrants(datapath, { unreviewedOnly: true, limit: 100 });
        out.policies = {
            global: getPolicy(datapath, 'global', ''),
            rows: listPolicies(datapath)
        };
    }
    return out;
}

module.exports = {
    isFullAdmin: isFullAdmin,
    userGroupIds: userGroupIds,
    targetGroupIds: targetGroupIds,
    defaultPolicy: defaultPolicy,
    getPolicy: getPolicy,
    listPolicies: listPolicies,
    setPolicy: setPolicy,
    deletePolicy: deletePolicy,
    resolveAccess: resolveAccess,
    activeGrant: activeGrant,
    isGrantActive: isGrantActive,
    getRequest: getRequest,
    getGrant: getGrant,
    pendingRequestFor: pendingRequestFor,
    listRequests: listRequests,
    listGrants: listGrants,
    createRequest: createRequest,
    approveRequest: approveRequest,
    denyRequest: denyRequest,
    cancelRequest: cancelRequest,
    breakGlass: breakGlass,
    revokeGrant: revokeGrant,
    sweepExpired: sweepExpired,
    reviewGrant: reviewGrant,
    checkAccess: checkAccess,
    registerSession: registerSession,
    unregisterSession: unregisterSession,
    sessionCount: sessionCount,
    pruneSessions: pruneSessions,
    viewFor: viewFor
};

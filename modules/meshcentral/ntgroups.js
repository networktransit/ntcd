// NTCD Access Groups helpers.
// Group identity uses MeshCentral's native user groups (ugrp/...). Device and
// user membership live on those native objects; web-application membership is
// stored on each catalog entry in ntwebapps.json as app.groups = [ugrpId...].
'use strict';

function isFullAdmin(user) {
    return (user != null) && (user.siteadmin != null) && (Number(user.siteadmin) === 0xFFFFFFFF);
}

function isWebAppManager(user) {
    if ((user == null) || (user.siteadmin == null)) return false;
    const rights = Number(user.siteadmin);
    return (rights === 0xFFFFFFFF) || ((rights & 2) !== 0);
}

function userGroupIds(user) {
    const out = [];
    if ((user == null) || (user.links == null) || (typeof user.links !== 'object')) return out;
    for (const id in user.links) {
        if ((typeof id === 'string') && (id.indexOf('ugrp/') === 0)) out.push(id);
    }
    return out;
}

function normalizeGroups(groups) {
    const out = [], seen = {};
    if (!Array.isArray(groups)) return out;
    for (let i = 0; i < groups.length; i++) {
        const raw = groups[i];
        if (typeof raw !== 'string') continue;
        const id = raw.trim();
        if ((id.length < 8) || (id.length > 1024) || (id.indexOf('ugrp/') !== 0) || seen[id]) continue;
        seen[id] = true;
        out.push(id);
    }
    return out;
}

function appGroupIds(app) {
    return normalizeGroups(app && app.groups);
}

function canAccessApp(user, app) {
    if (user == null) return false;
    if (isFullAdmin(user)) return true;
    if (app == null) return false;
    const groups = appGroupIds(app);
    if (groups.length === 0) return false;
    const mine = userGroupIds(user);
    for (let i = 0; i < groups.length; i++) {
        if (mine.indexOf(groups[i]) >= 0) return true;
    }
    return false;
}

module.exports = {
    isFullAdmin: isFullAdmin,
    isWebAppManager: isWebAppManager,
    userGroupIds: userGroupIds,
    normalizeGroups: normalizeGroups,
    appGroupIds: appGroupIds,
    canAccessApp: canAccessApp
};

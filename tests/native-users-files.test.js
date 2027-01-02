'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

const custom = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
const native = fs.readFileSync('modules/meshcentral/views/default3.handlebars', 'utf8');

// The custom script must not rewrite native user-table headers or cells.
assert.doesNotMatch(custom, /processUsersList|__ntUsersQHHooked/);
assert.match(native, /"Device Groups"/);
assert.match(native, /i\.startsWith\('mesh\/'\)/);
assert.match(native, /showUserAdminDialog/);

const start = custom.indexOf('/* Accessibility labels only.');
const end = custom.indexOf('    /* MeshCentral\'s recording screen', start);
assert(start >= 0 && end > start);
const navigation = custom.slice(start, end);
assert.match(navigation, /LeftMenuMyFiles:\s*'My Files'/);
assert.doesNotMatch(navigation, /(?:LeftMenuMyFiles|MainMenuMyFiles)[^\n]*display\s*=/);
assert.doesNotMatch(navigation, /(?:item|control|topFiles)\.style\.display\s*=/);
assert.match(native, /QV\('LeftMenuMyFiles', siteRights & 8\)/);
assert.match(native, /QV\('MainMenuMyFiles', siteRights & 8\)/);
console.log('Native users and files tests passed.');

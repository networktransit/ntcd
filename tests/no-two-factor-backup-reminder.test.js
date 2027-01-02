'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const templates = [
    'modules/meshcentral/views/default.handlebars',
    'modules/meshcentral/views/default-min.handlebars',
    'modules/meshcentral/views/default3.handlebars',
    'modules/meshcentral/views/default3-min.handlebars'
];

test('the two-factor backup-code reminder notification is removed while backup-code management remains', () => {
    for (const rel of templates) {
        const text = fs.readFileSync(path.join(root, rel), 'utf8');
        assert.equal(text.includes('Please add two-factor backup codes'), false, `${rel}: reminder text removed`);
        assert.equal(text.includes('title:"Two factor authentication",tag:"backupcodes"'), false, `${rel}: minified reminder trigger removed`);
        assert.equal(text.includes("title: \"Two factor authentication\", tag: 'backupcodes'"), false, `${rel}: normal reminder trigger removed`);
        assert.match(text, /account_manageOtp\(0\)/, `${rel}: Manage backup codes link preserved`);
    }
});

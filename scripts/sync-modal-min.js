'use strict';
// Synchronize the shared modal lifecycle in the checked-in minified template.
// Other minified code is deliberately left untouched.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'modules/meshcentral/views/default3.handlebars'), 'utf8');
const targetPath = path.join(root, 'modules/meshcentral/views/default3-min.handlebars');
let target = fs.readFileSync(targetPath, 'utf8');
function section(text, start, end) {
    const a = text.indexOf(start), b = text.indexOf(end, a + start.length);
    if (a < 0 || b < 0 || text.indexOf(start, a + start.length) !== -1) throw new Error('Unexpected template structure: ' + start);
    return [a, b];
}
const [a, b] = section(source, '        function setModalContent(modalId', '        function copyAgentIdValue(');
const replacement = 'var ntModalRevision=0,ntNavigationRevision=0;\n' + source.slice(a, b).trimStart();
const [x, y] = section(target, 'function setModalContent(', 'function copyAgentIdValue(');
// Remove the prior generated revision declaration when run more than once.
const prefix = 'var ntModalRevision=0,ntNavigationRevision=0;\n';
const begin = target.slice(0, x).endsWith(prefix) ? x - prefix.length : x;
target = target.slice(0, begin) + replacement + target.slice(y);
function replaceOnce(before, after) {
    if (target.includes(after)) return;
    const i = target.indexOf(before);
    if (i < 0 || target.indexOf(before, i + before.length) >= 0) throw new Error('Unexpected minified template: ' + before);
    target = target.slice(0, i) + after + target.slice(i + before.length);
}
replaceOnce('function setDialogMode(e,t,n,o,i,s){', 'function setDialogMode(e,t,n,o,i,s){ntModalRevision++;');
replaceOnce('if(xxcurrentView!=e){', 'if(xxcurrentView!=e){ntNavigationRevision++;');
if (process.argv.includes('--check')) {
    if (target !== fs.readFileSync(targetPath, 'utf8')) throw new Error('Minified modal lifecycle is out of sync');
} else {
    fs.writeFileSync(targetPath, target);
}

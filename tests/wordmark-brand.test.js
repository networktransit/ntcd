const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', 'modules', 'meshcentral', 'public');
const js = fs.readFileSync(path.join(root, 'scripts/custom.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles/custom.css'), 'utf8');
const svg = fs.readFileSync(path.join(root, 'images/connect-wordmark-logo-resized.svg'), 'utf8');

test('login and admin use the supplied wordmark with an accessible name', () => {
    assert.match(svg, /viewBox="0 0 1200 449\.999984"/);
    assert.match(js, /wordmarkSrc = 'images\/connect-wordmark-logo-resized\.svg'/);
    assert.match(js, /picture\.alt = 'Connect Secure Access'/);
    assert.match(js, /brand\.innerHTML = '<img src="images\/connect-wordmark-logo-resized\.svg" alt="Connect Secure Access">'/);
    assert.match(js, /operatorBrand\.alt = 'Connect Secure Access'/);
    assert.match(js, /openLogin\(\);/);
});

test('the previous wordmark remains available', () => {
    assert.match(fs.readFileSync(path.join(root, 'images/connect-wordmark-logo.svg'), 'utf8'), /<svg\b/);
});

test('wordmarks retain a light backing and operator header suppresses old branding', () => {
    assert.match(css, /#ntAdminBrand img\s*\{[^}]*background:\s*#fff/s);
    assert.match(css, /#ntOperatorBrand\s*\{[^}]*background:\s*#fff/s);
    assert.match(css, /#masthead:has\(#ntOperatorBrand\)::before/);
    assert.match(css, /#masthead \.masthead-left:has\(#ntOperatorBrand\)::before/);
});

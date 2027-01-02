'use strict';
// Real Chrome tests for the Connect All Devices header, native page hooks and
// the preserved template accessibility/ARIA behavior in both default3 templates.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const customJs = fs.readFileSync(path.join(root, 'modules/meshcentral/public/scripts/custom.js'), 'utf8');
const customCss = fs.readFileSync(path.join(root, 'modules/meshcentral/public/styles/custom.css'), 'utf8');
const variants = [
    { name: 'default3', file: path.join(root, 'modules/meshcentral/views/default3.handlebars') },
    { name: 'default3-min', file: path.join(root, 'modules/meshcentral/views/default3-min.handlebars') }
];

function launch() {
    return chromium.launch({ headless: true, executablePath: CHROME });
}

function sourceOf(variant) {
    return fs.readFileSync(variant.file, 'utf8');
}

function tagWithId(source, tag, id) {
    const re = new RegExp('<' + tag + '\\b[^>]*\\bid=(?:"' + id + '"|' + id + '(?=[\\s/>]))[^>]*>');
    const match = source.match(re);
    assert(match, `${tag}#${id} not found`);
    return match[0];
}

function spanWithId(source, id) {
    const re = new RegExp('<span\\b[^>]*\\bid=(?:"' + id + '"|' + id + '(?=[\\s/>]))[^>]*>[\\s\\S]*?<\\/span>');
    const match = source.match(re);
    assert(match, `span#${id} not found`);
    return match[0];
}

function extractP1Title(source) {
    const startMatch = source.match(/<div\b[^>]*\bid="?p1title"?(?=[\s>])[^>]*>/);
    assert(startMatch, 'p1title not found');
    const start = startMatch.index;
    const rest = source.slice(start + startMatch[0].length);
    const toolbarMatch = rest.match(/<div\b[^>]*\bid="?devListToolbarSpan"?(?=[\s>])/);
    assert(toolbarMatch, 'devListToolbarSpan not found after p1title');
    const beforeToolbar = rest.slice(0, toolbarMatch.index);
    const close = beforeToolbar.lastIndexOf('</div>');
    assert(close >= 0, 'p1title closing tag not found');
    return source.slice(start, start + startMatch[0].length + close + '</div>'.length);
}

function extractPanel(source, id, nextId) {
    const startMatch = source.match(new RegExp('<div\\b[^>]*\\bid="?' + id + '"?(?=[\\s>])[^>]*>'));
    assert(startMatch, `#${id} not found`);
    const rest = source.slice(startMatch.index + startMatch[0].length);
    const endMatch = rest.match(new RegExp('<div\\b[^>]*\\bid="?' + nextId + '"?(?=[\\s>])'));
    assert(endMatch, `#${nextId} not found after #${id}`);
    return source.slice(startMatch.index, startMatch.index + startMatch[0].length + endMatch.index);
}

function extractTopbar(source) {
    const start = source.indexOf('<div id=topbar');
    assert(start >= 0, 'topbar not found');
    const rest = source.slice(start);
    const end = rest.search(/<div\b[^>]*\bid="?column_l"?(?=[\s>])/);
    assert(end > 0, 'column_l not found after topbar');
    return rest.slice(0, end);
}

function extractBodyPrefix(source) {
    const bodyTag = source.match(/<body\b[^>]*>/);
    assert(bodyTag, 'body tag not found');
    const afterBody = source.slice(bodyTag.index + bodyTag[0].length);
    const firstScript = afterBody.indexOf('<script');
    assert(firstScript >= 0, 'first script after body not found');
    return { bodyTag: bodyTag[0], prefix: afterBody.slice(0, firstScript) };
}

function jsFunction(source, name, next) {
    const start = source.indexOf(`function ${name}(`);
    assert(start >= 0, `function ${name} not found`);
    const end = source.indexOf(`function ${next}(`, start + 1);
    assert(end > start, `function ${next} not found after ${name}`);
    return source.slice(start, end);
}

async function routeFixture(page) {
    await page.route('http://fixture.invalid/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '' }));
}

test('All Devices header keeps #p1title > .fs-4 with readable eyebrow above the page title in both templates', async () => {
    const browser = await launch();
    try {
        for (const variant of variants) {
            const source = sourceOf(variant);
            const p1title = extractP1Title(source);
            // Both class names are literal in the template and in the same order as the rendered DOM.
            assert.match(p1title, /<span class="nt-summary-eyebrow nt-all-devices-eyebrow">YOUR COMMAND CENTER<\/span>/, `${variant.name} eyebrow markup`);
            assert.match(p1title, /<span class="nt-device-page-title">My Devices<\/span>/, `${variant.name} title markup`);
            assert(p1title.indexOf('nt-all-devices-eyebrow') < p1title.indexOf('nt-device-page-title'), `${variant.name} eyebrow precedes title`);

            const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
            try {
                await routeFixture(page);
                await page.setContent(`<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"><style>${customCss}</style></head><body class="nt-full-admin">${p1title}</body></html>`);
                const state = await page.evaluate(() => {
                    const p1 = document.getElementById('p1title');
                    const fs4 = p1.querySelector(':scope > .fs-4');
                    const eyebrow = fs4.querySelector('.nt-all-devices-eyebrow');
                    const title = fs4.querySelector('.nt-device-page-title');
                    const add = fs4.querySelector('#AddDevicesButton');

                    function parseColor(value) {
                        const match = value.match(/rgba?\(([^)]+)\)/);
                        if (!match) return null;
                        const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
                        return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
                    }
                    function effectiveBackground(el) {
                        for (let node = el; node; node = node.parentElement) {
                            const color = parseColor(getComputedStyle(node).backgroundColor);
                            if (color && color.a > 0) return color;
                        }
                        return { r: 255, g: 255, b: 255, a: 1 };
                    }
                    function channel(value) {
                        const v = value / 255;
                        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
                    }
                    function luminance(color) {
                        return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
                    }
                    function contrast(a, b) {
                        const x = luminance(a), y = luminance(b);
                        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
                    }

                    const style = getComputedStyle(eyebrow);
                    const eyebrowRect = eyebrow.getBoundingClientRect();
                    const titleRect = title.getBoundingClientRect();
                    return {
                        p1Children: Array.from(p1.children).map(el => el.id || el.className),
                        fs4IsDirectChild: fs4.parentElement === p1,
                        fs4Children: Array.from(fs4.children).map(el => el.id || el.className),
                        fs4DirectText: Array.from(fs4.childNodes).filter(n => n.nodeType === 3 && n.nodeValue.trim()).map(n => n.nodeValue),
                        eyebrowText: eyebrow.textContent.trim(),
                        eyebrowClasses: Array.from(eyebrow.classList),
                        titleText: title.textContent.trim(),
                        addParentIsFs4: add.parentElement === fs4,
                        addOnclick: add.getAttribute('onclick'),
                        p1titleIds: Array.from(document.querySelectorAll('[id]')).map(el => el.id),
                        eyebrowDisplay: style.display,
                        eyebrowVisibility: style.visibility,
                        eyebrowOpacity: Number(style.opacity),
                        eyebrowFontSize: parseFloat(style.fontSize),
                        eyebrowContrast: contrast(parseColor(style.color), effectiveBackground(eyebrow)),
                        eyebrowRect: { top: eyebrowRect.top, bottom: eyebrowRect.bottom, width: eyebrowRect.width, height: eyebrowRect.height },
                        titleRect: { top: titleRect.top, bottom: titleRect.bottom, width: titleRect.width, height: titleRect.height }
                    };
                });

                assert.equal(state.fs4IsDirectChild, true, `${variant.name} #p1title > .fs-4 direct child`);
                assert.deepEqual(state.p1Children, ['fs-4 fw-bold', 'devListToolbarViewIcons'], `${variant.name} p1title direct children`);
                assert.deepEqual(state.fs4Children, ['nt-summary-eyebrow nt-all-devices-eyebrow', 'nt-device-page-title', 'AddDevicesButton'], `${variant.name} fs-4 children order`);
                assert.deepEqual(state.fs4DirectText, [], `${variant.name} no literal title text outside the title span`);
                assert.equal(state.eyebrowText, 'YOUR COMMAND CENTER', `${variant.name} eyebrow text`);
                assert.deepEqual(state.eyebrowClasses, ['nt-summary-eyebrow', 'nt-all-devices-eyebrow'], `${variant.name} eyebrow classes`);
                assert.equal(state.titleText, 'My Devices', `${variant.name} initial title`);
                assert.equal(state.addParentIsFs4, true, `${variant.name} AddDevicesButton remains inside .fs-4`);
                assert.equal(state.addOnclick, 'showAddDevicesDialog()', `${variant.name} AddDevicesButton handler preserved`);
                const expectedIds = ['AddDevicesButton', 'devListToolbarViewIcons', 'devViewButton1', 'devViewButton2', 'devViewButton3', 'devViewButton4', 'devViewButton5', 'devViewPageButton1', 'devViewPageButton2', 'devViewPageButton3', 'devViewPageButton4', 'devViewPageState', 'p1title'];
                assert.deepEqual(state.p1titleIds.slice().sort(), expectedIds, `${variant.name} p1title IDs preserved without duplicates`);
                assert.notEqual(state.eyebrowDisplay, 'none', `${variant.name} eyebrow displayed`);
                assert.notEqual(state.eyebrowVisibility, 'hidden', `${variant.name} eyebrow visible`);
                assert.ok(state.eyebrowOpacity > 0, `${variant.name} eyebrow opaque`);
                assert.ok(state.eyebrowFontSize >= 12, `${variant.name} eyebrow readable size (${state.eyebrowFontSize}px)`);
                assert.ok(state.eyebrowContrast >= 4.5, `${variant.name} eyebrow contrast (${state.eyebrowContrast.toFixed(2)})`);
                assert.ok(state.eyebrowRect.width > 0 && state.eyebrowRect.height > 0, `${variant.name} eyebrow has a rendered box`);
                assert.ok(state.titleRect.width > 0 && state.titleRect.height > 0, `${variant.name} title has a rendered box`);
                assert.ok(state.eyebrowRect.bottom <= state.titleRect.top + 1, `${variant.name} eyebrow is positioned above the title (${JSON.stringify({ eyebrow: state.eyebrowRect, title: state.titleRect })})`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('Native pages keep their native markup and gain only the .nt-native-page container class', async () => {
    const browser = await launch();
    try {
        for (const variant of variants) {
            const source = sourceOf(variant);
            for (const marker of ['nt-all-devices-eyebrow', 'nt-device-page-title']) {
                assert.equal(source.split(marker).length - 1, 1, `${variant.name} single ${marker}`);
            }
            for (const id of ['p2', 'p4', 'p5', 'p6']) {
                const re = new RegExp('<div\\b[^>]*\\bid="?' + id + '"?(?=[\\s>])[^>]*>', 'g');
                const matches = source.match(re) || [];
                assert.equal(matches.length, 1, `${variant.name} single top-level #${id} container`);
                assert.match(matches[0], /class="?(?:[^">]*\s)?nt-native-page(?:\s[^">]*)?"?(?=[\s>])/, `${variant.name} #${id} has nt-native-page class`);
            }
            const blocks = extractPanel(source, 'p2', 'p3') + extractPanel(source, 'p4', 'p5') +
                extractPanel(source, 'p5', 'p6') + extractPanel(source, 'p6', 'p10');

            const page = await browser.newPage();
            try {
                await routeFixture(page);
                await page.setContent(`<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"></head><body>${blocks}</body></html>`);
                const state = await page.evaluate(() => {
                    const panel = id => {
                        const el = document.getElementById(id);
                        return el ? { classes: Array.from(el.classList), display: el.style.display, parent: el.parentElement.tagName } : null;
                    };
                    const ids = Array.from(document.querySelectorAll('[id]')).map(el => el.id);
                    return {
                        panels: { p2: panel('p2'), p4: panel('p4'), p5: panel('p5'), p6: panel('p6') },
                        duplicateIds: ids.filter((id, index) => ids.indexOf(id) !== index),
                        p2Title: document.querySelector('#p2title h1').textContent.trim(),
                        p2ImageHandler: document.getElementById('p2AccountImage').getAttribute('onclick'),
                        p2Meshes: !!document.getElementById('p2meshes'),
                        p4Title: document.querySelector('#p4title > .fs-4').textContent.trim(),
                        p4TitleDirect: document.querySelector('#p4title > .fs-4').parentElement.id,
                        p4Toolbar: !!document.getElementById('p4toolbarActions'),
                        p4SelectAll: document.getElementById('UsersSelectAllButton').getAttribute('onclick'),
                        p4NewAccount: document.getElementById('UserNewAccountButton').getAttribute('onclick'),
                        p4SearchLabel: document.getElementById('UserSearchInput').getAttribute('aria-label'),
                        p4Users: !!document.getElementById('p3users'),
                        p5Title: document.querySelector('#p5title > .fs-4').textContent.trim(),
                        p5FolderUp: document.getElementById('p5FolderUp').getAttribute('onclick'),
                        p5Upload: document.getElementById('p5UploadButton').getAttribute('onclick'),
                        p5Files: !!document.getElementById('p5files'),
                        p6Title: document.querySelector('#p6title > .fs-4').textContent.trim(),
                        p6ServerIcon: (() => {
                            const icon = document.querySelector('#p6title .nt-server-icon');
                            const fa = icon && icon.querySelector('i');
                            return icon ? { ariaHidden: icon.getAttribute('aria-hidden'), fa: fa && fa.className } : null;
                        })(),
                        p6LegacyMainMesh: !!document.getElementById('MainMeshImage'),
                        p6ServerActions: !!document.getElementById('p2ServerActions'),
                        p6BackupHandler: document.querySelector('#p2ServerActions [onclick*="server_showBackupDlg"]') !== null
                    };
                });

                for (const id of ['p2', 'p4', 'p5', 'p6']) {
                    assert.deepEqual(state.panels[id], { classes: ['nt-native-page'], display: 'none', parent: 'BODY' }, `${variant.name} #${id} native container`);
                }
                assert.deepEqual(state.duplicateIds, [], `${variant.name} native panels have no duplicate IDs`);
                const handler = value => String(value || '').replace(/;+$/, '');
                assert.equal(state.p2Title, 'My Account', `${variant.name} p2 title`);
                assert.equal(handler(state.p2ImageHandler), 'account_manageImage(0)', `${variant.name} p2 image handler`);
                assert.equal(state.p2Meshes, true, `${variant.name} p2 meshes container`);
                assert.equal(state.p4Title, 'Users Account', `${variant.name} p4title .fs-4 text`);
                assert.equal(state.p4TitleDirect, 'p4title', `${variant.name} p4title .fs-4 direct child`);
                assert.equal(state.p4Toolbar, true, `${variant.name} p4 toolbar`);
                assert.equal(handler(state.p4SelectAll), 'p3usersSelectallButtonFunction()', `${variant.name} p4 select-all handler`);
                assert.equal(handler(state.p4NewAccount), 'showCreateNewAccountDialog()', `${variant.name} p4 new account handler`);
                assert.equal(state.p4SearchLabel, 'Filter users', `${variant.name} p4 search label`);
                assert.equal(state.p4Users, true, `${variant.name} p4 users container`);
                assert.equal(state.p5Title, 'My Files', `${variant.name} p5 title`);
                assert.equal(handler(state.p5FolderUp), 'return p5folderup()', `${variant.name} p5 folder-up handler`);
                assert.equal(handler(state.p5Upload), 'p5uploadFile()', `${variant.name} p5 upload handler`);
                assert.equal(state.p5Files, true, `${variant.name} p5 files container`);
                assert.equal(state.p6Title, 'My Server', `${variant.name} p6 title`);
                assert.deepEqual(state.p6ServerIcon, { ariaHidden: 'true', fa: 'fa-solid fa-server' }, `${variant.name} p6 server icon`);
                assert.equal(state.p6LegacyMainMesh, false, `${variant.name} p6 legacy mesh image removed`);
                assert.equal(state.p6ServerActions, true, `${variant.name} p6 server actions`);
                assert.equal(state.p6BackupHandler, true, `${variant.name} p6 backup handler`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('Custom header actions still insert as direct children of the same .fs-4 container', async () => {
    const browser = await launch();
    try {
        const installAddDevicesEntry = jsFunction(customJs, 'installAddDevicesEntry', 'installOperatorPreviewGate');
        const installEnforcementButton = jsFunction(customJs, 'installEnforcementButton', 'showEnforcementCommand');
        const installAddGroupButton = jsFunction(customJs, 'installAddGroupButton', 'currentCreateAccountRole');
        const applyDevicePageHeading = jsFunction(customJs, 'applyDevicePageHeading', 'fmtServerStatBytes');
        for (const variant of variants) {
            const source = sourceOf(variant);
            const p1title = extractP1Title(source);
            const page = await browser.newPage();
            try {
                await page.setContent(`<!doctype html><html lang="en"><body>${p1title}</body></html>`);
                await page.addScriptTag({ content: `
                    window.userinfo = { siteadmin: 0xFFFFFFFF };
                    var __isAdmin = true;
                    function isAdminUser() { return __isAdmin; }
                    function isFullAdmin() { return true; }
                    function openGroupManager() {}
                    function showEnforcementCommand() {}
                    function ntShowAddDevicesDialog() {}
                    ${installAddDevicesEntry}
                    ${installEnforcementButton}
                    ${installAddGroupButton}
                    ${applyDevicePageHeading}
                    installAddDevicesEntry();
                    installEnforcementButton();
                    installAddGroupButton();
                ` });
                const state = await page.evaluate(() => {
                    const p1 = document.getElementById('p1title');
                    const fs4 = p1.querySelector(':scope > .fs-4');
                    const buttons = Array.from(fs4.querySelectorAll('button'));
                    const ids = Array.from(document.querySelectorAll('[id]')).map(el => el.id);
                    return {
                        p1Children: Array.from(p1.children).map(el => el.id || el.className),
                        buttons: buttons.map(button => button.id),
                        allButtonsDirect: buttons.every(button => button.parentElement === fs4),
                        addParentIsFs4: document.getElementById('AddDevicesButton').parentElement === fs4,
                        duplicateIds: ids.filter((id, index) => ids.indexOf(id) !== index)
                    };
                });
                assert.deepEqual(state.p1Children, ['fs-4 fw-bold', 'devListToolbarViewIcons'], `${variant.name} p1title structure unchanged after inserts`);
                assert.deepEqual(state.buttons.sort(), ['AddDevicesButton', 'ntAddGroupButton', 'ntAgentInstallerButton', 'ntEnforceCmdButton'], `${variant.name} header buttons`);
                assert.equal(state.allButtonsDirect, true, `${variant.name} every header action is a direct child of .fs-4`);
                assert.equal(state.addParentIsFs4, true, `${variant.name} AddDevicesButton parent is .fs-4`);
                assert.deepEqual(state.duplicateIds, [], `${variant.name} no duplicate IDs after button inserts`);

                const headings = await page.evaluate(() => {
                    function read() {
                        const p1title = document.getElementById('p1title');
                        const fs4 = p1title.querySelector(':scope > .fs-4');
                        return {
                            eyebrow: fs4.querySelector('.nt-all-devices-eyebrow').textContent.trim(),
                            title: fs4.querySelector('.nt-device-page-title').textContent.trim(),
                            directText: Array.from(fs4.childNodes).filter(n => n.nodeType === 3 && n.nodeValue.trim()).map(n => n.nodeValue),
                            buttons: Array.from(fs4.querySelectorAll('button')).map(button => button.id).sort(),
                            fs4Direct: fs4.parentElement === p1title
                        };
                    }
                    __isAdmin = true;
                    applyDevicePageHeading();
                    const admin = read();
                    __isAdmin = false;
                    applyDevicePageHeading();
                    const user = read();
                    return { admin, user };
                });
                for (const [role, expectedTitle] of [['admin', 'All Devices'], ['user', 'My Devices']]) {
                    const heading = headings[role];
                    assert.equal(heading.eyebrow, 'YOUR COMMAND CENTER', `${variant.name} ${role} heading preserves eyebrow`);
                    assert.equal(heading.title, expectedTitle, `${variant.name} ${role} heading updates title span only`);
                    assert.deepEqual(heading.directText, [], `${variant.name} ${role} heading adds no direct text node`);
                    assert.deepEqual(heading.buttons, ['AddDevicesButton', 'ntAddGroupButton', 'ntAgentInstallerButton', 'ntEnforceCmdButton'], `${variant.name} ${role} heading preserves buttons`);
                    assert.equal(heading.fs4Direct, true, `${variant.name} ${role} heading keeps .fs-4 direct child`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('Skip link, landmarks and notification semantics remain intact in both templates', async () => {
    const browser = await launch();
    try {
        for (const variant of variants) {
            const source = sourceOf(variant);
            const { bodyTag, prefix } = extractBodyPrefix(source);
            const skipLink = '<a class="nt-skip-link" href="#column_l">Skip to main content</a>';
            assert.ok(prefix.includes(skipLink), `${variant.name} skip link directly after body tag`);
            assert.equal(source.split('class="nt-skip-link"').length - 1, 1, `${variant.name} single skip link`);

            const masthead = tagWithId(source, 'div', 'masthead');
            const nav = source.match(/<nav\b[^>]*>/);
            assert(nav, `${variant.name} nav landmark`);
            const column = tagWithId(source, 'div', 'column_l');
            const footer = tagWithId(source, 'div', 'footer');
            assert.match(masthead, /role="?banner"?/, `${variant.name} masthead banner`);
            assert.match(nav[0], /aria-label="?Primary"?/, `${variant.name} nav label`);
            assert.match(column, /role="?main"?/, `${variant.name} column main`);
            assert.match(column, /tabindex="?-1"?/, `${variant.name} column tabindex`);
            assert.match(footer, /role="?contentinfo"?/, `${variant.name} footer contentinfo`);
            assert.equal((source.match(/<nav\b/g) || []).length, 1, `${variant.name} single nav`);
            assert.equal((source.match(/role="banner"/g) || []).length, 1, `${variant.name} single banner`);
            assert.equal((source.match(/role="main"/g) || []).length, 1, `${variant.name} single main`);
            assert.equal((source.match(/role="contentinfo"/g) || []).length, 1, `${variant.name} single contentinfo`);

            const notifiyBox = tagWithId(source, 'div', 'notifiyBox');
            assert.match(notifiyBox, /role="?status"?/, `${variant.name} notifiyBox role=status`);
            assert.match(notifiyBox, /aria-live="?polite"?/, `${variant.name} notifiyBox aria-live`);
            assert.match(notifiyBox, /aria-label="?Notifications"?/, `${variant.name} notifiyBox label`);

            const page = await browser.newPage();
            try {
                await page.setContent(`<!doctype html><html lang="en"><head></head>${bodyTag}${prefix}
                    <div id="masthead" role="banner"></div>
                    <nav aria-label="Primary"></nav>
                    <div id="column_l" role="main" tabindex="-1"></div>
                    <div id="footer" role="contentinfo"></div>
                    ${notifiyBox}
                </body></html>`);
                const state = await page.evaluate(() => {
                    const first = document.body.firstElementChild;
                    const box = document.getElementById('notifiyBox');
                    return {
                        firstTag: first.tagName,
                        firstClass: first.className,
                        firstHref: first.getAttribute('href'),
                        firstText: first.textContent.trim(),
                        skipCount: document.querySelectorAll('.nt-skip-link').length,
                        mastheadRole: document.getElementById('masthead').getAttribute('role'),
                        navLabel: document.querySelector('nav').getAttribute('aria-label'),
                        columnRole: document.getElementById('column_l').getAttribute('role'),
                        columnTabIndex: document.getElementById('column_l').getAttribute('tabindex'),
                        footerRole: document.getElementById('footer').getAttribute('role'),
                        notifiyRole: box.getAttribute('role'),
                        notifiyLive: box.getAttribute('aria-live'),
                        notifiyLabel: box.getAttribute('aria-label')
                    };
                });
                assert.equal(state.firstTag, 'A', `${variant.name} skip link is first body element`);
                assert.equal(state.firstClass, 'nt-skip-link', `${variant.name} skip link class`);
                assert.equal(state.firstHref, '#column_l', `${variant.name} skip link target`);
                assert.equal(state.firstText, 'Skip to main content', `${variant.name} skip link text`);
                assert.equal(state.skipCount, 1, `${variant.name} one skip link`);
                assert.equal(state.mastheadRole, 'banner', `${variant.name} rendered masthead banner`);
                assert.equal(state.navLabel, 'Primary', `${variant.name} rendered nav label`);
                assert.equal(state.columnRole, 'main', `${variant.name} rendered column main`);
                assert.equal(state.columnTabIndex, '-1', `${variant.name} rendered column tabindex`);
                assert.equal(state.footerRole, 'contentinfo', `${variant.name} rendered footer contentinfo`);
                assert.equal(state.notifiyRole, 'status', `${variant.name} rendered notification role`);
                assert.equal(state.notifiyLive, 'polite', `${variant.name} rendered notification aria-live`);
                assert.equal(state.notifiyLabel, 'Notifications', `${variant.name} rendered notification label`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('View buttons and the lazy AMT Commander iframe remain intact in both templates', async () => {
    const browser = await launch();
    try {
        for (const variant of variants) {
            const source = sourceOf(variant);
            const ids = [1, 2, 3, 4, 5];
            const names = { 1: 'Columns', 2: 'List', 3: 'Desktops Fixed Width', 4: 'Map', 5: 'Desktops' };
            const markers = ids.map(id => spanWithId(source, 'devViewButton' + id)).join('');

            const iframeTag = tagWithId(source, 'iframe', 'p14iframe');
            assert.match(iframeTag, /\bsrc="about:blank"/, `${variant.name} p14iframe starts at about:blank`);
            assert.equal(iframeTag.includes('commander.ashx'), false, `${variant.name} p14iframe has no eager commander src`);
            const loadAmtCommander = jsFunction(source, 'loadAmtCommander', 'setupAmtCommanderFrame').replace(/\{\{\{domainurl\}\}\}/g, '/');

            const page = await browser.newPage();
            try {
                await routeFixture(page);
                await page.setContent(`<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"></head><body><div id="viewButtons">${markers}</div>${iframeTag}</body></html>`);
                await page.addScriptTag({ content: `
                    window.calls = [];
                    function onDeviceViewChange(n) { window.calls.push(n); }
                ` });
                await page.evaluate(() => {
                    for (let i = 1; i <= 5; i++) document.getElementById('devViewButton' + i).style.display = '';
                });

                for (const id of ids) {
                    const button = page.locator('#devViewButton' + id);
                    assert.equal(await button.getAttribute('role'), 'button', `${variant.name} devViewButton${id} role`);
                    assert.equal(await button.getAttribute('tabindex'), '0', `${variant.name} devViewButton${id} tabindex`);
                    assert.equal(await button.getAttribute('aria-label'), names[id], `${variant.name} devViewButton${id} aria-label`);
                    assert.equal(await button.getAttribute('onkeypress'), null, `${variant.name} devViewButton${id} no duplicate onkeypress`);
                    const keydown = await button.getAttribute('onkeydown');
                    assert.match(keydown, /event\.key === 'Enter'/, `${variant.name} devViewButton${id} Enter handler`);
                    assert.match(keydown, /event\.key === ' '/, `${variant.name} devViewButton${id} Space handler`);
                    assert.match(keydown, /!event\.repeat/, `${variant.name} devViewButton${id} repeat guard`);
                    assert.match(keydown, /event\.preventDefault\(\)/, `${variant.name} devViewButton${id} preventDefault`);

                    for (const key of ['Enter', 'Space']) {
                        await page.evaluate(() => { window.calls = []; });
                        await button.focus();
                        await page.keyboard.press(key);
                        assert.deepEqual(await page.evaluate(() => window.calls), [id], `${variant.name} devViewButton${id} ${key} activates once`);
                    }
                }

                const requests = [];
                page.on('request', request => requests.push(request.url()));
                assert.equal(await page.locator('#p14iframe').getAttribute('src'), 'about:blank', `${variant.name} rendered iframe initially about:blank`);
                assert.equal(requests.some(url => url.includes('commander.ashx')), false, `${variant.name} no commander request before demand`);
                await page.addScriptTag({ content: `
                    var p14CommanderLoaded = false;
                    function Q(id) { return document.getElementById(id); }
                    function setupAmtCommanderFrame() {}
                    ${loadAmtCommander}
                ` });
                const commanderRequest = page.waitForRequest(request => request.url().endsWith('/commander.ashx'));
                await page.evaluate(() => { loadAmtCommander(); loadAmtCommander(); });
                await commanderRequest;
                assert.equal(await page.locator('#p14iframe').getAttribute('src'), '/commander.ashx', `${variant.name} iframe loaded on demand`);
                await page.waitForTimeout(50);
                assert.equal(requests.filter(url => url.endsWith('/commander.ashx')).length, 1, `${variant.name} one on-demand commander request`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('Native submenu tab ARIA and Toggle Light Mode behavior remain intact in both templates', async () => {
    const browser = await launch();
    try {
        for (const variant of variants) {
            const source = sourceOf(variant);
            const topbar = extractTopbar(source);
            const goStart = source.indexOf('function go(');
            const goEnd = source.indexOf('function updatePluginList(', goStart);
            assert(goStart >= 0 && goEnd > goStart, `${variant.name} go function`);
            const goSource = source.slice(goStart, goEnd);
            assert.match(goSource, /aria-selected/, `${variant.name} go syncs aria-selected`);

            const toggleMatch = source.match(/<div\b[^>]*\bid=(?:"toggleNightMenuItem"|toggleNightMenuItem)[^>]*>/);
            assert(toggleMatch, `${variant.name} toggleNightMenuItem markup`);
            assert.match(toggleMatch[0], /style="display:none"|style=display:none/, `${variant.name} toggle hidden by default`);
            assert.match(toggleMatch[0], /class="userDropdownMenuItem"|class=userDropdownMenuItem/, `${variant.name} toggle menu class`);
            assert.match(toggleMatch[0], /data-action="toggle-night"|data-action=toggle-night/, `${variant.name} toggle action`);
            const nightHelpers = jsFunction(source, 'isConnectManagedRole', 'updateNightModeIcon');
            assert.match(nightHelpers, /function updateNightModeMenuItem\(/, `${variant.name} night helper includes updateNightModeMenuItem`);

            const page = await browser.newPage();
            try {
                await routeFixture(page);
                await page.setContent(`<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"></head><body>${topbar}${toggleMatch[0]}</div></body></html>`);
                const submenu = await page.evaluate(() => {
                    const tablists = Array.from(document.querySelectorAll('[role="tablist"]')).map(el => el.id).sort();
                    const tabs = Array.from(document.querySelectorAll('[role="tab"]')).map(el => ({ id: el.id, selected: el.getAttribute('aria-selected') }));
                    return { tablists, tabs };
                });
                assert.deepEqual(submenu.tablists, ['EventsSubMenu', 'MainSubMenu', 'MeshSubMenu', 'ServerSubMenu', 'UserSubMenu', 'UsersSubMenu'], `${variant.name} native submenu tablists`);
                assert.equal(submenu.tabs.length, 24, `${variant.name} 24 native submenu tabs`);
                for (const tab of submenu.tabs) {
                    assert.equal(tab.selected, 'false', `${variant.name} #${tab.id} starts aria-selected=false`);
                }

                await page.addScriptTag({ content: `
                    var userinfo = null, features2 = 0;
                    function Q(id) { return document.getElementById(id); }
                    function QV(id, visible) { var el = Q(id); if (el) el.style.display = visible ? '' : 'none'; }
                    ${nightHelpers}
                    window.syncNight = function (role, flags) {
                        userinfo = role === null ? null : { siteadmin: role };
                        features2 = flags || 0;
                        updateNightModeMenuItem();
                        var item = document.getElementById('toggleNightMenuItem');
                        return { display: item.style.display, ariaHidden: item.getAttribute('aria-hidden') };
                    };
                ` });
                for (const role of [0xFFFFFFFF, 0, 2560]) {
                    const state = await page.evaluate(r => window.syncNight(r, 0), role);
                    assert.equal(state.display, 'none', `${variant.name} Connect role ${role} hides night toggle`);
                    assert.equal(state.ariaHidden, 'true', `${variant.name} Connect role ${role} sets aria-hidden`);
                }
                const nativeRole = await page.evaluate(() => window.syncNight(2, 0));
                assert.equal(nativeRole.display, '', `${variant.name} native role keeps night toggle`);
                assert.equal(nativeRole.ariaHidden, null, `${variant.name} native role removes aria-hidden`);
                const unknownRole = await page.evaluate(() => window.syncNight(null, 0));
                assert.equal(unknownRole.display, 'none', `${variant.name} unknown role hides night toggle`);
                for (const flag of [0x00100000, 0x00200000]) {
                    const permanent = await page.evaluate(f => window.syncNight(2, f), flag);
                    assert.equal(permanent.display, 'none', `${variant.name} permanent mode ${flag} hides night toggle`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('default3 and default3-min expose the same header, native and accessibility semantics', async () => {
    const browser = await launch();
    const descriptors = {};
    try {
        for (const variant of variants) {
            const source = sourceOf(variant);
            const { prefix } = extractBodyPrefix(source);
            const skipLink = prefix.match(/<a\b[^>]*class="nt-skip-link"[^>]*>[\s\S]*?<\/a>/);
            assert(skipLink, `${variant.name} skip link markup`);
            const p1title = extractP1Title(source);
            const blocks = extractPanel(source, 'p2', 'p3') + extractPanel(source, 'p4', 'p5') +
                extractPanel(source, 'p5', 'p6') + extractPanel(source, 'p6', 'p10');
            const topbar = extractTopbar(source);
            const notifiyBox = tagWithId(source, 'div', 'notifiyBox');
            const toggle = source.match(/<div\b[^>]*\bid=(?:"toggleNightMenuItem"|toggleNightMenuItem)[^>]*>/)[0];
            const iframe = tagWithId(source, 'iframe', 'p14iframe');
            const masthead = tagWithId(source, 'div', 'masthead');
            const column = tagWithId(source, 'div', 'column_l');
            const footer = tagWithId(source, 'div', 'footer');
            const nav = source.match(/<nav\b[^>]*>/)[0];

            const page = await browser.newPage();
            try {
                await routeFixture(page);
                await page.setContent(`<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"></head><body>
                    ${skipLink[0]}${notifiyBox}${p1title}${masthead}</div>${nav}</nav>${column}</div>${footer}</div>${iframe}</iframe>${topbar}${blocks}${toggle}</div>
                </body></html>`);
                descriptors[variant.name] = await page.evaluate(() => {
                    const attrs = (el, names) => {
                        const out = {};
                        for (const name of names) if (el.hasAttribute(name)) out[name] = el.getAttribute(name);
                        return out;
                    };
                    function tree(el) {
                        return Array.from(el.children).map(child => ({
                            tag: child.tagName,
                            id: child.id,
                            classes: Array.from(child.classList).sort(),
                            text: child.children.length ? null : child.textContent.trim(),
                            // Minified upstream page-button handlers use a shorter but equivalent onkeypress expression;
                            // parity compares the shared semantic attributes and our keydown/keyboard attributes.
                            attrs: attrs(child, ['type', 'title', 'onclick', 'onkeydown', 'role', 'tabindex', 'aria-label', 'aria-selected', 'href', 'src']),
                            children: child.children.length ? tree(child) : []
                        }));
                    }
                    const p1 = document.getElementById('p1title');
                    const panels = {};
                    for (const id of ['p2', 'p4', 'p5', 'p6']) {
                        const el = document.getElementById(id);
                        panels[id] = { classes: Array.from(el.classList).sort(), display: el.style.display };
                    }
                    return {
                        skipLink: tree(document.body).find(node => node.classes.includes('nt-skip-link')),
                        p1title: tree(p1),
                        nativePanels: panels,
                        p4Title: document.querySelector('#p4title > .fs-4').textContent.trim(),
                        landmarks: {
                            masthead: attrs(document.getElementById('masthead'), ['role']),
                            nav: attrs(document.querySelector('nav'), ['aria-label']),
                            column: attrs(document.getElementById('column_l'), ['role', 'tabindex']),
                            footer: attrs(document.getElementById('footer'), ['role'])
                        },
                        p14iframe: attrs(document.getElementById('p14iframe'), ['src', 'title']),
                        notifiyBox: attrs(document.getElementById('notifiyBox'), ['role', 'aria-live', 'aria-label']),
                        toggleNight: {
                            classes: Array.from(document.getElementById('toggleNightMenuItem').classList).sort(),
                            attrs: attrs(document.getElementById('toggleNightMenuItem'), ['style', 'data-action'])
                        },
                        viewButtons: [1, 2, 3, 4, 5].map(id => {
                            const el = document.getElementById('devViewButton' + id);
                            return { id, attrs: attrs(el, ['role', 'tabindex', 'aria-label', 'title', 'onclick', 'onkeydown', 'onkeypress']) };
                        }),
                        tablists: Array.from(document.querySelectorAll('[role="tablist"]')).map(el => el.id).sort(),
                        tabs: Array.from(document.querySelectorAll('[role="tab"]')).map(el => ({ id: el.id, selected: el.getAttribute('aria-selected') }))
                    };
                });
            } finally {
                await page.close();
            }
        }
        assert.deepEqual(descriptors['default3-min'], descriptors.default3, 'default3-min matches default3 markup semantics');
    } finally {
        await browser.close();
    }
});

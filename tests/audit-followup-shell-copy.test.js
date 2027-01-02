'use strict';
// Real Chrome tests for sidebar DOM order, report font stack and Users Account title.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const customJs = fs.readFileSync(path.join(root, 'modules/meshcentral/public/scripts/custom.js'), 'utf8');
const customCss = fs.readFileSync(path.join(root, 'modules/meshcentral/public/styles/custom.css'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const variants = [
    { name: 'default3', file: path.join(root, 'modules/meshcentral/views/default3.handlebars') },
    { name: 'default3-min', file: path.join(root, 'modules/meshcentral/views/default3-min.handlebars') }
];

const expectedSidebarOrder = [
    'ntAdminNavWorkspace',
    'LeftMenuMyDevices', 'LeftMenuMyEvents', 'LeftMenuRecordedEvents', 'LeftMenuMyFiles',
    'ntAdminNavManage',
    'LeftMenuSessionPolicy', 'LeftMenuLiveSessions',
    'LeftMenuVault', 'LeftMenuAccess', 'LeftMenuMyUsers', 'LeftMenuSettings',
    'LeftMenuMyAccount', 'LeftMenuMyServer'
];

const expectedOrders = {
    ntAdminNavWorkspace: '0',
    LeftMenuMyDevices: '1',
    LeftMenuMyEvents: '2',
    LeftMenuRecordedEvents: '3',
    LeftMenuMyFiles: '4',
    ntAdminNavManage: '5',
    LeftMenuSessionPolicy: '6',
    LeftMenuLiveSessions: '7',
    LeftMenuVault: '8',
    LeftMenuAccess: '9',
    LeftMenuMyUsers: '10',
    LeftMenuSettings: '11',
    LeftMenuMyAccount: '12',
    LeftMenuMyServer: '13'
};

test('sidebar DOM order matches visual CSS order with Workspace and Administration labels at desktop and 390px', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        for (const variant of variants) {
            const source = fs.readFileSync(variant.file, 'utf8');
            const leftbarMatch = source.match(/<div[^>]*id="?page_leftbar"?[^>]*>[\s\S]*?<\/nav>\s*<\/div>/);
            assert(leftbarMatch, `${variant.name} sidebar markup`);
            const leftbar = leftbarMatch[0];
            for (const width of [1280, 390]) {
                const page = await browser.newPage({ viewport: { width, height: 900 } });
                const errors = [];
                page.on('pageerror', error => errors.push(error.message));
                try {
                    await page.route('http://fixture.invalid/**', route => {
                        const url = new URL(route.request().url());
                        if (url.pathname.endsWith('/ntgroups.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ groups: [] }) });
                        if (url.pathname.endsWith('/ntwebapps.ashx')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apps: [] }) });
                        return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
                    });
                    await page.setContent(`<!doctype html><html lang="en"><head><base href="http://fixture.invalid/"><style>${customCss}</style></head><body>
                        <div id="masthead"><div class="masthead-left"></div><div class="masthead-right"></div></div>
                        <div id="container">${leftbar}<div id="column_l"></div></div>
                    </body></html>`);
                    await page.evaluate(() => {
                        window.userinfo = { siteadmin: 0xFFFFFFFF, _id: 'user//admin', name: 'admin' };
                        window.features = 0x08000000;
                        window.xxcurrentView = 1;
                        window.meshserver = { send() {}, onMessage() {} };
                    });
                    await page.addScriptTag({ content: customJs });
                    await page.waitForFunction(() =>
                        document.querySelectorAll('#page_leftbar nav > a').length === 12 &&
                        document.getElementById('ntAdminNavWorkspace') &&
                        document.getElementById('ntAdminNavManage'), null, { timeout: 5000 });

                    const readSidebar = () => page.evaluate(() => {
                        const nav = document.querySelector('#page_leftbar nav');
                        const children = Array.from(nav.children);
                        const labelElements = children.filter(el => el.classList.contains('nt-admin-nav-label'));
                        return {
                            ids: children.map(el => el.id),
                            visual: children
                                .map((el, index) => ({ id: el.id, order: Number(getComputedStyle(el).order), index }))
                                .sort((a, b) => a.order - b.order || a.index - b.index)
                                .map(item => item.id),
                            orders: Object.fromEntries(children.map(el => [el.id, getComputedStyle(el).order])),
                            labels: labelElements.map(el => el.textContent),
                            labelVisible: labelElements.every(el => getComputedStyle(el).display !== 'none'),
                            labelState: labelElements.map(el => {
                                const style = getComputedStyle(el);
                                const rect = el.getBoundingClientRect();
                                return { id: el.id, text: el.textContent, display: style.display, visibility: style.visibility, fontSize: parseFloat(style.fontSize), width: rect.width, height: rect.height };
                            }),
                            linkIds: Array.from(nav.querySelectorAll('a')).map(a => a.id),
                            usersLabel: document.querySelector('#LeftMenuMyUsers .nt-nav-text') ? document.querySelector('#LeftMenuMyUsers .nt-nav-text').textContent : null,
                            bodyClass: document.body.className
                        };
                    });

                    // Allow the 200ms admin shell and 500ms native reorder timers to settle.
                    await page.waitForTimeout(700);
                    const first = await readSidebar();
                    assert.equal(first.bodyClass.includes('nt-full-admin'), true, `${variant.name} ${width}px full admin body class`);
                    assert.deepEqual(first.ids, expectedSidebarOrder, `${variant.name} ${width}px DOM order equals visual order`);
                    assert.deepEqual(first.visual, expectedSidebarOrder, `${variant.name} ${width}px computed CSS order`);
                    assert.equal(first.ids.length, new Set(first.ids).size, `${variant.name} ${width}px no duplicate sidebar entries`);
                    assert.deepEqual(first.labels, ['Workspace', 'Administration'], `${variant.name} ${width}px section labels`);
                    assert.equal(first.labelVisible, true, `${variant.name} ${width}px section labels visible`);
                    assert.deepEqual(first.linkIds, expectedSidebarOrder.filter(id => !id.startsWith('ntAdminNav')), `${variant.name} ${width}px 12 nav links preserved`);
                    assert.equal(first.usersLabel, 'Users Account', `${variant.name} ${width}px sidebar Users Account label`);
                    for (const [id, order] of Object.entries(expectedOrders)) {
                        assert.equal(first.orders[id], order, `${variant.name} ${width}px ${id} computed order`);
                    }
                    assert.equal(first.orders.ntAdminNavWorkspace, '0', `${variant.name} ${width}px Workspace order`);
                    assert.equal(first.orders.ntAdminNavManage, '5', `${variant.name} ${width}px Administration order`);

                    if (width <= 850) {
                        await page.waitForSelector('#ntAdminMenuButton', { state: 'visible', timeout: 3000 });
                        await page.locator('#ntAdminMenuButton').click();
                        await page.waitForFunction(() => document.body.classList.contains('nt-admin-drawer-open'), null, { timeout: 3000 });
                        assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('page_leftbar')).visibility), 'visible', `${variant.name} 390px drawer opens`);
                    }
                    const visible = await readSidebar();
                    assert.equal(visible.labelState.length, 2, `${variant.name} ${width}px two labels rendered`);
                    for (const label of visible.labelState) {
                        assert.notEqual(label.display, 'none', `${variant.name} ${width}px ${label.id} is not display none`);
                        assert.equal(label.visibility, 'visible', `${variant.name} ${width}px ${label.id} visibility`);
                        assert.ok(label.width > 0 && label.height > 0, `${variant.name} ${width}px ${label.id} has a rendered box`);
                        assert.ok(label.fontSize >= 12, `${variant.name} ${width}px ${label.id} font size ${label.fontSize}`);
                    }

                    // Order stays stable across later sync intervals.
                    await page.waitForTimeout(700);
                    const second = await readSidebar();
                    assert.deepEqual(second.ids, expectedSidebarOrder, `${variant.name} ${width}px DOM order remains stable`);
                    assert.equal(second.ids.length, new Set(second.ids).size, `${variant.name} ${width}px still no duplicates`);

                    if (width === 1280) {
                        // Full-admin-only labels disappear and permission visibility
                        // remains intact when the role drops to operator.
                        await page.evaluate(() => { window.userinfo = { siteadmin: 0, _id: 'user//admin', name: 'admin' }; });
                        await page.waitForFunction(() => document.body.classList.contains('nt-operator-view') && !document.body.classList.contains('nt-full-admin'), null, { timeout: 5000 });
                        await page.waitForFunction(() => !document.getElementById('ntAdminNavWorkspace') && !document.getElementById('ntAdminNavManage'), null, { timeout: 3000 });
                        const operatorState = await page.evaluate(() => ({
                            devices: getComputedStyle(document.getElementById('LeftMenuMyDevices')).display,
                            policy: getComputedStyle(document.getElementById('LeftMenuSessionPolicy')).display,
                            live: getComputedStyle(document.getElementById('LeftMenuLiveSessions')).display,
                            users: getComputedStyle(document.getElementById('LeftMenuMyUsers')).display
                        }));
                        assert.notEqual(operatorState.devices, 'none', 'operator still sees All/My Devices');
                        assert.equal(operatorState.policy, 'none', 'operator does not see Session Policy');
                        assert.equal(operatorState.live, 'none', 'operator does not see Live Sessions');
                        assert.equal(operatorState.users, 'none', 'operator does not see Users Account');
                    }
                    assert.deepEqual(errors, [], `${variant.name} ${width}px no page errors`);
                } finally {
                    await page.close();
                }
            }
        }
    } finally {
        await browser.close();
    }
});

test('generated report CSS uses the approved system stack and no Arial remains in custom.js', async () => {
    assert.equal(customJs.includes('Arial'), false, 'custom.js must not contain Arial');
    const cssMatch = customJs.match(/var css = '([^']*)';/);
    assert(cssMatch, 'generated report CSS string exists');
    const reportCss = cssMatch[1];
    assert.equal(reportCss.includes('Arial'), false, 'report CSS has no Arial');
    assert.equal(reportCss.includes('Roboto'), false, 'report CSS has no Roboto');
    assert.ok(reportCss.startsWith('body{font-family:-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;'),
        `report CSS starts with approved stack: ${reportCss.slice(0, 120)}`);

    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const page = await browser.newPage();
        try {
            await page.setContent(`<!doctype html><html><head><style>${reportCss}</style></head><body><main>Report</main></body></html>`);
            const state = await page.evaluate(() => ({
                fontFamily: getComputedStyle(document.body).fontFamily,
                bodyVisible: getComputedStyle(document.body).display !== 'none'
            }));
            assert.equal(state.fontFamily.includes('Arial'), false, 'Chrome computed report font has no Arial');
            assert.match(state.fontFamily, /Segoe UI/, 'Chrome computed report font includes Segoe UI');
            assert.match(state.fontFamily, /sans-serif/, 'Chrome computed report font ends in sans-serif');
            assert.equal(state.bodyVisible, true, 'report body renders');
        } finally {
            await page.close();
        }
    } finally {
        await browser.close();
    }
});

test('Users Account title and toolbar remain accessible in both default3 templates', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        for (const variant of variants) {
            const source = fs.readFileSync(variant.file, 'utf8');
            const titleMatch = source.match(/<div id="?p4title"?[^>]*>\s*<div class="fs-4 fw-bold">([^<]*)<\/div>\s*<\/div>/);
            assert(titleMatch, `${variant.name} p4title markup`);
            assert.equal(titleMatch[1].trim(), 'Users Account', `${variant.name} p4title text`);
            assert.equal(titleMatch[0].includes('My Users'), false, `${variant.name} p4title no longer says My Users`);

            const titleStart = source.indexOf(titleMatch[0]);
            let toolbarStart = source.indexOf('<td id="p4toolbarActions"', titleStart);
            if (toolbarStart < 0) toolbarStart = source.indexOf('<td id=p4toolbarActions', titleStart);
            assert(toolbarStart > titleStart, `${variant.name} p4 toolbar follows title`);
            const toolbarEnd = source.indexOf('</td>', toolbarStart);
            assert(toolbarEnd > toolbarStart, `${variant.name} p4 toolbar end`);
            const toolbarHtml = source.slice(toolbarStart, toolbarEnd + '</td>'.length);

            const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
            try {
                await page.setContent(`<!doctype html><html lang="en"><body>
                    <div id="p4">${titleMatch[0]}<table class="pTable"><tr>${toolbarHtml}</tr></table></div>
                </body></html>`);
                const state = await page.evaluate(() => ({
                    title: document.querySelector('#p4title .fs-4').textContent.trim(),
                    titleHasDnone: document.getElementById('p4title').classList.contains('d-none'),
                    toolbarHasDnone: document.getElementById('p4toolbarActions').classList.contains('d-none'),
                    titleDisplay: getComputedStyle(document.getElementById('p4title')).display,
                    toolbarDisplay: getComputedStyle(document.getElementById('p4toolbarActions')).display
                }));
                assert.equal(state.title, 'Users Account', `${variant.name} rendered title`);
                assert.equal(state.titleHasDnone, false, `${variant.name} title not hidden`);
                assert.equal(state.toolbarHasDnone, false, `${variant.name} toolbar not hidden`);
                assert.notEqual(state.titleDisplay, 'none', `${variant.name} title displayed`);
                assert.notEqual(state.toolbarDisplay, 'none', `${variant.name} toolbar displayed`);
                assert.equal(await page.getByRole('button', { name: 'New Account...' }).isVisible(), true, `${variant.name} New Account button accessible`);
                assert.equal(await page.getByRole('button', { name: 'Select All' }).isVisible(), true, `${variant.name} Select All button accessible`);
                assert.equal(await page.getByRole('searchbox', { name: 'Filter users' }).isVisible(), true, `${variant.name} user filter accessible`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

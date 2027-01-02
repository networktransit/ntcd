'use strict';
// Real Chrome checks for the latest live UI reports:
// 1 replay spacing/surface, 2 Live cards, 3 Vault stacking, 4 gear,
// 5 Account #p2, 6 My Server #p6, 7 Settings border, 8 alignment.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'modules/meshcentral/public/styles/custom.css'), 'utf8');
const bootstrap = fs.readFileSync(path.join(root, 'node_modules/bootstrap/dist/css/bootstrap.min.css'), 'utf8');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const launch = () => chromium.launch({ ...(fs.existsSync(CHROME) ? { executablePath: CHROME } : {}), headless: true });
const NO_TRANSITIONS = 'html body:not(.login):not(.unused1):not(.unused2):not(.unused3) *, html body:not(.login):not(.unused1):not(.unused2):not(.unused3) *::before, html body:not(.login):not(.unused1):not(.unused2):not(.unused3) *::after, html body.login * { transition: none !important; animation: none !important; }';
const head = () => `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${bootstrap}</style><style>${css}</style><style>${NO_TRANSITIONS}</style></head>`;
const BODY = 'night fullscreen nt-full-admin nt-role-resolved nt-admin-drawer-ready';

function installMeasure() {
    const rgba = value => {
        const m = String(value).match(/[\d.]+/g);
        if (!m) return [0, 0, 0, 0];
        const n = m.map(Number);
        return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
    };
    const over = (fg, bg) => {
        const alpha = fg[3] + bg[3] * (1 - fg[3]);
        if (!alpha) return [0, 0, 0, 0];
        return [0, 1, 2].map(i => (fg[i] * fg[3] + bg[i] * bg[3] * (1 - fg[3])) / alpha).concat(alpha);
    };
    const background = el => {
        const layers = [];
        for (let node = el; node; node = node.parentElement) layers.push(rgba(getComputedStyle(node).backgroundColor));
        return layers.reverse().reduce((bg, fg) => over(fg, bg), [255, 255, 255, 1]);
    };
    const luminance = color => color.slice(0, 3)
        .map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
        .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
    window.__measure = selector => {
        const el = typeof selector === 'string' ? document.querySelector(selector) : selector;
        if (!el) throw new Error('Missing element ' + selector);
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const bg = background(el);
        const fg = over(rgba(s.color), bg);
        const l1 = luminance(fg), l2 = luminance(bg);
        return {
            display: s.display, visibility: s.visibility, opacity: s.opacity, position: s.position, float: s.float,
            fontSize: parseFloat(s.fontSize), fontWeight: s.fontWeight, lineHeight: s.lineHeight, fontFamily: s.fontFamily,
            padding: s.padding, paddingTop: s.paddingTop, paddingRight: s.paddingRight, paddingBottom: s.paddingBottom, paddingLeft: s.paddingLeft,
            margin: s.margin, marginTop: s.marginTop, marginRight: s.marginRight, marginBottom: s.marginBottom, marginLeft: s.marginLeft,
            width: r.width, height: r.height, minWidth: s.minWidth, minHeight: s.minHeight, maxWidth: s.maxWidth, maxHeight: s.maxHeight,
            borderRadius: s.borderRadius, color: s.color, backgroundColor: s.backgroundColor,
            borderTopWidth: parseFloat(s.borderTopWidth), borderTopStyle: s.borderTopStyle, borderTopColor: s.borderTopColor,
            borderBottomColor: s.borderBottomColor,
            backgroundImage: s.backgroundImage, backgroundSize: s.backgroundSize, backgroundRepeat: s.backgroundRepeat, backgroundPosition: s.backgroundPosition,
            flexDirection: s.flexDirection, flexWrap: s.flexWrap, alignItems: s.alignItems, justifyContent: s.justifyContent, gap: s.gap,
            whiteSpace: s.whiteSpace, overflowX: s.overflowX, overflowY: s.overflowY, textOverflow: s.textOverflow,
            textDecorationLine: s.textDecorationLine, textAlign: s.textAlign, boxSizing: s.boxSizing,
            gridColumnStart: s.gridColumnStart, gridColumnEnd: s.gridColumnEnd, gridTemplateColumns: s.gridTemplateColumns, gridTemplateRows: s.gridTemplateRows, alignContent: s.alignContent,
            tableLayout: s.tableLayout, colorScheme: s.colorScheme, cursor: s.cursor,
            scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight,
            rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
            contrast: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05),
            bgLuminance: l2
        };
    };
    window.__pseudo = (selector, pseudo) => {
        const el = document.querySelector(selector);
        if (!el) throw new Error('Missing element ' + selector);
        const s = getComputedStyle(el, pseudo);
        return { content: s.content, display: s.display, backgroundColor: s.backgroundColor, color: s.color, backgroundImage: s.backgroundImage, backgroundSize: s.backgroundSize, width: s.width, height: s.height, fontSize: s.fontSize, fontWeight: s.fontWeight };
    };
    window.__rect = el => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
}

async function openFixture(browser, html, viewport) {
    const page = await browser.newPage({ viewport });
    await page.setContent(html);
    await page.evaluate(installMeasure);
    return page;
}
const overlaps = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;

// 1. Replay spacing and surfaces
const REPLAY_FIXTURE = `${head()}<body class="${BODY}">
<div id="column_l"><section id="ntSessionAuditWorkspace" class="nt-audit-workspace">
  <div class="nt-audit-layout"><section class="nt-audit-detail">
    <div class="nt-audit-tabs" role="tablist"><button type="button" role="tab" class="is-active" aria-selected="true">Replay</button></div>
    <div class="nt-audit-panel is-active">
      <div class="nt-ssh-replay">
        <div class="nt-ssh-replay-toolbar">
          <button type="button" data-ssh-replay-play id="sshPlay">Play</button>
          <button type="button" data-ssh-replay-pause id="sshPause">Pause</button>
          <button type="button" data-ssh-replay-restart id="sshRestart">Restart</button>
          <label>Speed <select data-ssh-replay-speed id="sshSpeed"><option value="1" selected>1×</option></select></label>
          <span id="sshTimeText">Time since first captured audit event: <span data-ssh-replay-time>00:00</span></span>
        </div>
        <pre class="nt-ssh-replay-screen" data-ssh-replay-screen>admin@core:~$ uptime
 10:00:00 up 12 days, 3:04, 1 user</pre>
      </div>
      <div class="nt-gui-replay">
        <div class="nt-gui-replay-toolbar"><label data-gui-replay-speed-wrap><i class="fa-solid fa-gauge-high"></i> Speed <select data-gui-replay-speed id="guiSpeed"><option value="1" selected>1×</option></select></label><span class="nt-gui-replay-hint" data-gui-replay-hint>Visual desktop replay</span></div>
        <iframe title="Desktop session replay" data-gui-replay-frame></iframe>
      </div>
    </div>
  </section></div>
</section></div>
</body></html>`;

test('Session Audit replay toolbar has spacing and warm Connect replay surfaces', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, REPLAY_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(() => {
                        const m = window.__measure, r = window.__rect;
                        const toolbar = document.querySelector('.nt-ssh-replay-toolbar');
                        const screen = document.querySelector('.nt-ssh-replay-screen');
                        const gui = document.querySelector('.nt-gui-replay');
                        const guiToolbar = document.querySelector('.nt-gui-replay-toolbar');
                        const guiFrame = document.querySelector('.nt-gui-replay iframe');
                        return {
                            toolbar: m(toolbar), screen: m(screen), gui: m(gui), guiToolbar: m(guiToolbar), guiFrame: m(guiFrame),
                            toolbarRect: r(toolbar), screenRect: r(screen), guiToolbarRect: r(guiToolbar), guiFrameRect: r(guiFrame),
                            docWidth: document.documentElement.scrollWidth, vw: innerWidth
                        };
                    });
                    assert.equal(state.toolbar.marginBottom, '10px', `${width} ${theme} toolbar margin-bottom`);
                    assert.ok(state.screenRect.top - state.toolbarRect.bottom >= 9.5, `${width} ${theme} replay toolbar/screen spacing ${state.screenRect.top - state.toolbarRect.bottom}`);
                    assert.equal(state.screen.display, 'block', `${width} ${theme} replay screen display`);
                    assert.equal(state.screen.color, 'rgb(244, 240, 235)', `${width} ${theme} replay screen text`);
                    assert.equal(state.screen.backgroundColor, theme === 'light' ? 'rgb(36, 35, 34)' : 'rgb(31, 30, 29)', `${width} ${theme} replay screen background`);
                    assert.notEqual(state.screen.backgroundColor, 'rgb(3, 11, 18)', `${width} ${theme} no legacy navy replay screen`);
                    assert.equal(state.screen.borderTopWidth, 1, `${width} ${theme} replay screen border width`);
                    assert.equal(state.screen.borderTopColor, 'rgb(98, 91, 84)', `${width} ${theme} replay screen border color`);
                    assert.equal(state.screen.borderRadius, '8px', `${width} ${theme} replay screen radius`);
                    assert.equal(state.screen.padding, '16px 18px', `${width} ${theme} replay screen padding`);
                    assert.ok(state.screen.fontFamily.includes('monospace'), `${width} ${theme} replay screen monospace`);
                    assert.ok(state.screen.contrast >= 4.5, `${width} ${theme} replay screen contrast ${state.screen.contrast}`);
                    assert.equal(state.gui.backgroundColor, theme === 'light' ? 'rgb(36, 35, 34)' : 'rgb(31, 30, 29)', `${width} ${theme} GUI replay background`);
                    assert.equal(state.gui.borderTopWidth, 1, `${width} ${theme} GUI replay border width`);
                    assert.equal(state.gui.borderTopColor, 'rgb(98, 91, 84)', `${width} ${theme} GUI replay border color`);
                    assert.equal(state.gui.borderRadius, '8px', `${width} ${theme} GUI replay radius`);
                    assert.equal(state.guiFrame.display, 'block', `${width} ${theme} GUI iframe display`);
                    assert.equal(state.guiFrame.backgroundColor, 'rgb(31, 30, 29)', `${width} ${theme} GUI iframe surface`);
                    assert.equal(state.guiFrame.borderRadius, '0px 0px 8px 8px', `${width} ${theme} GUI iframe radius`);
                    assert.ok(state.guiFrameRect.top - state.guiToolbarRect.bottom >= 9.5, `${width} ${theme} GUI toolbar/iframe spacing`);
                    assert.ok(state.docWidth <= state.vw, `${width} ${theme} replay no overflow`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// 2. Live Sessions cards
const LIVE_CARDS_FIXTURE = `${head()}<body class="${BODY}">
<div id="column_l"></div>
<section id="ntLiveSessionsPanel">
  <header class="nt-live-head">
    <div><span class="nt-live-eyebrow">REAL-TIME AUDIT</span><h2>Live Sessions</h2><p>Monitor and control active connections.</p></div>
    <div class="nt-live-head-actions">
      <button type="button" class="nt-vault-btn nt-vault-close" aria-label="Close live sessions">×</button>
      <div class="nt-live-count-wrap"><span class="nt-live-count-label">Active</span><span class="nt-live-count">1</span></div>
    </div>
  </header>
  <div class="nt-live-body">
    <div class="nt-live-empty"><span class="nt-live-empty-icon"><i class="fa-solid fa-eye"></i></span></div>
    <table class="nt-live-table"><thead><tr><th>User</th><th>Device</th><th>Duration</th><th></th></tr></thead><tbody><tr><td class="nt-live-user-name">admin</td><td>NT-CoreSwitch</td><td class="nt-live-dur">00:12</td><td class="nt-live-actions-col"><span class="nt-live-actions"><button type="button" class="nt-live-watch">Watch</button><button type="button" class="nt-live-disconnect">Disconnect</button></span></td></tr></tbody></table>
  </div>
  <section class="nt-live-history">
    <div class="nt-live-history-head"><div><span class="nt-live-history-eyebrow">AUDIT HISTORY</span><h3>Live Session Access History</h3><p>Who viewed sessions.</p></div><span class="nt-live-history-count">1</span></div>
    <div class="nt-live-history-body"><table class="nt-live-history-table"><thead><tr><th>User</th><th>Action</th></tr></thead><tbody><tr><td class="nt-live-history-actor">admin</td><td class="nt-live-history-time">00:12:00</td><td><span class="nt-live-history-role">Administrator</span></td></tr></tbody></table></div>
  </section>
  <footer class="nt-live-foot"><span class="nt-live-hint"><i class="fa-solid fa-circle"></i> Live · refreshes automatically</span><button type="button" class="nt-live-refresh">Refresh now</button></footer>
</section>
</body></html>`;

test('Live Sessions hides the eye image and cards head/body/history/foot without overlap', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 1181, 390]) {
            const page = await openFixture(browser, LIVE_CARDS_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(() => {
                        const m = window.__measure, r = window.__rect;
                        const head = document.querySelector('.nt-live-head');
                        const body = document.querySelector('.nt-live-body');
                        const history = document.querySelector('.nt-live-history');
                        const foot = document.querySelector('.nt-live-foot');
                        const panel = document.getElementById('ntLiveSessionsPanel');
                        return {
                            eye: m('.nt-live-empty-icon'),
                            head: { m: m(head), r: r(head) },
                            body: { m: m(body), r: r(body) },
                            history: { m: m(history), r: r(history) },
                            foot: { m: m(foot), r: r(foot) },
                            panel: r(panel),
                            docWidth: document.documentElement.scrollWidth, vw: innerWidth
                        };
                    });
                    const expectedBg = theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(48, 46, 44)';
                    const expectedBorder = theme === 'light' ? 'rgb(226, 233, 243)' : 'rgb(98, 91, 84)';
                    assert.equal(state.eye.display, 'none', `${width} ${theme} live empty icon hidden`);
                    const expectedPadding = { head: '20px 26px 14px', body: '24px', history: '0px', foot: '14px 20px' };
                    for (const key of ['head', 'body', 'history', 'foot']) {
                        const card = state[key].m;
                        assert.equal(card.backgroundColor, expectedBg, `${width} ${theme} ${key} background`);
                        assert.equal(card.borderTopWidth, 1, `${width} ${theme} ${key} border width`);
                        assert.equal(card.borderTopColor, expectedBorder, `${width} ${theme} ${key} border color`);
                        assert.equal(card.borderRadius, '11px', `${width} ${theme} ${key} radius`);
                        assert.equal(card.marginBottom, '14px', `${width} ${theme} ${key} margin-bottom`);
                        assert.equal(card.padding, expectedPadding[key], `${width} ${theme} ${key} padding`);
                        assert.ok(state[key].r.left >= state.panel.left - 0.5 && state[key].r.right <= state.panel.right + 0.5, `${width} ${theme} ${key} inside panel`);
                    }
                    assert.ok(state.body.r.top - state.head.r.bottom >= 13.5, `${width} ${theme} head/body gap ${state.body.r.top - state.head.r.bottom}`);
                    assert.ok(state.history.r.top - state.body.r.bottom >= 13.5, `${width} ${theme} body/history gap ${state.history.r.top - state.body.r.bottom}`);
                    assert.ok(state.foot.r.top - state.history.r.bottom >= 13.5, `${width} ${theme} history/foot gap ${state.foot.r.top - state.history.r.bottom}`);
                    assert.equal(overlaps(state.head.r, state.body.r), false, `${width} ${theme} head/body overlap`);
                    assert.equal(overlaps(state.body.r, state.history.r), false, `${width} ${theme} body/history overlap`);
                    assert.equal(overlaps(state.history.r, state.foot.r), false, `${width} ${theme} history/foot overlap`);
                    assert.ok(state.docWidth <= state.vw, `${width} ${theme} live no overflow`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// 3. Credential Vault stacked layout
const VAULT_STACK_FIXTURE = `${head()}<body class="${BODY}">
<div id="masthead"><div class="masthead-right"></div></div>
<section id="ntVaultPanel">
  <header class="nt-vault-head"><div class="nt-vault-head-text"><span class="nt-vault-eyebrow">PRIVILEGED ACCESS</span><h2>Credential Vault</h2><p>Encrypted device and web-application credentials.</p></div><div class="nt-vault-head-right"><div class="nt-vault-head-actions"><button type="button" class="nt-vault-btn">Refresh</button><button type="button" class="nt-vault-btn is-primary">Add Credential</button><button type="button" class="nt-vault-btn nt-vault-close" aria-label="Close credential vault">×</button></div></div></header>
  <div class="nt-vault-body">
    <div class="nt-vault-tabs" role="tablist"><button type="button" class="nt-vault-tab is-active" aria-selected="true">Credentials</button><button type="button" class="nt-vault-tab">Audit</button></div>
    <div class="nt-vault-grid">
      <div class="nt-vault-main">
        <div class="nt-vault-toolbar"><label class="nt-vault-search"><i></i><input type="search" placeholder="Search"></label></div>
        <div class="nt-vault-list">
          ${Array.from({ length: 5 }, (_, i) => `<div class="nt-vault-row" data-vault-row="${i}"><div class="nt-vault-row-main"><div class="nt-vault-row-title"><strong>Credential ${i + 1}</strong><span class="nt-vault-badge is-ok">Vaulted</span></div><div class="nt-vault-row-sub">SSH → 10.20.30.${i + 1}</div><div class="nt-vault-row-meta">${'Long grant description '.repeat(i + 2)}</div></div><div class="nt-vault-row-actions"><button type="button" class="nt-vault-btn">Edit</button><button type="button" class="nt-vault-btn is-danger">Delete</button></div></div>`).join('')}
        </div>
      </div>
      <div class="nt-vault-side">
        <div class="nt-vault-side-head"><i></i> <b>Vault audit trail</b><span>latest 5</span></div>
        <div class="nt-vault-audit-wrap"><table class="nt-vault-audit"><thead><tr><th>Time</th><th>Action</th><th>Actor</th><th>Credential</th><th>Target</th><th>Detail</th></tr></thead><tbody><tr><td>10:00</td><td>Use</td><td>admin</td><td>Credential 1</td><td>NT-CoreSwitch</td><td class="nt-vault-audit-detail">Used credential for SSH</td></tr></tbody></table></div>
      </div>
    </div>
  </div>
</section>
</body></html>`;

test('Credential Vault stacked layout keeps the audit trail 12px below the last credential card', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 1181, 390]) {
            const page = await openFixture(browser, VAULT_STACK_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(() => {
                        const m = window.__measure, r = window.__rect;
                        const grid = document.querySelector('.nt-vault-grid');
                        const main = document.querySelector('.nt-vault-main');
                        const list = document.querySelector('.nt-vault-list');
                        const rows = [...document.querySelectorAll('.nt-vault-row')];
                        const last = rows[rows.length - 1];
                        const side = document.querySelector('.nt-vault-side');
                        const body = document.querySelector('.nt-vault-body');
                        return {
                            grid: m(grid), main: m(main), list: m(list), body: m(body), side: { m: m(side), r: r(side) },
                            lastRow: { m: m(last), r: r(last) },
                            rows: rows.map(row => ({ r: r(row), m: m(row), actions: r(row.querySelector('.nt-vault-row-actions')) })),
                            gridRect: r(grid), panelRect: r(document.getElementById('ntVaultPanel')),
                            gridCols: getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length,
                            gridRows: getComputedStyle(grid).gridTemplateRows.split(' ').filter(Boolean).length,
                            docWidth: document.documentElement.scrollWidth, vw: innerWidth
                        };
                    });
                    const expectedBg = theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(48, 46, 44)';
                    const expectedBorder = theme === 'light' ? 'rgb(226, 233, 243)' : 'rgb(98, 91, 84)';
                    assert.equal(state.side.m.backgroundColor, expectedBg, `${width} ${theme} audit side card bg`);
                    assert.equal(state.side.m.borderTopColor, expectedBorder, `${width} ${theme} audit side card border`);
                    assert.equal(state.side.m.borderRadius, '12px', `${width} ${theme} audit side card radius`);
                    for (const row of state.rows) {
                        assert.equal(row.m.backgroundColor, expectedBg, `${width} ${theme} credential row bg`);
                        assert.equal(row.m.borderTopColor, expectedBorder, `${width} ${theme} credential row border`);
                        assert.equal(row.m.borderRadius, '12px', `${width} ${theme} credential row radius`);
                        assert.equal(row.m.padding, '14px 16px', `${width} ${theme} credential row padding`);
                        assert.ok(row.m.contrast >= 4.5, `${width} ${theme} credential contrast ${row.m.contrast}`);
                        assert.ok(row.r.left >= state.gridRect.left - 0.5 && row.r.right <= state.gridRect.right + 0.5, `${width} ${theme} credential row inside grid`);
                        assert.ok(row.actions.right <= row.r.right + 0.5, `${width} ${theme} row actions inside card`);
                        assert.ok(row.actions.right >= row.r.right - 18, `${width} ${theme} row actions aligned to card right (${row.actions.right}/${row.r.right})`);
                    }
                    if (width <= 1200) {
                        assert.equal(state.gridCols, 1, `${width} ${theme} stacked grid one column`);
                        assert.equal(state.gridRows, 2, `${width} ${theme} stacked grid two auto rows`);
                        assert.equal(state.grid.alignContent, 'start', `${width} ${theme} grid align-content start`);
                        assert.equal(state.main.minHeight, 'auto', `${width} ${theme} main min-height auto`);
                        assert.equal(state.list.overflowY, 'visible', `${width} ${theme} list overflow visible`);
                        assert.equal(state.body.overflowY, 'auto', `${width} ${theme} vault body scrolls`);
                        assert.equal(state.grid.gap, '18px', `${width} ${theme} grid gap`);
                        assert.ok(state.side.r.top >= state.lastRow.r.bottom + 12, `${width} ${theme} audit top ${state.side.r.top} below last credential ${state.lastRow.r.bottom}`);
                        assert.equal(overlaps(state.side.r, state.lastRow.r), false, `${width} ${theme} no audit/credential overlap`);
                        assert.ok(state.side.r.height >= 320 && state.side.r.height <= 421, `${width} ${theme} audit side height ${state.side.r.height}`);
                        assert.ok(state.side.r.right <= state.panelRect.right + 0.5, `${width} ${theme} audit inside panel`);
                    } else {
                        assert.equal(state.gridCols, 2, `${width} ${theme} desktop grid remains two columns`);
                        assert.ok(state.side.r.left >= state.lastRow.r.right + 17, `${width} ${theme} desktop main/side sit side by side`);
                    }
                    assert.ok(state.docWidth <= state.vw, `${width} ${theme} vault no overflow`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// 4. Gear size
const GEAR_FIXTURE = `${head()}<body class="${BODY}">
<div id="p4toolbarActions"><div class="d-flex align-items-center"><div class="d-flex align-items-center ms-auto desktopAction">
  <a href="#" onclick="return false"><i role="button" class="fa-solid fa-download me-2" title="Download user information"></i></a>
  <i style="cursor:pointer;margin-top:3px;margin-left:6px" id="usersListToolbarSettings" class="fa-solid fa-cog" title="Settings" role="button" tabindex="0" aria-label="User view settings"></i>
</div></div></div>
<svg id="devListToolbarSettings" role="button" tabindex="0" width="16" height="16"></svg>
</body></html>`;

test('Users Account gear is 18px with aligned margins while device gear keeps its 44px touch target', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, GEAR_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(() => ({
                        users: window.__measure('#usersListToolbarSettings'),
                        device: window.__measure('#devListToolbarSettings')
                    }));
                    assert.equal(state.users.width, 18, `${width} ${theme} users gear width`);
                    assert.equal(state.users.height, 18, `${width} ${theme} users gear height`);
                    assert.equal(state.users.minWidth, '0px', `${width} ${theme} users gear min-width`);
                    assert.equal(state.users.minHeight, '0px', `${width} ${theme} users gear min-height`);
                    assert.equal(state.users.margin, '0px 6px', `${width} ${theme} users gear margin`);
                    assert.ok(state.users.display === 'inline-flex' || state.users.display === 'flex', `${width} ${theme} users gear display`);
                    assert.equal(state.users.alignItems, 'center', `${width} ${theme} users gear align`);
                    assert.equal(state.users.justifyContent, 'center', `${width} ${theme} users gear justify`);
                    if (width === 390) {
                        assert.equal(state.device.width, 44, `${width} ${theme} device gear hit width`);
                        assert.equal(state.device.height, 44, `${width} ${theme} device gear hit height`);
                        assert.equal(state.device.padding, '14px', `${width} ${theme} device gear padding`);
                        assert.equal(state.device.boxSizing, 'border-box', `${width} ${theme} device gear box sizing`);
                        assert.equal(44 - 2 * 14, 16, `${width} ${theme} device gear visual content remains 16px`);
                    } else {
                        assert.equal(state.device.width, 16, `${width} ${theme} device gear desktop width`);
                        assert.equal(state.device.height, 16, `${width} ${theme} device gear desktop height`);
                    }
                    const cdp = await page.context().newCDPSession(page);
                    await cdp.send('DOM.enable');
                    await cdp.send('CSS.enable');
                    const doc = await cdp.send('DOM.getDocument');
                    const node = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#usersListToolbarSettings' });
                    await cdp.send('CSS.forcePseudoState', { nodeId: node.nodeId, forcedPseudoClasses: ['focus-visible'] });
                    const focus = await page.evaluate(id => {
                        const s = getComputedStyle(document.getElementById(id));
                        return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: s.outlineColor, offset: s.outlineOffset };
                    }, 'usersListToolbarSettings');
                    assert.equal(focus.style, 'solid', `${width} ${theme} users gear focus style`);
                    assert.equal(focus.width, 3, `${width} ${theme} users gear focus width`);
                    assert.equal(focus.offset, '2px', `${width} ${theme} users gear focus offset`);
                    assert.equal(focus.color, theme === 'dark' ? 'rgb(211, 193, 255)' : 'rgb(49, 86, 181)', `${width} ${theme} users gear focus color`);
                    await cdp.detach();
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// 5. Account #p2
const ACCOUNT_FIXTURE = `${head()}<body class="${BODY}">
<div id="column_l"><div id="p2" class="nt-native-page">
  <div id="p2title"><h1>My Account</h1></div>
  <div id="p2info">
    <div id="p2AccountImageFrame">
      <img id="p2AccountImage" alt="" width="128" height="128" src="images/user-256.png" role="button" tabindex="0" aria-label="Change account image">
      <div><a id="changeImageLink" href="#" onclick="return false">Change image</a></div>
    </div>
    <div id="p2AccountSecurity">
      <p><strong>Account security</strong></p>
      <div><span><a id="securityLink1" href="#" onclick="return false">Manage authenticator app</a><br></span><span><a id="securityLink2" href="#" onclick="return false">Manage security keys</a><br></span></div>
    </div>
    <div id="p2AccountActions">
      <p><strong>Account actions</strong></p>
      <p><a id="actionLink1" href="#" onclick="return false">Change password</a><br><a id="actionLink2" href="#" onclick="return false">Switch theme</a></p>
    </div>
    <div id="p2logintokens"></div>
    <strong>Device Groups</strong>
    <span id="p2createMeshLink1"> - <button type="button" class="btn btn-primary btn-sm">New</button></span>
    <br /><br />
    <div id="p2meshes"><div class="row mb-2" style="margin-left:-12px;margin-right:-12px"><div class="col-12"><div class="card"><div class="card-body">Device Group A</div></div></div></div></div>
  </div>
</div></div>
</body></html>`;

test('Account page has a static image card, button-style Change image, section cards and styled links', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 1181, 390]) {
            const page = await openFixture(browser, ACCOUNT_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    await page.evaluate(() => { document.getElementById('p2AccountImage').src = 'images/user-256.png'; });
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(() => {
                        const m = window.__measure, r = window.__rect;
                        const frame = document.getElementById('p2AccountImageFrame');
                        const security = document.getElementById('p2AccountSecurity');
                        const actions = document.getElementById('p2AccountActions');
                        return {
                            frame: m(frame), frameRect: r(frame),
                            security: { m: m(security), r: r(security) },
                            actions: { m: m(actions), r: r(actions) },
                            avatarImg: m('#p2AccountImage'),
                            frameGlyph: window.__pseudo('#p2AccountImageFrame', '::before'),
                            changeLink: m('#changeImageLink'),
                            securityTitle: m('#p2AccountSecurity > p:first-child'),
                            actionsTitle: m('#p2AccountActions > p:first-child'),
                            securityLink: m('#securityLink1'),
                            actionLink: m('#actionLink1'),
                            deviceGroupsHeading: m('#p2info > strong'),
                            p2meshes: m('#p2meshes'),
                            docWidth: document.documentElement.scrollWidth, vw: innerWidth
                        };
                    });
                    assert.equal(state.frame.float, 'none', `${width} ${theme} frame float none`);
                    assert.equal(state.frame.position, 'static', `${width} ${theme} frame position static`);
                    assert.equal(state.frame.display, 'flex', `${width} ${theme} frame flex`);
                    assert.equal(state.frame.flexDirection, 'row', `${width} ${theme} frame row`);
                    assert.equal(state.frame.alignItems, 'center', `${width} ${theme} frame align center`);
                    assert.equal(state.frame.gap, '14px', `${width} ${theme} frame gap`);
                    assert.equal(state.frame.padding, '12px 16px', `${width} ${theme} frame padding`);
                    assert.equal(state.frame.marginBottom, '14px', `${width} ${theme} frame margin-bottom`);
                    assert.equal(state.frame.backgroundColor, theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(48, 46, 44)', `${width} ${theme} frame bg`);
                    assert.equal(state.frame.borderTopColor, theme === 'light' ? 'rgb(226, 233, 243)' : 'rgb(98, 91, 84)', `${width} ${theme} frame border`);
                    assert.equal(state.frame.borderRadius, '11px', `${width} ${theme} frame radius`);
                    assert.equal(state.frame.textAlign, 'left', `${width} ${theme} frame text-align`);
                    assert.equal(state.avatarImg.display, 'none', `${width} ${theme} fallback image hidden`);
                    assert.equal(state.frameGlyph.width, '64px', `${width} ${theme} fallback glyph width`);
                    assert.equal(state.frameGlyph.height, '64px', `${width} ${theme} fallback glyph height`);
                    assert.equal(state.frameGlyph.backgroundSize, '36px 36px', `${width} ${theme} fallback glyph icon size`);
                    assert.equal(state.frameGlyph.backgroundColor, theme === 'light' ? 'rgb(238, 242, 255)' : 'rgb(73, 63, 82)', `${width} ${theme} fallback glyph bg`);
                    assert.ok(state.frameRect.top + state.frameRect.height <= state.security.r.top + 0.5, `${width} ${theme} frame does not overlap security`);
                    assert.ok(state.security.r.top + state.security.r.height <= state.actions.r.top + 0.5, `${width} ${theme} security does not overlap actions`);
                    assert.ok(state.security.r.top >= state.frameRect.bottom + 12, `${width} ${theme} frame clearance`);
                    assert.ok(state.actions.r.top >= state.security.r.bottom + 12, `${width} ${theme} security/actions clearance`);
                    assert.equal(state.changeLink.fontSize, 12, `${width} ${theme} Change image size`);
                    assert.equal(state.changeLink.fontWeight, '600', `${width} ${theme} Change image weight`);
                    assert.equal(state.changeLink.padding, '6px 10px', `${width} ${theme} Change image padding`);
                    assert.equal(state.changeLink.borderRadius, '6px', `${width} ${theme} Change image radius`);
                    assert.equal(state.changeLink.borderTopColor, theme === 'light' ? 'rgb(168, 182, 200)' : 'rgb(142, 130, 119)', `${width} ${theme} Change image border`);
                    assert.equal(state.changeLink.backgroundColor, theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(57, 54, 51)', `${width} ${theme} Change image bg`);
                    assert.equal(state.changeLink.color, theme === 'light' ? 'rgb(54, 87, 179)' : 'rgb(211, 193, 255)', `${width} ${theme} Change image text`);
                    assert.equal(state.changeLink.textDecorationLine, 'none', `${width} ${theme} Change image no underline`);
                    for (const [key, card] of [['security', state.security.m], ['actions', state.actions.m]]) {
                        assert.equal(card.padding, '20px', `${width} ${theme} ${key} card padding`);
                        assert.equal(card.borderRadius, '11px', `${width} ${theme} ${key} card radius`);
                        assert.equal(card.marginBottom, '14px', `${width} ${theme} ${key} card margin-bottom`);
                        assert.equal(card.backgroundColor, theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(48, 46, 44)', `${width} ${theme} ${key} card bg`);
                        assert.equal(card.borderTopColor, theme === 'light' ? 'rgb(226, 233, 243)' : 'rgb(98, 91, 84)', `${width} ${theme} ${key} card border`);
                    }
                    for (const title of [state.securityTitle, state.actionsTitle]) {
                        assert.equal(title.fontSize, 18, `${width} ${theme} card title size`);
                        assert.equal(title.fontWeight, '700', `${width} ${theme} card title weight`);
                        assert.equal(title.color, theme === 'light' ? 'rgb(38, 52, 76)' : 'rgb(244, 240, 235)', `${width} ${theme} card title color`);
                    }
                    for (const link of [state.securityLink, state.actionLink]) {
                        assert.equal(link.fontSize, 13, `${width} ${theme} card link size`);
                        assert.equal(link.fontWeight, '600', `${width} ${theme} card link weight`);
                        assert.equal(link.color, theme === 'light' ? 'rgb(54, 87, 179)' : 'rgb(211, 193, 255)', `${width} ${theme} card link color`);
                        assert.ok(parseFloat(link.lineHeight) >= 24, `${width} ${theme} card link line-height ${link.lineHeight}`);
                        assert.ok(link.contrast >= 4.5, `${width} ${theme} card link contrast ${link.contrast}`);
                    }
                    assert.equal(state.deviceGroupsHeading.fontSize, 18, `${width} ${theme} Device Groups title size`);
                    assert.equal(state.deviceGroupsHeading.fontWeight, '700', `${width} ${theme} Device Groups title weight`);
                    assert.equal(state.deviceGroupsHeading.marginTop, '18px', `${width} ${theme} Device Groups margin-top`);
                    assert.equal(state.deviceGroupsHeading.marginBottom, '8px', `${width} ${theme} Device Groups margin-bottom`);
                    assert.ok(state.p2meshes.scrollWidth <= state.p2meshes.clientWidth + 1, `${width} ${theme} p2meshes no horizontal scroll`);
                    assert.ok(state.docWidth <= state.vw, `${width} ${theme} account no overflow`);
                    // Real uploaded image still shows at 64x64.
                    const realImage = await page.evaluate(() => {
                        const img = document.getElementById('p2AccountImage');
                        img.src = 'userimage.ashx?rnd=123';
                        return { m: window.__measure(img), glyph: window.__pseudo('#p2AccountImageFrame', '::before') };
                    });
                    assert.notEqual(realImage.m.display, 'none', `${width} ${theme} real account image shows`);
                    assert.equal(Math.round(realImage.m.width), 64, `${width} ${theme} real account image width`);
                    assert.equal(Math.round(realImage.m.height), 64, `${width} ${theme} real account image height`);
                    assert.equal(realImage.glyph.content, 'none', `${width} ${theme} glyph hidden for real image`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// 6. My Server #p6
const P6_FIXTURE = `${head()}<body class="${BODY}">
<div id="column_l"><div id="p6" class="nt-native-page"><div id="p6info">
  <div id="p6title" class="d-flex align-items-center"><div class="fs-4 fw-bold">My Server</div><span class="nt-server-icon ms-auto" aria-hidden="true"><i class="fa-solid fa-server"></i></span></div>
  <div id="p2ServerActions">
    <p><strong>Server actions</strong></p>
    <div style="margin-left:25px">
      <div id="p2ServerActionsBackup"><div class="p2AccountActions"><span style="display:none"><strong>✓</strong></span></div><a href="#" id="backupLink">Download server backup</a></div>
      <div id="p2ServerActionsRestore"><div class="p2AccountActions"><span style="display:none"><strong>✓</strong></span></div><a href="#" id="restoreLink">Restore server with backup</a></div>
      <div id="p2ServerActionsGoogleBackup" style="display:none"><div class="p2AccountActions"><span style="display:none"><strong>✓</strong></span></div><span><a href="#">Google Drive backup</a><br></span></div>
      <div id="p2ServerActionsVersion"><div class="p2AccountActions"><span style="display:none"><strong>✓</strong></span></div><a href="#" id="versionLink">Check server version</a></div>
      <div id="p2ServerActionsErrors"><div class="p2AccountActions"><span style="display:none"><strong>✓</strong></span></div><a href="#" id="errorsLink">Show server error log</a></div>
      <div id="p2ServerActionsConfig"><div class="p2AccountActions"><span style="display:none"><strong>✓</strong></span></div><a href="#" id="configLink">Show server configuration</a></div>
    </div>
    <br />
  </div>
  <strong>Server Statistics</strong><br /><br />
  <div id="serverStats">
    <div id="serverCpuChartView" style="display:none"><div class="chartViewCanvas" style="height:40px; text-align:center"><canvas id="serverCpuChart" style="display:inline-block"></canvas></div><div class="chartViewText" id="serverCpuChartText"><div style="margin-bottom:5px">CPU Load</div><div><b>0.4</b>, <b>0.5</b>, <b>0.6</b></div></div></div>
    <div id="serverMemoryChartView" style="display:none"><div class="chartViewCanvas" style="height:40px; text-align:center"><canvas id="serverMemoryChart" style="display:inline-block"></canvas></div><div class="chartViewText" id="serverMemoryChartText"><div style="margin-bottom:5px">Available Memory</div><div><b>12.5 GB</b> free, <b>15.2 GB</b> total</div></div></div>
    <div id="serverDiskChartView" style="display:none"><div class="chartViewCanvas" style="height:40px; text-align:center"><canvas id="serverDiskChart" style="display:inline-block"></canvas></div><div class="chartViewText" id="serverDiskChartText"><div style="margin-bottom:5px">Disk</div><div><b>97.6 GB</b> free, <b>147 GB</b> total</div></div></div>
    <br /><br />
    <div id="serverStatsTable"><div style="width:100%">
      <div class="userTableHeader" style="margin-bottom:4px;width:200px">CPU</div>
      <div style="display:inline-block" class="me-2"><table class="serverStateTableCell"><tbody><tr><td></td><td><span>Used</span><span style="float:right">42%</span></td><td></td></tr></tbody></table></div>
      <div style="display:inline-block" class="me-2"><table class="serverStateTableCell"><tbody><tr><td></td><td><span>Temp</span><span style="float:right">41C</span></td><td></td></tr></tbody></table></div>
      <div style="display:inline-block" class="me-2"><table class="serverStateTableCell"><tbody><tr><td></td><td><span>Load</span><span style="float:right">0.4</span></td><td></td></tr></tbody></table></div>
      <div style="display:inline-block" class="me-2"><table class="serverStateTableCell"><tbody><tr><td></td><td><span>Memory used</span><span style="float:right">18%</span></td><td></td></tr></tbody></table></div>
      <div style="display:inline-block" class="me-2"><table class="serverStateTableCell"><tbody><tr><td></td><td><span>Disk used</span><span style="float:right">33%</span></td><td></td></tr></tbody></table></div>
    </div></div>
  </div>
</div></div></div>
</body></html>`;

test('My Server uses carded actions and redesigned 3-card statistics with aligned state grid', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 1181, 390]) {
            const page = await openFixture(browser, P6_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const base = width <= 850 ? 44 : 36;
                    const state = await page.evaluate(() => {
                        const m = window.__measure, r = window.__rect;
                        const actionsCard = document.getElementById('p2ServerActions');
                        const statsCard = document.getElementById('serverStats');
                        const actionWrapper = actionsCard.querySelector(':scope > div:not(.p2AccountActions)');
                        const actionLinks = [...actionWrapper.querySelectorAll('a')].filter(a => a.getClientRects().length > 0);
                        const charts = ['serverCpuChartView', 'serverMemoryChartView', 'serverDiskChartView'].map(id => document.getElementById(id));
                        const tableWrap = document.getElementById('serverStatsTable');
                        const inner = tableWrap.firstElementChild;
                        const stateTables = [...inner.querySelectorAll('table.serverStateTableCell')];
                        return {
                            info: m('#p6info'),
                            actionsCard: m(actionsCard), actionsRect: r(actionsCard),
                            statsCard: m(statsCard), statsRect: r(statsCard),
                            statsHeading: m('#p6info > strong'),
                            directBrs: [...document.querySelectorAll('#p6info > br')].map(br => getComputedStyle(br).display),
                            actionWrapper: m(actionWrapper),
                            actionWrapperCols: getComputedStyle(actionWrapper).gridTemplateColumns.split(' ').filter(Boolean).length,
                            actionLinks: actionLinks.map(a => ({ id: a.id, m: m(a), r: r(a) })),
                            allActionCount: actionWrapper.querySelectorAll(':scope > div').length,
                            hiddenActionCount: [...actionWrapper.querySelectorAll(':scope > div')].filter(el => getComputedStyle(el).display === 'none').length,
                            charts: charts.map(el => ({ m: m(el), r: r(el) })),
                            chartCanvases: charts.map(el => ({
                                canvas: m(el.querySelector('.chartViewCanvas')),
                                canvasEl: m(el.querySelector('canvas')),
                                label: m(el.querySelector('.chartViewText > div:first-child')),
                                value: m(el.querySelector('.chartViewText b')),
                                text: m(el.querySelector('.chartViewText'))
                            })),
                            tableWrap: m(tableWrap), tableWrapRect: r(tableWrap),
                            inner: m(inner), innerCols: getComputedStyle(inner).gridTemplateColumns.split(' ').filter(Boolean).length, innerGap: getComputedStyle(inner).gap, stateWrapper: m(inner.querySelector('.me-2')),
                            header: m(inner.querySelector('.userTableHeader')),
                            stateCount: stateTables.length,
                            state: stateTables.map(t => ({
                                m: m(t),
                                firstTd: getComputedStyle(t.querySelector('td:first-child')).display,
                                lastTd: getComputedStyle(t.querySelector('td:last-child')).display,
                                middleTd: m(t.querySelector('td:nth-child(2)')),
                                label: m(t.querySelector('td:nth-child(2) span:first-child')),
                                value: m(t.querySelector('td:nth-child(2) span:last-child'))
                            })),
                            docWidth: document.documentElement.scrollWidth, vw: innerWidth
                        };
                    });
                    const expectedCardBg = theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(48, 46, 44)';
                    const expectedCardBorder = theme === 'light' ? 'rgb(226, 233, 243)' : 'rgb(98, 91, 84)';
                    assert.equal(state.info.backgroundColor, 'rgba(0, 0, 0, 0)', `${width} ${theme} p6info transparent`);
                    assert.equal(state.statsHeading.display, 'block', `${width} ${theme} Server Statistics heading display`);
                    assert.equal(state.statsHeading.fontSize, 18, `${width} ${theme} Server Statistics size`);
                    assert.equal(state.statsHeading.fontWeight, '700', `${width} ${theme} Server Statistics weight`);
                    assert.equal(state.statsHeading.marginTop, '20px', `${width} ${theme} Server Statistics margin-top`);
                    assert.equal(state.statsHeading.marginBottom, '10px', `${width} ${theme} Server Statistics margin-bottom`);
                    assert.equal(state.statsHeading.color, theme === 'light' ? 'rgb(38, 52, 76)' : 'rgb(244, 240, 235)', `${width} ${theme} Server Statistics color`);
                    assert.ok(state.directBrs.every(display => display === 'none'), `${width} ${theme} bare br hidden`);
                    for (const [name, card] of [['actions', state.actionsCard], ['stats', state.statsCard]]) {
                        assert.equal(card.padding, '20px', `${width} ${theme} ${name} card padding`);
                        assert.equal(card.borderRadius, '11px', `${width} ${theme} ${name} card radius`);
                        assert.equal(card.backgroundColor, expectedCardBg, `${width} ${theme} ${name} card bg`);
                        assert.equal(card.borderTopColor, expectedCardBorder, `${width} ${theme} ${name} card border`);
                    }
                    assert.equal(state.actionWrapper.display, 'grid', `${width} ${theme} actions wrapper grid`);
                    assert.equal(state.actionWrapperCols, width <= 700 ? 1 : 2, `${width} ${theme} actions grid columns`);
                    assert.equal(state.actionLinks.length, 5, `${width} ${theme} five visible server actions`);
                    assert.equal(state.hiddenActionCount, 1, `${width} ${theme} hidden Google backup stays hidden`);
                    for (const link of state.actionLinks) {
                        assert.equal(link.m.display, 'flex', `${width} ${theme} ${link.id} server action display`);
                        assert.ok(link.m.height >= base, `${width} ${theme} ${link.id} height ${link.m.height}`);
                        assert.equal(link.m.padding, '8px 12px', `${width} ${theme} ${link.id} padding`);
                        assert.equal(link.m.borderRadius, '6px', `${width} ${theme} ${link.id} radius`);
                        assert.equal(link.m.textDecorationLine, 'none', `${width} ${theme} ${link.id} no underline`);
                        assert.equal(link.m.fontSize, 13, `${width} ${theme} ${link.id} font-size`);
                        assert.equal(link.m.fontWeight, '600', `${width} ${theme} ${link.id} weight`);
                        assert.equal(link.m.borderTopColor, theme === 'light' ? 'rgb(168, 182, 200)' : 'rgb(142, 130, 119)', `${width} ${theme} ${link.id} border`);
                        assert.equal(link.m.backgroundColor, theme === 'light' ? 'rgb(255, 255, 255)' : 'rgb(57, 54, 51)', `${width} ${theme} ${link.id} bg`);
                        assert.equal(link.m.color, theme === 'light' ? 'rgb(38, 52, 76)' : 'rgb(244, 240, 235)', `${width} ${theme} ${link.id} color`);
                        assert.ok(link.r.right <= state.actionsRect.right - 19.5, `${width} ${theme} ${link.id} inside actions card`);
                    }
                    const actionRows = [];
                    for (const link of state.actionLinks) {
                        let row = actionRows.find(r => Math.abs(r.top - link.r.top) < 2);
                        if (!row) { row = { top: link.r.top, heights: [], rights: [] }; actionRows.push(row); }
                        row.heights.push(link.r.height);
                        row.rights.push(link.r.right);
                    }
                    for (const row of actionRows) {
                        assert.ok(row.heights.every(h => Math.abs(h - row.heights[0]) < 1), `${width} ${theme} server action row heights aligned ${JSON.stringify(row.heights)}`);
                    }
                    // Hover the first action.
                    const cdp = await page.context().newCDPSession(page);
                    await cdp.send('DOM.enable');
                    await cdp.send('CSS.enable');
                    const doc = await cdp.send('DOM.getDocument');
                    const node = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#backupLink' });
                    await cdp.send('CSS.forcePseudoState', { nodeId: node.nodeId, forcedPseudoClasses: ['hover'] });
                    const hover = await page.evaluate(() => window.__measure('#backupLink'));
                    assert.equal(hover.backgroundColor, theme === 'light' ? 'rgb(238, 242, 255)' : 'rgb(73, 63, 82)', `${width} ${theme} server action hover`);
                    await cdp.send('CSS.forcePseudoState', { nodeId: node.nodeId, forcedPseudoClasses: [] });
                    await cdp.detach();
                    assert.equal(state.statsCard.display, 'grid', `${width} ${theme} serverStats grid`);
                    assert.equal(state.statsCard.gridTemplateColumns.split(' ').filter(Boolean).length, width <= 700 ? 1 : 3, `${width} ${theme} serverStats columns`);
                    assert.equal(state.statsCard.gap, '14px', `${width} ${theme} serverStats gap`);
                    assert.equal(state.charts.length, 3, `${width} ${theme} three metric cards`);
                    const chartBaseline = state.charts.map(chart => Math.round(chart.r.height));
                    for (const chart of state.charts) {
                        assert.equal(chart.m.display, 'flex', `${width} ${theme} metric card display`);
                        assert.equal(chart.m.padding, '14px', `${width} ${theme} metric card padding`);
                        assert.equal(chart.m.borderRadius, '11px', `${width} ${theme} metric card radius`);
                        assert.equal(chart.m.borderTopColor, expectedCardBorder, `${width} ${theme} metric card border`);
                        assert.equal(chart.m.backgroundColor, theme === 'light' ? 'rgb(244, 247, 252)' : 'rgb(57, 54, 51)', `${width} ${theme} metric card bg`);
                        assert.equal(chart.m.alignItems, 'center', `${width} ${theme} metric card align`);
                        assert.ok(chart.m.contrast >= 4.5, `${width} ${theme} metric card contrast`);
                    }
                    assert.ok(Math.max(...chartBaseline) - Math.min(...chartBaseline) <= 1, `${width} ${theme} equal metric card heights ${JSON.stringify(chartBaseline)}`);
                    if (width > 700) {
                        const widths = state.charts.map(chart => Math.round(chart.r.width));
                        assert.ok(Math.max(...widths) - Math.min(...widths) <= 1, `${width} ${theme} equal metric card widths ${JSON.stringify(widths)}`);
                    }
                    for (const charts of state.chartCanvases) {
                        assert.equal(charts.canvas.width, 48, `${width} ${theme} chart canvas box width`);
                        assert.equal(charts.canvas.height, 48, `${width} ${theme} chart canvas box height`);
                        assert.equal(charts.canvasEl.width, 48, `${width} ${theme} chart drawn width`);
                        assert.equal(charts.canvasEl.height, 48, `${width} ${theme} chart drawn height`);
                        assert.equal(charts.label.fontSize, 12, `${width} ${theme} chart label size`);
                        assert.equal(charts.label.fontWeight, '700', `${width} ${theme} chart label weight`);
                        assert.equal(charts.value.fontSize, 15, `${width} ${theme} chart value size`);
                        assert.equal(charts.value.fontWeight, '700', `${width} ${theme} chart value weight`);
                        assert.equal(charts.text.fontSize, 12, `${width} ${theme} chart supporting text size`);
                        assert.equal(charts.text.color, theme === 'light' ? 'rgb(82, 101, 125)' : 'rgb(208, 199, 189)', `${width} ${theme} chart supporting text color`);
                    }
                    assert.equal(state.tableWrap.gridColumnStart, '1', `${width} ${theme} state grid starts col 1`);
                    assert.equal(state.tableWrap.gridColumnEnd, '-1', `${width} ${theme} state grid ends -1`);
                    assert.equal(state.inner.display, 'grid', `${width} ${theme} serverStatsTable inner grid`);
                    assert.equal(state.innerCols, width <= 700 ? 1 : 3, `${width} ${theme} state grid columns`);
                    assert.equal(state.innerGap, '10px', `${width} ${theme} state grid gap`);
                    assert.equal(state.stateWrapper.margin, '0px', `${width} ${theme} state wrapper margin reset`);
                    assert.equal(state.header.gridColumnStart, '1', `${width} ${theme} state header starts col 1`);
                    assert.equal(state.header.gridColumnEnd, '-1', `${width} ${theme} state header spans all columns`);
                    assert.equal(state.header.backgroundColor, 'rgba(0, 0, 0, 0)', `${width} ${theme} state header transparent`);
                    assert.equal(state.header.color, theme === 'light' ? 'rgb(38, 52, 76)' : 'rgb(244, 240, 235)', `${width} ${theme} state header color`);
                    assert.equal(state.header.fontSize, 14, `${width} ${theme} state header size`);
                    assert.equal(state.header.fontWeight, '700', `${width} ${theme} state header weight`);
                    assert.equal(state.stateCount, 5, `${width} ${theme} state tables count`);
                    for (const box of state.state) {
                        assert.equal(box.firstTd, 'none', `${width} ${theme} empty first td hidden`);
                        assert.equal(box.lastTd, 'none', `${width} ${theme} empty last td hidden`);
                        assert.ok(box.m.width > 0, `${width} ${theme} state table width`);
                        assert.equal(box.m.borderRadius, '8px', `${width} ${theme} state table radius`);
                        assert.equal(box.m.backgroundColor, theme === 'light' ? 'rgb(244, 247, 252)' : 'rgb(57, 54, 51)', `${width} ${theme} state table bg`);
                        assert.equal(box.m.borderTopColor, expectedCardBorder, `${width} ${theme} state table border`);
                        assert.equal(box.middleTd.display, 'flex', `${width} ${theme} state middle td flex`);
                        assert.equal(box.middleTd.justifyContent, 'space-between', `${width} ${theme} state middle td space-between`);
                        assert.equal(box.middleTd.padding, '10px 12px', `${width} ${theme} state middle td padding`);
                        assert.equal(box.label.fontSize, 12, `${width} ${theme} state label size`);
                        assert.equal(box.value.fontSize, 13, `${width} ${theme} state value size`);
                        assert.equal(box.value.fontWeight, '700', `${width} ${theme} state value weight`);
                        assert.ok(box.label.contrast >= 4.5 && box.value.contrast >= 4.5, `${width} ${theme} state text contrast`);
                    }
                    assert.ok(state.docWidth <= state.vw, `${width} ${theme} p6 no overflow`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// 7. Settings card top border
const SETTINGS_FIXTURE = `${head()}<body class="${BODY}">
<section id="ntSettingsPanel">
  <header class="nt-vault-head"><h2>Settings</h2></header>
  <div class="nt-vault-body"><div class="nt-settings-scroll"><section class="nt-settings-card" id="settingsCard"><div class="nt-settings-card-head"><div><span class="nt-settings-eyebrow">HOST</span><h3>Network</h3><p>Host network configuration.</p></div></div><p>Settings body.</p></section></div></div>
</section>
</body></html>`;

test('Settings card keeps a visible top border in light and dark preview', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, SETTINGS_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const card = await page.evaluate(() => {
                        const el = document.getElementById('settingsCard');
                        const s = getComputedStyle(el);
                        const r = el.getBoundingClientRect();
                        return { borderTopWidth: s.borderTopWidth, borderTopStyle: s.borderTopStyle, borderTopColor: s.borderTopColor, borderBottomColor: s.borderBottomColor, borderRadius: s.borderRadius, background: s.backgroundColor, top: r.top, left: r.left, width: r.width };
                    });
                    assert.equal(card.borderTopWidth, '1px', `${width} ${theme} settings card top border width`);
                    assert.equal(card.borderTopStyle, 'solid', `${width} ${theme} settings card top border style`);
                    assert.equal(card.borderTopColor, theme === 'light' ? 'rgb(199, 211, 226)' : 'rgb(118, 110, 102)', `${width} ${theme} settings card top border color`);
                    assert.equal(card.borderBottomColor, card.borderTopColor, `${width} ${theme} settings card bottom border matches`);
                    assert.ok(card.width > 100 && card.top > 0, `${width} ${theme} settings card rendered`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});
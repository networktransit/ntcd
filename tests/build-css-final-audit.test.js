'use strict';
// Real Chrome checks for the final all-pages live audit fixes (items 1-15).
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
const head = (extra = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${bootstrap}</style><style>${css}</style><style>${NO_TRANSITIONS} ${extra}</style></head>`;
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
    window.__luminance = hexOrRgb => luminance(rgba(hexOrRgb));
    window.__contrast = (a, b) => {
        const x = luminance(rgba(a)), y = luminance(rgba(b));
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    };
    window.__measure = selector => {
        const el = typeof selector === 'string' ? document.querySelector(selector) : selector;
        if (!el) throw new Error('Missing element ' + selector);
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const bg = background(el);
        const fg = over(rgba(s.color), bg);
        const l1 = luminance(fg), l2 = luminance(bg);
        return {
            display: s.display, visibility: s.visibility, opacity: s.opacity, position: s.position,
            fontSize: parseFloat(s.fontSize), fontWeight: s.fontWeight, lineHeight: parseFloat(s.lineHeight),
            padding: s.padding, paddingTop: s.paddingTop, paddingRight: s.paddingRight, paddingBottom: s.paddingBottom, paddingLeft: s.paddingLeft,
            margin: s.margin, marginTop: s.marginTop, marginRight: s.marginRight, marginBottom: s.marginBottom, marginLeft: s.marginLeft,
            width: r.width, height: r.height, minWidth: s.minWidth, maxWidth: s.maxWidth, maxHeight: s.maxHeight,
            borderRadius: s.borderRadius, color: s.color, backgroundColor: s.backgroundColor,
            borderTopWidth: parseFloat(s.borderTopWidth), borderTopStyle: s.borderTopStyle, borderTopColor: s.borderTopColor,
            borderBottomColor: s.borderBottomColor,
            backgroundImage: s.backgroundImage, backgroundRepeat: s.backgroundRepeat, backgroundPosition: s.backgroundPosition, backgroundSize: s.backgroundSize,
            flexDirection: s.flexDirection, flexWrap: s.flexWrap, alignItems: s.alignItems, justifyContent: s.justifyContent,
            flexBasis: s.flexBasis, whiteSpace: s.whiteSpace, overflow: s.overflow, overflowX: s.overflowX, overflowY: s.overflowY,
            textOverflow: s.textOverflow, colorScheme: s.colorScheme, scrollbarColor: s.scrollbarColor, cursor: s.cursor,
            appearance: s.appearance || s.webkitAppearance, accentColor: s.accentColor,
            gridColumnStart: s.gridColumnStart, gridColumnEnd: s.gridColumnEnd, gridTemplateColumns: s.gridTemplateColumns,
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
        return { content: s.content, display: s.display, backgroundColor: s.backgroundColor, color: s.color, fontFamily: s.fontFamily, width: s.width, height: s.height, fontSize: s.fontSize, fontWeight: s.fontWeight, backgroundImage: s.backgroundImage, backgroundSize: s.backgroundSize, backgroundRepeat: s.backgroundRepeat };
    };
}

async function openFixture(browser, html, viewport) {
    const page = await browser.newPage({ viewport });
    await page.setContent(html);
    await page.evaluate(installMeasure);
    return page;
}

// Item 1: Create Account dialog
const ACCOUNT_DIALOG_FIXTURE = `${head()}<body class="${BODY}">
<div id="xxAddAgentModal" class="modal show" style="display:block;position:fixed;inset:0;overflow:auto">
  <div class="modal-dialog modal-dialog-centered" id="xxAddAgentModalConf">
    <div class="modal-content">
      <div class="modal-header"><h5 class="modal-title">Create Account</h5><button type="button" class="btn-close" aria-label="Close"></button></div>
      <div class="modal-body" id="xxAddAgentBody">
        <div class="nt-add-agent-flow">
          <div class="form-floating"><input id="addFlowInput" class="form-control" placeholder=" "><label for="addFlowInput">Type</label></div>
        </div>
        <div class="form-floating"><input id="createInput" class="form-control" placeholder=" "><label for="createInput">Username</label></div>
        <span id="p4hname">Username</span>
        <span id="p4hemail" class="nt-field-invalid">Email</span>
        <span id="p4hp1">Password</span>
        <span id="p4hp2" style="color: rgb(123, 36, 28)">Confirm Password</span>
        <div id="ntCreateAccountMfa"><div class="nt-mfa-enroll-box">
          <div class="nt-mfa-enroll-title"><i class="fa-solid fa-mobile-screen-button"></i> Multi-Factor Authentication <span>required</span></div>
          <div class="nt-mfa-secret-row">Manual key: <code id="ntCreateMfaSecret">ABCD EFGH IJKL MNOP</code></div>
        </div></div>
        <div style="height:1600px">tall create account content</div>
      </div>
      <div class="modal-footer"><button class="btn btn-secondary" id="idx_dlgCancelButton">Cancel</button><button class="btn btn-primary" id="idx_dlgOkButton">OK</button></div>
    </div>
  </div>
</div>
</body></html>`;

test('Create Account dialog: floating labels, field states, MFA text, secret and viewport scrolling', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, ACCOUNT_DIALOG_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(() => {
                        const m = window.__measure;
                        const p = window.__pseudo;
                        const content = m('#xxAddAgentModal .modal-content');
                        const body = m('#xxAddAgentModal .modal-body');
                        const footer = m('#xxAddAgentModal .modal-footer');
                        return {
                            createLabel: m('label[for="createInput"]'),
                            addFlowLabel: m('label[for="addFlowInput"]'),
                            createAfter: p('label[for="createInput"]', '::after'),
                            addFlowAfter: p('label[for="addFlowInput"]', '::after'),
                            valid: m('#p4hname'),
                            invalidClass: m('#p4hemail'),
                            validPassword: m('#p4hp1'),
                            invalidInline: m('#p4hp2'),
                            mfaBadge: m('.nt-mfa-enroll-title span'),
                            mfaBox: m('.nt-mfa-enroll-box'),
                            mfaSecret: m('#ntCreateMfaSecret'),
                            content, body, footer,
                            vw: innerWidth, vh: innerHeight,
                            docWidth: document.documentElement.scrollWidth
                        };
                    });
                    assert.equal(state.createAfter.backgroundColor, 'rgba(0, 0, 0, 0)', `${width} ${theme} Create Account label::after transparent`);
                    assert.equal(state.addFlowAfter.backgroundColor, 'rgba(0, 0, 0, 0)', `${width} ${theme} Add Devices label::after transparent`);
                    assert.equal(state.createLabel.color, theme === 'light' ? 'rgb(64, 83, 109)' : 'rgb(238, 233, 227)', `${width} ${theme} floating label color`);
                    assert.equal(state.addFlowLabel.color, theme === 'light' ? 'rgb(64, 83, 109)' : 'rgb(238, 233, 227)', `${width} ${theme} Add Devices label color`);
                    assert.ok(state.createLabel.contrast >= 4.5, `${width} ${theme} floating label contrast ${state.createLabel.contrast}`);
                    for (const key of ['valid', 'validPassword']) {
                        assert.equal(state[key].color, theme === 'light' ? 'rgb(38, 52, 76)' : 'rgb(244, 240, 235)', `${width} ${theme} ${key} color`);
                        assert.ok(state[key].contrast >= 4.5, `${width} ${theme} ${key} contrast`);
                    }
                    for (const key of ['invalidClass', 'invalidInline']) {
                        assert.equal(state[key].color, theme === 'light' ? 'rgb(180, 35, 24)' : 'rgb(255, 183, 189)', `${width} ${theme} ${key} color`);
                        assert.ok(state[key].contrast >= 4.5, `${width} ${theme} ${key} contrast ${state[key].contrast}`);
                    }
                    assert.equal(state.mfaBadge.color, theme === 'light' ? 'rgb(138, 75, 0)' : 'rgb(255, 210, 138)', `${width} ${theme} MFA required color`);
                    assert.ok(state.mfaBadge.contrast >= 4.5, `${width} ${theme} MFA required contrast ${state.mfaBadge.contrast}`);
                    assert.equal(state.mfaSecret.color, theme === 'light' ? 'rgb(38, 52, 76)' : 'rgb(244, 240, 235)', `${width} ${theme} MFA secret color`);
                    assert.equal(state.mfaSecret.backgroundColor, theme === 'light' ? 'rgb(238, 243, 250)' : 'rgb(36, 35, 34)', `${width} ${theme} MFA secret background`);
                    assert.ok(state.mfaSecret.contrast >= 4.5, `${width} ${theme} MFA secret contrast ${state.mfaSecret.contrast}`);
                    assert.ok(state.content.rect.height <= state.vh - 31.5, `${width} ${theme} modal content fits viewport (${state.content.rect.height} <= ${state.vh - 32})`);
                    assert.equal(state.body.overflowY, 'auto', `${width} ${theme} modal body scrolls`);
                    assert.ok(state.body.scrollHeight > state.body.clientHeight, `${width} ${theme} modal body has overflow to scroll`);
                    assert.equal(state.footer.display !== 'none', true, `${width} ${theme} footer visible`);
                    assert.ok(state.footer.rect.bottom <= state.vh + 0.5, `${width} ${theme} footer reachable within viewport`);
                    assert.ok(state.docWidth <= state.vw, `${width} ${theme} modal no document overflow`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// Item 2: All title containers
const TITLES_FIXTURE = `${head()}<body class="${BODY}">
<div id="column_l">
  ${['p1title', 'p15title', 'p30title', 'p31title', 'p40title', 'p41title', 'p52title', 'p60title', 'p115title'].map(id => `<div id="${id}"><div class="fs-4 fw-bold">${id}</div></div>`).join('')}
  <div id="p2title"><h1>My Account</h1></div>
</div>
</body></html>`;

test('all native page title containers use Connect light/dark text, underline and sizes', async () => {
    const browser = await launch();
    try {
        const ids = ['p1title', 'p2title', 'p15title', 'p30title', 'p31title', 'p40title', 'p41title', 'p52title', 'p60title', 'p115title'];
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, TITLES_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(ids => {
                        const out = {};
                        for (const id of ids) {
                            const container = document.getElementById(id);
                            const title = container.querySelector('.fs-4, h1, h2');
                            out[id] = {
                                container: window.__measure(container),
                                title: window.__measure(title)
                            };
                        }
                        return out;
                    }, ids);
                    const size = width <= 767 ? 24 : 25;
                    for (const id of ids) {
                        const c = state[id].container, t = state[id].title;
                        assert.equal(c.color, theme === 'light' ? 'rgb(38, 52, 76)' : 'rgb(244, 240, 235)', `${width} ${theme} #${id} text color`);
                        assert.equal(c.borderBottomColor, theme === 'light' ? 'rgb(226, 233, 243)' : 'rgb(98, 91, 84)', `${width} ${theme} #${id} underline`);
                        assert.notEqual(c.borderBottomColor, 'rgb(48, 65, 88)', `${width} ${theme} #${id} no legacy navy underline`);
                        assert.equal(t.fontSize, size, `${width} ${theme} #${id} title size`);
                        assert.equal(t.fontWeight, '700', `${width} ${theme} #${id} title weight`);
                        assert.ok(Math.abs(t.lineHeight - size * 1.2) < 0.1, `${width} ${theme} #${id} line-height`);
                        assert.equal(t.color, c.color, `${width} ${theme} #${id} title color`);
                        assert.ok(t.contrast >= 4.5, `${width} ${theme} #${id} contrast ${t.contrast}`);
                    }
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// Item 3 + 14 date span: dark Session Audit durations
const AUDIT_DURATIONS_FIXTURE = `${head()}<body class="${BODY}">
<div id="ntSessionAuditWorkspace">
  <div class="nt-audit-list">
    ${Array.from({ length: 44 }, (_, i) => `<button type="button" class="nt-audit-recording${i === 0 || i === 22 ? ' is-selected' : ''}"><span class="nt-audit-recording-icon"><i></i></span><span class="nt-audit-recording-copy"><strong>Device ${i}</strong><small>admin</small><span>2027-01-01 · 10:${String(i).padStart(2, '0')} · a long recording date label</span></span><span class="nt-audit-duration">${i + 1} minutes</span></button>`).join('')}
  </div>
  <dl class="nt-audit-meta-row"><dt>Target</dt><dd>NT-CoreSwitch</dd></dl>
</div>
</body></html>`;

test('dark Session Audit durations and metadata remain readable for all 44 rows', async () => {
    const browser = await launch();
    try {
        const page = await openFixture(browser, AUDIT_DURATIONS_FIXTURE, { width: 1270, height: 900 });
        try {
            for (const theme of ['light', 'dark']) {
                if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                const state = await page.evaluate(() => {
                    const recordings = [...document.querySelectorAll('.nt-audit-recording')];
                    return {
                        count: recordings.length,
                        durations: recordings.map(r => ({ selected: r.classList.contains('is-selected'), m: window.__measure(r.querySelector('.nt-audit-duration')) })),
                        strong: window.__measure('.nt-audit-recording-copy strong'),
                        dateSpan: window.__measure('.nt-audit-recording-copy span'),
                        metaDd: window.__measure('.nt-audit-meta-row dd')
                    };
                });
                assert.equal(state.count, 44, `${theme} 44 recordings`);
                for (const item of state.durations) {
                    const expected = theme === 'dark'
                        ? (item.selected ? 'rgb(244, 240, 235)' : 'rgb(208, 199, 189)')
                        : 'rgb(38, 52, 76)';
                    assert.equal(item.m.color, expected, `${theme} duration color`);
                    assert.ok(item.m.contrast >= 4.5, `${theme} duration contrast ${item.m.contrast} on ${item.m.backgroundColor}`);
                }
                assert.equal(state.strong.color, theme === 'dark' ? 'rgb(244, 240, 235)' : 'rgb(38, 52, 76)', `${theme} recording strong`);
                assert.equal(state.metaDd.color, theme === 'dark' ? 'rgb(244, 240, 235)' : 'rgb(38, 52, 76)', `${theme} metadata dd`);
                assert.ok(state.strong.contrast >= 4.5 && state.metaDd.contrast >= 4.5);
                assert.equal(state.dateSpan.whiteSpace, 'normal', `${theme} recording date span wraps`);
                assert.equal(state.dateSpan.textOverflow, 'clip', `${theme} recording date span is not ellipsized`);
                assert.notEqual(state.dateSpan.overflowX, 'hidden', `${theme} recording date span is not clipped`);
            }
        } finally {
            await page.close();
        }
    } finally {
        await browser.close();
    }
});

// Item 4: native user detail #DDD rows and MainUserState
const USER_DETAIL_FIXTURE = `${head()}<body class="${BODY}">
<div id="p2"><div id="p2logintokens"><table class="table"><tbody>
  <tr id="p2RowDdd" style="background-color:#DDD"><td><a id="p2DddLink" href="#">token user</a></td><td>token</td></tr>
  <tr><td>plain row</td><td>plain</td></tr>
</tbody></table></div></div>
<div id="p30"><div id="p30info">
  <div><strong><span id="MainUserState">Online</span></strong></div>
  <div id="p30html"><table><tbody>
    <tr id="p30RowDdd" style="background-color:#DDD"><td><a id="p30DddLink" href="#">Administrator</a></td><td>Full access</td></tr>
    <tr id="p30RowDddLower" style="background-color:#ddd"><td><a id="p30DddLinkLower" href="#">Operator</a></td><td>Scoped access</td></tr>
    <tr><td>Plain row</td><td>Plain</td></tr>
  </tbody></table></div>
</div></div>
</body></html>`;

test('dark user detail MainUserState and inline #DDD rows are readable', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, USER_DETAIL_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(() => {
                        const m = window.__measure;
                        return {
                            mainState: m('#MainUserState'),
                            p2Row: m('#p2RowDdd'),
                            p30Row: m('#p30RowDdd'),
                            p30RowLower: m('#p30RowDddLower'),
                            p2Link: m('#p2DddLink'),
                            p30Link: m('#p30DddLink'),
                            p30LinkLower: m('#p30DddLinkLower'),
                            p30RowDisplay: getComputedStyle(document.getElementById('p30RowDdd')).display
                        };
                    });
                    assert.equal(state.mainState.color, theme === 'dark' ? 'rgb(244, 240, 235)' : 'rgb(38, 52, 76)', `${width} ${theme} MainUserState color`);
                    assert.ok(state.mainState.contrast >= 4.5, `${width} ${theme} MainUserState contrast`);
                    for (const key of ['p2Row', 'p30Row', 'p30RowLower']) {
                        assert.equal(state[key].backgroundColor, theme === 'dark' ? 'rgb(57, 54, 51)' : 'rgb(244, 247, 252)', `${width} ${theme} ${key} background`);
                        assert.equal(state[key].color, theme === 'dark' ? 'rgb(244, 240, 235)' : 'rgb(38, 52, 76)', `${width} ${theme} ${key} text`);
                        assert.ok(state[key].contrast >= 4.5, `${width} ${theme} ${key} contrast ${state[key].contrast}`);
                    }
                    for (const key of ['p2Link', 'p30Link', 'p30LinkLower']) {
                        assert.equal(state[key].color, theme === 'dark' ? 'rgb(211, 193, 255)' : 'rgb(54, 87, 179)', `${width} ${theme} ${key} color`);
                        assert.ok(state[key].contrast >= 4.5, `${width} ${theme} ${key} contrast ${state[key].contrast}`);
                    }
                    assert.equal(state.p30RowDisplay, 'table-row', `${width} ${theme} row layout preserved`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// Item 5: Server stats/trace/console, report and user detail buttons
const SERVER_FIXTURE = `${head()}<body class="${BODY}">
<div id="topbar"><div id="ServerSubMenuSpan"><table id="ServerSubMenu" class="style1" role="tablist"><tbody><tr>
  <td id="ServerGeneral" class="topbar_td style3sel" role="tab" aria-selected="true">General</td>
  <td id="ServerStats" class="topbar_td" role="tab" aria-selected="false">Stats</td>
  <td id="ServerConsole" class="topbar_td" role="tab" aria-selected="false">Console</td>
  <td role="presentation" class="topbar_td_end style3">&nbsp;</td>
</tr></tbody></table></div></div>
<div id="column_l">
  <div id="p40" style="display:block"><div id="p40title"><div class="fs-4 fw-bold">My Server Stats</div></div>
    <div class="areaHead d-flex align-items-center flex-wrap p-1"><div class="d-flex align-items-center"><input value="Refresh" type="button" id="p40Refresh" class="btn btn-primary btn-sm me-2"><div class="form-check"><input class="form-check-input me-1" type="checkbox" id="p40log" checked><label class="form-check-label" for="p40log">Log-X</label></div></div><div class="toright2 d-flex align-items-center ms-auto"><select id="p40server" style="display:none"></select><select id="p40type" class="form-select-sm me-1"><option>Connections</option></select><select id="p40time" class="form-select-sm me-1"><option>Last day</option></select><i class="fa-solid fa-download" title="Download data points (.csv)"></i></div></div>
    <canvas id="serverMainStats"></canvas></div>
  <div id="p41" style="display:block"><div id="p41title"><div class="fs-4 fw-bold">My Server Tracing</div></div>
    <div class="areaHead d-flex align-items-center flex-wrap p-1"><div class="d-flex align-items-center"><input value="Tracing" type="button" id="p41Trace" class="btn btn-primary btn-sm me-1"><span id="p41traceStatus">None</span></div><div class="toright2 d-flex align-items-center ms-auto"><label for="p41limitdropdown" class="me-1">Show</label><select id="p41limitdropdown" class="form-select-sm me-1"><option>Last 100</option></select><input value="Clear" type="button" id="p41Clear" class="btn btn-primary btn-sm me-1"><i class="fa-solid fa-download"></i></div></div><div id="p41events"></div></div>
  <div id="p15" style="display:block"><div id="p15title" class="d-flex align-items-center"><div class="fs-4 fw-bold">Console</div></div>
    <table id="consoleTable" cellpadding="0" cellspacing="0"><tbody>
      <tr><td class="areaHead d-flex flex-wrap"><div id="p15statetext" class="d-flex align-items-center">Running</div><div class="d-flex align-items-center ms-auto"><div id="p15coreName" class="me-1"></div><input type="button" id="p15uploadCore" class="btn btn-primary me-1 btn-sm" value="Agent Action"><i class="fa-solid fa-download me-1"></i></div></td></tr>
      <tr><td><div class="areaProgress"><div id="consoleprogressbar"></div></div></td></tr>
      <tr><td id="p15agentConsole"><pre id="p15agentConsoleText">${'very long console output line '.repeat(35)}</pre></td></tr>
      <tr><td class="areaFoot"><table style="width:100%"><tbody><tr><td style="width:99%"><input id="p15consoleText" class="form-control"></td><td>&nbsp;</td><td id="p15outputselecttd"><select id="p15outputselect"><option>Agent</option></select></td><td style="width:1%"><input id="id_p15consoleClear" type="button" class="btn btn-primary bottombutton" value="Clear"></td></tr></tbody></table></td></tr>
    </tbody></table></div>
  <div id="p60" style="display:block"><div id="p60title"><div class="fs-4 fw-bold">My Reports</div></div><table class="pTable"><tr><td class="style14"><div style="float:right;line-height:22px"><a id="p60downloadReportDiv" href="#"><i class="fa-solid fa-download" title="Download Report"></i></a></div><div><button class="btn btn-primary btn-sm me-2 m-1" id="generateReportBtn"><i class="fa-regular fa-file-alt"></i> Generate Report...</button></div></td></tr></table><div id="p60report"><table><thead><tr><th>Date</th></tr></thead><tbody><tr><td>2027-01-01</td></tr></tbody></table><a id="p60ReportLink" href="#">Details</a></div></div>
  <div id="p30" style="display:block"><div id="p30title" class="d-flex align-items-center"><div class="fs-4 fw-bold">General</div><button id="ntUserAccessGroups" class="btn btn-primary btn-sm ms-3">Access Groups</button></div><div id="p30info"><div id="p30html"><input type="button" id="p30Notes" class="btn btn-primary btn-sm me-1" value="Notes"><button type="button" id="p30Secondary" class="btn btn-secondary btn-sm me-1">Secondary</button><button type="button" id="p30AddUserGroup" class="btn btn-primary btn-sm me-2 mb-1"><i class="fa-solid fa-circle-plus"></i> Add User Group</button><button type="button" id="p30AddDevice" class="btn btn-primary btn-sm me-2 mb-1"><i class="fa-solid fa-circle-plus"></i> Add Device</button></div></div></div>
</div>
</body></html>`;

test('Server Stats, Trace, Console, Report and User detail use Connect light/dark controls', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 1181, 390]) {
            const page = await openFixture(browser, SERVER_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const base = width <= 850 ? 44 : 36;
                    const state = await page.evaluate(() => {
                        const m = window.__measure;
                        const rect = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
                        return {
                            vw: innerWidth,
                            serverSpan: m('#ServerSubMenuSpan'),
                            serverMenu: m('#ServerSubMenu'),
                            serverTabActive: m('#ServerStats'),
                            p40: m('#p40'), p41: m('#p41'), p15: m('#p15'),
                            p40Head: m('#p40 .areaHead'), p41Head: m('#p41 .areaHead'), p15Head: m('#p15 .areaHead'), p15Foot: m('#p15 .areaFoot'),
                            p40Refresh: m('#p40Refresh'), p41Trace: m('#p41Trace'), p41Clear: m('#p41Clear'), p15Action: m('#p15uploadCore'), p15Clear: m('#id_p15consoleClear'),
                            p40Type: m('#p40type'), p40Time: m('#p40time'), p15Select: m('#p15outputselect'), p15Input: m('#p15consoleText'),
                            p15Console: rect(document.getElementById('p15agentConsole')),
                            p15ConsoleText: rect(document.getElementById('p15consoleText')),
                            p15ClearRect: rect(document.getElementById('id_p15consoleClear')),
                            consoleTable: rect(document.getElementById('consoleTable')),
                            p15Scroll: { sw: document.getElementById('p15').scrollWidth, cw: document.getElementById('p15').clientWidth },
                            p60: m('#p60'), p60Title: m('#p60title'), p60Td: m('#p60 td.style14'), p60Btn: m('#generateReportBtn'), p60Report: m('#p60report'), p60Link: m('#p60ReportLink'),
                            p60Table: m('#p60report table'),
                            p30: m('#p30'), p30AccessGroups: m('#ntUserAccessGroups'), p30Notes: m('#p30Notes'), p30AddGroup: m('#p30AddUserGroup'), p30AddDevice: m('#p30AddDevice'), p30Secondary: m('#p30Secondary'),
                            docWidth: document.documentElement.scrollWidth
                        };
                    });
                    assert.equal(state.serverSpan.backgroundColor, 'rgba(0, 0, 0, 0)', `${width} ${theme} ServerSubMenuSpan transparent`);
                    assert.equal(state.serverMenu.backgroundColor, 'rgba(0, 0, 0, 0)', `${width} ${theme} ServerSubMenu transparent`);
                    assert.notEqual(state.serverMenu.backgroundColor, 'rgb(52, 58, 64)', `${width} ${theme} no #343a40 Server bar`);
                    assert.notEqual(state.serverTabActive.backgroundColor, 'rgb(52, 58, 64)', `${width} ${theme} no #343a40 Server tab`);
                    assert.ok(state.serverTabActive.contrast >= 4.5, `${width} ${theme} Server tab contrast`);
                    for (const key of ['p40Head', 'p41Head', 'p15Head', 'p15Foot']) {
                        assert.equal(state[key].backgroundColor, theme === 'dark' ? 'rgb(48, 46, 44)' : 'rgb(255, 255, 255)', `${width} ${theme} ${key} background`);
                        assert.ok(state[key].contrast >= 4.5, `${width} ${theme} ${key} contrast`);
                    }
                    for (const key of ['p40Refresh', 'p41Trace', 'p41Clear', 'p15Action', 'p15Clear']) {
                        const button = state[key];
                        assert.ok(button.height >= base, `${width} ${theme} ${key} height ${button.height}`);
                        assert.equal(button.borderRadius, '6px', `${width} ${theme} ${key} radius`);
                        assert.equal(button.fontSize, 13, `${width} ${theme} ${key} font-size`);
                        assert.equal(button.backgroundColor, theme === 'dark' ? 'rgb(211, 193, 255)' : 'rgb(54, 87, 179)', `${width} ${theme} ${key} primary background`);
                        assert.equal(button.color, theme === 'dark' ? 'rgb(36, 32, 40)' : 'rgb(255, 255, 255)', `${width} ${theme} ${key} primary text`);
                        assert.ok(button.contrast >= 4.5, `${width} ${theme} ${key} contrast`);
                    }
                    for (const key of ['p40Type', 'p40Time', 'p15Select']) {
                        const select = state[key];
                        assert.notEqual(select.backgroundImage, 'none', `${width} ${theme} ${key} arrow present`);
                        assert.ok(select.backgroundImage.includes('svg'), `${width} ${theme} ${key} arrow svg`);
                        assert.equal(select.backgroundImage.toLowerCase().includes(theme === 'dark' ? 'd0c7bd' : '42546b'), true, `${width} ${theme} ${key} arrow colour`);
                        assert.equal(select.backgroundRepeat, 'no-repeat', `${width} ${theme} ${key} arrow repeat`);
                        assert.ok(parseFloat(select.paddingRight) >= 28, `${width} ${theme} ${key} arrow padding`);
                        assert.ok(select.height >= base, `${width} ${theme} ${key} height`);
                    }
                    assert.equal(state.p15Input.backgroundColor, theme === 'dark' ? 'rgb(57, 54, 51)' : 'rgb(255, 255, 255)', `${width} ${theme} p15 input background`);
                    assert.ok(state.p15ConsoleText.right <= state.vw + 0.5, `${width} ${theme} p15consoleText within viewport (${state.p15ConsoleText.right} > ${state.vw})`);
                    assert.ok(state.p15ClearRect.right <= state.vw + 0.5, `${width} ${theme} id_p15consoleClear within viewport (${state.p15ClearRect.right} > ${state.vw})`);
                    assert.ok(state.consoleTable.right <= state.vw + 0.5, `${width} ${theme} consoleTable within viewport`);
                    assert.ok(state.p15Scroll.sw <= state.p15Scroll.cw + 1, `${width} ${theme} #p15 has no horizontal overflow (${state.p15Scroll.sw}/${state.p15Scroll.cw})`);
                    assert.equal(state.p60.backgroundColor, theme === 'dark' ? 'rgb(36, 35, 34)' : 'rgb(246, 248, 252)', `${width} ${theme} p60 background`);
                    assert.equal(state.p60Td.color, theme === 'dark' ? 'rgb(244, 240, 235)' : 'rgb(38, 52, 76)', `${width} ${theme} p60 td ink`);
                    assert.ok(state.p60Td.contrast >= 4.5, `${width} ${theme} p60 td contrast`);
                    assert.ok(state.p60Btn.height >= base, `${width} ${theme} Generate Report height`);
                    assert.equal(state.p60Btn.backgroundColor, theme === 'dark' ? 'rgb(211, 193, 255)' : 'rgb(54, 87, 179)', `${width} ${theme} Generate Report bg`);
                    assert.ok(state.p60Btn.contrast >= 4.5, `${width} ${theme} Generate Report contrast`);
                    assert.equal(state.p60Report.backgroundColor, theme === 'dark' ? 'rgb(48, 46, 44)' : 'rgb(255, 255, 255)', `${width} ${theme} p60 report surface`);
                    assert.equal(state.p60Link.color, theme === 'dark' ? 'rgb(211, 193, 255)' : 'rgb(54, 87, 179)', `${width} ${theme} p60 report link`);
                    for (const key of ['p60Td', 'p60Link', 'p60Table']) assert.ok(state[key].contrast >= 4.5, `${width} ${theme} ${key} contrast`);
                    for (const key of ['p30AccessGroups', 'p30Notes', 'p30AddGroup', 'p30AddDevice']) {
                        const button = state[key];
                        assert.ok(button.height >= base, `${width} ${theme} ${key} height`);
                        assert.equal(button.backgroundColor, theme === 'dark' ? 'rgb(211, 193, 255)' : 'rgb(54, 87, 179)', `${width} ${theme} ${key} primary background`);
                        assert.equal(button.color, theme === 'dark' ? 'rgb(36, 32, 40)' : 'rgb(255, 255, 255)', `${width} ${theme} ${key} primary text`);
                        assert.ok(button.contrast >= 4.5, `${width} ${theme} ${key} contrast`);
                        assert.notEqual(button.backgroundColor, 'rgb(61, 139, 208)', `${width} ${theme} ${key} no legacy blue`);
                        assert.notEqual(button.backgroundColor, 'rgb(17, 28, 43)', `${width} ${theme} ${key} no legacy navy`);
                    }
                    assert.equal(state.p30Secondary.backgroundColor, theme === 'dark' ? 'rgb(57, 54, 51)' : 'rgb(255, 255, 255)', `${width} ${theme} p30 secondary background`);
                    assert.equal(state.p30Secondary.color, theme === 'dark' ? 'rgb(244, 240, 235)' : 'rgb(38, 52, 76)', `${width} ${theme} p30 secondary text`);
                    assert.ok(state.p30Secondary.height >= base && state.p30Secondary.contrast >= 4.5, `${width} ${theme} p30 secondary size/contrast`);
                    assert.ok(state.docWidth <= state.vw, `${width} ${theme} server pages no overflow`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// Item 6: select chevrons
const SELECTS_FIXTURE = `${head()}<body class="${BODY}">
<div id="devListToolbarSpan">
  <select id="DevFilterSelect"><option>All</option></select>
  <select id="sortselect"><option>Group</option></select>
  <select id="viewselect"><option>Columns</option></select>
  <select id="sizeselect"><option>Small</option></select>
</div>
<div id="ntSummaryDashboard"><select id="ntSummaryRange" class="nt-summary-range-select"><option>Last 30 days</option></select></div>
<section id="ntSessionAuditWorkspace">
  <div class="nt-audit-filters"><label><i class="fa-solid fa-magnifying-glass"></i><input type="search" aria-label="Search"></label><select id="auditProtocol" aria-label="Protocol"><option>All</option></select><button type="button" aria-label="Refresh"><i></i></button></div>
  <div class="nt-ssh-replay-toolbar"><button type="button" data-ssh-replay-play>Play</button><label>Speed <select id="sshSpeed"><option>1×</option></select></label></div>
  <div class="nt-gui-replay-toolbar"><label>Speed <select id="guiSpeed"><option>1×</option></select></label></div>
</section>
<section id="ntSettingsPanel"><header class="nt-vault-head"><h2>Settings</h2></header><div class="nt-settings-card"><label class="nt-settings-field">Transport<select id="ntSyslogTransport"><option>UDP</option></select></label><select id="ntOtherSelect"><option>X</option></select></div></section>
<div id="p5"><table id="p5toolbar"><tbody><tr><td id="p5filehead"></td></tr><tr><td id="p5filesubhead"><div class="d-flex align-items-center ms-auto"><select id="p5sortdropdown" class="form-select-sm"><option>Sort by name</option></select></div></td></tr></tbody></table></div>
</body></html>`;

test('all audited selects keep a visible light/dark chevron after background shorthand rules', async () => {
    const browser = await launch();
    try {
        const ids = ['DevFilterSelect', 'sortselect', 'viewselect', 'sizeselect', 'ntSummaryRange', 'auditProtocol', 'sshSpeed', 'guiSpeed', 'ntSyslogTransport', 'ntOtherSelect', 'p5sortdropdown'];
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, SELECTS_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const base = width <= 850 ? 44 : 36;
                    const state = await page.evaluate(ids => {
                        const out = {};
                        for (const id of ids) {
                            const el = document.getElementById(id);
                            const s = getComputedStyle(el);
                            out[id] = { ...window.__measure(el), id, colorScheme: s.colorScheme };
                        }
                        return out;
                    }, ids);
                    for (const id of ids) {
                        const m = state[id];
                        assert.equal(m.display === 'none', false, `${width} ${theme} #${id} visible`);
                        assert.ok(m.backgroundImage.includes('svg'), `${width} ${theme} #${id} has svg chevron (${m.backgroundImage.slice(0, 60)})`);
                        assert.equal(m.backgroundImage.toLowerCase().includes(theme === 'dark' ? 'd0c7bd' : '42546b'), true, `${width} ${theme} #${id} chevron colour`);
                        assert.equal(m.backgroundRepeat, 'no-repeat', `${width} ${theme} #${id} chevron repeat`);
                        assert.ok(m.backgroundPosition.includes('12px'), `${width} ${theme} #${id} chevron position ${m.backgroundPosition}`);
                        assert.equal(m.backgroundSize, '14px 14px', `${width} ${theme} #${id} chevron size ${m.backgroundSize}`);
                        assert.ok(parseFloat(m.paddingRight) >= 28 && parseFloat(m.paddingRight) <= 42, `${width} ${theme} #${id} padding-right ${m.paddingRight}`);
                        assert.ok(m.height >= base, `${width} ${theme} #${id} height ${m.height} < ${base}`);
                        assert.equal(m.backgroundColor, theme === 'dark' ? (id === 'auditProtocol' ? 'rgb(48, 46, 44)' : 'rgb(57, 54, 51)') : 'rgb(255, 255, 255)', `${width} ${theme} #${id} background`);
                        assert.equal(m.color, theme === 'dark' ? 'rgb(244, 240, 235)' : 'rgb(38, 52, 76)', `${width} ${theme} #${id} ink`);
                        assert.equal(m.colorScheme, theme === 'dark' ? 'dark' : 'light', `${width} ${theme} #${id} color-scheme`);
                        const arrowContrast = await page.evaluate(({ theme, bg }) => {
                            const arrow = theme === 'dark' ? 'rgb(208, 199, 189)' : 'rgb(66, 84, 107)';
                            return window.__contrast(arrow, bg);
                        }, { theme, bg: m.backgroundColor });
                        assert.ok(arrowContrast >= 3, `${width} ${theme} #${id} chevron contrast ${arrowContrast}`);
                    }
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// Item 7: Summary wide panels, hours/days bars and table
const SUMMARY_FIXTURE = `${head()}<body class="${BODY}">
<div id="ntSummaryDashboard">
  <div class="nt-summary-head"><h2>Access Summary</h2></div>
  <div class="nt-summary-grid">
    <section class="nt-summary-panel nt-summary-panel-wide" id="widePanel">
      <div class="nt-summary-panel-head"><h3>Peak Connection Times (per day)</h3></div>
      <div class="nt-summary-days">
        ${Array.from({ length: 31 }, (_, i) => `<div class="nt-summary-day"><em class="nt-summary-day-value">${i}</em><div class="nt-summary-day-track"><span style="height:50%"></span></div><small>01-${String(i + 1).padStart(2, '0')}</small></div>`).join('')}
      </div>
      <div class="nt-summary-panel-head"><h3>Peak Connection Times</h3><span class="nt-summary-panel-pill">Last 30 days</span></div>
      <div class="nt-summary-hours">
        ${Array.from({ length: 24 }, (_, i) => `<div class="nt-summary-hour"><em class="nt-summary-hour-value">${i}</em><div class="nt-summary-hour-track"><span style="height:50%"></span></div><small>${String(i).padStart(2, '0')}</small></div>`).join('')}
      </div>
      <details class="nt-summary-chart-data" open><summary>View chart data</summary><div class="nt-summary-table-wrap"><table class="nt-summary-table">
        <thead><tr><th>Start date</th><th>User</th><th>User group</th><th>Protocol</th><th>Target</th><th>Target group</th><th>Duration</th></tr></thead>
        <tbody><tr><td class="nt-summary-nowrap">2027-01-01 10:00</td><td>admin</td><td>IT Operations</td><td>SSH</td><td>NT-CoreSwitch</td><td>Infrastructure</td><td class="nt-summary-nowrap">12 minutes</td></tr></tbody>
      </table></div></details>
    </section>
    <section class="nt-summary-panel"><div class="nt-summary-panel-head"><h3>Other</h3></div></section>
    <section class="nt-summary-panel"><div class="nt-summary-panel-head"><h3>Other 2</h3></div></section>
  </div>
</div>
</body></html>`;

test('Summary wide panels, 31 daily bars, 24 hourly bars and tables fit without clipping', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 1181, 390]) {
            const page = await openFixture(browser, SUMMARY_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(() => {
                        const rect = el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
                        const wide = document.getElementById('widePanel');
                        const grid = document.querySelector('.nt-summary-grid');
                        const hours = document.querySelector('.nt-summary-hours');
                        const days = document.querySelector('.nt-summary-days');
                        const tableWrap = document.querySelector('.nt-summary-table-wrap');
                        const table = document.querySelector('.nt-summary-table');
                        const hourEls = [...document.querySelectorAll('.nt-summary-hour')];
                        const dayEls = [...document.querySelectorAll('.nt-summary-day')];
                        return {
                            wide: rect(wide), grid: rect(grid), wideGridColumn: getComputedStyle(wide).gridColumn,
                            hours: { ...rect(hours), sw: hours.scrollWidth, cw: hours.clientWidth, overflowX: getComputedStyle(hours).overflowX, height: getComputedStyle(hours).height },
                            days: { ...rect(days), sw: days.scrollWidth, cw: days.clientWidth, overflowX: getComputedStyle(days).overflowX },
                            hourCount: hourEls.length, dayCount: dayEls.length,
                            hourWidths: hourEls.map(el => rect(el).width),
                            hourMinWidth: getComputedStyle(hourEls[0]).minWidth,
                            dayMinWidth: getComputedStyle(dayEls[0]).minWidth,
                            hourSmallOutside: hourEls.some(el => { const a = rect(el.querySelector('small')), b = rect(hours); return a.top < b.top - 0.5 || a.bottom > b.bottom + 0.5; }),
                            daySmallOutside: dayEls.some(el => { const a = rect(el.querySelector('small')), b = rect(el); return a.left < b.left - 0.5 || a.right > b.right + 0.5; }),
                            hourLabelsClipped: hourEls.some(el => { const a = el.querySelector('small'); return a.scrollWidth > a.clientWidth + 1; }),
                            dayLabelsClipped: dayEls.some(el => { const a = el.querySelector('small'); return a.scrollWidth > a.clientWidth + 1; }),
                            pillWhiteSpace: getComputedStyle(document.querySelector('.nt-summary-panel-pill')).whiteSpace,
                            tableWrap: rect(tableWrap), tableSw: table.scrollWidth, tableCw: table.clientWidth,
                            nowrapCells: [...document.querySelectorAll('.nt-summary-table .nt-summary-nowrap')].map(el => getComputedStyle(el).whiteSpace),
                            docWidth: document.documentElement.scrollWidth, vw: innerWidth
                        };
                    });
                    assert.ok(Math.abs(state.wide.width - state.grid.width) <= 1.5, `${width} ${theme} wide panel spans both columns (${state.wide.width}/${state.grid.width})`);
                    assert.equal(state.hourCount, 24, `${width} ${theme} 24 hourly bars`);
                    assert.equal(state.dayCount, 31, `${width} ${theme} 31 daily bars`);
                    assert.equal(state.hourSmallOutside, false, `${width} ${theme} hourly labels not clipped vertically`);
                    assert.equal(state.dayLabelsClipped, false, `${width} ${theme} daily labels not clipped`);
                    assert.equal(state.pillWhiteSpace, 'nowrap', `${width} ${theme} summary pill nowrap`);
                    for (const cell of state.nowrapCells) assert.equal(cell, 'nowrap', `${width} ${theme} date cell nowrap`);
                    assert.ok(state.docWidth <= state.vw, `${width} ${theme} no page overflow`);
                    if (width >= 1100) {
                        assert.equal(state.hourMinWidth, '0px', `${width} ${theme} no forced 32px hour min-width`);
                        assert.equal(state.dayMinWidth, '0px', `${width} ${theme} no forced day min-width`);
                        assert.ok(state.hours.sw <= state.hours.cw + 1, `${width} ${theme} 24 hours fit (${state.hours.sw}/${state.hours.cw})`);
                        assert.ok(state.days.sw <= state.days.cw + 1, `${width} ${theme} 31 days fit (${state.days.sw}/${state.days.cw})`);
                        assert.ok(state.hourWidths.every(w => w > 0), `${width} ${theme} hour bars have width`);
                        assert.ok(state.tableSw <= state.tableWrap.width + 1, `${width} ${theme} summary table fits (${state.tableSw}/${state.tableWrap.width})`);
                    } else {
                        assert.equal(state.hours.overflowX, 'auto', '390 hours scroll gracefully');
                        assert.equal(state.daySmallOutside, false, '390 daily labels fit inside their bars');
                        assert.equal(state.hourLabelsClipped, false, '390 hourly labels not clipped');
                    }
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// Item 8: Credential Vault audit table
const VAULT_AUDIT_FIXTURE = `${head()}<body class="${BODY}">
<div id="ntVaultPanel"><div class="nt-vault-body"><div class="nt-vault-grid">
  <div class="nt-vault-main"><div class="nt-vault-list"></div></div>
  <div class="nt-vault-side">
    <div class="nt-vault-side-head"><b>Vault audit trail</b><span>latest 2</span></div>
    <div class="nt-vault-audit-wrap">
      <table class="nt-vault-audit"><thead><tr><th>Time</th><th>Action</th><th>Actor</th><th>Credential</th><th>Target</th><th>Detail</th></tr></thead>
      <tbody>
        <tr><td class="nt-vault-audit-time">10:00</td><td><span class="nt-vault-action is-use">Use</span></td><td>admin</td><td>Core switch admin</td><td>NT-CoreSwitch</td><td class="nt-vault-audit-detail">Used credential for SSH session on NT-CoreSwitch from 10.20.30.10</td></tr>
        <tr><td class="nt-vault-audit-time">09:58</td><td><span class="nt-vault-action is-edit">Edit</span></td><td>adib</td><td>File server root</td><td>NT-FileServer</td><td class="nt-vault-audit-detail">Updated rotation policy and target binding; verified with device</td></tr>
      </tbody></table>
    </div>
  </div>
</div></div></div>
</body></html>`;

test('Credential Vault audit table fits its panel without offscreen Detail cells or tall rows', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, VAULT_AUDIT_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(() => {
                        const rect = el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
                        const wrap = document.querySelector('.nt-vault-audit-wrap');
                        const table = document.querySelector('table.nt-vault-audit');
                        const detail = table.querySelector('.nt-vault-audit-detail');
                        const rows = [...table.querySelectorAll('tbody tr')];
                        return {
                            wrap: rect(wrap), wrapSw: wrap.scrollWidth, wrapCw: wrap.clientWidth,
                            table: rect(table), tableSw: table.scrollWidth, tableCw: table.clientWidth,
                            tableLayout: getComputedStyle(table).tableLayout,
                            detail: { ...rect(detail), contrast: window.__measure(detail).contrast, color: getComputedStyle(detail).color },
                            headers: [...table.querySelectorAll('th')].map(th => ({ text: th.textContent, rect: rect(th), color: getComputedStyle(th).color })),
                            rowHeights: rows.map(row => rect(row).height),
                            detailRight: rect(detail).right,
                            docWidth: document.documentElement.scrollWidth, vw: innerWidth
                        };
                    });
                    assert.equal(state.tableLayout, 'fixed', `${width} ${theme} vault audit table-layout fixed`);
                    assert.ok(state.tableSw <= state.wrapCw + 1, `${width} ${theme} vault audit fits wrap (${state.tableSw}/${state.wrapCw})`);
                    assert.ok(state.wrapSw <= state.wrapCw + 1, `${width} ${theme} vault audit wrap no horizontal overflow (${state.wrapSw}/${state.wrapCw})`);
                    assert.ok(state.detailRight <= state.wrap.right + 0.5, `${width} ${theme} Detail column inside panel (${state.detailRight}/${state.wrap.right})`);
                    assert.ok(state.detail.contrast >= 4.5, `${width} ${theme} Detail contrast ${state.detail.contrast}`);
                    for (const h of state.headers) {
                        assert.ok(h.rect.right <= state.wrap.right + 0.5, `${width} ${theme} header ${h.text} inside panel`);
                    }
                    assert.ok(state.rowHeights.every(h => h < 99), `${width} ${theme} no 99px rows ${JSON.stringify(state.rowHeights)}`);
                    assert.ok(state.docWidth <= state.vw, `${width} ${theme} vault no page overflow`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// Item 9: dark Access groups
const GROUPS_FIXTURE = `${head()}<body class="${BODY}">
<section id="ntGroupsSection" class="nt-groups-section">
  <div class="nt-group-separator-heading"><div><span class="nt-summary-eyebrow">ACCESS CONTROL</span><h2>Access groups</h2><p>Access Groups and the devices assigned to each group.</p></div>
    <div class="nt-groups-controls"><label class="nt-groups-search"><i class="fa-solid fa-magnifying-glass"></i><input id="ntGroupsSearch" type="search" placeholder="Search groups or devices..."></label></div></div>
  <div class="nt-group-cards nt-group-accordion">
    <section class="nt-group-card nt-group-accordion-item is-open"><div class="nt-group-head">
      <button type="button" class="nt-group-expand-btn" id="groupExpand" aria-expanded="true" aria-label="Hide devices in HR"></button>
      <button type="button" class="nt-group-title nt-group-title-btn" id="groupTitle"><span class="nt-group-title-icon"><i></i></span><span><h3>Human Resources</h3><p>People operations</p></span></button>
      <div class="nt-group-meta"><span class="nt-group-count">3 devices</span><span class="nt-group-count">2 users</span></div>
      <div class="nt-group-actions"><button type="button" class="nt-group-action-btn is-primary" id="groupManage">Manage Devices</button><button type="button" class="nt-group-action-btn is-danger" id="groupDelete">Delete</button></div>
    </div><div class="nt-group-accordion-body"><div class="nt-group-device"><span class="nt-group-device-icon"><i></i></span><span class="nt-group-device-copy"><strong>NT-CoreSwitch</strong><small>Linux</small></span><span class="nt-group-device-actions"><button type="button" class="nt-group-device-btn" id="groupDeviceDetails">Details</button><button type="button" class="nt-group-device-btn is-connect" id="groupDeviceConnect">Connect</button></span></div></div></section>
  </div>
</section>
</body></html>`;

test('dark Access groups use warm graphite surfaces while light groups stay light', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, GROUPS_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(() => {
                        const m = window.__measure;
                        return {
                            search: m('.nt-groups-search'), searchInput: m('#ntGroupsSearch'), card: m('.nt-group-card'),
                            count: m('.nt-group-count'), expand: m('#groupExpand'), manage: m('#groupManage'), del: m('#groupDelete'),
                            details: m('#groupDeviceDetails'), connect: m('#groupDeviceConnect'), heading: m('.nt-group-separator-heading h2'),
                            placeholder: getComputedStyle(document.getElementById('ntGroupsSearch'), '::placeholder').color
                        };
                    });
                    if (theme === 'light') {
                        assert.equal(state.card.backgroundColor, 'rgb(255, 255, 255)', 'light group card stays white');
                        assert.equal(state.search.backgroundColor, 'rgb(255, 255, 255)', 'light group search stays white');
                        assert.equal(state.manage.backgroundColor, 'rgb(54, 87, 179)', 'light group primary stays Connect blue');
                    } else {
                        assert.equal(state.search.backgroundColor, 'rgb(57, 54, 51)', 'dark group search background');
                        assert.equal(state.search.borderTopColor, 'rgb(98, 91, 84)', 'dark group search border');
                        assert.equal(state.search.color, 'rgb(244, 240, 235)', 'dark group search text');
                        assert.ok(state.search.height >= (width <= 850 ? 44 : 36), `dark group search height ${state.search.height}`);
                        assert.equal(state.searchInput.color, 'rgb(244, 240, 235)', 'dark group search input text');
                        assert.equal(state.placeholder, 'rgb(208, 199, 189)', 'dark group search placeholder');
                        assert.equal(state.card.backgroundColor, 'rgb(48, 46, 44)', 'dark group card background');
                        assert.ok(state.card.backgroundImage.includes('linear-gradient'), 'dark group card warm gradient');
                        assert.ok(state.card.backgroundImage.includes('57, 54, 51') && state.card.backgroundImage.includes('48, 46, 44'), 'dark group card warm gradient colors');
                        assert.equal(state.card.backgroundImage.includes('27, 43, 67'), false, 'no navy card gradient');
                        assert.equal(state.card.borderTopColor, 'rgb(98, 91, 84)', 'dark group card border');
                        assert.equal(state.count.color, 'rgb(211, 193, 255)', 'dark group count text');
                        assert.equal(state.count.backgroundColor, 'rgb(73, 63, 82)', 'dark group count bg');
                        assert.equal(state.expand.backgroundColor, 'rgb(57, 54, 51)', 'dark expand warm bg');
                        assert.equal(state.expand.color, 'rgb(244, 240, 235)', 'dark expand warm text');
                        assert.equal(state.manage.backgroundColor, 'rgb(211, 193, 255)', 'dark group manage bg');
                        assert.equal(state.manage.color, 'rgb(36, 32, 40)', 'dark group manage text');
                        for (const key of ['expand', 'manage', 'del', 'details', 'connect']) assert.ok(state[key].contrast >= 4.5, `dark ${key} contrast ${state[key].contrast}`);
                    }
                    assert.ok(state.heading.contrast >= 4.5, `${width} ${theme} group heading contrast`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// Item 10: checkboxes
const CHECKBOX_FIXTURE = `${head()}<body class="${BODY}">
<div id="p1"><label><input class="form-check-input me-1" type="checkbox" id="RealNameCheckBox"> OS Name</label></div>
<div id="p4"><label><input id="p4randomPassword" type="checkbox" class="form-check-input me-2"> Randomize the password.</label><label><input id="p4removeEvents" type="checkbox" class="form-check-input me-2" checked> Remove all previous events.</label><label><input id="p4resetNextLogin" type="checkbox" class="form-check-input me-2"> Force password reset.</label></div>
<div id="xxAddAgentModal" class="modal show" style="display:block;position:static"><div class="modal-dialog"><div class="modal-content"><div class="modal-body">
  <label><input id="d2showTraffic" type="checkbox" class="form-check-input me-2"> Show Traffic</label>
  <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" id="dpAddDevCritical" style="width:auto"> Critical device</label>
</div></div></div></div>
<section id="ntSettingsPanel"><div class="nt-settings-card"><label class="nt-settings-switch"><input id="ntRetEnabled" type="checkbox"><span>Enable automatic retention</span></label></div></section>
<section id="ntVaultPanel"><div class="nt-vault-body"><label class="nt-vault-grant"><input id="ntVaultGrant" type="checkbox" name="ntVaultGrant"> <span>Grant</span></label></div></section>
<div id="p5"><div id="p5filetable"><span id="p5files"><div class="filelist"><input class="fcb form-check-input m-1" type="checkbox" id="p5FileCheck"><span title="file.txt">file.txt</span></div></span></div></div>
</body></html>`;

test('native checkboxes use Connect light/dark visuals and accessible sizes', async () => {
    const browser = await launch();
    try {
        const ids = ['RealNameCheckBox', 'p4randomPassword', 'p4removeEvents', 'p4resetNextLogin', 'd2showTraffic', 'dpAddDevCritical', 'ntRetEnabled', 'ntVaultGrant', 'p5FileCheck'];
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, CHECKBOX_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(ids => {
                        const out = {};
                        for (const id of ids) out[id] = window.__measure('#' + id);
                        return out;
                    }, ids);
                    const base = width <= 850 ? 24 : 18;
                    for (const id of ids) {
                        const m = state[id];
                        const checked = id === 'p4removeEvents';
                        if (width <= 850 && ['p5FileCheck'].includes(id)) {
                            assert.ok(m.rect.width >= 44 && m.rect.height >= 44, `${width} ${theme} #${id} native page touch target ${m.rect.width}x${m.rect.height}`);
                        } else {
                            assert.ok(m.rect.width >= base && m.rect.height >= base, `${width} ${theme} #${id} size ${m.rect.width}x${m.rect.height} < ${base}`);
                        }
                        assert.equal(m.appearance, 'none', `${width} ${theme} #${id} appearance none`);
                        assert.equal(m.borderTopWidth, 1, `${width} ${theme} #${id} visible border`);
                        if (width <= 850 && id === 'p4removeEvents') {
                            assert.ok(m.rect.width >= 44 && m.rect.height >= 44, `${width} ${theme} native Users checkbox touch target ${m.rect.width}x${m.rect.height}`);
                        }
                        if (checked) {
                            assert.equal(m.backgroundColor, theme === 'dark' ? 'rgb(211, 193, 255)' : 'rgb(54, 87, 179)', `${width} ${theme} #${id} checked bg`);
                            assert.ok(m.backgroundImage.includes('svg'), `${width} ${theme} #${id} checked mark`);
                        } else {
                            assert.equal(m.backgroundColor, theme === 'dark' ? 'rgb(57, 54, 51)' : 'rgb(255, 255, 255)', `${width} ${theme} #${id} unchecked bg`);
                        }
                        assert.equal(m.borderTopColor, checked ? (theme === 'dark' ? 'rgb(211, 193, 255)' : 'rgb(54, 87, 179)') : (theme === 'dark' ? 'rgb(142, 130, 119)' : 'rgb(117, 135, 158)'), `${width} ${theme} #${id} border color`);
                    }
                    // The specific Connect accent is present for every checkbox.
                    const accents = await page.evaluate(ids => ids.map(id => getComputedStyle(document.getElementById(id)).accentColor), ids);
                    for (const accent of accents) assert.equal(accent, theme === 'dark' ? 'rgb(211, 193, 255)' : 'rgb(54, 87, 179)', `${width} ${theme} accent-color ${accent}`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// Items 11 + 12: dark mobile notification and mobile overlay top
const MOBILE_FIXTURE = `${head()}<body class="${BODY}">
<div id="masthead"><div class="masthead-right"></div></div>
<div id="notifiyBox" class="notifiyBox" style="display:block;position:absolute;top:50px;right:26px"><div class="customScroll"><div class="notification"><button type="button" data-notification-action="select">Notification text</button><div style="color:gray">1/1/2027, 10:00:00 AM</div></div></div></div>
<section id="ntSessionPolicyPanel"><header class="nt-policy-head"><h2>Session Policy</h2></header></section>
<section id="ntAccessPanel"><header class="nt-vault-head"><h2>Access Control</h2></header></section>
<section id="ntVaultPanel"><header class="nt-vault-head"><h2>Credential Vault</h2></header></section>
<section id="ntSettingsPanel"><header class="nt-vault-head"><h2>Settings</h2></header></section>
<section id="ntLiveSessionsPanel"><header class="nt-live-head"><h2>Live Sessions</h2></header></section>
</body></html>`;

test('dark mobile notification fits 390px and all five mobile overlay panels start at 56px', async () => {
    const browser = await launch();
    try {
        for (const width of [850, 390]) {
            const page = await openFixture(browser, MOBILE_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(() => {
                        const rect = el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
                        return {
                            notif: rect(document.getElementById('notifiyBox')),
                            notifBg: getComputedStyle(document.getElementById('notifiyBox')).backgroundColor,
                            panels: ['ntSessionPolicyPanel', 'ntAccessPanel', 'ntVaultPanel', 'ntSettingsPanel', 'ntLiveSessionsPanel'].map(id => ({ id, ...rect(document.getElementById(id)), topStyle: getComputedStyle(document.getElementById(id)).top })),
                            vw: innerWidth, vh: innerHeight, docWidth: document.documentElement.scrollWidth
                        };
                    });
                    assert.ok(state.notif.left >= -0.5 && state.notif.right <= width + 0.5, `${width} ${theme} notification fits (${state.notif.left}-${state.notif.right})`);
                    assert.ok(state.notif.width <= width - 24 + 0.5, `${width} ${theme} notification max width`);
                    assert.ok(Math.abs(state.notif.right - (width - 12)) <= 1, `${width} ${theme} notification right 12px (${state.notif.right})`);
                    if (theme === 'dark') assert.equal(state.notifBg, 'rgb(48, 46, 44)', 'dark notification surface');
                    for (const panel of state.panels) {
                        assert.equal(panel.topStyle, '56px', `${width} ${theme} ${panel.id} CSS top`);
                        assert.ok(Math.abs(panel.top - 56) <= 0.5, `${width} ${theme} ${panel.id} top ${panel.top}`);
                        assert.ok(Math.abs(panel.bottom - 900) <= 0.5, `${width} ${theme} ${panel.id} bottom ${panel.bottom}`);
                    }
                    assert.ok(state.docWidth <= state.vw, `${width} ${theme} mobile no overflow`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// Item 13: Access Groups dialog
const ACCESS_GROUP_DIALOG_FIXTURE = `${head()}<body class="${BODY}">
<div id="xxAddAgentModal" class="modal show" style="display:block;position:fixed;inset:0;overflow:auto">
  <div class="modal-dialog modal-dialog-centered" style="max-width:800px"><div class="modal-content">
    <div class="modal-header"><h5 class="modal-title">Access Groups</h5><button type="button" class="btn-close" aria-label="Close"></button></div>
    <div class="modal-body">
      <div class="nt-access-group-create" id="groupCreate">
        <label class="nt-ssh-field" for="ntNewGroupName">Group name<input id="ntNewGroupName" class="form-control" placeholder="e.g. Network Team"></label>
        <label class="nt-ssh-field" for="ntNewGroupDesc">Description (optional)<input id="ntNewGroupDesc" class="form-control" placeholder="Department or purpose"></label>
        <button type="button" class="btn btn-success btn-sm" id="ntCreateGroupBtn">Create Group</button>
      </div>
    </div>
  </div></div>
</div>
</body></html>`;

test('Access Groups Create Group button and flexible inputs stack cleanly at 390px', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, ACCESS_GROUP_DIALOG_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const base = width <= 600 ? 44 : 36;
                    const state = await page.evaluate(() => {
                        const m = window.__measure;
                        const create = document.getElementById('groupCreate');
                        const modal = document.querySelector('#xxAddAgentModal .modal-content');
                        return {
                            create: m(create), name: m('#ntNewGroupName'), desc: m('#ntNewGroupDesc'), button: m('#ntCreateGroupBtn'), modal: m(modal),
                            columns: getComputedStyle(create).gridTemplateColumns.split(' ').filter(Boolean).length,
                            docWidth: document.documentElement.scrollWidth, vw: innerWidth
                        };
                    });
                    assert.equal(state.button.whiteSpace, 'nowrap', `${width} ${theme} Create Group nowrap`);
                    assert.equal(state.button.backgroundColor, theme === 'dark' ? 'rgb(211, 193, 255)' : 'rgb(54, 87, 179)', `${width} ${theme} Create Group bg`);
                    assert.equal(state.button.color, theme === 'dark' ? 'rgb(36, 32, 40)' : 'rgb(255, 255, 255)', `${width} ${theme} Create Group text`);
                    assert.ok(state.button.height >= (width <= 850 ? 44 : 36), `${width} ${theme} Create Group height ${state.button.height}`);
                    assert.equal(state.button.borderRadius, '6px', `${width} ${theme} Create Group radius`);
                    assert.ok(state.button.scrollWidth <= state.button.clientWidth + 1, `${width} ${theme} Create Group text not clipped`);
                    assert.equal(state.columns, width <= 600 ? 1 : 3, `${width} ${theme} create grid columns`);
                    assert.ok(state.name.rect.width >= (width <= 600 ? 200 : 100), `${width} ${theme} name input width ${state.name.rect.width}`);
                    assert.ok(state.desc.rect.width >= (width <= 600 ? 200 : 140), `${width} ${theme} desc input width ${state.desc.rect.width}`);
                    for (const key of ['name', 'desc', 'button']) {
                        assert.ok(state[key].rect.left >= state.create.rect.left - 0.5 && state[key].rect.right <= state.create.rect.right + 0.5, `${width} ${theme} ${key} inside group create`);
                    }
                    assert.ok(state.button.contrast >= 4.5, `${width} ${theme} Create Group contrast`);
                    assert.ok(state.docWidth <= state.vw, `${width} ${theme} dialog no overflow`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// Item 14: native/table fixes
const NATIVE_TABLE_FIXTURE = `${head()}<body class="${BODY}">
<div id="column_l">
  <div id="p2"><div id="p2title"><h1>My Account</h1></div>
    <div id="p2meshes"><div class="row mb-2" style="margin-left:-12px;margin-right:-12px"><div class="col-12 col-md-6"><div class="card"><div class="card-body">Group A</div></div></div><div class="col-12 col-md-6"><div class="card"><div class="card-body">Group B</div></div></div></div></div>
    <a id="p2ActionLink" href="#">Manage authenticator app</a>
  </div>
  <div id="p4"><div id="p4title"><div class="fs-4">Users Account</div></div>
    <div id="p3users"><table class="table table-hover"><thead><tr><th>Name</th><th>Device Groups</th><th>Last Access</th><th>Permissions</th></tr></thead><tbody>
      <tr><td class="userTableHeader" colspan="4">Online Users</td></tr>
      <tr><td><span class="baricon"><input class="UserCheckbox form-check-input" type="checkbox" checked></span> admin <a id="p4UserLink" href="mailto:admin@example.com">admin@example.com</a></td><td>0</td><td>1/1/2027</td><td><a href="#" id="p4PermissionLink">Administrator</a></td></tr>
      <tr><td><span class="baricon"><input class="UserCheckbox form-check-input" type="checkbox"></span> adib <a href="mailto:adib@example.com">adib@example.com</a></td><td>1</td><td>1/1/2027</td><td><a href="#" id="p4PermissionLink2">User</a></td></tr>
    </tbody></table></div>
  </div>
  <div id="p5"><div id="p5title"><div class="fs-4">My Files</div></div><div id="p5filetable"><span id="p5files"><div class="filelist"><input class="fcb form-check-input m-1" type="checkbox"><span title="report.txt"><a id="p5FileLink" href="#">report.txt</a></span></div></span></div></div>
  <div id="p6"><div id="p6title"><div class="fs-4">My Server</div></div><div id="p2ServerActions"><a id="p6Link" href="#">Download server backup</a></div></div>
  <div id="p3"><div id="p3title"><div class="fs-4">Events</div></div><a id="p3Link" href="#" onclick="return false">Download Events</a></div>
  <section id="ntSettingsPanel"><header class="nt-vault-head"><h2>Settings</h2></header><div class="nt-settings-card"><div class="nt-settings-card-head"><div><h3>Network</h3></div></div></div></section>
</div>
</body></html>`;

test('native/table fixes: Settings h3, p2meshes, audit date, touch targets and Users cards at 390px', async () => {
    const browser = await launch();
    try {
        for (const width of [1270, 390]) {
            const page = await openFixture(browser, NATIVE_TABLE_FIXTURE, { width, height: 900 });
            try {
                for (const theme of ['light', 'dark']) {
                    if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                    const state = await page.evaluate(() => {
                        const m = window.__measure;
                        const table = document.querySelector('#p3users > table');
                        return {
                            settingsH3: m('#ntSettingsPanel h3'),
                            p2meshes: m('#p2meshes'),
                            p2meshesScroll: (() => { const e = document.getElementById('p2meshes'); return { sw: e.scrollWidth, cw: e.clientWidth }; })(),
                            usersTable: { display: getComputedStyle(table).display, thead: getComputedStyle(table.querySelector('thead')).display, tr: getComputedStyle(table.querySelector('tbody tr')).display, td: getComputedStyle(table.querySelector('tbody tr td')).display },
                            p4usersWrap: (() => { const e = document.getElementById('p3users'); return { sw: e.scrollWidth, cw: e.clientWidth, overflowX: getComputedStyle(e).overflowX }; })(),
                            groupLabel2: getComputedStyle(document.querySelector('#p3users tbody tr:nth-child(2) td:nth-child(2)'), '::before').content,
                            groupLabel3: getComputedStyle(document.querySelector('#p3users tbody tr:nth-child(2) td:nth-child(3)'), '::before').content,
                            groupLabel4: getComputedStyle(document.querySelector('#p3users tbody tr:nth-child(2) td:nth-child(4)'), '::before').content,
                            permissionRect: document.getElementById('p4PermissionLink').getBoundingClientRect().toJSON(),
                            p4UserLink: m('#p4UserLink'),
                            p2Link: m('#p2ActionLink'), p5Link: m('#p5FileLink'), p6Link: m('#p6Link'), p3Link: m('#p3Link'),
                            docWidth: document.documentElement.scrollWidth, vw: innerWidth
                        };
                    });
                    assert.equal(state.settingsH3.fontSize, 16, `${width} ${theme} Settings h3 size`);
                    assert.equal(state.settingsH3.fontWeight, '700', `${width} ${theme} Settings h3 weight`);
                    assert.notEqual(state.p2meshes.overflowX, 'auto', `${width} ${theme} p2meshes no auto scroll`);
                    assert.notEqual(state.p2meshes.overflowX, 'scroll', `${width} ${theme} p2meshes no scroll`);
                    assert.ok(state.p2meshesScroll.sw <= state.p2meshesScroll.cw + 1, `${width} ${theme} p2meshes no overflow (${state.p2meshesScroll.sw}/${state.p2meshesScroll.cw})`);
                    if (width === 1270) {
                        assert.equal(state.usersTable.display, 'table', `${theme} 1270 Users table stays a table`);
                        assert.equal(state.usersTable.thead, 'table-header-group', `${theme} 1270 Users thead visible`);
                        assert.equal(state.usersTable.tr, 'table-row', `${theme} 1270 Users rows native`);
                    } else {
                        assert.equal(state.usersTable.display, 'block', `${theme} 390 Users table is a card list`);
                        assert.equal(state.usersTable.thead, 'none', `${theme} 390 Users thead hidden`);
                        assert.equal(state.usersTable.tr, 'block', `${theme} 390 Users rows are cards`);
                        assert.equal(state.usersTable.td, 'block', `${theme} 390 Users cells stack`);
                        assert.ok(state.p4usersWrap.sw <= state.p4usersWrap.cw + 1, `${theme} 390 Users has no horizontal scroll (${state.p4usersWrap.sw}/${state.p4usersWrap.cw})`);
                        assert.ok(state.groupLabel2.includes('Device Groups:'), `${theme} 390 Device Groups label`);
                        assert.ok(state.groupLabel3.includes('Last Access:'), `${theme} 390 Last Access label`);
                        assert.ok(state.groupLabel4.includes('Permissions:'), `${theme} 390 Permissions label`);
                        assert.ok(state.permissionRect.right <= 390 + 0.5 && state.permissionRect.width > 0, `${theme} 390 Permissions reachable`);
                        for (const key of ['p4UserLink', 'p2Link', 'p5Link', 'p6Link', 'p3Link']) {
                            assert.ok(state[key].rect.height >= 44, `${theme} 390 ${key} touch height ${state[key].rect.height}`);
                        }
                    }
                    assert.ok(state.docWidth <= state.vw, `${width} ${theme} native no overflow`);
                }
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

// Item 15: avatar fallback
const AVATAR_FIXTURE = `${head()}<body class="${BODY}">
<div id="masthead"><div class="masthead-right"><div id="userDropdownButton"><img id="userDropdownImage" src="images/user-256.png" alt="User"><span id="userDropdownName">adib</span></div></div></div>
<div id="p2"><div id="p2AccountImageFrame"><img id="p2AccountImage" alt="" width="128" height="128" src="images/user-256.png"><div><a href="#">Change image</a></div></div></div>
</body></html>`;

test('native fallback avatars hide user-256.png and show a Connect glyph while real images still display', async () => {
    const browser = await launch();
    try {
        for (const theme of ['light', 'dark']) {
            const page = await openFixture(browser, AVATAR_FIXTURE, { width: 1270, height: 900 });
            try {
                if (theme === 'dark') await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
                const before = await page.evaluate(() => ({
                    dropdownImg: window.__measure('#userDropdownImage'),
                    p2Img: window.__measure('#p2AccountImage'),
                    dropdownGlyph: window.__pseudo('#userDropdownButton', '::before'),
                    p2Glyph: window.__pseudo('#p2AccountImageFrame', '::before')
                }));
                assert.equal(before.dropdownImg.display, 'none', `${theme} default dropdown image hidden`);
                assert.equal(before.p2Img.display, 'none', `${theme} default p2 image hidden`);
                assert.notEqual(before.dropdownGlyph.content, 'none', `${theme} dropdown glyph present`);
                assert.ok(before.dropdownGlyph.backgroundImage.includes('svg'), `${theme} dropdown glyph svg`);
                assert.ok(before.dropdownGlyph.backgroundImage.includes(theme === 'dark' ? 'd3c1ff' : '3657b3'), `${theme} dropdown glyph color`);
                assert.equal(before.dropdownGlyph.backgroundColor, theme === 'dark' ? 'rgb(73, 63, 82)' : 'rgb(238, 242, 255)', `${theme} dropdown glyph background`);
                assert.notEqual(before.p2Glyph.content, 'none', `${theme} p2 glyph present`);
                assert.ok(before.p2Glyph.backgroundImage.includes(theme === 'dark' ? 'd3c1ff' : '3657b3'), `${theme} p2 glyph color`);
                assert.equal(before.p2Glyph.backgroundColor, theme === 'dark' ? 'rgb(73, 63, 82)' : 'rgb(238, 242, 255)', `${theme} p2 glyph background`);
                assert.equal(before.p2Glyph.backgroundSize, '36px 36px', `${theme} p2 glyph icon size`);
                const after = await page.evaluate(() => {
                    document.getElementById('userDropdownImage').src = 'userimage.ashx?rnd=123';
                    document.getElementById('p2AccountImage').src = 'userimage.ashx?rnd=123';
                    return {
                        dropdownImg: window.__measure('#userDropdownImage'),
                        p2Img: window.__measure('#p2AccountImage'),
                        dropdownGlyph: window.__pseudo('#userDropdownButton', '::before'),
                        p2Glyph: window.__pseudo('#p2AccountImageFrame', '::before')
                    };
                });
                assert.notEqual(after.dropdownImg.display, 'none', `${theme} real dropdown image displays`);
                assert.notEqual(after.p2Img.display, 'none', `${theme} real p2 image displays`);
                assert.equal(after.dropdownGlyph.content, 'none', `${theme} dropdown glyph removed for real image`);
                assert.equal(after.p2Glyph.content, 'none', `${theme} p2 glyph removed for real image`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});
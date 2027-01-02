'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const css = fs.readFileSync('modules/meshcentral/public/styles/custom.css', 'utf8');
const bootstrap = fs.readFileSync('node_modules/bootstrap/dist/css/bootstrap.min.css', 'utf8');
const roots = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'ntDeviceDashboard', 'ntSummaryDashboard', 'ntSessionPolicyPanel', 'ntVaultPanel', 'ntAccessPanel', 'ntSettingsPanel', 'ntLiveSessionsPanel', 'ntSessionAuditWorkspace', 'ntAccActionDialog'];
const buttons = `<button class="btn btn-primary">Save</button><button class="btn btn-secondary">Cancel</button><button class="btn btn-danger">Delete</button><button class="btn btn-primary" disabled>Save</button>`;
const html = `<style>${bootstrap}</style><style>${css}</style><style>*, *::before, *::after { transition: none !important; animation: none !important; }</style><body>${roots.map(id => `<div id="${id}">${buttons}<button class="nt-vault-btn is-primary">Apply</button><button class="nt-vault-btn">Refresh</button><button class="nt-vault-btn is-danger">Remove</button><input type="text"></div>`).join('')}<div class="modal" style="display:block;position:static"><div class="modal-content"><div class="modal-body">${buttons}</div></div></div></body>`;

(async () => {
    const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true });
    try {
        for (const width of [390, 1440]) {
            for (const role of ['nt-full-admin', 'nt-full-admin nt-connect-dark', 'nt-full-admin nt-connect-dark nt-admin-dark-preview', 'nt-operator-view', 'nt-operator-view nt-connect-dark', 'nt-auditor']) {
                const page = await browser.newPage({ viewport: { width, height: 844 } });
                await page.setContent(html.replace('<body>', `<body class="${role}">`));
                const failures = await page.evaluate(({ roots, width }) => {
                    const lum = color => color.match(/[\d.]+/g).slice(0, 3).map(Number).map(n => { n /= 255; return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4; }).reduce((sum, n, i) => sum + n * [.2126, .7152, .0722][i], 0);
                    const errors = [];
                    for (const root of [...roots, '.modal-body']) {
                        const el = document.querySelector(root.startsWith('.') ? root : '#' + root);
                        for (const button of el.querySelectorAll('button')) {
                            const s = getComputedStyle(button), fg = lum(s.color), bg = lum(s.backgroundColor);
                            const ratio = (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05);
                            if (ratio < 4.5 || parseFloat(s.minHeight) < (width < 768 ? 44 : 36) || parseFloat(s.fontSize) < 13) errors.push(`${root} ${button.className} disabled=${button.disabled} color=${s.color} bg=${s.backgroundColor} contrast=${ratio.toFixed(2)} minHeight=${s.minHeight} font=${s.fontSize}`);
                        }
                    }
                    return errors;
                }, { roots, width });
                assert.deepEqual(failures, [], `${role} ${width}\n${failures.join('\n')}`);
                await page.keyboard.press('Tab');
                const focus = await page.locator('#p1 .btn-primary').first().evaluate(el => {
                    el.focus();
                    const s = getComputedStyle(el);
                    return { visible: el.matches(':focus-visible'), outline: s.outlineStyle, width: parseFloat(s.outlineWidth) };
                });
                assert(focus.visible && focus.outline !== 'none' && focus.width >= 2, `${role} focus outline`);
                const inputOutline = await page.locator('#ntSettingsPanel input').evaluate(el => {
                    el.focus();
                    return { visible: el.matches(':focus-visible'), color: getComputedStyle(el).outlineColor };
                });
                const light = role === 'nt-full-admin' || role === 'nt-full-admin nt-connect-dark' || role === 'nt-operator-view' || role === 'nt-auditor';
                assert.equal(inputOutline.visible, true, `${role} input focus visible`);
                assert.equal(inputOutline.color, light ? 'rgb(49, 86, 181)' : 'rgb(211, 193, 255)', `${role} input focus theme`);
                await page.close();
            }
        }
        console.log('Semantic action computed styles passed.');
    } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });

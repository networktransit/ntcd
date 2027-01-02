'use strict';
// Subsets mirror the Vault, Settings and Session Audit markup in custom.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const css = fs.readFileSync('modules/meshcentral/public/styles/custom.css', 'utf8');
const bootstrap = fs.readFileSync('node_modules/bootstrap/dist/css/bootstrap.min.css', 'utf8');
const vault = id => `<div id="${id}"><div class="nt-vault-body"><div class="nt-vault-main"><div class="nt-vault-list"><div class="nt-vault-row"><div class="nt-vault-row-main"><div class="nt-vault-row-title"><strong>Credential</strong></div><div class="nt-vault-row-meta">Used by one group</div></div><div class="nt-vault-row-actions"><button class="nt-vault-btn" type="button">Edit</button><button class="nt-vault-btn is-danger" type="button">Delete</button></div></div></div></div><div class="nt-vault-side"><div class="nt-vault-audit-wrap"><table class="nt-vault-audit"><thead><tr><th>Detail</th></tr></thead><tbody><tr><td class="nt-vault-audit-detail">Updated <span class="nt-vault-audit-ip">192.0.2.1</span></td></tr></tbody></table></div></div></div></div>`;
const html = `<style>${bootstrap}</style><style>${css}</style><style>*, *::before, *::after { transition: none !important; animation: none !important; }</style><body>
${vault('ntVaultPanel')}${vault('ntAccessPanel')}
<div id="ntSettingsPanel"><section class="nt-settings-card"><div class="nt-settings-card-head"><div><h3>Network</h3></div></div><label class="nt-settings-field">Gateway<input id="ntSettingsGateway" type="text" value="192.0.2.1"></label><div class="nt-settings-actions"><button type="button" class="nt-vault-btn is-primary">Apply</button><button type="button" class="nt-vault-btn">Cancel</button></div></section></div>
<div id="p52" class="nt-audit-enhanced"><div id="ntSessionAuditWorkspace"><div class="nt-audit-layout"><section class="nt-audit-detail"><div class="nt-audit-panel is-active" data-audit-panel="activity"><ol class="nt-audit-timeline"><li class="nt-audit-event"><time>99:59:59</time><span class="nt-audit-event-dot"></span><div><strong>Session started</strong><p>Connected to device</p></div></li></ol></div></section></div></div></div></body>`;

(async () => {
    const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true });
    try {
        for (const width of [390, 1440]) for (const role of ['nt-full-admin', 'nt-full-admin nt-connect-dark', 'nt-full-admin nt-connect-dark nt-admin-dark-preview', 'nt-operator-view', 'nt-operator-view nt-connect-dark', 'nt-auditor', 'nt-auditor nt-connect-dark']) {
            const page = await browser.newPage({ viewport: { width, height: 844 } });
            await page.setContent(html.replace('<body>', `<body class="${role}">`));
            await page.evaluate(() => {
                const rgba = value => { const v = value.match(/[\d.]+/g).map(Number); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; };
                const over = (fg, bg) => {
                    const a = fg[3] + bg[3] * (1 - fg[3]);
                    return a ? [0, 1, 2].map(i => (fg[i] * fg[3] + bg[i] * bg[3] * (1 - fg[3])) / a).concat(a) : [0, 0, 0, 0];
                };
                const background = el => {
                    const stack = [];
                    for (let e = el; e; e = e.parentElement) stack.push(rgba(getComputedStyle(e).backgroundColor));
                    return stack.reverse().reduce((bg, fg) => over(fg, bg), [255, 255, 255, 1]);
                };
                const luminance = color => color.slice(0, 3).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((s, n, i) => s + n * [.2126, .7152, .0722][i], 0);
                const ratio = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
                window.uiMeasure = (selector, kind) => {
                    const el = document.querySelector(selector), s = getComputedStyle(el), bg = background(el), parent = background(el.parentElement);
                    const color = rgba(kind === 'outline' ? s.outlineColor : kind.startsWith('border') ? s.borderTopColor : s.color);
                    const adjacent = kind === 'outline' || kind === 'border-parent' ? parent : bg;
                    return { ratio: ratio(over(color, adjacent), adjacent), size: parseFloat(s.fontSize), family: s.fontFamily, color: s.color, bg, shadow: s.boxShadow, outline: s.outlineStyle, width: parseFloat(s.outlineWidth), visible: el.matches(':focus-visible') };
                };
            });
            for (const root of ['ntVaultPanel', 'ntAccessPanel']) for (const selector of ['.nt-vault-row-meta', '.nt-vault-audit-ip', '.nt-vault-audit-detail']) {
                const measurement = await page.evaluate(s => window.uiMeasure(s, 'text'), `#${root} ${selector}`);
                assert(measurement.size >= 12 && measurement.ratio >= 4.5, `${role} ${width} ${root} ${selector}: ${JSON.stringify(measurement)}`);
            }
            for (const [selector, size] of [['.nt-audit-event time', 12], ['.nt-audit-event strong', 13]]) {
                const audit = await page.evaluate(s => window.uiMeasure(s, 'text'), selector);
                assert(audit.size >= size && audit.ratio >= 4.5, `${role} ${width} ${selector}: ${JSON.stringify(audit)}`);
                if (selector.endsWith('time')) assert.match(audit.family, /monospace/i, `${role} timestamp must remain monospace`);
            }
            const overlap = await page.evaluate(() => {
                const timeElement = document.querySelector('.nt-audit-event time');
                const time = timeElement.getBoundingClientRect();
                const dot = document.querySelector('.nt-audit-event-dot').getBoundingClientRect();
                const title = document.querySelector('.nt-audit-event strong').getBoundingClientRect();
                return time.right > dot.left || dot.right > title.left || timeElement.scrollWidth > timeElement.clientWidth;
            });
            assert.equal(overlap, false, `${role} ${width} timeline columns overlap`);
            const border = await page.evaluate(() => window.uiMeasure('#ntSettingsGateway', 'border'));
            assert(border.ratio >= 3, `${role} ${width} input border: ${JSON.stringify(border)}`);
            await page.keyboard.press('Tab');
            await page.locator('#ntSettingsGateway').focus();
            const focus = await page.evaluate(() => window.uiMeasure('#ntSettingsGateway', 'outline'));
            assert(focus.visible && focus.outline !== 'none' && focus.width >= 2 && focus.ratio >= 3, `${role} ${width} input focus: ${JSON.stringify(focus)}`);
            await page.locator('#ntSettingsPanel, #ntAccessPanel').evaluateAll(elements => elements.forEach(el => { el.style.display = 'none'; }));
            const buttonBorder = await page.evaluate(() => window.uiMeasure('#ntVaultPanel .nt-vault-btn', 'border-parent'));
            assert(buttonBorder.ratio >= 3, `${role} ${width} button border: ${JSON.stringify(buttonBorder)}`);
            const cdp = await page.context().newCDPSession(page);
            await cdp.send('DOM.enable');
            await cdp.send('CSS.enable');
            const doc = await cdp.send('DOM.getDocument');
            const node = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#ntVaultPanel .nt-vault-btn' });
            await cdp.send('CSS.forcePseudoState', { nodeId: node.nodeId, forcedPseudoClasses: ['hover'] });
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            const hover = await page.evaluate(() => window.uiMeasure('#ntVaultPanel .nt-vault-btn', 'text'));
            assert(hover.ratio >= 4.5, `${role} ${width} button hover: ${JSON.stringify(hover)}`);
            const hoverBorder = await page.evaluate(() => window.uiMeasure('#ntVaultPanel .nt-vault-btn', 'border-parent'));
            assert(hoverBorder.ratio >= 3, `${role} ${width} button hover border: ${JSON.stringify(hoverBorder)}`);
            await cdp.send('CSS.forcePseudoState', { nodeId: node.nodeId, forcedPseudoClasses: ['hover', 'active'] });
            await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
            const pressed = await page.evaluate(() => window.uiMeasure('#ntVaultPanel .nt-vault-btn', 'text'));
            assert(pressed.ratio >= 4.5 && pressed.shadow.includes('inset'), `${role} ${width} button pressed: ${JSON.stringify(pressed)}`);
            await cdp.detach();
            await page.close();
        }
        console.log('Workspace composited surface contrast passed.');
    } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });

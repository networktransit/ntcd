'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const css = fs.readFileSync('modules/meshcentral/public/styles/custom.css', 'utf8');
const bootstrap = fs.readFileSync('node_modules/bootstrap/dist/css/bootstrap.min.css', 'utf8');
// Matches the native Events submenu and the Summary cell created by custom.js.
const html = `<style>${bootstrap}</style><style>${css}</style><body>
<div id="topbar"><div id="EventsSubMenuSpan"><table id="EventsSubMenu" cellpadding="0" cellspacing="0" class="style1"><tbody><tr>
<td id="EventsSummary" class="topbar_td style3x" tabindex="0" role="button">Summary</td>
<td id="EventsLive" class="topbar_td style3x" tabindex="0">Events</td><td class="topbar_td_end style3">&nbsp;</td>
</tr></tbody></table></div></div></body>`;

(async () => {
    const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true });
    try {
        for (const width of [390, 1440]) for (const role of ['nt-full-admin', 'nt-full-admin nt-connect-dark', 'nt-full-admin nt-connect-dark nt-admin-dark-preview', 'nt-operator-view', 'nt-operator-view nt-connect-dark', 'nt-auditor', 'nt-auditor nt-connect-dark']) for (const selected of [false, true]) {
            const page = await browser.newPage({ viewport: { width, height: 844 } });
            await page.setContent(html.replace('<body>', `<body class="${role}">`));
            if (selected) await page.locator('#EventsSummary').evaluate(el => el.classList.add('style3sel'));
            await page.keyboard.press('Tab');
            const result = await page.locator('#EventsSummary').evaluate(el => {
                const parse = value => { const v = value.match(/[\d.]+/g).map(Number); return [v[0], v[1], v[2], v.length > 3 ? v[3] : 1]; };
                const over = (fg, bg) => { const a = fg[3] + bg[3] * (1 - fg[3]); return [0, 1, 2].map(i => (fg[i] * fg[3] + bg[i] * bg[3] * (1 - fg[3])) / a).concat(a); };
                const layers = [];
                for (let node = el; node; node = node.parentElement) layers.push(parse(getComputedStyle(node).backgroundColor));
                const bg = layers.reverse().reduce((a, b) => over(b, a), [255, 255, 255, 1]);
                const s = getComputedStyle(el);
                const outline = over(parse(s.outlineColor), bg);
                const lum = color => color.slice(0, 3).map(n => { n /= 255; return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4; }).reduce((sum, n, i) => sum + n * [.2126, .7152, .0722][i], 0);
                const a = lum(bg), b = lum(outline);
                return { focused: document.activeElement === el && el.matches(':focus-visible'), style: s.outlineStyle, width: parseFloat(s.outlineWidth), offset: parseFloat(s.outlineOffset), ratio: (Math.max(a, b) + .05) / (Math.min(a, b) + .05), bg, color: s.outlineColor };
            });
            assert(result.focused && result.style !== 'none' && result.width >= 2 && result.offset <= 0 && result.ratio >= 3, `${role} width=${width} selected=${selected}: ${JSON.stringify(result)}`);
            await page.close();
        }
        console.log('Events Summary keyboard focus contrast passed.');
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });

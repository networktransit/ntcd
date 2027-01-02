'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const css = fs.readFileSync('modules/meshcentral/public/styles/custom.css', 'utf8');
const html = `<style>${css}</style><body>
<div id="ntSummaryDashboard"><div class="nt-summary-head"><h2>Summary</h2></div>
<div class="nt-summary-hours">${Array.from({length: 24}, (_, i) => `<div class="nt-summary-hour"><small>${i}:00</small></div>`).join('')}</div></div>
<div id="ntVaultPanel"><div class="nt-vault-head"><div class="nt-vault-head-text"><h2>Credential Vault</h2><p>Manage credentials</p></div><div class="nt-vault-head-actions"><button class="nt-vault-btn">Refresh</button></div></div></div>
<div id="ntSessionAuditWorkspace"><div class="nt-audit-heading"><h3>Recorded sessions</h3></div><div class="nt-audit-duration">2 minutes</div><pre class="nt-ssh-replay-screen" style="font-family:monospace">terminal</pre></div>
</body>`;

(async () => {
    const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true });
    try {
        for (const width of [390, 1440]) {
            const page = await browser.newPage({ viewport: { width, height: 844 } });
            await page.setContent(html);
            for (const role of ['nt-full-admin', 'nt-full-admin nt-connect-dark', 'nt-full-admin nt-connect-dark nt-admin-dark-preview', 'nt-operator-view', 'nt-operator-view nt-connect-dark', 'nt-auditor']) {
                await page.locator('body').evaluate((body, cls) => { body.className = cls; }, role);
                const styles = await page.evaluate(() => {
                    const style = selector => {
                        const element = document.querySelector(selector), s = getComputedStyle(element);
                        return { font: s.fontFamily, size: parseFloat(s.fontSize), height: element.getBoundingClientRect().height, columns: s.gridTemplateColumns, overflow: s.overflowX };
                    };
                    return { title: style('#ntVaultPanel h2'), desc: style('#ntVaultPanel p'), button: style('.nt-vault-btn'), hour: style('.nt-summary-hour small'), chart: style('.nt-summary-hours'), audit: style('.nt-audit-duration'), terminal: style('.nt-ssh-replay-screen') };
                });
                assert.equal(styles.title.size, width < 768 ? 24 : 28, role);
                assert.equal(styles.desc.size, 14, role);
                assert(styles.title.font.includes('-apple-system'), role);
                assert(styles.button.height >= (width < 768 ? 44 : 36), role);
                assert(styles.hour.size >= 12 && styles.audit.size >= 12, role);
                assert.equal(styles.chart.overflow, 'auto', role);
                assert(styles.chart.columns.split(' ').every(n => parseFloat(n) >= 32), role);
                assert.equal(styles.terminal.font, 'monospace', role);
            }
            await page.close();
        }
        console.log('Workspace typography and responsive computed styles passed.');
    } finally {
        await browser.close();
    }
})().catch(err => { console.error(err); process.exitCode = 1; });

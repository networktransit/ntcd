'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const css = fs.readFileSync('modules/meshcentral/public/styles/custom.css', 'utf8');

const markup = `<style>${css}</style><body class="night fullscreen nt-full-admin nt-audit-available nt-role-resolved">
  <div id="container" style="display:grid">
    <div id="page_leftbar"><nav></nav></div>
    <div id="column_l">
      <section id="ntDeviceDashboard" class="nt-device-dashboard nt-device-list-view">
      <section id="ntGroupsSection" class="nt-groups-section">
        <div class="nt-group-separator-heading">
          <div><span class="nt-summary-eyebrow">ACCESS CONTROL</span><h2>Access groups</h2><p>Access Groups and the devices assigned to each group.</p></div>
          <div class="nt-groups-controls"><label class="nt-groups-search"><input id="ntGroupsSearch" type="search" placeholder="Search groups or devices..."></label></div>
        </div>
        <div class="nt-group-cards nt-group-accordion">
          <section class="nt-group-card nt-group-accordion-item">
            <div class="nt-group-head">
              <button type="button" class="nt-group-expand-btn" aria-expanded="false" title="Show devices">+</button>
              <div class="nt-group-title"><span class="nt-group-title-icon">i</span><span><h3>HR</h3><p>Human Resources</p></span></div>
              <div class="nt-group-meta"><span class="nt-group-count">2 devices</span></div>
              <div class="nt-group-actions">
                <button type="button" class="nt-group-action-btn is-primary">Manage Devices</button>
                <button type="button" class="nt-group-action-btn is-danger">Delete</button>
              </div>
            </div>
            <div class="nt-group-accordion-body">
              <div class="nt-group-device"><span class="nt-group-device-icon">i</span><span class="nt-group-device-copy"><strong>NT-CoreSwitch</strong><small>Linux</small></span></div>
            </div>
          </section>
        </div>
      </section>
      </section>
    </div>
    <div id="footer">
      <span id="ntFooterCopyright">Copyright © NT360 Sdn Bhd</span>
      <div class="footer1"></div>
      <div class="footer2"><div class="row"><div class="col-md-6"></div><div class="col-md-6"><a id="verifyEmailId2" style="display:none" href="#">Verify Email</a> &nbsp;<a id="termsLinkFooter" href="terms">Terms &amp; Privacy</a></div></div></div>
      <span id="ntFooterClock">Fri, 01 Jan 2027, 23:55:37 GMT+8 · Malaysia</span>
    </div>
  </div>
</body>`;

(async () => {
    const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
        await page.setContent(markup);

        const metrics = () => page.evaluate(() => {
            const rect = id => { const r = document.getElementById(id).getBoundingClientRect(); return { width: r.width, height: r.height }; };
            const style = sel => getComputedStyle(document.querySelector(sel));
            return {
                footer: rect('footer'),
                footer2Rect: { width: document.querySelector('#footer .footer2').getBoundingClientRect().width },
                terms: (() => { const e = document.getElementById('termsLinkFooter'); const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return { whiteSpace: s.whiteSpace, width: r.width, height: r.height }; })(),
                heading: style('.nt-group-separator-heading h2').color,
                cardBg: style('.nt-group-card').backgroundColor,
                cardBgImage: style('.nt-group-card').backgroundImage,
                searchBg: style('.nt-groups-search').backgroundColor,
                searchInputBg: style('#ntGroupsSearch').backgroundColor,
                searchColor: style('#ntGroupsSearch').color,
                primary: { color: style('.nt-group-action-btn.is-primary').color, bg: style('.nt-group-action-btn.is-primary').backgroundColor }
            };
        });

        const light = await metrics();
        assert.equal(light.terms.whiteSpace, 'nowrap', 'Terms/Privacy link does not wrap');
        assert.ok(light.terms.height <= 24, `Terms/Privacy link stays on one line (height ${light.terms.height})`);
        assert.ok(light.footer.height <= 40, `Footer stays compact on one row (height ${light.footer.height})`);
        assert.ok(light.footer2Rect.width > 600, `Footer middle section expands (width ${light.footer2Rect.width})`);
        assert.equal(light.heading, 'rgb(38, 52, 76)', 'Access Groups heading uses dark light-theme ink');
        assert.equal(light.cardBg, 'rgb(255, 255, 255)', 'Access Group card uses the light surface');
        assert.equal(light.cardBgImage, 'none', 'Access Group card has no dark gradient in light mode');
        assert.equal(light.searchBg, 'rgb(255, 255, 255)', 'Access Group search uses the light surface');
        assert.equal(light.searchInputBg, 'rgba(0, 0, 0, 0)', 'Access Group search input inherits the light surface');
        assert.equal(light.searchColor, 'rgb(38, 52, 76)', 'Access Group search text has light-theme contrast');
        assert.equal(light.primary.color, 'rgb(255, 255, 255)');
        assert.equal(light.primary.bg, 'rgb(54, 87, 179)');

        await page.evaluate(() => document.body.classList.add('nt-connect-dark', 'nt-admin-dark-preview'));
        const dark = await metrics();
        assert.notEqual(dark.cardBg, 'rgb(255, 255, 255)', 'Dark preview retains its dark group card');
        assert.ok(dark.cardBgImage.includes('linear-gradient'), 'Dark preview retains its gradient surface');
        assert.equal(dark.heading, 'rgb(244, 240, 235)', 'Dark preview retains its light heading ink');
        assert.equal(dark.terms.whiteSpace, 'nowrap', 'Footer link remains single-line in dark preview');

        console.log('Admin light Access Groups and footer tests passed.');
    } finally {
        await browser.close();
    }
})().catch(err => { console.error(err); process.exitCode = 1; });

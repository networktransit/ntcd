'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const css = fs.readFileSync('modules/meshcentral/public/styles/custom.css', 'utf8');
const svg = fs.readFileSync('modules/meshcentral/public/images/connect-wordmark-logo-resized.svg');
const svgUrl = 'data:image/svg+xml;base64,' + svg.toString('base64');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const launch = () => chromium.launch({ ...(fs.existsSync(CHROME) ? { executablePath: CHROME } : {}), headless: true });

const LOGIN_FIXTURE = `<!doctype html><html><head><meta charset="utf-8"><title>NTCD Control Center - Login</title>
<style>
body { margin: 0; padding: 0; border: 0; color: black; font-size: 13px; font-family: "Trebuchet MS", Arial, Helvetica, sans-serif; background-color: #d3d9d6; }
#centralTable { width: 100%; }
#logincell { text-align: center; width: 50%; }
#loginpanel, #createpanel, #resetpanel, #tokenpanel, #resettokenpanel, #resetpasswordpanel, #checkemailpanel, #waitpushpanel { display: inline-block; margin: 0; background-color: #979797; border-radius: 16px; width: 300px; padding: 16px; text-align: center; color: black; }
:focus { outline: 0; }
</style>
<style>${css}</style>
<style>#body{background-color:#5f9ea0;background:linear-gradient(to bottom right,#369,#036)}#flink a:link{color:#c8c8c8}#flink a:visited{color:#c8c8c8}#flink a:hover{color:#c8c8c8}#flink a:active{color:#c8c8c8}#welcomeText a:link{color:#fff}#welcomeText a:visited{color:#fff}#welcomeText a:hover{color:#fff}#welcomeText a:active{color:#fff}</style>
</head>
<body id="body" class="arg_hide login">
<div id="backgroundImage" style="position:absolute;left:0;bottom:0;z-index:-1;height:60%;width:100%;opacity:.1"></div>
<table id="centralTable" class="container" style="height:100%;z-index:1"><tr><td id="logincell">
  <img id="loginPicture" src="${svgUrl}" alt="Connect Secure Access">
  <div style="font-size:46px;font-family:Arial,Helvetica,sans-serif;font-weight:700;padding-bottom:10px;color:#c8c8c8;text-shadow:2px 2px 2px #000"><sup style="font-size:20px"> </sup></div>
  <div id="loginpanel" style="display:block;box-shadow:1px 1px 4px #000">
    <form id="loginpanelform" method="post"><input type="hidden" name="action" value="login">
      <div id="message1" role="alert">Invalid username or password.</div>
      <div id="loginuserpassdiv">
        <table style="width:100%">
          <tr><td><label class="nt-login-label" for="username">Username or email</label><input id="username" style="box-sizing:border-box;width:280px;border:0;border-radius:4px;padding:8px;background-color:#fff8cc" autocomplete="username" placeholder="Username or email" maxlength="64" name="username" required></td></tr>
          <tr><td><label class="nt-login-label" for="password">Password</label><input id="password" style="box-sizing:border-box;width:280px;border:0;border-radius:4px;padding:8px;background-color:#fff8cc" autocomplete="current-password" placeholder="Password" type="password" maxlength="256" name="password" required></td></tr>
          <tr><td><label class="nt-login-label" for="ntLoginMfaToken">Authenticator code</label><input id="ntLoginMfaToken" title="Authenticator code" style="box-sizing:border-box;width:280px;border:0;border-radius:4px;padding:8px;background-color:#FFF8CC" autocomplete="one-time-code" inputmode="numeric" maxlength="6" placeholder="Authenticator code (6 digits)" type="text" name="token"></td></tr>
          <tr><td><input id="loginButton" style="box-sizing:border-box;width:280px;border:0;border-radius:4px;padding:6px" onclick='submitButtonClicked("loginpanelform")' type="button" value="Log In"></td></tr>
          <tr><td><div id="showPassHintLink" style="box-sizing:border-box;width:280px;border:0;border-radius:4px;padding:8px;background-color:#fff8cc;display:none"><a onclick="return showPassHint(event)" href="#" style="cursor:pointer">Show Hint</a></div></td></tr>
        </table>
      </div>
    </form>
  </div>
  <div id="createpanel" style="display:none;position:relative"><form id="createpanelform" method="post"><div id="message2"></div><div><b>Account Creation</b></div><table><tr><td id="nuUser" align="right" width="100">Username:</td><td><input id="ausername" type="text" name="username"></td></tr><tr><td id="nuPass1" align="right">Password:</td><td><input id="apassword1" type="password" name="password1"></td></tr><tr><td id="nuPass2" align="right">Confirm:</td><td><input id="apassword2" type="password" name="password2"></td></tr></table><input id="createButton" type="button" value="Create Account" disabled></form></div>
  <div id="resetpanel" style="display:none"><form id="resetpanelform" method="post"><div id="message3"></div><div><b>Account Reset</b></div><table style="width:100%"><tr><td><input id="remail" title="Email" style="box-sizing:border-box;width:280px;border:0;border-radius:4px;padding:8px;background-color:#fff8cc" placeholder="Email" name="email"></td></tr><tr><td><input id="eresetButton" style="box-sizing:border-box;width:280px;border:0;border-radius:4px;padding:6px" type="button" value="Reset Account" disabled></td></tr></table></form></div>
  <div id="flink" style="float:right;margin-right:4px;color:#c8c8c8"><a href="/MeshServerRootCert.cer" title="Download the root certificate for this server">Root Certificate</a>&nbsp;<a href="terms">Terms &amp; Privacy</a></div>
  <div id="flink" style="margin-left:4px;color:#c8c8c8"></div>
</td></tr></table>
</body></html>`;

function installHelpers() {
    window.__audit = {
        rgba(value) {
            const v = String(value).match(/[\d.]+/g);
            if (!v) return [0, 0, 0, 0];
            const n = v.map(Number);
            return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
        },
        over(fg, bg) {
            const a = fg[3] + bg[3] * (1 - fg[3]);
            if (!a) return [0, 0, 0, 0];
            return [0, 1, 2].map(i => (fg[i] * fg[3] + bg[i] * bg[3] * (1 - fg[3])) / a).concat(a);
        },
        background(el) {
            const stack = [];
            for (let e = el; e; e = e.parentElement) stack.push(this.rgba(getComputedStyle(e).backgroundColor));
            return stack.reverse().reduce((bg, fg) => this.over(fg, bg), [255, 255, 255, 1]);
        },
        style(sel, pseudo) {
            const el = typeof sel === 'string' ? document.querySelector(sel) : sel;
            if (!el) throw new Error('Missing element ' + sel);
            const s = getComputedStyle(el, pseudo);
            const r = el.getBoundingClientRect();
            return {
                color: s.color, colorRgba: this.rgba(s.color), bg: this.background(el), bgCss: s.backgroundColor,
                borderColor: s.borderColor, borderWidth: s.borderWidth, fontSize: parseFloat(s.fontSize), fontFamily: s.fontFamily,
                fontWeight: s.fontWeight, whiteSpace: s.whiteSpace, display: s.display, cursor: s.cursor, opacity: s.opacity,
                outlineColor: s.outlineColor, outlineStyle: s.outlineStyle, outlineWidth: parseFloat(s.outlineWidth), outlineOffset: s.outlineOffset,
                objectFit: s.objectFit, textAlign: s.textAlign, boxShadow: s.boxShadow,
                rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
            };
        },
        placeholder(sel) {
            const el = document.querySelector(sel);
            if (!el) throw new Error('Missing element ' + sel);
            const s = getComputedStyle(el, '::placeholder');
            return { color: s.color, colorRgba: this.rgba(s.color), bg: this.background(el) };
        }
    };
}

function parseColorRgba(value) {
    const m = String(value).match(/[\d.]+/g);
    if (!m) return null;
    const n = m.map(Number);
    return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
}
function over(fg, bg) {
    const a = fg[3] + bg[3] * (1 - fg[3]);
    if (!a) return [0, 0, 0, 0];
    return [0, 1, 2].map(i => (fg[i] * fg[3] + bg[i] * bg[3] * (1 - fg[3])) / a).concat(a);
}
function luminance(color) {
    return color.slice(0, 3).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
        .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
}
function contrast(a, b) {
    const x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function assertContrast(label, metric, min = 4.5) {
    const fg = metric.colorRgba || parseColorRgba(metric.color);
    const bg = metric.bg;
    const ratio = contrast(over(fg, bg), bg);
    assert.ok(ratio >= min, `${label}: contrast ${ratio.toFixed(2)} < ${min} (${metric.color} on rgba(${bg.map(v => Math.round(v)).join(',')}))`);
    return ratio;
}
function assertRgb(actual, expected, label) {
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(actual[i] - expected[i]) <= 1, `${label}: rgba(${actual.map(v => Math.round(v)).join(',')}) != rgb(${expected.join(',')})`);
}

const VIEWPORTS = [
    { name: 'mobile 390x844', width: 390, height: 844 },
    { name: 'zoom 635x437', width: 635, height: 437 },
    { name: 'desktop 1270x873', width: 1270, height: 873 }
];

(async () => {
    const browser = await launch();
    try {
        for (const vp of VIEWPORTS) {
            const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
            await page.setContent(LOGIN_FIXTURE);
            await page.evaluate(installHelpers);
            await page.locator('#loginPicture').evaluate(async img => { if (!img.complete) await new Promise(resolve => { img.onload = resolve; img.onerror = resolve; }); });
            await page.waitForTimeout(350); // finish the login reveal animation

            const layout = await page.evaluate(() => {
                const a = window.__audit;
                const labels = [...document.querySelectorAll('.nt-login-label')].map(label => a.style(label));
                const overflowing = [...document.querySelectorAll('body *')].filter(el => {
                    const r = el.getBoundingClientRect();
                    return r.width > 0 && r.height > 0 && (r.left < -0.5 || r.right > innerWidth + 0.5);
                }).map(el => (el.id || el.tagName) + ':' + Math.round(el.getBoundingClientRect().left) + '-' + Math.round(el.getBoundingClientRect().right));
                return {
                    vw: innerWidth, docWidth: document.documentElement.scrollWidth,
                    body: a.style('body'), panel: a.style('#loginpanel'), picture: a.style('#loginPicture'),
                    labels, username: a.style('#username'), password: a.style('#password'), mfa: a.style('#ntLoginMfaToken'),
                    usernamePH: a.placeholder('#username'), passwordPH: a.placeholder('#password'), mfaPH: a.placeholder('#ntLoginMfaToken'),
                    button: a.style('#loginButton'), link: a.style('#flink a'), flink: a.style('#flink'),
                    message: a.style('#message1'),
                    overflowing
                };
            });
            assert.ok(layout.docWidth <= layout.vw, `${vp.name}: no horizontal overflow (${layout.docWidth} > ${layout.vw})`);
            assert.deepEqual(layout.overflowing, [], `${vp.name}: no element overflows the login viewport`);
            assertRgb(layout.body.bg, [246, 248, 252], `${vp.name} login canvas`);
            assertRgb(layout.body.colorRgba, [38, 52, 76], `${vp.name} login ink`);
            assertRgb(layout.panel.bg, [255, 255, 255], `${vp.name} login panel surface`);
            assertRgb(layout.panel.colorRgba, [38, 52, 76], `${vp.name} login panel text`);
            assert.equal(layout.panel.borderWidth, '1px', `${vp.name}: quiet panel border`);
            assert.ok(layout.panel.rect.left >= 0 && layout.panel.rect.right <= layout.vw + 0.5, `${vp.name}: login panel fits viewport`);
            assert.ok(!layout.panel.boxShadow.includes('rgb(0, 0, 0)'), `${vp.name}: inline black shadow overridden (${layout.panel.boxShadow})`);
            assert.ok(Math.abs(layout.picture.rect.width - 240) <= 1 && Math.abs(layout.picture.rect.height - 90) <= 1, `${vp.name}: wordmark stays 240x90 (${layout.picture.rect.width}x${layout.picture.rect.height})`);
            assert.equal(layout.picture.objectFit, 'contain', `${vp.name}: wordmark keeps contain`);
            assert.ok(layout.labels.length >= 3, `${vp.name}: persistent labels present`);
            for (const label of layout.labels) {
                assert.equal(label.display, 'block', `${vp.name}: label display`);
                assert.equal(label.textAlign, 'left', `${vp.name}: label alignment`);
                assert.ok(label.fontSize >= 12, `${vp.name}: label >= 12px`);
                assertContrast(`${vp.name} login label`, label);
            }
            for (const [name, control, placeholder] of [
                ['username', layout.username, layout.usernamePH],
                ['password', layout.password, layout.passwordPH],
                ['mfa', layout.mfa, layout.mfaPH]
            ]) {
                assert.ok(control.rect.height >= 44, `${vp.name}: ${name} control height ${control.rect.height} >= 44`);
                assertRgb(control.bg, [255, 255, 255], `${vp.name} ${name} input surface`);
                assertRgb(control.colorRgba, [38, 52, 76], `${vp.name} ${name} input ink`);
                assert.equal(control.borderWidth, '1px', `${vp.name}: ${name} visible border`);
                assertContrast(`${vp.name} ${name} border`, { colorRgba: parseColorRgba(control.borderColor), bg: control.bg }, 3);
                assertContrast(`${vp.name} ${name} text`, control);
                assertContrast(`${vp.name} ${name} placeholder`, placeholder);
                assert.ok(control.rect.right <= layout.panel.rect.right + 0.5, `${vp.name}: ${name} fits panel`);
            }
            assert.ok(layout.button.rect.height >= 44, `${vp.name}: login button height ${layout.button.rect.height} >= 44`);
            assertRgb(layout.button.bg, [54, 87, 179], `${vp.name}: login button primary #3657b3`);
            assertContrast(`${vp.name} login button`, layout.button);
            assert.equal(layout.button.cursor, 'pointer', `${vp.name}: login button pointer`);
            assertContrast(`${vp.name} login footer link`, layout.link);
            assert.ok(layout.link.rect.height >= 44, `${vp.name}: footer link hit area ${layout.link.rect.height} >= 44`);
            assert.ok(layout.link.rect.right <= layout.vw + 0.5, `${vp.name}: footer link fits viewport`);
            assertContrast(`${vp.name} validation message`, layout.message);
            assert.ok(layout.message.fontSize >= 12, `${vp.name}: validation message >= 12px`);

            // Focus-visible rings for inputs and the primary button.
            const pageFocus = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
            await pageFocus.setContent(LOGIN_FIXTURE);
            await pageFocus.waitForTimeout(350);
            await pageFocus.keyboard.press('Tab');
            const inputFocus = await pageFocus.evaluate(() => {
                const el = document.activeElement, s = getComputedStyle(el), r = el.getBoundingClientRect();
                return { id: el.id, focusVisible: el.matches(':focus-visible'), outlineStyle: s.outlineStyle, outlineWidth: parseFloat(s.outlineWidth), outlineColor: s.outlineColor, outlineOffset: s.outlineOffset, height: r.height };
            });
            assert.equal(inputFocus.id, 'username', `${vp.name}: first focus stop is username`);
            assert.equal(inputFocus.focusVisible, true, `${vp.name}: input focus-visible`);
            assert.equal(inputFocus.outlineStyle, 'solid', `${vp.name}: input focus outline style`);
            assert.ok(inputFocus.outlineWidth >= 3, `${vp.name}: input focus outline width ${inputFocus.outlineWidth}`);
            assert.equal(inputFocus.outlineColor, 'rgb(54, 87, 179)', `${vp.name}: input focus outline color`);
            assert.equal(inputFocus.outlineOffset, '2px', `${vp.name}: input focus outline offset`);
            await pageFocus.keyboard.press('Tab');
            await pageFocus.keyboard.press('Tab');
            await pageFocus.keyboard.press('Tab');
            const buttonFocus = await pageFocus.evaluate(() => {
                const el = document.activeElement, s = getComputedStyle(el);
                return { id: el.id, focusVisible: el.matches(':focus-visible'), outlineStyle: s.outlineStyle, outlineWidth: parseFloat(s.outlineWidth), outlineColor: s.outlineColor, outlineOffset: s.outlineOffset };
            });
            assert.equal(buttonFocus.id, 'loginButton', `${vp.name}: fourth focus stop is login button`);
            assert.equal(buttonFocus.focusVisible, true, `${vp.name}: button focus-visible`);
            assert.equal(buttonFocus.outlineStyle, 'solid', `${vp.name}: button focus outline style`);
            assert.ok(buttonFocus.outlineWidth >= 3, `${vp.name}: button focus outline width ${buttonFocus.outlineWidth}`);
            assert.equal(buttonFocus.outlineColor, 'rgb(54, 87, 179)', `${vp.name}: button focus outline color`);
            assert.equal(buttonFocus.outlineOffset, '2px', `${vp.name}: button focus outline offset`);
            await pageFocus.close();

            // Hover and disabled states.
            await page.hover('#loginButton');
            await page.waitForTimeout(220);
            const hover = await page.evaluate(() => {
                const a = window.__audit;
                return a.style('#loginButton');
            });
            assertRgb(hover.bg, [40, 71, 143], `${vp.name} login button hover`);
            assertContrast(`${vp.name} login button hover`, hover);
            await page.evaluate(() => { document.getElementById('loginButton').disabled = true; });
            await page.waitForTimeout(220);
            const disabled = await page.evaluate(() => window.__audit.style('#loginButton'));
            assertRgb(disabled.bg, [232, 237, 244], `${vp.name} login button disabled surface`);
            assertContrast(`${vp.name} login button disabled`, disabled);
            assert.equal(disabled.cursor, 'not-allowed', `${vp.name}: login button disabled cursor`);
            assert.equal(disabled.opacity, '1', `${vp.name}: login button disabled opacity stays readable`);

            // Create / reset panels inherit the same light surface.
            const panels = await page.evaluate(() => {
                document.getElementById('loginpanel').style.display = 'none';
                document.getElementById('createpanel').style.display = 'block';
                document.getElementById('resetpanel').style.display = 'block';
                const a = window.__audit;
                return {
                    create: a.style('#createpanel'), reset: a.style('#resetpanel'),
                    ausername: a.style('#ausername'), apassword1: a.style('#apassword1'),
                    createButton: a.style('#createButton'), remail: a.style('#remail'),
                    resetButton: a.style('#eresetButton'),
                    docWidth: document.documentElement.scrollWidth, vw: innerWidth
                };
            });
            assert.ok(panels.docWidth <= panels.vw, `${vp.name}: create/reset panels do not overflow`);
            for (const key of ['create', 'reset']) {
                assertRgb(panels[key].bg, [255, 255, 255], `${vp.name} ${key} panel surface`);
                assert.ok(panels[key].rect.right <= vp.width + 0.5, `${vp.name} ${key} panel fits viewport`);
            }
            for (const key of ['ausername', 'apassword1', 'remail']) {
                assert.ok(panels[key].rect.height >= 44, `${vp.name}: ${key} height ${panels[key].rect.height} >= 44`);
                assertRgb(panels[key].bg, [255, 255, 255], `${vp.name}: ${key} light input`);
                assert.equal(panels[key].borderWidth, '1px', `${vp.name}: ${key} visible border`);
            }
            for (const key of ['createButton', 'resetButton']) {
                assert.ok(panels[key].rect.height >= 44, `${vp.name}: ${key} height >= 44`);
                assertContrast(`${vp.name} ${key}`, panels[key]);
                assert.equal(panels[key].opacity, '1', `${vp.name}: ${key} disabled stays readable`);
            }

            await page.close();
            console.log(`Audit CSS login checks passed at ${vp.name}.`);
        }

        // Reduced motion behavior stays intact.
        const reduced = await browser.newPage({ viewport: { width: 390, height: 844 } });
        await reduced.emulateMedia({ reducedMotion: 'reduce' });
        await reduced.setContent(LOGIN_FIXTURE);
        const reducedMotion = await reduced.evaluate(() => {
            const s = getComputedStyle(document.getElementById('loginpanel'));
            return { animationName: s.animationName, transitionDuration: s.transitionDuration };
        });
        assert.equal(reducedMotion.animationName, 'none', 'reduced motion disables the login reveal animation');
        assert.equal(reducedMotion.transitionDuration, '0s', 'reduced motion disables login panel transitions');
        await reduced.close();
    } finally {
        await browser.close();
    }
    console.log('Audit CSS login browser checks passed.');
})().catch(err => { console.error(err); process.exitCode = 1; });

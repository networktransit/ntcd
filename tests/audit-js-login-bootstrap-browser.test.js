'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const js = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/public/scripts/custom.js'), 'utf8');
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

function loginMarkup(lang, viewport) {
    return `<!doctype html><html${lang === null ? '' : ` lang="${lang}"`}><head>
        <meta name="viewport" content="${viewport}">
    </head><body class="login">
        <img id="loginPicture">
        <div id="loginpanel"><form id="loginpanelform" action="login" method="post"><table>
            <tr><td id="loginusername">Email:</td><td><input id="username" placeholder="Email"></td></tr>
            <tr><td id="loginpassword">Password:</td><td><input id="password" type="password"></td></tr>
            <tr><td></td><td><input id="loginButton" type="submit" value="Log In"></td></tr>
        </table></form></div>
    </body></html>`;
}

test('login bootstrap sets language, unlocks viewport, labels controls and makes no dashboard request', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        for (const scenario of [
            { lang: null, viewport: 'user-scalable=1,initial-scale=1,minimum-scale=1,maximum-scale=1', expectLang: 'en', expectViewport: 'user-scalable=1,initial-scale=1,minimum-scale=1' },
            { lang: 'ms', viewport: 'width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=yes', expectLang: 'ms', expectViewport: 'width=device-width,initial-scale=1.0,user-scalable=yes' }
        ]) {
            const page = await browser.newPage();
            const requests = [], errors = [], consoleErrors = [];
            page.on('request', request => requests.push(request.url()));
            page.on('pageerror', error => errors.push(error.message));
            page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
            await page.route('**/*', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
            await page.setContent(loginMarkup(scenario.lang, scenario.viewport));
            await page.addScriptTag({ content: js });
            await page.waitForFunction(() => document.querySelectorAll('label.nt-login-label').length >= 3, null, { timeout: 4000 });

            assert.equal(await page.evaluate(() => document.documentElement.lang), scenario.expectLang);
            assert.equal(await page.evaluate(() => document.querySelector('meta[name="viewport"]').getAttribute('content')), scenario.expectViewport);
            assert.equal(await page.locator('#username').getAttribute('placeholder'), 'Username or email');
            assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll('label.nt-login-label')).map(label => ({
                for: label.getAttribute('for'), text: label.textContent
            }))), [
                { for: 'username', text: 'Username or email' },
                { for: 'password', text: 'Password' },
                { for: 'ntLoginMfaToken', text: 'Authenticator code' }
            ]);
            assert.equal(await page.getByLabel('Username or email').getAttribute('id'), 'username');
            assert.equal(await page.getByLabel('Password', { exact: true }).getAttribute('id'), 'password');
            assert.equal(await page.getByLabel('Authenticator code').getAttribute('id'), 'ntLoginMfaToken');
            assert.equal(await page.title(), 'Sign in — Connect');
            assert.equal(await page.locator('#loginpanel').isVisible(), true);
            assert.equal(await page.locator('#loginpanelform').evaluate(form => {
                let submitted = false;
                form.addEventListener('submit', event => { submitted = true; event.preventDefault(); });
                document.getElementById('loginButton').click();
                return submitted;
            }), true, 'login submit still reaches the form');
            assert.deepEqual(requests.filter(url => /\/ntwebapps\.ashx/i.test(url)), [], 'login page must not call /ntwebapps.ashx');
            assert.deepEqual(errors, []);
            assert.deepEqual(consoleErrors, []);
            await page.close();
        }
    } finally {
        await browser.close();
    }
});

test('login labels are inserted before inputs when native MeshCentral has no label cells', async () => {
    const browser = await chromium.launch(fs.existsSync(chrome) ? { executablePath: chrome, headless: true } : { headless: true });
    try {
        const page = await browser.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.route('**/*', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
        await page.setContent(`<!doctype html><html><head>
            <meta name="viewport" content="width=280,initial-scale=1.0,maximum-scale=1.0">
        </head><body class="login">
            <div id="loginpanel"><form id="loginpanelform" method="post"><table>
                <tr><td><input id="username" placeholder="Username" type="text" name="username"></td></tr>
                <tr><td><input id="password" placeholder="Password" type="password" name="password"></td></tr>
                <tr><td><input id="loginButton" value="Log In" type="button"></td></tr>
            </table></form></div>
        </body></html>`);
        await page.addScriptTag({ content: js });
        await page.waitForFunction(() => document.querySelectorAll('label.nt-login-label').length >= 3, null, { timeout: 4000 });
        assert.deepEqual(await page.evaluate(() => Array.from(document.querySelectorAll('label.nt-login-label')).map(label => ({
            for: label.getAttribute('for'), text: label.textContent
        }))), [
            { for: 'username', text: 'Username or email' },
            { for: 'password', text: 'Password' },
            { for: 'ntLoginMfaToken', text: 'Authenticator code' }
        ]);
        assert.equal(await page.evaluate(() => document.querySelector('label[for="username"]').nextElementSibling.id), 'username');
        assert.equal(await page.evaluate(() => document.querySelector('label[for="password"]').nextElementSibling.id), 'password');
        assert.equal(await page.evaluate(() => document.querySelector('meta[name="viewport"]').getAttribute('content')), 'width=280,initial-scale=1.0');
        assert.deepEqual(errors, []);
        await page.close();
    } finally {
        await browser.close();
    }
});

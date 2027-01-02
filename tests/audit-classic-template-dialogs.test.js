'use strict';
// Real classic template dialog controller in Google Chrome: invoker capture,
// initial focus, background inertness, Tab/Shift+Tab containment, and focus
// restoration on every close path.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const variants = ['default', 'default-min'];

function bodyMarkup(source) {
    const start = source.indexOf('<body');
    const end = source.indexOf('<script', start);
    assert(start >= 0 && end > start, 'classic body markup');
    return source.slice(start, end);
}

function dialogController(source) {
    const start = source.indexOf('function setDialogMode(');
    const end = source.indexOf('function center(', start);
    assert(start >= 0 && end > start, 'classic dialog controller');
    return source.slice(start, end).replace(/\{\{\{[^{}]*\}\}\}/g, '');
}

(async () => {
    const browser = await chromium.launch({ headless: true, executablePath: CHROME });
    try {
        for (const variant of variants) {
            const source = fs.readFileSync(`modules/meshcentral/views/${variant}.handlebars`, 'utf8');
            const markup = bodyMarkup(source);
            const page = await browser.newPage();
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
            await page.route('http://fixture.invalid/**', route => route.fulfill({ status: 200, contentType: 'image/gif', body: gif }));
            await page.setContent(`<!doctype html><base href="http://fixture.invalid/">${markup}`);
            await page.evaluate(() => { document.body.style.display = ''; });
            await page.addScriptTag({ content: `
                var xxdialogMode = 0, xxdialogFunc = null, xxdialogButtons = 0, xxdialogTag = null;
                function Q(id) { return document.getElementById(id); }
                function QS(id) { var el = Q(id); return el ? el.style : {}; }
                function QV(id, v) { var el = Q(id); if (el) el.style.display = v ? '' : 'none'; }
                function QE(id, v) { var el = Q(id); if (el) el.disabled = !v; }
                function QH(id, html) { var el = Q(id); if (el) el.innerHTML = html; }
                function setSessionActivity() {}
                function MoreToggle() {}
                window.__closed = [];
                ${dialogController(source)}
                var invoker = document.createElement('button');
                invoker.id = 'dialogInvoker';
                invoker.textContent = 'Open dialog';
                document.body.appendChild(invoker);
            ` });

            const inertIds = ['column_l', 'masthead', 'footer', 'page_leftbar', 'notifiyBox'];
            const dialogState = () => page.evaluate(ids => {
                const dialog = document.getElementById('dialog');
                const active = document.activeElement;
                return {
                    visible: dialog.style.display !== 'none',
                    activeId: active && active.id,
                    activeTag: active && active.tagName,
                    activeInside: !!(dialog && active && dialog.contains(active)),
                    inert: Object.fromEntries(ids.map(id => [id, document.getElementById(id).inert])),
                    skipInert: document.querySelector('.nt-skip-link') ? document.querySelector('.nt-skip-link').inert : null,
                    dialogInert: dialog.inert
                };
            }, inertIds);

            const open = async (mode = 2, content = '<label for="dlgInput">Name</label><input id="dlgInput">', buttons = 3) => {
                await page.evaluate(({ mode, content, buttons }) => {
                    xxdialogMode = 0;
                    document.getElementById('dialogInvoker').focus();
                    setDialogMode(mode, 'Example dialog', buttons, function (button, tag) { window.__closed.push([button, tag]); }, content, 'tag');
                }, { mode, content, buttons });
            };

            // Opening captures the invoker, focuses the first dialog control, and makes the background inert.
            await open();
            let state = await dialogState();
            assert.equal(state.visible, true, `${variant}: dialog visible`);
            assert.equal(state.activeId, 'dlgInput', `${variant}: initial focus in dialog body`);
            assert.equal(state.activeInside, true, `${variant}: focus inside dialog`);
            for (const id of inertIds) assert.equal(state.inert[id], true, `${variant}: ${id} inert while dialog open`);
            assert.equal(state.skipInert, true, `${variant}: skip link inert while dialog open`);
            assert.equal(state.dialogInert, false, `${variant}: dialog itself not inert`);

            // Tab and Shift+Tab stay inside the dialog.
            for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
                await page.keyboard.press(key);
                assert.equal(await page.evaluate(() => document.getElementById('dialog').contains(document.activeElement)), true, `${variant}: ${key} contained`);
            }

            const assertClosed = async (label) => {
                const closed = await dialogState();
                assert.equal(closed.visible, false, `${variant}: ${label} hides dialog`);
                assert.equal(closed.activeId, 'dialogInvoker', `${variant}: ${label} restores focus to invoker`);
                for (const id of inertIds) assert.equal(closed.inert[id], false, `${variant}: ${label} restores ${id} inert`);
                assert.equal(closed.skipInert, false, `${variant}: ${label} restores skip link inert`);
            };

            // Close via dialogclose(0) (Cancel/Escape path).
            await page.evaluate(() => dialogclose(0));
            await assertClosed('dialogclose(0)');

            // Close via OK callback.
            await open();
            await page.evaluate(() => dialogclose(1));
            await assertClosed('dialogclose(1)');
            assert.deepEqual(await page.evaluate(() => window.__closed), [[1, 'tag']], `${variant}: OK callback`);

            // Close via direct setDialogMode(0).
            await open();
            await page.evaluate(() => setDialogMode(0));
            await assertClosed('setDialogMode(0)');

            // Close via setDialogMode() with no arguments (dialog close X handler).
            await open();
            await page.evaluate(() => setDialogMode());
            await assertClosed('setDialogMode()');

            // Close via clicking the dialog X control.
            await open();
            await page.locator('#id_dialogclose').click();
            await assertClosed('id_dialogclose');

            // Replacing an open dialog keeps the original invoker; closing restores it.
            await open();
            await page.evaluate(() => setDialogMode(1, 'Replacement', 1, null, '<p>Message</p>'));
            state = await dialogState();
            assert.equal(state.activeId, 'idx_dlgOkButton', `${variant}: fallback initial focus button`);
            assert.equal(state.inert.column_l, true, `${variant}: replacement stays modal`);
            await page.evaluate(() => dialogclose(0));
            await assertClosed('replacement close');

            // Message dialog initial focus falls back to OK when there are no body controls.
            await open(1, '<p>No controls</p>', 1);
            state = await dialogState();
            assert.equal(state.activeId, 'idx_dlgOkButton', `${variant}: message dialog focuses OK`);
            await page.evaluate(() => setDialogMode(0));
            await assertClosed('message close');

            assert.deepEqual(errors, [], `${variant}: no dialog page errors`);
            await page.close();
        }
    } finally {
        await browser.close();
    }
    console.log('Classic template audit dialog browser tests passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });

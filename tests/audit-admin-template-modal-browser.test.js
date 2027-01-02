'use strict';
// Real Chrome tests for shared MeshCentral dialog focus management and inert
// background, executed against both default3 templates. No server mutations.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const bootstrap = process.env.BOOTSTRAP_JS || require.resolve('bootstrap/dist/js/bootstrap.bundle.min.js');
const variants = [
    { name: 'default3', file: 'modules/meshcentral/views/default3.handlebars' },
    { name: 'default3-min', file: 'modules/meshcentral/views/default3-min.handlebars' }
];

function between(source, startText, endText) {
    const start = source.indexOf(startText);
    assert(start >= 0, `Missing ${startText}`);
    const end = source.indexOf(endText, start + startText.length);
    assert(end > start, `Missing ${endText}`);
    return source.slice(start, end);
}

(async () => {
    const browser = await chromium.launch({ headless: true, executablePath: CHROME });
    try {
        for (const variant of variants) {
            const source = fs.readFileSync(variant.file, 'utf8');
            const label = variant.name;
            const setContent = between(source, 'function setModalContent(', 'function showModal(');
            const show = between(source, 'function showModal(', 'function copyAgentIdValue(');
            const modalStart = Math.max(
                source.indexOf('<div class="modal fade" id="xxAddAgentModal"'),
                source.indexOf('<div class="modal fade"id=xxAddAgentModal')
            );
            assert(modalStart >= 0, `${label} modal markup`);
            const iframeStart = source.indexOf('<iframe', modalStart);
            assert(iframeStart > modalStart, `${label} modal markup end`);
            const modalMarkup = source.slice(modalStart, iframeStart).trimEnd();
            assert.match(modalMarkup, /id="xxAddAgentModal"|id=xxAddAgentModal/, `${label} modal markup id`);

            const page = await browser.newPage();
            const pageErrors = [];
            page.on('pageerror', error => pageErrors.push(error.message));
            try {
                await page.setContent(`<!doctype html><html><head><style>
                    .modal { display:none; position:fixed; inset:0; }
                    .modal.show { display:block; }
                    .fade { transition:opacity .02s linear; opacity:0; }
                    .fade.show { opacity:1; }
                    .modal-dialog { transition:transform .02s linear; }
                </style></head><body>
                <a class="nt-skip-link" href="#column_l">Skip to main content</a>
                <div id="beforeContainer"><button id="outside" type="button">Outside</button></div>
                <div id="container">
                    <div id="notifiyBox"></div>
                    <header id="masthead"><button id="mastheadButton" type="button">Masthead</button></header>
                    <nav id="page_leftbar"><a href="#" id="navLink">Nav</a></nav>
                    <div id="topbar"><button id="topbarButton" type="button">Topbar</button></div>
                    <main id="column_l">
                        <button id="opener" type="button">Open dialog</button>
                        <button id="bgButton" type="button">Background button</button>
                    </main>
                    <footer id="footer"><a href="#" id="footerLink">Footer</a></footer>
                    ${modalMarkup}
                </div>
                <div id="ntSettingsPanel" style="display:none"><button id="panelOpener" type="button">Panel opener</button></div>
                </body></html>`);
                await page.addScriptTag({ path: bootstrap });
                await page.addScriptTag({
                    content: `
                        var xxModal, xxdialogMode = 0, ntModalRevision = 0, ntNavigationRevision = 0;
                        function Q(id) { return document.getElementById(id); }
                        function QE(id, enabled) { var el = Q(id); if (el) el.disabled = !enabled; }
                        function QV(id, visible) { var el = Q(id); if (el) el.style.display = visible ? '' : 'none'; }
                        ${setContent}
                        ${show}
                        window.openDialog = function (content, callback) {
                            setModalContent('xxAddAgent', 'Dialog title', content);
                            showModal('xxAddAgentModal', 'idx_dlgOkButton', callback || null);
                        };
                    `
                });

                const waitShown = () => page.waitForFunction(() =>
                    window.xxModal && !window.xxModal._isTransitioning &&
                    document.querySelector('#xxAddAgentModal.show'));
                const waitHidden = () => page.waitForFunction(() => window.xxModal == null);

                const openWithContent = async (content, callbackSource) => {
                    await page.focus('#opener');
                    await page.evaluate(([html, cb]) => {
                        setModalContent('xxAddAgent', 'Dialog title', html);
                        var callback = null;
                        if (cb === 'ok') callback = function () { window.okCalls = (window.okCalls || 0) + 1; };
                        showModal('xxAddAgentModal', 'idx_dlgOkButton', callback);
                    }, [content, callbackSource || null]);
                    await waitShown();
                };

                const checkRestored = async (expectedId, context) => {
                    const result = await page.evaluate(() => ({
                        active: document.activeElement && document.activeElement.id,
                        inert: {
                            skip: document.querySelector('.nt-skip-link').inert,
                            notify: document.getElementById('notifiyBox').inert,
                            masthead: document.getElementById('masthead').inert,
                            leftbar: document.getElementById('page_leftbar').inert,
                            topbar: document.getElementById('topbar').inert,
                            column: document.getElementById('column_l').inert,
                            footer: document.getElementById('footer').inert,
                            outside: document.getElementById('beforeContainer').inert,
                            modal: document.getElementById('xxAddAgentModal').inert
                        }
                    }));
                    assert.equal(result.active, expectedId, `${label} ${context}: focus restored`);
                    assert.deepEqual(result.inert, {
                        skip: false, notify: false, masthead: false, leftbar: false, topbar: false,
                        column: false, footer: false, outside: false, modal: false
                    }, `${label} ${context}: background inert released`);
                };

                const content = '<label for="firstField">Name</label><input id="firstField" type="text">' +
                    '<label for="secondField">Email</label><input id="secondField" type="email">' +
                    '<button id="bodyAction" type="button">Body action</button>';

                // Open: first meaningful field focused, background inert, dialog semantics preserved.
                await page.evaluate(() => { window.okCalls = 0; });
                await openWithContent(content, 'ok');
                const opened = await page.evaluate(() => {
                    const modal = document.getElementById('xxAddAgentModal');
                    document.getElementById('bgButton').focus();
                    document.getElementById('outside').focus();
                    return {
                        active: document.activeElement && document.activeElement.id,
                        canFocusBackground: document.activeElement === document.getElementById('bgButton') || document.activeElement === document.getElementById('outside'),
                        role: modal.getAttribute('role'),
                        ariaModal: modal.getAttribute('aria-modal'),
                        ariaLabelledby: modal.getAttribute('aria-labelledby'),
                        inert: {
                            skip: document.querySelector('.nt-skip-link').inert,
                            notify: document.getElementById('notifiyBox').inert,
                            masthead: document.getElementById('masthead').inert,
                            leftbar: document.getElementById('page_leftbar').inert,
                            topbar: document.getElementById('topbar').inert,
                            column: document.getElementById('column_l').inert,
                            footer: document.getElementById('footer').inert,
                            outside: document.getElementById('beforeContainer').inert,
                            modal: modal.inert
                        }
                    };
                });
                assert.equal(opened.active, 'firstField', `${label} first meaningful field focused`);
                assert.equal(opened.canFocusBackground, false, `${label} background cannot take focus`);
                assert.equal(opened.role, 'dialog', `${label} modal role preserved`);
                assert.equal(opened.ariaModal, 'true', `${label} modal aria-modal preserved`);
                assert.equal(opened.ariaLabelledby, 'xxAddAgentTitle', `${label} modal aria-labelledby`);
                assert.deepEqual(opened.inert, {
                    skip: true, notify: true, masthead: true, leftbar: true, topbar: true,
                    column: true, footer: true, outside: true, modal: false
                }, `${label} background inert while open`);

                // Tab and Shift+Tab remain contained inside the dialog.
                for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
                    await page.keyboard.press(key);
                    assert.equal(await page.evaluate(() => document.getElementById('xxAddAgentModal').contains(document.activeElement)), true, `${label} ${key} contained`);
                }

                // Escape close path.
                await page.keyboard.press('Escape');
                await waitHidden();
                await checkRestored('opener', 'Escape');

                // Cancel close path.
                await openWithContent(content, 'ok');
                await page.click('#idx_dlgCancelButton');
                await waitHidden();
                await checkRestored('opener', 'Cancel');

                // X close path.
                await openWithContent(content, 'ok');
                await page.click('#xxAddAgentModal .btn-close');
                await waitHidden();
                await checkRestored('opener', 'X');

                // OK close path and callback still runs exactly once.
                await page.evaluate(() => { window.okCalls = 0; });
                await openWithContent(content, 'ok');
                await page.click('#idx_dlgOkButton');
                await waitHidden();
                assert.equal(await page.evaluate(() => window.okCalls), 1, `${label} OK callback once`);
                await checkRestored('opener', 'OK');

                // A removed invoker must not throw or receive focus.
                await openWithContent(content, 'ok');
                await page.evaluate(() => document.getElementById('opener').remove());
                await page.keyboard.press('Escape');
                await waitHidden();
                assert.deepEqual(pageErrors, [], `${label} removed invoker does not throw`);
                assert.equal(await page.evaluate(() => document.getElementById('column_l').inert), false, `${label} inert released after removed invoker`);
                await page.evaluate(() => {
                    const opener = document.createElement('button');
                    opener.id = 'opener'; opener.type = 'button'; opener.textContent = 'Open dialog';
                    document.getElementById('column_l').prepend(opener);
                });

                // A hidden invoker is not focused.
                await page.evaluate(() => {
                    const temp = document.createElement('button');
                    temp.id = 'tempOpener'; temp.type = 'button'; temp.textContent = 'Temp opener';
                    document.getElementById('column_l').appendChild(temp);
                });
                await page.focus('#tempOpener');
                await page.evaluate(html => {
                    setModalContent('xxAddAgent', 'Dialog title', html);
                    showModal('xxAddAgentModal', 'idx_dlgOkButton', null);
                }, content);
                await waitShown();
                await page.evaluate(() => { document.getElementById('tempOpener').style.display = 'none'; });
                await page.keyboard.press('Escape');
                await waitHidden();
                assert.notEqual(await page.evaluate(() => document.activeElement && document.activeElement.id), 'tempOpener', `${label} hidden invoker skipped`);
                assert.equal(await page.evaluate(() => document.getElementById('column_l').inert), false, `${label} inert released after hidden invoker`);

                // An invoker inside an already-visible panel still regains focus on close.
                await page.evaluate(() => { document.getElementById('ntSettingsPanel').style.display = ''; });
                await page.focus('#panelOpener');
                await page.evaluate(html => {
                    setModalContent('xxAddAgent', 'Dialog title', html);
                    showModal('xxAddAgentModal', 'idx_dlgOkButton', null);
                }, content);
                await waitShown();
                assert.equal(await page.evaluate(() => document.getElementById('ntSettingsPanel').inert), true, `${label} visible panel inert while dialog open`);
                await page.keyboard.press('Escape');
                await waitHidden();
                await checkRestored('panelOpener', 'visible panel invoker');
                await page.evaluate(() => { document.getElementById('ntSettingsPanel').style.display = 'none'; });

                // Replacing content while the shared dialog is open keeps the original invoker.
                await openWithContent(content, 'ok');
                await page.evaluate(() => {
                    setModalContent('xxAddAgent', 'Second title', '<label for="secondDialogField">Second</label><input id="secondDialogField"><button id="secondAction" type="button">Second action</button>');
                    showModal('xxAddAgentModal', 'idx_dlgOkButton', null);
                });
                assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'secondDialogField', `${label} replacement content focuses its first field`);
                await page.keyboard.press('Escape');
                await waitHidden();
                await checkRestored('opener', 'replacement content');

                // Message-only dialogs fall back to the OK control.
                await openWithContent('<p>Message only</p>', 'ok');
                assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), 'idx_dlgOkButton', `${label} message dialog focuses OK`);
                await page.keyboard.press('Escape');
                await waitHidden();
                await checkRestored('opener', 'message dialog');

                assert.deepEqual(pageErrors, [], `${label} no page errors`);
                console.log(`audit template modal checks passed: ${label}`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
})().catch(error => { console.error(error); process.exitCode = 1; });

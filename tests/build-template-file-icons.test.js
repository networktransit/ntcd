'use strict';
// Real Chrome tests for the My Files, remote files (p13) and server file dialog
// (d3) icon generators in both default3 admin templates.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const variants = [
    { name: 'default3', file: path.join(root, 'modules/meshcentral/views/default3.handlebars') },
    { name: 'default3-min', file: path.join(root, 'modules/meshcentral/views/default3-min.handlebars') },
    { name: 'default', file: path.join(root, 'modules/meshcentral/views/default.handlebars') },
    { name: 'default-min', file: path.join(root, 'modules/meshcentral/views/default-min.handlebars') }
];

const escapeScript = `function EscapeHtml(x) { return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }`;

function launch() {
    return chromium.launch({ headless: true, executablePath: CHROME });
}

function sourceOf(variant) {
    return fs.readFileSync(variant.file, 'utf8');
}

function jsFunction(source, name, next) {
    const start = source.indexOf(`function ${name}(`);
    assert(start >= 0, `function ${name} not found`);
    const end = source.indexOf(`function ${next}(`, start + 1);
    assert(end > start, `function ${next} not found after ${name}`);
    return source.slice(start, end);
}

function sortSelectMarkup(source) {
    const match = source.match(/<select\b[^>]*\bid="?p5sortdropdown"?(?=[\s>])[^>]*>[\s\S]*?<\/select>/);
    assert(match, 'p5sortdropdown markup not found');
    return match[0];
}

function assertNoNativeFileIcons(html, label) {
    assert.equal(html.includes('fileIcon'), false, `${label} generated markup has no fileIcon class`);
    assert.equal(html.includes('meshicon16.png'), false, `${label} generated markup has no meshicon16.png`);
    assert.equal(html.includes('data:image/gif'), false, `${label} generated markup has no data:image/gif icon`);
    assert.equal(html.includes('background-image'), false, `${label} generated markup has no background-image icon`);
}

test('Template sources remove all .fileIcon generators and add the My Files labels', () => {
    for (const variant of variants) {
        const source = sourceOf(variant);
        assert.equal(source.includes('fileIcon'), false, `${variant.name} has no fileIcon generators`);
        assert.equal(source.includes('meshicon16.png'), false, `${variant.name} has no meshicon16.png`);
        assert.equal((source.match(/class="nt-file-icon nt-file-icon-/g) || []).length, 6, `${variant.name} six Font Awesome icon generators`);
        assert.equal((source.match(/aria-label=["']Select /g) || []).length, 5, `${variant.name} five file checkbox labels`);
        const select = sortSelectMarkup(source);
        assert.match(select, /\bid="?p5sortdropdown"?/, `${variant.name} sort select id preserved`);
        assert.match(select, /aria-label="Sort files"/, `${variant.name} sort select aria-label`);
        assert.match(select, /onchange=updateFiles\(\)/, `${variant.name} sort select onchange preserved`);
        assert.match(source, /id=p5UploadButton[^>]*onclick="?p5uploadFile\(\)"?/, `${variant.name} upload handler preserved`);
        assert.match(source, /id=p5FolderUp[^>]*onclick="?return p5folderup\(\);?"?/, `${variant.name} folder-up handler preserved`);
    }
});

test('My Files updateFiles generates Font Awesome icons, labeled checkboxes and preserves folder/download/public-link behavior', async () => {
    const browser = await launch();
    try {
        for (const variant of variants) {
            const source = sourceOf(variant);
            const sortSelect = sortSelectMarkup(source);
            const updateFiles = jsFunction(source, 'updateFiles', 'getNiceSize');
            const page = await browser.newPage();
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            try {
                await page.setContent(`<!doctype html><html lang="en"><head><style>.nt-file-icon{display:inline-block;width:16px;height:16px}.nt-file-icon i{display:inline-block;width:16px;height:16px}</style></head><body>
                    <a id="MainMenuMyFiles" href="#"></a>
                    <div id="p5rightOfButtons"></div>
                    <div id="p5files"></div>
                    <div id="p5currentpath"></div>
                    <div id="p5PublicShare" style="display:none"></div>
                    <input type="button" id="p5FolderUp">
                    <input type="button" id="p5UploadButton" onclick="p5uploadFile()">
                    ${sortSelect}
                </body></html>`);
                await page.addScriptTag({ content: `
                    var features = 0, domainUrl = '/', urlargs = {}, userinfo = { _id: 'user/d/me' };
                    var filetree = { f: {} }, filetreelocation = [], filetreelinkpath = '';
                    window.folderCalls = [];
                    window.downloadCalls = [];
                    function Q(id) { return document.getElementById(id); }
                    function QH(id, html) { Q(id).innerHTML = html; }
                    function QV(id, visible) { var el = Q(id); if (el) el.style.display = visible ? '' : 'none'; }
                    function QE(id, enabled) { var el = Q(id); if (el) el.disabled = !enabled; }
                    ${escapeScript}
                    function encodeURIComponentEx(x) { return encodeURIComponent(x); }
                    function printDateTime(d) { return 'date'; }
                    function getFileSizeStr(s) { return s + ' bytes'; }
                    function p5getQuotabar(f) { return ''; }
                    function p5setActions() {}
                    function p5folderset(x) { window.folderCalls.push(decodeURIComponent(x)); return false; }
                    function downloadFile(u) { window.downloadCalls.push(u); }
                    function p5showPublicLink(u) { return false; }
                    function copyTextToClip2(u) {}
                    function p5folderup(x) { return false; }
                    function p5uploadFile() {}
                    function p5sort_files(files) {
                        return [
                            { n: 'Projects', nx: 'Projects', t: 1, s: 0 },
                            { n: 'Local Disk', nx: 'Local Disk', t: 2, s: 0 },
                            { n: 'Team Mesh', nx: 'Team Mesh', t: 4, s: 0 },
                            { n: 'report.pdf', nx: 'report.pdf', t: 3, s: 123 },
                            { n: 'USB Stick', nx: 'USB Stick', t: 5, s: 0 },
                            { n: 'CD Drive', nx: 'CD Drive', t: 6, s: 0 }
                        ];
                    }
                    ${updateFiles}
                    updateFiles();
                `});

                const state = await page.evaluate(() => {
                    const root = document.getElementById('p5files');
                    return {
                        rows: Array.from(root.querySelectorAll('.filelist')).map(row => {
                            const icon = row.querySelector('.nt-file-icon');
                            const fa = icon ? icon.querySelector('i') : null;
                            const checkbox = row.querySelector('input[name="fc"]');
                            return {
                                file: row.getAttribute('file'),
                                text: row.textContent.trim(),
                                iconTag: icon ? icon.tagName : null,
                                iconClasses: icon ? Array.from(icon.classList) : [],
                                iconAriaHidden: icon ? icon.getAttribute('aria-hidden') : null,
                                iconOnclick: icon ? icon.getAttribute('onclick') : null,
                                faClasses: fa ? fa.className.split(/\s+/).filter(Boolean) : [],
                                checkboxLabel: checkbox ? checkbox.getAttribute('aria-label') : null,
                                checkboxOnchange: checkbox ? checkbox.getAttribute('onchange') : null,
                                checkboxValue: checkbox ? checkbox.value : null,
                                linkOnclick: row.querySelector('a') ? row.querySelector('a').getAttribute('onclick') : null,
                                nativeIconCount: row.querySelectorAll('[class*="fileIcon"], .fileIcon1, .fileIcon4').length
                            };
                        }),
                        html: root.innerHTML,
                        sortLabel: document.getElementById('p5sortdropdown').getAttribute('aria-label'),
                        sortOptions: Array.from(document.getElementById('p5sortdropdown').options).map(option => option.value)
                    };
                });

                assertNoNativeFileIcons(state.html, variant.name + ' p5');
                assert.equal(state.sortLabel, 'Sort files', `${variant.name} sort select aria-label`);
                assert.deepEqual(state.sortOptions, ['1', '2', '3', '4', '5', '6'], `${variant.name} sort options preserved`);
                assert.equal(state.rows.length, 6, `${variant.name} p5 rows`);
                const expected = [
                    ['Projects', '1', 'fa-folder'],
                    ['Local Disk', '2', 'fa-hard-drive'],
                    ['Team Mesh', '4', 'fa-users'],
                    ['report.pdf', '3', 'fa-file'],
                    ['USB Stick', '5', 'fa-compact-disc'],
                    ['CD Drive', '6', 'fa-compact-disc']
                ];
                state.rows.forEach((row, index) => {
                    const [name, type, fa] = expected[index];
                    assert.equal(row.text.includes(name), true, `${variant.name} p5 row ${name}`);
                    assert.equal(row.iconTag, 'SPAN', `${variant.name} ${name} icon is span`);
                    assert.deepEqual(row.iconClasses, ['nt-file-icon', `nt-file-icon-${type}`, 'mt-1'], `${variant.name} ${name} icon classes`);
                    assert.equal(row.iconAriaHidden, 'true', `${variant.name} ${name} icon aria-hidden`);
                    assert.deepEqual(row.faClasses, ['fa-solid', fa], `${variant.name} ${name} Font Awesome class`);
                    assert.equal(row.checkboxLabel, `Select ${name}`, `${variant.name} ${name} checkbox aria-label`);
                    assert.equal(row.checkboxOnchange, 'p5setActions()', `${variant.name} ${name} checkbox onchange`);
                    assert.equal(row.nativeIconCount, 0, `${variant.name} ${name} no native icon element`);
                });
                assert.deepEqual(state.rows.map(row => row.checkboxValue), ['Projects', 'Local Disk', 'Team Mesh', 'report.pdf', 'USB Stick', 'CD Drive'], `${variant.name} checkbox values preserved`);
                assert.equal(state.rows[0].iconOnclick.includes('p5folderset'), true, `${variant.name} folder icon keeps p5folderset`);
                assert.equal(state.rows[3].linkOnclick.includes('downloadFile('), true, `${variant.name} p5 file row keeps download onclick`);
                assert.equal(state.rows[3].text.includes('report.pdf'), true, `${variant.name} file link text preserved`);
                assert.equal(await page.getByLabel('Sort files').count(), 1, `${variant.name} sort select accessible name`);

                // Folder icon click still calls p5folderset.
                const projectsRow = page.locator('#p5files .filelist').filter({ hasText: 'Projects' }).first();
                await page.evaluate(() => { window.folderCalls = []; });
                await projectsRow.locator('.nt-file-icon').click();
                assert.deepEqual(await page.evaluate(() => window.folderCalls), ['Projects'], `${variant.name} folder icon click calls p5folderset`);

                // Adjacent link remains the keyboard target.
                const folderLink = projectsRow.locator('a').first();
                assert.equal(await folderLink.evaluate(el => el.tabIndex >= 0), true, `${variant.name} folder link is focusable`);
                await page.evaluate(() => { window.folderCalls = []; });
                await folderLink.click();
                assert.deepEqual(await page.evaluate(() => window.folderCalls), ['Projects'], `${variant.name} folder link click calls p5folderset`);
                await page.evaluate(() => { window.folderCalls = []; });
                await folderLink.focus();
                assert.equal(await folderLink.evaluate(el => document.activeElement === el), true, `${variant.name} folder link accepts focus`);
                await page.keyboard.press('Enter');
                assert.deepEqual(await page.evaluate(() => window.folderCalls), ['Projects'], `${variant.name} folder link Enter calls p5folderset`);

                // Download link still uses downloadFile.
                const reportRow = page.locator('#p5files .filelist').filter({ hasText: 'report.pdf' }).first();
                await page.evaluate(() => { window.downloadCalls = []; });
                await reportRow.locator('a').first().click();
                assert.deepEqual(await page.evaluate(() => window.downloadCalls), ['downloadfile.ashx?link=%2Freport.pdf'], `${variant.name} download link preserved`);

                // Public folder still renders the public link and copy-link actions.
                const publicState = await page.evaluate(() => {
                    filetree = { f: { 'user/d/me': { f: { 'public': { f: {} } } } } };
                    filetreelocation = ['user/d/me', 'public'];
                    updateFiles();
                    const root = document.getElementById('p5files');
                    const row = Array.from(root.querySelectorAll('.filelist')).find(item => item.textContent.includes('report.pdf'));
                    return {
                        publicIcons: root.querySelectorAll('[aria-label="Display public link"]').length,
                        copyIcons: root.querySelectorAll('[aria-label="Copy link to clipboard"]').length,
                        publicDisplay: document.getElementById('p5PublicShare').style.display,
                        rowIconClasses: Array.from(row.querySelector('.nt-file-icon').classList),
                        rowFa: row.querySelector('.nt-file-icon i').className,
                        checkboxLabels: Array.from(root.querySelectorAll('input[name="fc"]')).map(input => input.getAttribute('aria-label'))
                    };
                });
                assert.equal(publicState.publicIcons, 1, `${variant.name} public link icon preserved`);
                assert.equal(publicState.copyIcons, 1, `${variant.name} copy link icon preserved`);
                assert.notEqual(publicState.publicDisplay, 'none', `${variant.name} public share banner shown`);
                assert.deepEqual(publicState.rowIconClasses, ['nt-file-icon', 'nt-file-icon-3', 'mt-1'], `${variant.name} public folder row icon classes`);
                assert.equal(publicState.rowFa, 'fa-solid fa-file', `${variant.name} public folder row FA class`);
                assert.deepEqual(publicState.checkboxLabels, ['Select Projects', 'Select Local Disk', 'Select Team Mesh', 'Select report.pdf', 'Select USB Stick', 'Select CD Drive'], `${variant.name} public folder checkbox labels`);
                assert.deepEqual(errors, [], `${variant.name} p5 no page errors`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('Remote files (p13) generate Font Awesome icons without native .fileIcon classes', async () => {
    const browser = await launch();
    try {
        for (const variant of variants) {
            const source = sourceOf(variant);
            const p13updateFiles = jsFunction(source, 'p13updateFiles', 'p13openfilefolder');
            const page = await browser.newPage();
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            try {
                await page.setContent(`<!doctype html><html lang="en"><head><style>.nt-file-icon{display:inline-block;width:16px;height:16px}.nt-file-icon i{display:inline-block;width:16px;height:16px}</style></head><body>
                    <div id="p13files"></div><div id="p13currentpath"></div><input id="p13currentpathinput">
                    <input type="button" id="p13FolderUp">
                    <select id="p13sizedropdown"><option value="0" selected>Automatic</option></select>
                </body></html>`);
                await page.addScriptTag({ content: `
                    var p13filetree = { path: '', dir: {} }, p13filetreelocation = [];
                    var currentNode = { _id: 'node/d/test', meshid: 'mesh/d/g' };
                    var DeviceDetailsNodeId = null, DeviceDetailsHardware = null, filesNode = { mtype: 0 };
                    var authCookie = 'cookie', domainUrl = '/';
                    window.folderCalls = [];
                    window.downloadCalls = [];
                    function Q(id) { return document.getElementById(id); }
                    function QH(id, html) { Q(id).innerHTML = html; }
                    function QE(id, enabled) { var el = Q(id); if (el) el.disabled = !enabled; }
                    ${escapeScript}
                    function encodeURIComponentEx(x) { return encodeURIComponent(x); }
                    function printDateTime(d) { return 'date'; }
                    function getFileSizeStr(s) { return s + ' bytes'; }
                    function isWindowsNode(node) { return false; }
                    function p13setActions() {}
                    function p13folderset(x) { window.folderCalls.push(decodeURIComponent(x)); return false; }
                    function downloadFile(u) { window.downloadCalls.push(u); }
                    function p13sort_files(dir) {
                        return [
                            { n: 'Projects', nx: 'Projects', t: 1, s: 0 },
                            { n: 'Local Disk', nx: 'Local Disk', t: 2, s: 0 },
                            { n: 'USB Stick', nx: 'USB Stick', t: 1, dt: 'REMOVABLE', s: 0 },
                            { n: 'CD Drive', nx: 'CD Drive', t: 1, dt: 'CDROM', s: 0 },
                            { n: 'report.pdf', nx: 'report.pdf', t: 3, s: 123 }
                        ];
                    }
                    ${p13updateFiles}
                    p13updateFiles();
                `});
                const state = await page.evaluate(() => {
                    const root = document.getElementById('p13files');
                    return {
                        html: root.innerHTML,
                        rows: Array.from(root.querySelectorAll('.filelist')).map(row => {
                            const icon = row.querySelector('.nt-file-icon');
                            const fa = icon ? icon.querySelector('i') : null;
                            const checkbox = row.querySelector('input[name="fd"]');
                            return {
                                text: row.textContent.trim(),
                                iconTag: icon ? icon.tagName : null,
                                iconClasses: icon ? Array.from(icon.classList) : [],
                                iconAriaHidden: icon ? icon.getAttribute('aria-hidden') : null,
                                iconOnclick: icon ? icon.getAttribute('onclick') : null,
                                faClasses: fa ? fa.className.split(/\s+/).filter(Boolean) : [],
                                checkboxName: checkbox ? checkbox.name : null,
                                checkboxLabel: checkbox ? checkbox.getAttribute('aria-label') : null,
                                checkboxOnchange: checkbox ? checkbox.getAttribute('onchange') : null,
                                nativeIconCount: row.querySelectorAll('[class*="fileIcon"], .fileIcon1, .fileIcon4').length
                            };
                        })
                    };
                });

                assertNoNativeFileIcons(state.html, variant.name + ' p13');
                assert.equal(state.rows.length, 5, `${variant.name} p13 rows`);
                const expected = [
                    ['Projects', '1', 'fa-folder'],
                    ['Local Disk', '2', 'fa-hard-drive'],
                    ['USB Stick', '5', 'fa-compact-disc'],
                    ['CD Drive', '6', 'fa-compact-disc'],
                    ['report.pdf', '3', 'fa-file']
                ];
                state.rows.forEach((row, index) => {
                    const [name, type, fa] = expected[index];
                    assert.equal(row.text.includes(name), true, `${variant.name} p13 row ${name}`);
                    assert.equal(row.iconTag, 'SPAN', `${variant.name} p13 ${name} icon is span`);
                    assert.deepEqual(row.iconClasses, ['nt-file-icon', `nt-file-icon-${type}`, 'mt-1'], `${variant.name} p13 ${name} icon classes`);
                    assert.equal(row.iconAriaHidden, 'true', `${variant.name} p13 ${name} aria-hidden`);
                    assert.deepEqual(row.faClasses, ['fa-solid', fa], `${variant.name} p13 ${name} Font Awesome class`);
                    assert.equal(row.checkboxName, 'fd', `${variant.name} p13 ${name} checkbox name preserved`);
                    assert.equal(row.checkboxLabel, `Select ${name}`, `${variant.name} p13 ${name} checkbox aria-label`);
                    assert.equal(row.checkboxOnchange, 'p13setActions()', `${variant.name} p13 ${name} checkbox onchange`);
                    assert.equal(row.nativeIconCount, 0, `${variant.name} p13 ${name} no native icon element`);
                });
                assert.equal(state.rows[0].iconOnclick.includes('p13folderset'), true, `${variant.name} p13 folder icon keeps p13folderset`);

                const projectsRow = page.locator('#p13files .filelist').filter({ hasText: 'Projects' }).first();
                await page.evaluate(() => { window.folderCalls = []; });
                await projectsRow.locator('.nt-file-icon').click();
                assert.deepEqual(await page.evaluate(() => window.folderCalls), ['Projects'], `${variant.name} p13 folder icon click`);
                await page.evaluate(() => { window.folderCalls = []; });
                await projectsRow.locator('a').first().click();
                assert.deepEqual(await page.evaluate(() => window.folderCalls), ['Projects'], `${variant.name} p13 folder link click`);

                const fileRow = page.locator('#p13files .filelist').filter({ hasText: 'report.pdf' }).first();
                await page.evaluate(() => { window.downloadCalls = []; });
                await fileRow.locator('a').first().click();
                assert.equal((await page.evaluate(() => window.downloadCalls))[0].includes('devicefile.ashx'), true, `${variant.name} p13 download handler preserved`);
                assert.deepEqual(errors, [], `${variant.name} p13 no page errors`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('Server file dialog (d3) generates Font Awesome icons without native .fileIcon classes', async () => {
    const browser = await launch();
    try {
        for (const variant of variants) {
            const source = sourceOf(variant);
            const d3updatefiles = jsFunction(source, 'd3updatefiles', 'd3folderset');
            const page = await browser.newPage();
            const errors = [];
            page.on('pageerror', error => errors.push(error.message));
            try {
                await page.setContent(`<!doctype html><html lang="en"><head><style>.nt-file-icon{display:inline-block;width:16px;height:16px}.nt-file-icon i{display:inline-block;width:16px;height:16px}</style></head><body>
                    <div id="d3files"></div><div id="d3currentFolder"></div><div id="d3folderup"></div>
                </body></html>`);
                await page.addScriptTag({ content: `
                    var filetree = { f: {} }, d3filetreelocation = [], d3filetreelinkpath = '', userinfo = { _id: 'user/d/me' }, domainUrl = '/';
                    var d3fileoptions = { filter: null, files: 'd3files', currentFolder: 'd3currentFolder', folderup: 'd3folderup', func: null };
                    window.folderCalls = [];
                    function Q(id) { return document.getElementById(id); }
                    function QH(id, html) { Q(id).innerHTML = html; }
                    function QE(id, enabled) { var el = Q(id); if (el) el.disabled = !enabled; }
                    ${escapeScript}
                    function encodeURIComponentEx(x) { return encodeURIComponent(x); }
                    function getFileSizeStr(s) { return s + ' bytes'; }
                    function d3folderset(x) { window.folderCalls.push(decodeURIComponent(x)); return false; }
                    function d3setActions() {}
                    function p5sort_files(files) {
                        return [
                            { n: 'Projects', nx: 'Projects', t: 1, s: 0 },
                            { n: 'Local Disk', nx: 'Local Disk', t: 2, s: 0 },
                            { n: 'Team Mesh', nx: 'Team Mesh', t: 4, s: 0 },
                            { n: 'USB Stick', nx: 'USB Stick', t: 5, s: 0 },
                            { n: 'report.pdf', nx: 'report.pdf', t: 3, s: 123 }
                        ];
                    }
                    ${d3updatefiles}
                    d3updatefiles();
                `});
                const state = await page.evaluate(() => {
                    const root = document.getElementById('d3files');
                    return {
                        html: root.innerHTML,
                        rows: Array.from(root.querySelectorAll('.filelist')).map(row => {
                            const icon = row.querySelector('.nt-file-icon');
                            const fa = icon ? icon.querySelector('i') : null;
                            const checkbox = row.querySelector('input[name="fcx"]');
                            return {
                                text: row.textContent.trim(),
                                iconTag: icon ? icon.tagName : null,
                                iconClasses: icon ? Array.from(icon.classList) : [],
                                iconAriaHidden: icon ? icon.getAttribute('aria-hidden') : null,
                                iconOnclick: icon ? icon.getAttribute('onclick') : null,
                                faClasses: fa ? fa.className.split(/\s+/).filter(Boolean) : [],
                                checkboxName: checkbox ? checkbox.name : null,
                                checkboxLabel: checkbox ? checkbox.getAttribute('aria-label') : null,
                                checkboxOnchange: checkbox ? checkbox.getAttribute('onchange') : null,
                                nativeIconCount: row.querySelectorAll('[class*="fileIcon"], .fileIcon1, .fileIcon4').length
                            };
                        })
                    };
                });

                assertNoNativeFileIcons(state.html, variant.name + ' d3');
                assert.equal(state.rows.length, 5, `${variant.name} d3 rows`);
                const expected = [
                    ['Projects', '1', 'fa-folder'],
                    ['Local Disk', '2', 'fa-hard-drive'],
                    ['Team Mesh', '4', 'fa-users'],
                    ['USB Stick', '5', 'fa-compact-disc'],
                    ['report.pdf', '3', 'fa-file']
                ];
                state.rows.forEach((row, index) => {
                    const [name, type, fa] = expected[index];
                    assert.equal(row.text.includes(name), true, `${variant.name} d3 row ${name}`);
                    assert.equal(row.iconTag, 'SPAN', `${variant.name} d3 ${name} icon is span`);
                    assert.deepEqual(row.iconClasses, ['nt-file-icon', `nt-file-icon-${type}`, 'mt-1'], `${variant.name} d3 ${name} icon classes`);
                    assert.equal(row.iconAriaHidden, 'true', `${variant.name} d3 ${name} aria-hidden`);
                    assert.deepEqual(row.faClasses, ['fa-solid', fa], `${variant.name} d3 ${name} Font Awesome class`);
                    assert.equal(row.nativeIconCount, 0, `${variant.name} d3 ${name} no native icon element`);
                });
                assert.equal(state.rows[0].iconOnclick.includes('d3folderset'), true, `${variant.name} d3 folder icon keeps d3folderset`);
                assert.equal(state.rows[4].checkboxName, 'fcx', `${variant.name} d3 file checkbox name preserved`);
                assert.equal(state.rows[4].checkboxLabel, 'Select report.pdf', `${variant.name} d3 file checkbox aria-label`);
                assert.equal(state.rows[4].checkboxOnchange, 'd3setActions()', `${variant.name} d3 file checkbox onchange preserved`);

                const projectsRow = page.locator('#d3files .filelist').filter({ hasText: 'Projects' }).first();
                await page.evaluate(() => { window.folderCalls = []; });
                await projectsRow.locator('.nt-file-icon').click();
                assert.deepEqual(await page.evaluate(() => window.folderCalls), ['Projects'], `${variant.name} d3 folder icon click`);
                await page.evaluate(() => { window.folderCalls = []; });
                await projectsRow.locator('a').first().click();
                assert.deepEqual(await page.evaluate(() => window.folderCalls), ['Projects'], `${variant.name} d3 folder link click`);
                assert.deepEqual(errors, [], `${variant.name} d3 no page errors`);
            } finally {
                await page.close();
            }
        }
    } finally {
        await browser.close();
    }
});

test('Normal and minified admin templates generate identical file row markup', async () => {
    const browser = await launch();
    try {
        const outputs = {};
        for (const variant of variants) {
            const source = sourceOf(variant);
            // p5
            const p5 = await browser.newPage();
            try {
                await p5.setContent(`<!doctype html><html lang="en"><body>
                    <a id="MainMenuMyFiles" href="#"></a><div id="p5rightOfButtons"></div><div id="p5files"></div>
                    <div id="p5currentpath"></div><div id="p5PublicShare" style="display:none"></div>
                    <input type="button" id="p5FolderUp">${sortSelectMarkup(source)}
                </body></html>`);
                await p5.addScriptTag({ content: `
                    var features = 0, domainUrl = '/', urlargs = {}, userinfo = { _id: 'user/d/me' };
                    var filetree = { f: {} }, filetreelocation = [], filetreelinkpath = '';
                    function Q(id) { return document.getElementById(id); }
                    function QH(id, html) { Q(id).innerHTML = html; }
                    function QV(id, visible) { var el = Q(id); if (el) el.style.display = visible ? '' : 'none'; }
                    function QE(id, enabled) { var el = Q(id); if (el) el.disabled = !enabled; }
                    ${escapeScript}
                    function encodeURIComponentEx(x) { return encodeURIComponent(x); }
                    function printDateTime(d) { return 'date'; }
                    function getFileSizeStr(s) { return s + ' bytes'; }
                    function p5getQuotabar(f) { return ''; }
                    function p5setActions() {}
                    function p5folderset(x) { return false; }
                    function p5showPublicLink(u) { return false; }
                    function copyTextToClip2(u) {}
                    function p5folderup(x) { return false; }
                    function p5sort_files(files) { return [
                        { n: 'Projects', nx: 'Projects', t: 1, s: 0 },
                        { n: 'Local Disk', nx: 'Local Disk', t: 2, s: 0 },
                        { n: 'Team Mesh', nx: 'Team Mesh', t: 4, s: 0 },
                        { n: 'report.pdf', nx: 'report.pdf', t: 3, s: 123 },
                        { n: 'USB Stick', nx: 'USB Stick', t: 5, s: 0 },
                        { n: 'CD Drive', nx: 'CD Drive', t: 6, s: 0 }
                    ]; }
                    ${jsFunction(source, 'updateFiles', 'getNiceSize')}
                    updateFiles();
                ` });
                outputs[variant.name] = { p5: await p5.evaluate(() => document.getElementById('p5files').innerHTML) };
            } finally {
                await p5.close();
            }
            // p13
            const p13 = await browser.newPage();
            try {
                await p13.setContent(`<!doctype html><html lang="en"><body>
                    <div id="p13files"></div><div id="p13currentpath"></div><input id="p13currentpathinput">
                    <input type="button" id="p13FolderUp"><select id="p13sizedropdown"><option value="0" selected>Automatic</option></select>
                </body></html>`);
                await p13.addScriptTag({ content: `
                    var p13filetree = { path: '', dir: {} }, p13filetreelocation = [];
                    var currentNode = { _id: 'node/d/test', meshid: 'mesh/d/g' };
                    var DeviceDetailsNodeId = null, DeviceDetailsHardware = null, filesNode = { mtype: 0 };
                    var authCookie = 'cookie', domainUrl = '/';
                    function Q(id) { return document.getElementById(id); }
                    function QH(id, html) { Q(id).innerHTML = html; }
                    function QE(id, enabled) { var el = Q(id); if (el) el.disabled = !enabled; }
                    ${escapeScript}
                    function encodeURIComponentEx(x) { return encodeURIComponent(x); }
                    function printDateTime(d) { return 'date'; }
                    function getFileSizeStr(s) { return s + ' bytes'; }
                    function isWindowsNode(node) { return false; }
                    function p13setActions() {}
                    function p13folderset(x) { return false; }
                    function p13sort_files(dir) { return [
                        { n: 'Projects', nx: 'Projects', t: 1, s: 0 },
                        { n: 'Local Disk', nx: 'Local Disk', t: 2, s: 0 },
                        { n: 'USB Stick', nx: 'USB Stick', t: 1, dt: 'REMOVABLE', s: 0 },
                        { n: 'CD Drive', nx: 'CD Drive', t: 1, dt: 'CDROM', s: 0 },
                        { n: 'report.pdf', nx: 'report.pdf', t: 3, s: 123 }
                    ]; }
                    ${jsFunction(source, 'p13updateFiles', 'p13openfilefolder')}
                    p13updateFiles();
                ` });
                outputs[variant.name].p13 = await p13.evaluate(() => document.getElementById('p13files').innerHTML);
            } finally {
                await p13.close();
            }
            // d3
            const d3 = await browser.newPage();
            try {
                await d3.setContent(`<!doctype html><html lang="en"><body>
                    <div id="d3files"></div><div id="d3currentFolder"></div><div id="d3folderup"></div>
                </body></html>`);
                await d3.addScriptTag({ content: `
                    var filetree = { f: {} }, d3filetreelocation = [], d3filetreelinkpath = '', userinfo = { _id: 'user/d/me' }, domainUrl = '/';
                    var d3fileoptions = { filter: null, files: 'd3files', currentFolder: 'd3currentFolder', folderup: 'd3folderup', func: null };
                    function Q(id) { return document.getElementById(id); }
                    function QH(id, html) { Q(id).innerHTML = html; }
                    function QE(id, enabled) { var el = Q(id); if (el) el.disabled = !enabled; }
                    ${escapeScript}
                    function encodeURIComponentEx(x) { return encodeURIComponent(x); }
                    function getFileSizeStr(s) { return s + ' bytes'; }
                    function d3folderset(x) { return false; }
                    function d3setActions() {}
                    function p5sort_files(files) { return [
                        { n: 'Projects', nx: 'Projects', t: 1, s: 0 },
                        { n: 'Local Disk', nx: 'Local Disk', t: 2, s: 0 },
                        { n: 'Team Mesh', nx: 'Team Mesh', t: 4, s: 0 },
                        { n: 'USB Stick', nx: 'USB Stick', t: 5, s: 0 },
                        { n: 'report.pdf', nx: 'report.pdf', t: 3, s: 123 }
                    ]; }
                    ${jsFunction(source, 'd3updatefiles', 'd3folderset')}
                    d3updatefiles();
                ` });
                outputs[variant.name].d3 = await d3.evaluate(() => document.getElementById('d3files').innerHTML);
            } finally {
                await d3.close();
            }
        }
        for (const [normalName, minName] of [['default3', 'default3-min'], ['default', 'default-min']]) {
            assert.equal(outputs[minName].p5, outputs[normalName].p5, `${normalName} p5 generated markup parity`);
            assert.equal(outputs[minName].p13, outputs[normalName].p13, `${normalName} p13 generated markup parity`);
            assert.equal(outputs[minName].d3, outputs[normalName].d3, `${normalName} d3 generated markup parity`);
        }
    } finally {
        await browser.close();
    }
});

'use strict';
// Run from ntcd with node tests/sidebar-summary-lifecycle.test.js.
// Set STAGING_CUSTOM_JS to exercise a staging candidate as well.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const chrome = process.env.CHROME || process.env.CHROME_BIN || require('playwright').chromium.executablePath();
if (!fs.existsSync(chrome)) {
    throw new Error('Chromium not found; run npx playwright install chromium or set CHROME');
}
const sources = ['modules/meshcentral/public/scripts/custom.js'];
if (process.env.STAGING_CUSTOM_JS) sources.push(process.env.STAGING_CUSTOM_JS);
function section(src, from, to) {
    const start = src.indexOf(from), end = src.indexOf(to, start);
    assert(start >= 0 && end > start, `missing source section: ${from}`);
    return src.slice(start, end);
}
const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'sidebar-lifecycle-'));
const nativeSource = fs.readFileSync('modules/meshcentral/views/default3.handlebars', 'utf8');
const nativeSelection = section(nativeSource, '            var mainBarItems = [', "            QV('ServerPlugins'");
try {
    sources.forEach((file, index) => {
        const src = fs.readFileSync(file, 'utf8');
        const nav = section(src, '    var navigationLabels = {', '    function labelNativeNavigation()');
        const summary = section(src, '/* ============================================================\n   NTCD Summary view:', '/* Hide top navigation tabs/');
        const policy = section(src, '/* ============================================================\n   NT Session Policy side panel', '/* ============================================================\n   NTCD Live Sessions');
        const live = section(src, '/* ============================================================\n   NTCD Live Sessions', '/* ============================================================\n   User account -> Access Groups');
        [4294967295, 2560, 0].forEach((role, roleIndex) => {
        const harness = `
window.userinfo = {siteadmin: ${role}};
window.xxcurrentView = 53;
var goBackStack = [];
function QC(id) {
  var item = document.getElementById(id);
  return { add: function (c) { if (item) item.classList.add(c); }, remove: function (c) { if (item) item.classList.remove(c); } };
}
window.go = function (x) {
  if ((window.xxcurrentView < 0) || (x < 10)) { goBackStack = []; }
  else if ((window.xxcurrentView == 50) || (Math.floor(window.xxcurrentView / 10) != Math.floor(x / 10))) { goBackStack.push(window.xxcurrentView); }
  window.xxcurrentView = x;
  ${nativeSelection}
};
(function () { ${nav} }());
${summary}
${policy}
${live}
window.setInterval(function () { window.ntSyncActiveNav(); }, 500);
(async function () {
  function check(ok, msg) { if (!ok) throw Error(msg); }
  function wait() { return new Promise(resolve => setTimeout(resolve, 600)); }
  function selected(id) {
    var active = Array.from(document.querySelectorAll('#page_leftbar .nt-active')).map(e => e.id);
    check(active.length === 1 && active[0] === id, 'expected ' + id + ', got ' + active.join(','));
  }
  var overlays = [
    ['ntSessionPolicyPanel', 'LeftMenuSessionPolicy'],
    ['ntLiveSessionsPanel', 'LeftMenuLiveSessions'],
    ['ntVaultPanel', 'LeftMenuVault'],
    ['ntAccessPanel', 'LeftMenuAccess'],
    ['ntSettingsPanel', 'LeftMenuSettings']
  ];
  try {
    await wait(); window.ntSyncActiveNav(); selected('LeftMenuMyEvents');
    var authorized = ${role} !== 0;
    check((document.getElementById('LeftMenuSessionPolicy').getAttribute('data-nt-policy-nav') === '1') === authorized, 'policy role binding');
    check((document.getElementById('LeftMenuLiveSessions').getAttribute('data-nt-live-nav') === '1') === authorized, 'live role binding');
    if (authorized) {
      document.getElementById('LeftMenuSessionPolicy').click();
      await wait(); selected('LeftMenuSessionPolicy');
      window.ntHideSessionPolicy();
      selected('LeftMenuMyEvents'); await wait(); selected('LeftMenuMyEvents');
      document.getElementById('LeftMenuLiveSessions').click();
      await wait(); selected('LeftMenuLiveSessions');
      window.ntHideLiveSessions();
      selected('LeftMenuMyEvents'); await wait(); selected('LeftMenuMyEvents');
      document.getElementById('LeftMenuSessionPolicy').click();
      document.getElementById('LeftMenuLiveSessions').click();
      await wait(); selected('LeftMenuLiveSessions');
      document.getElementById('LeftMenuSessionPolicy').click();
      await wait(); selected('LeftMenuSessionPolicy');
      window.ntHideSessionPolicy(); await wait(); selected('LeftMenuMyEvents');
      window.go(4); window.ntSyncActiveNav();
      document.getElementById('LeftMenuSessionPolicy').click();
      await wait(); selected('LeftMenuSessionPolicy');
      window.ntHideSessionPolicy(); selected('LeftMenuMyUsers');
      await wait(); selected('LeftMenuMyUsers');
      window.go(53); window.ntSyncActiveNav(); await wait(); selected('LeftMenuMyEvents');
    }
    // Exercise native go()'s actual sidebar-selection block and back-stack rules.
    window.go(1); window.go(20); window.ntSyncActiveNav(); selected('LeftMenuMyDevices');
    window.go(21); window.ntSyncActiveNav(); selected('LeftMenuMyDevices');
    if (authorized) {
      document.getElementById('LeftMenuSessionPolicy').click();
      await wait(); selected('LeftMenuSessionPolicy');
      window.ntHideSessionPolicy(); window.ntSyncActiveNav(); selected('LeftMenuMyDevices');
    }
    window.go(2); window.go(20); window.ntSyncActiveNav(); selected('LeftMenuMyAccount');
    // If native classes are absent, use the actual back-stack owner as fallback.
    document.getElementById('LeftMenuMyAccount').classList.remove('lbbuttonsel', 'lbbuttonsel2');
    window.ntSyncActiveNav(); selected('LeftMenuMyAccount');
    // Native state wins even when an independently set back stack disagrees.
    goBackStack = [1];
    document.getElementById('LeftMenuMyAccount').classList.add('lbbuttonsel');
    window.ntSyncActiveNav(); selected('LeftMenuMyAccount');
    document.getElementById('LeftMenuMyAccount').classList.remove('lbbuttonsel');
    window.ntSyncActiveNav(); selected('LeftMenuMyDevices');
    goBackStack = [];
    window.ntSyncActiveNav(); selected('LeftMenuMyAccount');
    for (var detail of [
      [10, 0, 'LeftMenuMyDevices'], [19, 2, 'LeftMenuMyAccount'],
      [20, 0, 'LeftMenuMyAccount'], [29, 1, 'LeftMenuMyDevices'],
      [30, 0, 'LeftMenuMyUsers'], [31, 1, 'LeftMenuMyDevices'],
      [40, 2, 'LeftMenuMyAccount'], [50, 0, 'LeftMenuMyUsers'],
      [51, 1, 'LeftMenuMyDevices'], [115, 0, 'LeftMenuMyServer']
    ]) {
      goBackStack = detail[1] ? [detail[1]] : [];
      window.xxcurrentView = detail[0];
      window.go(detail[0]); window.ntSyncActiveNav(); selected(detail[2]);
      document.querySelectorAll('#page_leftbar a').forEach(function (item) { item.classList.remove('lbbuttonsel', 'lbbuttonsel2'); });
      window.ntSyncActiveNav(); selected(detail[2]);
    }
    window.go(53); window.ntSyncActiveNav(); await wait(); selected('LeftMenuMyEvents');
    for (var pair of overlays) {
      var panel = document.getElementById(pair[0]);
      if (!panel) { panel = document.createElement('div'); panel.id = pair[0]; document.body.appendChild(panel); }
      // Match the real overlay lifecycle: select, show, and re-sync.
      window.ntSyncActiveNav(pair[1]); panel.style.display = 'block';
      window.ntSyncActiveNav(pair[1]);
      await wait(); window.ntSyncActiveNav(); selected(pair[1]);
      await wait(); selected(pair[1]);
      panel.style.display = 'none';
      window.ntClearActiveNav();
      selected('LeftMenuMyEvents'); await wait(); selected('LeftMenuMyEvents');
      window.go(4); window.ntSyncActiveNav();
      await wait(); window.ntSyncActiveNav(); selected('LeftMenuMyUsers');
      window.go(53); window.ntSyncActiveNav();
      await wait(); window.ntSyncActiveNav(); selected('LeftMenuMyEvents');
    }
    var panel = document.getElementById('ntSessionPolicyPanel');
    var parent = document.createElement('div'); document.body.appendChild(parent); parent.appendChild(panel);
    panel.style.display = 'block';
    for (var hide of ['ancestor', 'stylesheet', 'hidden', 'visibility']) {
      window.ntSyncActiveNav('LeftMenuSessionPolicy');
      document.getElementById('LeftMenuSessionPolicy').classList.add('is-active');
      if (hide === 'ancestor') parent.style.display = 'none';
      if (hide === 'stylesheet') panel.classList.add('test-hidden');
      if (hide === 'hidden') panel.hidden = true;
      if (hide === 'visibility') parent.style.visibility = 'hidden';
      window.ntSyncActiveNav(); await wait(); selected('LeftMenuMyEvents');
      check(!document.getElementById('LeftMenuSessionPolicy').classList.contains('is-active'), 'hidden panel retains is-active: ' + hide);
      parent.style.display = ''; parent.style.visibility = ''; panel.classList.remove('test-hidden'); panel.hidden = false;
    }
    panel.style.display = 'none';
    document.body.dataset.result = 'PASS';
  } catch (e) { document.body.dataset.result = 'FAIL: ' + (e.stack || e.message); }
})();`;
        const ids = ['MyDevices', 'MyAccount', 'MyEvents', 'MyFiles', 'MyUsers', 'MyServer', 'RecordedEvents', 'SessionPolicy', 'LiveSessions', 'Vault', 'Access', 'Settings'];
        const fixture = path.join(dir, `fixture-${index}-${roleIndex}.html`);
        const html = '<!doctype html><style>.test-hidden { display:none !important }</style><body><div id="page_leftbar">' + ids.map(id => `<a id="LeftMenu${id}" class="nav-link"></a>`).join('') + '</div>' +
            ['ntVaultPanel', 'ntAccessPanel', 'ntSettingsPanel'].map(id => `<div id="${id}" style="display:none"></div>`).join('') +
            '<div id="p60"></div><script>' + harness.replace(/<\/script/gi, '<\\/script') + '</script></body>';
        fs.writeFileSync(fixture, html);
        const run = spawnSync(chrome, ['--headless', '--disable-gpu', '--no-sandbox', '--user-data-dir=' + path.join(dir, `profile-${index}-${roleIndex}`), '--virtual-time-budget=30000', '--dump-dom', 'file://' + fixture], {encoding: 'utf8', timeout: 30000, maxBuffer: 10 * 1024 * 1024});
        assert.equal(run.status, 0, `Chrome failed: ${run.error || run.stderr}`);
        const result = run.stdout.match(/data-result="([^"]*)"/);
        assert(result && result[1] === 'PASS', `${file} role ${role}: ${result ? result[1] : 'no result'}\n${run.stderr}`);
        console.log(`sidebar lifecycle passed: ${file}, role ${role}`);
        });
    });
} finally {
    fs.rmSync(dir, {recursive: true, force: true});
}

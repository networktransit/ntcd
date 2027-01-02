'use strict';
// Run with CSS_FILE pointing at the isolated visual candidate to test it too.
// Bootstrap is represented by the floating-label rules relevant to this
// fixture; the complete custom stylesheet is loaded after them, as in the app.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');

const cssPath = process.env.CSS_FILE || 'modules/meshcentral/public/styles/custom.css';
const css = fs.readFileSync(cssPath, 'utf8');
const blockStart = css.indexOf('/* Light admin: selectable groups and native secondary actions. */');
const blockEnd = css.indexOf('/* Light admin fidelity:', blockStart);
assert(blockStart >= 0 && blockEnd > blockStart);
const newRules = css.slice(blockStart, blockEnd);
const html = `<!doctype html><meta charset="utf-8"><style>
.form-floating { position:relative }
.form-floating > label { opacity:1; }
.form-floating > .form-control:focus ~ label,
.form-floating > .form-control:not(:placeholder-shown) ~ label,
.form-floating > .form-select ~ label { opacity:.65; transform:scale(.85) translateY(-.5rem); }
.form-floating > .form-control:focus ~ label::after,
.form-floating > .form-control:not(:placeholder-shown) ~ label::after,
.form-floating > .form-select ~ label::after { content:""; position:absolute; background:#fff; }
</style><style id="custom">${css}</style><style>html body:not(.login):not(.unused1):not(.unused2):not(.unused3) * { transition: none !important; animation: none !important; }</style><body>
<div id="p1title"><div class="fs-4"><button class="btn btn-primary" id="AddDevicesButton">Add Devices</button><button class="btn btn-secondary" id="ntAddGroupButton">Add Group</button><button class="btn btn-secondary" id="ntEnforceCmdButton">Enforcement command</button></div></div>
<div id="devListToolbarSpan"><input id="toolbar-radio" type="radio"><input id="toolbar-check" type="checkbox"><input id="toolbar-text" type="text"></div>
<input id="plain-radio" type="radio"><input id="plain-check" type="checkbox">
<div class="modal show" id="xxAddAgentModal"><div class="modal-dialog"><div class="modal-content">
<div class="modal-body" id="xxAddAgentBody"><div id="dialog2"><div class="nt-add-agent-flow">
<div class="row"><div class="form-floating"><select id="dpAddDevType" class="form-select"><option>Windows</option></select><label for="dpAddDevType">Type</label></div></div>
<div class="row"><div class="form-floating"><input id="dpAddDevIp" class="form-control"><label for="dpAddDevIp">IP Address</label></div></div>
<div class="row"><div class="form-floating"><input id="placeholder" class="form-control" placeholder="Nickname"><label for="placeholder">Nickname</label></div></div>
<div id="ntAddDeviceGroupSection" class="nt-access-group-section"><div class="nt-access-check-list"><label class="nt-access-check-row" id="group-row"><input id="group-check" type="checkbox" name="ntAddDeviceGroup"><span><strong>Operators</strong><small>2 devices · 3 users</small></span></label></div></div>
</div></div></div><div class="modal-footer"><button class="btn btn-secondary" id="idx_dlgCancelButton">Cancel</button><button class="btn btn-primary" id="idx_dlgOkButton">OK</button></div></div></div></div><pre id="result"></pre>
<script>
const failures = [];
const rgb = value => { const m = value.match(/[\\d.]+/g); return m ? m.map(Number) : []; };
const lum = color => rgb(color).slice(0,3).map(x => { x /= 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }).reduce((a,x,i) => a + x * [.2126,.7152,.0722][i], 0);
function contrast(a,b) { const x=lum(a), y=lum(b); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); }
function check(condition, msg) { if (!condition) failures.push(msg); }
function style(id) { return getComputedStyle(document.getElementById(id)); }
function appearance() {
 return ['group-row','group-check','idx_dlgCancelButton','ntAddGroupButton','ntEnforceCmdButton'].map(id => {
  const s=style(id); return [s.color,s.backgroundColor,s.borderColor,s.opacity,s.accentColor].join('|');
 }).join(';');
}
for (const role of ['nt-full-admin nt-connect-dark nt-admin-dark-preview', 'nt-operator-view', 'nt-operator-view nt-connect-dark', 'nt-auditor']) {
 document.body.className=role+' nt-role-resolved';
 const sheet=document.getElementById('custom'), current=appearance(), full=sheet.textContent;
 sheet.textContent=full.replace(${JSON.stringify(newRules)}, '');
 check(appearance()===current, role+' affected by light rules');
 sheet.textContent=full;
}
function field(id, role) {
  const input=document.getElementById(id), label=input.nextElementSibling, a=getComputedStyle(label), b=getComputedStyle(input);
  const ratio=contrast(a.color,b.backgroundColor);
   if (document.body.classList.contains('nt-full-admin') && !document.body.classList.contains('nt-admin-dark-preview')) {
    check(Number(a.opacity) >= .99 && ratio >= 4.5, role+' '+id+' label '+a.color+' opacity '+a.opacity+' field '+b.backgroundColor+' contrast '+ratio);
    check(b.backgroundColor === 'rgb(255, 255, 255)', role+' '+id+' light field '+b.backgroundColor);
    check(getComputedStyle(label, '::after').backgroundColor === 'rgba(0, 0, 0, 0)', role+' '+id+' floating label backing');
  } else {
    const expected = {
      'nt-full-admin nt-connect-dark nt-admin-dark-preview': ['rgb(238, 233, 227)', 'rgb(30, 29, 27)'],
      'nt-operator-view': ['rgb(82, 101, 125)', 'rgb(244, 247, 252)'],
      'nt-operator-view nt-connect-dark': ['rgb(208, 199, 189)', 'rgb(57, 54, 51)']
     }[document.body.className.replace(' nt-role-resolved', '')];
    check(a.color===expected[0] && b.backgroundColor===expected[1], role+' '+id+' appearance changed: '+a.color+' / '+b.backgroundColor);
  }
}
for (const role of ['nt-full-admin', 'nt-full-admin nt-connect-dark nt-admin-dark-preview', 'nt-operator-view', 'nt-operator-view nt-connect-dark']) {
 document.body.className=role+' nt-role-resolved';
 const input=document.getElementById('placeholder');
 input.value=''; input.blur();
 for(const id of ['dpAddDevType','dpAddDevIp','placeholder']) field(id,role+' empty');
 input.focus(); field('placeholder',role+' focused');
 input.value='example'; input.blur(); field('placeholder',role+' filled');
}
document.body.className='nt-full-admin';
for (const id of ['ntAddGroupButton','ntEnforceCmdButton']) {
 check(style(id).display==='none',id+' hidden while role unresolved');
}
for (const role of ['nt-operator-view nt-role-resolved', 'nt-auditor nt-role-resolved']) {
 document.body.className=role;
 for (const id of ['ntAddGroupButton','ntEnforceCmdButton']) check(style(id).display==='none',id+' hidden for '+role);
}
document.body.className='nt-full-admin nt-role-resolved';
const row=document.getElementById('group-row'), box=document.getElementById('group-check');
const list=row.parentElement, name=row.querySelector('strong'), meta=row.querySelector('small');
function checkGroup(background, state) {
 for (const el of [name,meta]) check(contrast(getComputedStyle(el).color,background)>=4.5, state+' group contrast '+el.tagName);
}
checkGroup(getComputedStyle(list).backgroundColor,'unchecked');
box.checked=true;
check(style('group-row').backgroundColor==='rgb(230, 236, 250)','checked row background');
checkGroup(style('group-row').backgroundColor,'checked');
check(style('group-check').accentColor==='rgb(54, 87, 179)','checkbox accent');
box.focus();
check(box.matches(':focus-visible') && style('group-row').outlineStyle!=='none' && parseFloat(style('group-row').outlineWidth)>=2,'checkbox focus ring');
box.disabled=true;
check(style('group-row').backgroundColor==='rgb(232, 237, 244)' && style('group-row').cursor==='not-allowed','disabled group');
checkGroup(style('group-row').backgroundColor,'disabled');
for (const id of ['idx_dlgCancelButton','ntAddGroupButton','ntEnforceCmdButton']) {
 const button=document.getElementById(id), s=style(id);
 check(s.display!=='none',id+' must be visible to resolved admin');
 check(s.backgroundColor==='rgb(255, 255, 255)' && contrast(s.color,s.backgroundColor)>=4.5,id+' secondary '+s.color+' '+s.backgroundColor);
 button.focus();
 check(document.activeElement===button && button.matches(':focus-visible') && style(id).outlineStyle!=='none' && parseFloat(style(id).outlineWidth)>=2 && contrast(style(id).outlineColor,style(id).backgroundColor)>=3,id+' focus');
 button.disabled=true;
 check(style(id).backgroundColor==='rgb(232, 237, 244)' && Number(style(id).opacity)===1 && contrast(style(id).color,style(id).backgroundColor)>=4.5,id+' disabled '+style(id).color+' '+style(id).backgroundColor+' '+style(id).opacity);
}
for(const type of ['radio','check']) {
 const a=getComputedStyle(document.getElementById('toolbar-'+type)), b=getComputedStyle(document.getElementById('plain-'+type));
 check(a.backgroundColor===b.backgroundColor && a.borderColor===b.borderColor, 'toolbar '+type+' unexpectedly restyled');
}
document.getElementById('result').textContent=JSON.stringify(failures);
</script></body>`;
(async () => {
    const script = html.match(/<script>([\s\S]*?)<\/script>/);
    assert(script, 'browser fixture script not found');
    const browser = await chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), headless: true });
    try {
        const page = await browser.newPage();
        await page.setContent(html.replace(script[0], ''));
        // A real keyboard event establishes focus-visible input modality even
        // when other test processes launch headless browsers concurrently.
        await page.keyboard.press('Tab');
        await page.addScriptTag({ content: script[1] });
        const failures = JSON.parse(await page.locator('#result').textContent());
        assert.deepEqual(failures, [], failures.join('\n'));
        console.log('Add Devices computed CSS passed: ' + cssPath);
    } finally {
        await browser.close();
    }
})().catch(err => { console.error(err); process.exitCode = 1; });

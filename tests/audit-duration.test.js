'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('modules/meshcentral/public/scripts/custom.js', 'utf8');
function loadFunction(name, next) {
    const start = source.indexOf('    function ' + name + '(');
    const end = source.indexOf('    function ' + next + '(', start);
    assert(start >= 0 && end > start);
    return source.slice(start, end);
}
const context = { URL, window: { location: { href: 'https://example.test/' } }, auditState: { metaMap: {} }, auditProtocol: () => 'Desktop' };
vm.createContext(context);
vm.runInContext(loadFunction('readNativeRecordings', 'auditRecordingDuration') +
    loadFunction('auditRecordingDuration', 'auditInitials') +
    loadFunction('webFmtDuration', 'webApi'), context);

for (const value of ['', '-1:-1:-1', 'NaN:NaN:NaN', '00:60:00', '00:00:60', 'unknown']) {
    assert.equal(context.auditRecordingDuration(value), 'Unavailable');
}
for (const value of ['00:00:00', '01:02:03', '100:59:59']) {
    assert.equal(context.auditRecordingDuration(value), value);
}
for (const value of [null, undefined, '', ' ', -1, '-1', NaN, Infinity, 'invalid', {}, false]) {
    assert.equal(context.webFmtDuration(value), 'Unavailable');
}
assert.equal(context.webFmtDuration(0), '0:00');
assert.equal(context.webFmtDuration('61000'), '1:01');
assert.equal(context.webFmtDuration(3661000), '1:01:01');

const cells = [{}, { textContent: '12:00' }, { textContent: '-1:-1:-1' }, { textContent: '2 KB' }];
const play = { getAttribute: () => '/player.htm?stream=sample' };
const row = {
    textContent: 'Desktop Session',
    querySelector: (selector) => selector.startsWith('a[href') ? play : null,
    querySelectorAll: () => cells
};
const recordings = context.readNativeRecordings({ querySelectorAll: () => [row] });
assert.equal(recordings[0].duration, 'Unavailable');
assert.equal(cells[2].textContent, '-1:-1:-1');
assert.equal(recordings[0].protocol, 'Desktop');

function extract(rawRecords, label) {
    context.window.p52recordings = rawRecords;
    cells[2].textContent = label;
    return context.readNativeRecordings({ querySelectorAll: () => [row] })[0];
}
assert.equal(extract([{ filename: 'sample', lengthTime: 0 }], '').duration, '00:00:00');
assert.equal(extract([{ filename: 'sample' }], '').duration, 'Unavailable');
assert.equal(extract([{ filename: 'sample', lengthTime: null }], '').durationSeconds, null);
assert.equal(extract([{ filename: 'sample', lengthTime: -1 }], '-1:-1:-1').durationSeconds, null);
assert.equal(extract([{ filename: 'sample', lengthTime: 0 }, { filename: 'sample', lengthTime: 0 }], '').durationSeconds, null);
assert.equal(extract([], '01:02:03').durationSeconds, 3723);
assert.equal(extract([{ filename: 'sample', lengthTime: 3723 }], '01:02:03').durationSeconds, 3723);

const recording = extract([], '01:02:03');
const timing = context.auditReplayDuration(recording, [{ offset: 2 }]);
assert.equal(timing.duration, 2);
assert.equal(context.auditReplayDuration(recording, [{ offset: 4000 }]).duration, 4000);
const unknown = extract([], '');
assert.equal(context.auditReplayDuration(unknown, [{ offset: 5 }]).duration, 5);
assert.equal(context.auditReplayDuration(recording, []).duration, 0);

// Execute both replay callbacks using the actual extraction output.
const elements = {};
function element() {
    return { textContent: '', style: {}, value: '1', attrs: {},
        getAttribute(key) { return this.attrs[key]; },
        setAttribute(key, value) { this.attrs[key] = value; },
        addEventListener(type, handler) { this[type] = handler; } };
}
const player = element();
player.querySelector = (selector) => elements[selector] || (elements[selector] = element());
const frame = element();
const detail = element();
detail.querySelector = (selector) => selector === '.nt-ssh-replay' ? player : selector === '[data-gui-replay-frame]' ? frame : element();
let response = { metadata: { protocol: 2 }, events: [{ offset: 0, kind: 'output', text: 'x' }, { offset: 0.1, kind: 'output', text: 'y' }] };
context.XMLHttpRequest = function () {
    this.open = () => {};
    this.send = () => { this.status = 200; this.response = response; this.onload(); };
};
context.auditState.analysis = {};
context.auditState.replayCache = {};
context.document = { getElementById: () => ({ querySelectorAll: () => [row] }) };
context.window.location.origin = 'https://example.test';
context.ntDomainBase = () => '/';
context.updateAuditAnalysisPanels = () => {};
context.describeKeys = (s) => s;
context.describeOutput = (s) => s;
let tick;
context.setInterval = (fn) => { tick = fn; return 1; };
context.clearInterval = () => {};
vm.runInContext(loadFunction('initSshReplay', 'initGuiReplay') + loadFunction('initGuiReplay', 'renderAuditDetail'), context);
context.initSshReplay(detail, recording);
assert.equal(context.auditState.analysis.sample.activityOrigin, 'first-audit-event');
assert.equal(context.auditState.analysis.sample.activity[0].offset, null);
assert.equal(context.auditState.analysis.sample.activity.at(-1).offset, null);
assert.equal(context.auditState.analysis.sample.activity[2].offset, 0.1);
elements['[data-ssh-replay-play]'].click();
tick();
tick();
assert.equal(elements['[data-ssh-replay-screen]'].textContent, 'xy');
context.initGuiReplay(detail, recording);
assert.equal(context.auditState.analysis.sample.activityOrigin, 'first-audit-event');
assert.equal(context.auditState.analysis.sample.activity[0].offset, null);
assert.equal(context.auditState.analysis.sample.activity.at(-1).offset, null);
assert.equal(context.auditState.analysis.sample.activity[2].offset, 0.1);
assert.match(frame.src, /player\.htm/);
delete player.attrs['data-loaded'];
detail.attrs = {};
context.auditState.replayCache = {};
context.initSshReplay(detail, unknown);
assert.equal(context.auditState.analysis.sample.activity.at(-1).offset, null);
context.initGuiReplay(detail, unknown);
assert.equal(context.auditState.analysis.sample.activity.at(-1).offset, null);
const zero = extract([{ filename: 'sample', lengthTime: 0 }], '');
delete player.attrs['data-loaded'];
detail.attrs = {};
context.auditState.replayCache = {};
response = { metadata: { protocol: 2, recordformat: 'guacamole' }, events: [] };
context.guiReplayUrl = () => '/guacamole-replay.htm';
context.initSshReplay(detail, zero);
assert.equal(context.auditState.analysis.sample.activity.at(-1).offset, null);
assert.equal(elements['[data-ssh-replay-time]'].textContent, '—');
context.initGuiReplay(detail, zero);
assert.equal(context.auditState.analysis.sample.activity.at(-1).offset, null);
assert.equal(frame.src, '/guacamole-replay.htm');
context.auditEscape = (s) => String(s);
vm.runInContext(loadFunction('auditTimeLabel', 'findAuditRecording') +
    loadFunction('auditActivityHtml', 'sshReplayMarkup') +
    loadFunction('sshReplayMarkup', 'ntDomainBase'), context);
const fallback = context.auditActivityHtml(recording, null);
assert.doesNotMatch(fallback, /relative to/);
assert.doesNotMatch(fallback, /<time>(?:00:00|01:02:03)<\/time>/);
assert.equal((fallback.match(/<time>—<\/time>/g) || []).length, 2);
const activity = context.auditActivityHtml(recording, { activityOrigin: 'first-audit-event', activity: [
    { offset: null, title: 'Session started' }, { offset: 5, title: 'Output' }, { offset: null, title: 'Session ended' }
] });
assert.match(activity, /<time>00:05<\/time>/);
assert.equal((activity.match(/<time>—<\/time>/g) || []).length, 2);
assert.match(context.sshReplayMarkup(), /Time since first captured audit event/);

// Run native block analysis, deliver its real postMessage to the installed
// listener, and render through the real analysis panel update.
vm.runInContext(loadFunction('findAuditRecording', 'auditRecordingFormatLabel') +
    loadFunction('updateAuditAnalysisPanels', 'renderAuditWorkspace') +
    loadFunction('installSessionAuditWorkspace', 'webFmtBytes') +
    loadFunction('auditOffsetLabel', 'desktopKeyLabel') +
    loadFunction('analyzeNativeRecording', 'installPlayerAuditBridge'), context);
const timeline = { innerHTML: '' };
const workspace = { querySelector: (selector) => selector === '.nt-audit-timeline' ? timeline : null };
const panel = { querySelectorAll: () => [row] };
context.document.getElementById = (id) => id === 'ntSessionAuditWorkspace' ? workspace : panel;
context.renderAuditWorkspace = () => {};
context.loadAuditMeta = () => {};
context.loadWebAudit = () => {};
context.webAuditState.timer = 1;
context.auditState.messageBound = false;
context.auditState.selectedFile = 'sample';
let messageHandler;
context.window.addEventListener = (type, handler) => { if (type === 'message') messageHandler = handler; };
context.installSessionAuditWorkspace(panel);
context.playerProtocolName = () => 'Desktop';
context.desktopKeyLabel = () => 'A';
context.window.setTimeout = (fn) => fn();
context.window.recFile = { name: 'sample', size: 100 };
context.window.recFilePtr = 0;
context.window.recFileMetadata = { protocol: 2 };
context.window.recFileStartTime = 100000;
context.window.recFileEndTime = 110000;
let payload;
context.window.parent = { postMessage: (data, origin) => {
    assert.equal(origin, 'https://example.test');
    payload = data;
    messageHandler({ origin, data });
} };
context.window.readBlockAt = (pointer, callback) => {
    if (pointer === 0) callback(2, 2, 105000, String.fromCharCode(0, 1, 0, 6, 0, 65));
    else callback(3, 0, 110000, '');
};
context.analyzeNativeRecording();
assert.equal(payload.activityOrigin, 'recording-start');
assert.equal(payload.activity.find((item) => item.title === 'Key pressed').offset, 5);
assert.equal(payload.activity.at(-1).offset, 10);
assert.equal(context.auditState.analysis.sample, payload);
assert.match(timeline.innerHTML, /relative to the recording start/);
assert.match(timeline.innerHTML, /<time>00:05<\/time>/);
timeline.innerHTML = '';
context.updateAuditAnalysisPanels(workspace, [recording], context.auditState.analysis.sample);
assert.match(timeline.innerHTML, /relative to the recording start/);
messageHandler({ origin: 'https://evil.test', data: { ...payload, activityOrigin: 'first-audit-event' } });
assert.equal(context.auditState.analysis.sample, payload);
context.window.recFileStartTime = 0;
context.analyzeNativeRecording();
assert.equal(payload.activityOrigin, 'unknown');
assert.equal(payload.activity.find((item) => item.title === 'Key pressed').offset, null);
assert.equal(payload.activity.at(-1).offset, null);
assert.doesNotMatch(timeline.innerHTML, /relative to|<time>00:00<\/time>/);
assert.match(payload.transcript, /\[—\]/);
context.window.recFileStartTime = 100000;
context.window.recFileEndTime = 0;
context.window.readBlockAt = (pointer, callback) => {
    if (pointer === 0) callback(2, 2, 99000, String.fromCharCode(0, 1, 0, 6, 0, 65));
    else callback(3, 0, 0, '');
};
context.analyzeNativeRecording();
assert.equal(payload.activity.find((item) => item.title === 'Key pressed').offset, null);
assert.equal(payload.activity.at(-1).offset, null);
assert.match(timeline.innerHTML, /relative to the recording start/);
context.window.recFileEndTime = 99000;
context.analyzeNativeRecording();
assert.equal(payload.activity.at(-1).offset, null);
context.window.recFileStartTime = NaN;
context.analyzeNativeRecording();
assert.equal(payload.activityOrigin, 'unknown');
assert.equal(payload.activity[0].offset, null);
assert.doesNotMatch(context.auditActivityHtml(recording, { activityOrigin: '<img>', activity: [{ offset: 5, title: 'x' }] }), /<img>|00:05/);
console.log('Audit duration tests passed.');

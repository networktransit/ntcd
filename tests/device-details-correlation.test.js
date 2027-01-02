const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Exercise the extracted command handler, not full WebSocket message dispatch.
// Database access and getDeviceDetailedInfo are mocked; this does not verify
// end-to-end device selection or the WebSocket transport.
const source = fs.readFileSync(path.join(__dirname, '../modules/meshcentral/meshuser.js'), 'utf8');
const start = source.indexOf("            case 'getDeviceDetails': {");
const end = source.indexOf("            case 'endDesktopMultiplex': {", start);
assert.ok(start >= 0 && end > start);
const runHandler = new Function('command', 'common', 'parent', 'user', 'db', 'domain', 'obj',
    'getUserExtraIds', 'getDeviceDetailedInfo', 'MESHRIGHT_DEVICEDETAILS', 'ws',
    'function csvClean(v) { return String(v == null ? "" : v).replace(/,/g, ""); }\n' +
    'switch (command.action) {\n' + source.slice(start, end) + '\n}');

function run(command, socket) {
    const pending = [];
    const sent = socket ? socket.sent : [];
    socket = socket || { sent, send: (message) => sent.push(JSON.parse(message)) };
    const common = {
        validateStrArray: (v) => Array.isArray(v) && v.every((x) => typeof x === 'string'),
        validateString: (v, min, max) => typeof v === 'string' && v.length >= min && v.length <= max
    };
    const parent = {
        GetAllMeshIdWithRights: () => ['allowed-mesh'],
        GetNodeRights: (_, mesh) => mesh === 'details-mesh' ? 1 : 0,
        meshes: { 'allowed-mesh': { name: 'Allowed' }, 'details-mesh': { name: 'Details' } },
        parent: { GetConnectivityState: () => null }
    };
    const db = {
        GetAllTypeNoTypeFieldMeshFiltered: (links, extra, domain, type, query, skip, limit, cb) => {
            assert.deepEqual(links, ['allowed-mesh']);
            pending.push(() => cb(null, []));
        },
        GetAllIdsOfType: (ids, domain, type, cb) => pending.push(() => cb(null, []))
    };
    function getDeviceDetailedInfo(ids, type, cb) {
        pending.push(() => cb([
            { node: { _id: 'node/limited', meshid: 'allowed-mesh' },
                sys: { hardware: { windows: { cpu: [{ Name: 'secret-cpu' }] } } },
                net: { netif2: { eth0: [{ mac: 'secret-mac' }] } } },
            { node: { _id: 'node/details', meshid: 'details-mesh' },
                sys: { hardware: { windows: { cpu: [{ Name: 'visible-cpu' }] } } },
                net: { netif2: { eth0: [{ mac: 'visible-mac' }] } } }
        ], type));
    }
    runHandler(command, common, parent, {}, db, { id: 'domain' }, {}, () => [],
        getDeviceDetailedInfo, 1, socket);
    return { pending, sent };
}

function finish(run) {
    while (run.pending.length) run.pending.shift()();
    return run.sent[0];
}

test('legacy response stays unchanged and details rights are enforced', () => {
    const response = finish(run({ action: 'getDeviceDetails', type: 'json' }));
    assert.deepEqual(Object.keys(response), ['action', 'data', 'type']);
    const devices = JSON.parse(response.data);
    assert.equal(devices[0].sys, undefined);
    assert.equal(devices[0].net, undefined);
    assert.equal(devices[1].sys.hardware.windows.cpu[0].Name, 'visible-cpu');
    assert.equal(devices[1].net.netif2.eth0[0].mac, 'visible-mac');
});

test('CSV and JSON enforce details rights with valid, absent and invalid IDs', () => {
    for (const type of ['json', 'csv']) {
        for (const requestId of [undefined, 'valid-id', '<invalid>']) {
            const response = finish(run({ action: 'getDeviceDetails', type, requestId }));
            assert.equal(response.data.includes('secret-cpu'), false);
            assert.equal(response.data.includes('secret-mac'), false);
            assert.equal(response.data.includes('visible-cpu'), true);
            assert.equal(response.data.includes('visible-mac'), true);
            assert.equal(response.requestId, requestId === 'valid-id' ? requestId : undefined);
        }
    }
});

test('valid request IDs are echoed for JSON and CSV without entering export data', () => {
    for (const type of ['json', 'csv']) {
        const id = 'req_123-Ab';
        const response = finish(run({ action: 'getDeviceDetails', type, requestId: id }));
        assert.equal(response.requestId, id);
        assert.equal(response.data.includes(id), false);
        if (type === 'csv') assert.match(response.data, /node\/limited/);
    }
    assert.equal(finish(run({ action: 'getDeviceDetails', type: 'json', requestId: 'x'.repeat(128) })).requestId, 'x'.repeat(128));
});

test('invalid IDs are ignored rather than injected or blocking exports', () => {
    for (const id of ['', 'x'.repeat(129), 7, null, {}, ['abc'], 'x\n', '<script>', 'a"b']) {
        const response = finish(run({ action: 'getDeviceDetails', type: 'json', requestId: id }));
        assert.equal(Object.hasOwn(response, 'requestId'), false);
        assert.equal(JSON.parse(response.data).length, 2);
    }
});

test('interleaved requests on one socket retain their IDs when responses arrive out of order', () => {
    const socket = { sent: [], send(message) { this.sent.push(JSON.parse(message)); } };
    const sent = socket.sent;
    const first = run({ action: 'getDeviceDetails', type: 'json', requestId: 'first' }, socket);
    const second = run({ action: 'getDeviceDetails', type: 'csv', requestId: 'second' }, socket);
    first.pending.shift()(); // First filtered-device query.
    second.pending.shift()(); // Second filtered-device query.
    first.pending.shift()(); // First last-connect query.
    second.pending.shift()(); // Second last-connect query.
    assert.deepEqual(sent, []);
    second.pending.shift()(); // Second details complete first.
    first.pending.shift()();
    assert.deepEqual(sent.map(({ requestId, type }) => [requestId, type]), [
        ['second', 'csv'], ['first', 'json']
    ]);
});

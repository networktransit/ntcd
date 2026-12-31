// MeshCentral "guacd replay" - streams recorded Guacamole server->client
// instructions back to a read-only browser client so a desktop session can be
// replayed visually.
//
// guacdrelay.js records each guacd->browser instruction as a type 2 / flags 1
// (binary) record in the .mcrec container, alongside the type 2 / flags 2
// keystroke audit events. This module reads those binary records and replays
// them over a WebSocket in timestamp order so the guacamole-common-js client
// can render the screen exactly as it appeared during the session.
//
// Player controls (NT Session Audit):
//   - ntmeta instruction is sent on connect: [durationSeconds, frameCount] so
//     the browser can build a seek timeline.
//   - "seek" URL parameter (seconds): all records before that point are
//     burst-delivered without pacing, then normal playback continues.
//   - In-stream control via the custom "ntctl" instruction carrying JSON:
//       {"op":"pause"} {"op":"resume"} {"op":"speed","v":2}
//     Sent by the page through tunnel.sendMessage('ntctl', json).

module.exports.CreateGuacdReplay = function (parent, db, ws, req, args, domain) {
    const fs = parent.parent.fs;
    const path = parent.parent.path;

    // Only authenticated users with the recordings right may replay.
    const authUserid = (req && req.session && typeof req.session.userid === 'string') ? req.session.userid : null;
    const user = authUserid == null ? null : parent.users[authUserid];
    if (user == null || (user.siteadmin & 512) === 0) {
        try { ws.close(); } catch (e) { }
        return;
    }

    const file = (req && req.query && typeof req.query.file === 'string') ? req.query.file : null;
    if (file == null || parent.common.IsFilenameValid(file) !== true || !file.endsWith('.mcrec')) {
        try { ws.close(); } catch (e) { }
        return;
    }

    const recordingsPath = (domain.sessionrecording && domain.sessionrecording.filepath) || parent.parent.recordpath;
    if (recordingsPath == null) { try { ws.close(); } catch (e) { } return; }
    const fullPath = path.join(recordingsPath, file);

    let speed = parseFloat(req.query.speed);
    if (!isFinite(speed) || speed <= 0) speed = 1;
    let seekMs = Math.floor((parseFloat(req.query.seek) || 0) * 1000);
    if (!(seekMs > 0)) seekMs = 0;

    let closed = false;
    let records = [];   // { t: ms from first record, data: instruction string }
    let duration = 0;   // ms

    // Playback state
    let playing = false;
    let speedNow = speed;
    let vbase = 0;      // virtual playback position (ms) at the last (re)base
    let wbase = 0;      // wall clock (ms) at the last (re)base
    let idx = 0;        // next record index to send
    let timer = null;
    let keepalive = null;
    let started = false;

    function close() {
        if (closed) return;
        closed = true;
        if (timer != null) { clearTimeout(timer); timer = null; }
        if (keepalive != null) { clearInterval(keepalive); keepalive = null; }
        try { ws.close(); } catch (e) { }
    }

    function elem(s) {
        s = (s == null) ? '' : String(s);
        return Buffer.byteLength(s, 'utf8') + '.' + s;
    }

    function instructionParts(op, parts) {
        return [elem(op)].concat(parts.map(elem)).join(',') + ';';
    }

    function currentVirtual() {
        return playing ? (vbase + (Date.now() - wbase) * speedNow) : vbase;
    }

    function rebase() {
        vbase = currentVirtual();
        wbase = Date.now();
    }

    function sendNop() {
        if (closed) return;
        try { ws.send('5.nop;'); } catch (e) { }
    }

    // The Guacamole.Client only advances out of WAITING (and only flushes the
    // display to the canvas) once it receives a "sync" instruction. Send one so
    // the replayed screen renders even when the recorded stream's own syncs are
    // sparse or absent at the start.
    function sendSync() {
        if (closed) return;
        try { ws.send('4.sync,1.0,1.0;'); } catch (e) { }
    }

    function scheduleNext() {
        if (timer != null) { clearTimeout(timer); timer = null; }
        if (closed || !playing) return;
        if (idx >= records.length) { finish(); return; }
        const r = records[idx];
        const waitMs = Math.max(0, (wbase + ((r.t - vbase) / speedNow)) - Date.now());
        timer = setTimeout(function () {
            if (closed || !playing) return;
            try { ws.send(r.data); } catch (e) { }
            idx++;
            if (idx >= records.length) { finish(); return; }
            scheduleNext();
        }, waitMs);
    }

    function finish() {
        // Give the browser a moment to render the final frame.
        if (timer != null) { clearTimeout(timer); timer = null; }
        setTimeout(function () { if (!closed) { close(); } }, 1500);
    }

    function handleControl(ctl) {
        if (ctl == null || typeof ctl !== 'object') return;
        if (ctl.op === 'pause') {
            rebase();
            playing = false;
            if (timer != null) { clearTimeout(timer); timer = null; }
            if (keepalive == null) { keepalive = setInterval(sendNop, 5000); }
            sendNop();
        } else if (ctl.op === 'resume') {
            vbase = currentVirtual();
            wbase = Date.now();
            playing = true;
            if (keepalive != null) { clearInterval(keepalive); keepalive = null; }
            scheduleNext();
        } else if ((ctl.op === 'speed') && isFinite(ctl.v) && (ctl.v > 0)) {
            rebase();
            speedNow = ctl.v;
            if (playing) scheduleNext();
        }
    }

    // The read-only client sends select/nop/sync/keepalive instructions; only
    // ntctl control instructions are acted on. Streaming is driven by the
    // recorded timestamps.
    ws.on('message', function (data) {
        try {
            const text = (typeof data === 'string') ? data : data.toString();
            if (text.indexOf('{') === 0) {
                try { handleControl(JSON.parse(text)); } catch (e) { }
                return;
            }
            // Parse the guacamole instruction: <len1>.<op>,<len2>.<arg>;
            const instMatch = /^(\d+)\.([^,]+),(\d+)\.(.+);\s*$/.exec(text);
            if (instMatch) {
                const op = instMatch[2];
                if (op === 'ntctl') {
                    try { handleControl(JSON.parse(instMatch[4])); } catch (e) { }
                }
            }
        } catch (ex) { }
    });
    ws.on('close', function () { closed = true; });
    ws.on('error', function () { closed = true; try { ws.close(); } catch (e) { } });

    fs.readFile(fullPath, function (err, buffer) {
        if (err != null || closed) { close(); return; }
        try {
            let pointer = 0;
            let firstTime = null;
            while (pointer + 16 <= buffer.length) {
                const type = buffer.readInt16BE(pointer);
                const flags = buffer.readInt16BE(pointer + 2);
                const size = buffer.readUInt32BE(pointer + 4);
                const time = buffer.readUIntBE(pointer + 10, 6);
                if (size < 0 || pointer + 16 + size > buffer.length) break;
                if (type === 2 && (flags & 1) !== 0 && (flags & 2) === 0) {
                    if (firstTime == null) firstTime = time;
                    records.push({ t: Math.max(0, time - firstTime), data: buffer.slice(pointer + 16, pointer + 16 + size).toString('utf8') });
                }
                pointer += 16 + size;
            }
        } catch (ex) { }
        if (started || closed) return;
        started = true;

        duration = records.length ? records[records.length - 1].t : 0;
        try { ws.send(instructionParts('ntmeta', [String(Math.round(duration / 100) / 10), String(records.length)])); } catch (e) { }
        sendSync();

        if (records.length === 0) {
            try { ws.send(elem('error') + ',' + elem('No visual frames recorded for this session.') + ',' + elem('514') + ';'); } catch (e) { }
            setTimeout(close, 500);
            return;
        }

        if (seekMs > 0) {
            // Burst-deliver everything before the seek point (unpaced) so the
            // client reconstructs the screen state, then play on from there.
            const burst = [];
            while ((idx < records.length) && (records[idx].t <= seekMs)) { burst.push(records[idx]); idx++; }
            vbase = seekMs;
            wbase = Date.now();
            let bi = 0;
            function burstChunk() {
                if (closed) return;
                const end = Math.min(bi + 40, burst.length);
                for (let k = bi; k < end; k++) { try { ws.send(burst[k].data); } catch (e) { } }
                bi = end;
                if (bi < burst.length) { setImmediate(burstChunk); return; }
                sendSync();
                playing = true;
                scheduleNext();
            }
            if (burst.length > 0) { burstChunk(); return; }
            playing = true;
            scheduleNext();
            return;
        }

        vbase = 0;
        wbase = Date.now();
        playing = true;
        scheduleNext();
    });
};

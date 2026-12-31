// ntocr.js - Wallix-style $ocr: window-title detection for the NTCD guacd relay.
//
// The Guacamole protocol carries the RDP screen as a stream of graphical
// instructions across MULTIPLE layers (the visible desktop is layer 0; image
// tiles are drawn on scratch layers then composited with `copy`). Guacd 1.6.0's
// stock RDP plugin does NOT expose Windows window titles as protocol events, so
// to mirror Wallix's "$ocr:<title>" restriction we reconstruct the desktop
// framebuffer (layer 0) by faithfully applying every graphical instruction, then
// OCR the top title-bar strip with tesseract.
//
// This is integrity-independent: it matches Wallix $ocr semantics (screen
// content, not process identity), so it catches mouse-only launches like
// right-click taskbar -> "Task Manager" that emit no keystroke.
//
// Instruction formats (authoritative, decoded from guacamole-common-js):
//   size  , <layer>, <w>, <h>
//   rect  , <layer>, <x>, <y>, <w>, <h>
//   cfill , <mask>, <layer>, <r>, <g>, <b>, <a>     (sets current color)
//   png   , <mask>, <layer>, <x>, <y>, <base64data> (also jpeg)
//   img   , <streamIndex>, <mask>, <layer>, <mimetype>, <x>, <y>
//   blob  , <streamIndex>, <base64data>             (accumulates until end)
//   end   , <streamIndex>
//   copy  , <srclayer>, <srcx>, <srcy>, <srcw>, <srch>, <mask>, <dstlayer>, <dstx>, <dsty>
//
// Channel masks (mask) are ignored: for an opaque RDP desktop, a plain pixel
// blit reproduces the composited image correctly (masks only affect the alpha
// channel, which the title bar does not use).

'use strict';

const { spawn } = require('child_process');
const { PNG } = require('pngjs');
const jpeg = require('jpeg-js');

const TARGET_LAYER = 0;      // the visible desktop we OCR
const CAPTION_HEIGHT = 44;   // title-bar strip height (px)
const OCR_INTERVAL = 2000;   // ms between title-strip scans
const OCR_SCALE = 2;         // upscale factor for tesseract accuracy
const MAX_BLOB = 8 * 1024 * 1024;  // cap on accumulated blob stream size
const MAX_LAYER = 64;        // arbitrary sanity cap on tracked layer indices

function decodeImage(mime, b64) {
    const buf = Buffer.from(b64, 'base64');
    if (mime === 'image/jpeg') {
        const raw = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true });
        return { width: raw.width, height: raw.height, data: Buffer.from(raw.data) };
    }
    const png = PNG.sync.read(buf);
    return { width: png.width, height: png.height, data: png.data };
}

function CreateNtOcr(log) {
    const o = {};
    o.layers = {};           // layerIndex(int) -> { width, height, data(Buffer RGBA) }
    o.blobs = {};            // streamIndex -> { b64: accumulated base64 string, layer, mime, x, y }
    o.cursor = null;         // { layer, hx, hy, srcX, srcY, srcW, srcH } last cursor position/shape
    o.color = { r: 0, g: 0, b: 0 };
    o.patterns = [];
    o.timer = null;
    o.enabled = false;
    o.ocrBusy = false;
    o.lastOcr = 0;
    o.lastMatched = '';
    o.lastMatchTime = 0;
    o.onBlock = null;

    function logline(msg) { if (log) { try { log('[NTOCR] ' + msg); } catch (e) {} } }

    function layerOf(s) {
        const n = parseInt(s, 10);
        if (isNaN(n) || n < -MAX_LAYER || n > MAX_LAYER) return null;
        return n;
    }

    function ensureLayer(idx, w, h) {
        if (idx == null) return null;
        w = parseInt(w, 10); h = parseInt(h, 10);
        if (isNaN(w) || isNaN(h) || w <= 0 || h <= 0 || w > 8192 || h > 8192) return null;
        let L = o.layers[idx];
        if (L == null) {
            L = { width: w, height: h, data: Buffer.alloc(w * h * 4, 0) };
            o.layers[idx] = L;
        } else if (L.width !== w || L.height !== h) {
            L = { width: w, height: h, data: Buffer.alloc(w * h * 4, 0) };
            o.layers[idx] = L;
        }
        return L;
    }

    function blitTo(idx, img, x, y) {
        const L = o.layers[idx];
        if (L == null || img == null || img.data == null) return;
        x = parseInt(x, 10); y = parseInt(y, 10);
        const dw = img.width, dh = img.height;
        const fbW = L.width, fbH = L.height;
        const sx = Math.max(0, -x), sy = Math.max(0, -y);
        const ex = Math.min(dw, fbW - x), ey = Math.min(dh, fbH - y);
        if (ex <= sx || ey <= sy) return;
        for (let row = sy; row < ey; row++) {
            const srcOff = (row * dw + sx) * 4;
            const dstOff = ((y + row) * fbW + (x + sx)) * 4;
            img.data.copy(L.data, dstOff, srcOff, srcOff + (ex - sx) * 4);
        }
    }

    function fillLayer(idx, x, y, w, h) {
        const L = o.layers[idx];
        if (L == null) return;
        x = parseInt(x, 10); y = parseInt(y, 10); w = parseInt(w, 10); h = parseInt(h, 10);
        const sx = Math.max(0, x), sy = Math.max(0, y);
        const ex = Math.min(x + w, L.width), ey = Math.min(y + h, L.height);
        if (sx >= L.width || sy >= L.height || ex <= 0 || ey <= 0) return;
        const { r, g, b } = o.color;
        for (let row = sy; row < ey; row++) {
            for (let col = sx; col < ex; col++) {
                const off = (row * L.width + col) * 4;
                L.data[off] = r; L.data[off + 1] = g; L.data[off + 2] = b; L.data[off + 3] = 255;
            }
        }
    }

    function copyRegion(srcIdx, sx, sy, sw, sh, dstIdx, dx, dy) {
        const S = o.layers[srcIdx], D = o.layers[dstIdx];
        if (S == null || D == null) return;
        sx = parseInt(sx, 10); sy = parseInt(sy, 10);
        sw = parseInt(sw, 10); sh = parseInt(sh, 10);
        dx = parseInt(dx, 10); dy = parseInt(dy, 10);
        // clamp source to source bounds and copy 1:1
        const srcRight = Math.min(sx + sw, S.width);
        const srcBottom = Math.min(sy + sh, S.height);
        const width = Math.min(srcRight - sx, D.width - dx);
        const height = Math.min(srcBottom - sy, D.height - dy);
        if (width <= 0 || height <= 0) return;
        for (let row = 0; row < height; row++) {
            const sOff = ((sy + row) * S.width + sx) * 4;
            const dOff = ((dy + row) * D.width + dx) * 4;
            S.data.copy(D.data, dOff, sOff, sOff + width * 4);
        }
    }

    o.feed = function (parts) {
        if (parts.length < 2) return;
        const op = parts[0];
        switch (op) {
            case 'size': {
                // size, layer, w, h
                if (parts.length >= 4) ensureLayer(layerOf(parts[1]), parts[2], parts[3]);
                break;
            }
            case 'cursor': {
                // cursor, hotspotX, hotspotY, cursorLayer, srcX, srcY, srcW, srcH
                if (parts.length >= 7) {
                    o.cursor = {
                        layer: layerOf(parts[3]),
                        hx: parseInt(parts[1], 10),
                        hy: parseInt(parts[2], 10),
                        srcX: parseInt(parts[4], 10),
                        srcY: parseInt(parts[5], 10),
                        srcW: parseInt(parts[6], 10),
                        srcH: parseInt(parts[7], 10)
                    };
                    if (isNaN(o.cursor.hx)) o.cursor.hx = 0;
                    if (isNaN(o.cursor.hy)) o.cursor.hy = 0;
                    if (isNaN(o.cursor.srcX)) o.cursor.srcX = 0;
                    if (isNaN(o.cursor.srcY)) o.cursor.srcY = 0;
                    if (isNaN(o.cursor.srcW)) o.cursor.srcW = 0;
                    if (isNaN(o.cursor.srcH)) o.cursor.srcH = 0;
                }
                break;
            }
            case 'rect': {
                // rect, layer, x, y, w, h
                if (parts.length >= 6) fillLayer(layerOf(parts[1]), parts[2], parts[3], parts[4], parts[5]);
                break;
            }
            case 'cfill': {
                // cfill, mask, layer, r, g, b, a
                if (parts.length >= 7) {
                    const idx = layerOf(parts[2]);
                    if (idx != null) {
                        o.color = { r: parseInt(parts[3], 10) & 255, g: parseInt(parts[4], 10) & 255, b: parseInt(parts[5], 10) & 255 };
                    }
                }
                break;
            }
            case 'png':
            case 'jpeg': {
                // op, mask, layer, x, y, data
                if (parts.length >= 6) {
                    const idx = layerOf(parts[2]);
                    if (idx != null) {
                        let img = null;
                        try { img = decodeImage(op === 'png' ? 'image/png' : 'image/jpeg', parts[5]); } catch (e) {}
                        if (img != null) {
                            // Only create the layer if it does not exist yet. The
                            // authoritative dimension comes from the "size"
                            // instruction; expanding from tile coordinates here
                            // corrupts the framebuffer (e.g. layer 0 ballooning
                            // from 1280x800 to 1647x1376), which is why the live
                            // watcher rendered a partial, mis-sized desktop.
                            if (o.layers[idx] == null) {
                                ensureLayer(idx, parseInt(parts[3], 10) + img.width, parseInt(parts[4], 10) + img.height);
                            }
                            blitTo(idx, img, parts[3], parts[4]);
                        }
                    }
                }
                break;
            }
            case 'img': {
                // img, streamIndex, mask, layer, mimetype, x, y
                // Only record stream metadata here. The actual JPEG/PNG bytes
                // arrive AFTER this instruction via interleaved "blob" chunks
                // and are finalized by "end". Decoding at img time yields null
                // because o.blobs[streamIndex] is not yet populated.
                if (parts.length >= 7) {
                    const idx = layerOf(parts[3]);
                    if (idx != null) {
                        o.blobs[parts[1]] = {
                            b64: '',
                            layer: idx,
                            mime: parts[4] || 'image/png',
                            x: parts[5],
                            y: parts[6]
                        };
                    }
                }
                break;
            }
            case 'blob': {
                // blob, streamIndex, data
                if (parts.length >= 3) {
                    const s = parts[1];
                    let st = o.blobs[s];
                    if (st == null) st = o.blobs[s] = { b64: '', layer: null, mime: 'image/png', x: 0, y: 0 };
                    if (st.b64.length < MAX_BLOB) st.b64 += parts[2];
                }
                break;
            }
            case 'end': {
                // end, streamIndex (stream complete -> decode + blit)
                if (parts.length >= 2) {
                    const st = o.blobs[parts[1]];
                    if (st != null && st.layer != null && st.b64 != null && st.b64.length > 0) {
                        let img = null;
                        try { img = decodeImage(st.mime, st.b64); } catch (e) {}
                        if (img != null) {
                            if (o.layers[st.layer] == null) {
                                ensureLayer(st.layer, parseInt(st.x, 10) + img.width, parseInt(st.y, 10) + img.height);
                            }
                            blitTo(st.layer, img, st.x, st.y);
                        }
                        delete o.blobs[parts[1]];
                    }
                }
                break;
            }
            case 'copy': {
                // copy, srclayer, srcx, srcy, srcw, srch, mask, dstlayer, dstx, dsty
                if (parts.length >= 10) {
                    const srcIdx = layerOf(parts[1]);
                    const dstIdx = layerOf(parts[7]);
                    if (srcIdx != null && dstIdx != null) {
                        copyRegion(srcIdx, parts[2], parts[3], parts[4], parts[5], dstIdx, parts[8], parts[9]);
                    }
                }
                break;
            }
        }
    };

    function scaleRegion(L, x, y, w, h, scale) {
        const dst = Buffer.alloc(w * scale * h * scale * 4);
        const fbW = L.width;
        const dw = w * scale;
        for (let row = 0; row < h; row++) {
            for (let col = 0; col < w; col++) {
                const soff = ((y + row) * fbW + (x + col)) * 4;
                const r = L.data[soff], g = L.data[soff + 1], b = L.data[soff + 2], a = L.data[soff + 3];
                for (let sy2 = 0; sy2 < scale; sy2++) {
                    for (let sx2 = 0; sx2 < scale; sx2++) {
                        const doff = ((row * scale + sy2) * dw + (col * scale + sx2)) * 4;
                        dst[doff] = r; dst[doff + 1] = g; dst[doff + 2] = b; dst[doff + 3] = a;
                    }
                }
            }
        }
        return dst;
    }

    function runTesseract(rgba, w, h, cb) {
        let png = null;
        try { png = PNG.sync.write({ width: w, height: h, data: rgba }); } catch (e) { return cb(''); }
        const child = spawn('tesseract', ['stdin', 'stdout', '--psm', '7', '-l', 'eng'], { stdio: ['pipe', 'pipe', 'ignore'] });
        let out = '';
        let done = false;
        const finish = function (text) { if (done) return; done = true; cb(text); };
        child.stdout.on('data', function (d) { out += d.toString('utf8'); });
        child.stdout.on('end', function () { finish(out); });
        child.on('error', function () { finish(''); });
        child.on('close', function () { finish(out); });
        child.stdin.on('error', function () { finish(''); });
        child.stdin.write(png);
        child.stdin.end();
    }

    function patternsFor(blacklist) {
        const out = [];
        if (!Array.isArray(blacklist)) return out;
        for (const raw of blacklist) {
            const n = String(raw || '').toLowerCase().replace(/\.exe$/i, '').trim();
            if (n.length === 0) continue;
            if (n === 'taskmgr' || n === 'task manager') {
                out.push(/task\s*manager|taskmgr/i);
            } else if (n === 'cmd' || n === 'command' || n === 'prompt') {
                out.push(/command\s*prompt|cmd\.exe|administrator:\s*.*cmd/i);
            } else {
                out.push(new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
            }
        }
        return out;
    }

    o.start = function (blacklist) {
        const pats = patternsFor(blacklist);
        o.patterns = pats;
        if (pats.length === 0) { o.stop(); return false; }
        o.enabled = true;
        if (o.timer == null) o.timer = setInterval(function () { o.tick(); }, OCR_INTERVAL);
        return true;
    };

    o.stop = function () {
        o.enabled = false;
        o.patterns = [];
        if (o.timer != null) { clearInterval(o.timer); o.timer = null; }
    };

    o.tick = function () {
        if (!o.enabled || o.ocrBusy || o.onBlock == null) return;
        const L = o.layers[TARGET_LAYER];
        if (L == null || L.width === 0 || L.height === 0) return;
        const now = Date.now();
        if ((now - o.lastOcr) < OCR_INTERVAL) return;
        o.lastOcr = now;
        o.ocrBusy = true;
        // Scan the FULL frame: blocked windows are not necessarily docked at
        // the top of the screen (Task Manager opens wherever it likes).
        const capH = L.height;
        let strip = null;
        try { strip = scaleRegion(L, 0, 0, L.width, capH, 1); } catch (e) { o.ocrBusy = false; return; }
        runTesseract(strip, L.width, capH, function (text) {
            o.ocrBusy = false;
            if (!o.enabled || text == null) return;
            const norm = (text || '').replace(/\s+/g, ' ').trim();
            if (norm.length === 0) return;
            for (const re of o.patterns) {
                if (re.test(norm)) {
                    if (norm === o.lastMatched && (now - o.lastMatchTime) < 5000) return;
                    o.lastMatched = norm;
                    o.lastMatchTime = now;
                    logline('window title blocked by $ocr: "' + norm + '"');
                    if (typeof o.onBlock === 'function') o.onBlock(norm);
                    return;
                }
            }
        });
    };

    // Encode the current layer-0 framebuffer as a Guacamole "size" + full-frame
    // "png" instruction pair and write it to the watcher socket, giving a
    // freshly-attached silent watcher an immediate, coherent desktop state before
    // live delta instructions begin flowing. Returns true if a frame was written.
    o.flushTo = function (ws) {
        try {
            if (ws == null || ws.readyState !== 1) return false;
            const L = o.layers[TARGET_LAYER];
            if (L == null || L.width <= 0 || L.height <= 0) return false;
            let pngbuf = null;
            try { pngbuf = PNG.sync.write({ width: L.width, height: L.height, data: L.data }); } catch (e) { return false; }
            const elem = function (s) { s = String(s); return Buffer.byteLength(s, 'utf8') + '.' + s; };
            const sizeInst = [elem('size'), elem('0'), elem(String(L.width)), elem(String(L.height))].join(',') + ';';
            const pngInst = [elem('png'), elem('0'), elem('0'), elem('0'), elem('0'), elem(pngbuf.toString('base64'))].join(',') + ';';
            ws.send(sizeInst);
            ws.send(pngInst);
            return true;
        } catch (e) { return false; }
    };

    // Re-seed a freshly-attached watcher with the current remote cursor shape +
    // copy position so the cursor is visible (not an empty 0x0 canvas). Sends, in
    // order: size<layer> (declare cursor buffer), png (bitmap into that layer),
    // then cursor (hotspot + copy region). The pointer POSITION itself is carried
    // separately by the relay via a "mouse" instruction.
    o.flushCursorTo = function (ws) {
        try {
            if (ws == null || ws.readyState !== 1) return false;
            const c = o.cursor;
            if (c == null || c.layer == null) return false;
            const L = o.layers[c.layer];
            if (L == null || L.width <= 0 || L.height <= 0) return false;
            let pngbuf = null;
            try { pngbuf = PNG.sync.write({ width: L.width, height: L.height, data: L.data }); } catch (e) { return false; }
            const elem = function (s) { s = String(s); return Buffer.byteLength(s, 'utf8') + '.' + s; };
            const layerStr = String(c.layer);
            const sizeInst = [elem('size'), elem(layerStr), elem(String(L.width)), elem(String(L.height))].join(',') + ';';
            // mask 15 = 0xF = all RGBA channels, so the cursor's alpha (shape
            // transparency) is preserved when the watcher draws it.
            const pngInst = [elem('png'), elem('15'), elem(layerStr), elem('0'), elem('0'), elem(pngbuf.toString('base64'))].join(',') + ';';
            const cursorInst = [elem('cursor'),
                elem(String(c.hx)), elem(String(c.hy)), elem(layerStr),
                elem(String(0)), elem(String(0)), elem(String(L.width)), elem(String(L.height))
            ].join(',') + ';';
            ws.send(sizeInst);
            ws.send(pngInst);
            ws.send(cursorInst);
            return true;
        } catch (e) { return false; }
    };

    // Current virtual-screen dimensions (for live watcher metadata), or null.
    o.currentSize = function () {
        const L = o.layers[TARGET_LAYER];
        return (L != null && L.width > 0 && L.height > 0) ? { width: L.width, height: L.height } : null;
    };

    o.destroy = function () {
        o.stop();
        o.onBlock = null;
        o.layers = {};
        o.blobs = {};
    };

    return o;
}

module.exports = { CreateNtOcr: CreateNtOcr };

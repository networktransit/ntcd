// Authenticated reverse proxy for NTCD "Web Applications".
//
// The operator's browser talks to /ntweb/<appid>/... on the NTCD server; this
// module forwards the request to the configured upstream (for example
// https://10.20.30.1:8443) and rewrites root-relative URLs, redirects and
// cookies so the application can only be reached through NTCD.
'use strict';

const http = require('http');
const https = require('https');
const zlib = require('zlib');

// MeshCentral sets a strict CSP on every response. Proxied applications are
// full third-party UIs (ExtJS and friends) that need eval and their own data
// URLs, so give them a self-contained policy of their own.
const PROXY_CSP = "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; " +
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'; " +
    "style-src 'self' 'unsafe-inline'; " +
    "img-src 'self' data: blob:; font-src 'self' data:; " +
    "connect-src 'self' ws: wss:; frame-src 'self' data: blob:; " +
    "media-src 'self' data: blob:; form-action 'self'; worker-src 'self' blob:";

// Upstream cookies per operator + application: the browser only ever sees
// NTCD's own session cookie.
const cookieJars = {};

function jarFor(userid, appid) {
    const key = String(userid) + '|' + String(appid);
    if (cookieJars[key] == null) cookieJars[key] = {};
    return cookieJars[key];
}

function storeCookies(userid, appid, setCookie) {
    if (!Array.isArray(setCookie)) setCookie = (setCookie == null) ? [] : [setCookie];
    const jar = jarFor(userid, appid);
    for (const line of setCookie) {
        const first = String(line).split(';')[0];
        const eq = first.indexOf('=');
        if (eq <= 0) continue;
        const name = first.substring(0, eq).trim();
        const value = first.substring(eq + 1).trim();
        const expired = /max-age\s*=\s*0/i.test(line) || /expires\s*=\s*thu,\s*01\s*jan\s*1970/i.test(line);
        if (expired || (value === '')) delete jar[name]; else jar[name] = value;
    }
}

function cookieHeader(userid, appid) {
    const jar = jarFor(userid, appid);
    return Object.keys(jar).map(function (n) { return n + '=' + jar[n]; }).join('; ');
}

// Root-relative URLs and absolute upstream URLs must keep pointing at the
// proxy prefix once the page is served from the NTCD server.
function rewriteText(text, prefix, upstreamBase) {
    if (typeof text !== 'string') return text;
    // upstreamBase is origin + application path, always ending in "/".
    if (upstreamBase) text = text.split(upstreamBase).join(prefix);
    text = text.replace(/((?:href|src|action|formaction|poster)\s*=\s*["'])\/(?!\/)/gi, '$1' + prefix);
    text = text.replace(/(url\(\s*["']?)\/(?!\/)/gi, '$1' + prefix);
    text = text.replace(/(@import\s+["'])\/(?!\/)/gi, '$1' + prefix);
    return text;
}

function acceptsGzip(req) {
    return /(^|,)\s*gzip\s*(;|,|$)/i.test(String((req.headers && req.headers['accept-encoding']) || ''));
}

function isCompressible(contentType) {
    return /text\/|javascript|json|xml|svg|x-www-form-urlencoded/i.test(String(contentType || ''));
}

function copyRequestHeaders(req, base, basicAuth) {
    const headers = {};
    ['accept', 'accept-language', 'content-type', 'content-length', 'user-agent', 'range', 'if-none-match', 'if-modified-since', 'x-requested-with'].forEach(function (h) {
        if (req.headers[h] != null) headers[h] = req.headers[h];
    });
    // Never let the browser's NTCD cookie or origin leak upstream.
    headers.host = base.host;
    headers['accept-encoding'] = 'identity';
    if (base.origin) headers.origin = base.origin;
    if (req.headers.referer) {
        try { headers.referer = base.origin + new URL(req.headers.referer, 'http://x').pathname; } catch (e) { }
    }
    // Vault-bound Basic auth (injected server-side; the browser never sees it)
    // takes precedence over credentials embedded in the application URL.
    if ((basicAuth != null) && (basicAuth.username != null)) {
        headers.authorization = 'Basic ' + Buffer.from(String(basicAuth.username) + ':' + String(basicAuth.password || '')).toString('base64');
    } else if (base.username) {
        headers.authorization = 'Basic ' + Buffer.from(decodeURIComponent(base.username) + ':' + decodeURIComponent(base.password || '')).toString('base64');
    }
    return headers;
}

function proxyRequest(req, res, app, prefix, userid, hooks) {
    let base;
    try { base = new URL(app.url); } catch (e) { res.writeHead(502, { 'content-type': 'text/plain' }); res.end('Invalid web application URL.'); return; }
    if ((base.protocol !== 'http:') && (base.protocol !== 'https:')) { res.writeHead(502, { 'content-type': 'text/plain' }); res.end('Unsupported web application URL.'); return; }

    const at = req.url.indexOf(prefix);
    const rest = (at >= 0) ? req.url.substring(at + prefix.length) : '';
    const basePath = base.pathname.endsWith('/') ? base.pathname : (base.pathname + '/');
    const targetPath = basePath + rest;
    const targetUrl = base.origin + targetPath;

    // Count what actually crosses the proxy so the session audit can record it.
    const reqBytes = parseInt(req.headers['content-length'], 10) || 0;
    let outBytes = 0;
    const origWrite = res.write.bind(res), origEnd = res.end.bind(res);
    res.write = function (chunk, enc, cb) { if (chunk) { outBytes += Buffer.byteLength(chunk); } return origWrite(chunk, enc, cb); };
    res.end = function (chunk, enc, cb) { if (chunk) { outBytes += Buffer.byteLength(chunk); } return origEnd(chunk, enc, cb); };
    res.on('finish', function () {
        if (hooks && (typeof hooks.onActivity === 'function')) {
            try { hooks.onActivity({ method: req.method, path: rest, status: res.statusCode, bytesOut: outBytes, bytesIn: reqBytes }); } catch (e) { }
        }
    });

    const headers = copyRequestHeaders(req, base, (hooks != null) ? hooks.basicAuth : null);
    const cookies = cookieHeader(userid, app.id);
    if (cookies) headers.cookie = cookies;

    const transport = (base.protocol === 'https:') ? https : http;
    let upstream;
    try {
        upstream = transport.request({
            protocol: base.protocol,
            hostname: base.hostname,
            port: base.port || ((base.protocol === 'https:') ? 443 : 80),
            path: targetPath,
            method: req.method,
            headers: headers,
            rejectUnauthorized: false,
            timeout: 60000,
            // Some appliances (e.g. Stormshield) send both Content-Length and
            // Transfer-Encoding on configuration exports. Node's strict HTTP
            // parser rejects those responses before the proxy can strip the
            // conflicting headers; use its lenient parser for trusted upstreams.
            insecureHTTPParser: true
        }, function (upres) {
            storeCookies(userid, app.id, upres.headers['set-cookie']);

            const outHeaders = {};
            outHeaders['content-security-policy'] = PROXY_CSP;
            for (const k in upres.headers) {
                if (['set-cookie', 'location', 'content-security-policy', 'content-security-policy-report-only', 'x-frame-options', 'transfer-encoding', 'connection', 'content-length', 'keep-alive'].indexOf(k) >= 0) continue;
                outHeaders[k] = upres.headers[k];
            }

            if (upres.headers.location) {
                let loc = String(upres.headers.location);
                try {
                    const abs = new URL(loc, targetUrl);
                    if (abs.origin === base.origin) loc = prefix + abs.pathname.substring(basePath.length - 1).replace(/^\//, '') + abs.search + abs.hash;
                } catch (e) { }
                outHeaders.location = loc;
            }

            const contentType = String(upres.headers['content-type'] || '');
            const rewrite = /text\/html|application\/xhtml|text\/css/i.test(contentType);
            // HTML must never be cached by the browser: it carries the session
            // beacon and is rewritten per request.
            if (/text\/html|application\/xhtml/i.test(contentType)) {
                outHeaders['cache-control'] = 'no-store, no-cache, must-revalidate';
                outHeaders['pragma'] = 'no-cache';
                outHeaders['expires'] = '0';
            }
            // The upstream is on the NTCD LAN (raw is cheap); the operator may
            // not be, so compress text-like responses on the way to the browser.
            const compress = acceptsGzip(req) && isCompressible(contentType) && (req.method !== 'HEAD');
            if (compress) outHeaders['content-encoding'] = 'gzip';
            res.writeHead(upres.statusCode, outHeaders);

            if (rewrite && (req.method !== 'HEAD')) {
                const chunks = [];
                let total = 0;
                upres.on('data', function (c) { total += c.length; if (total > (16 * 1024 * 1024)) { upres.destroy(); } else { chunks.push(c); } });
                upres.on('end', function () {
                    let text = rewriteText(Buffer.concat(chunks).toString('utf8'), prefix, base.origin + basePath);
                    if (/text\/html|application\/xhtml/i.test(contentType) && hooks && (typeof hooks.injectHtml === 'function')) {
                        try { text = hooks.injectHtml(text); } catch (e) { }
                    }
                    const buf = Buffer.from(text, 'utf8');
                    res.end(compress ? zlib.gzipSync(buf) : buf);
                });
            } else if (compress) {
                upres.pipe(zlib.createGzip()).pipe(res);
            } else {
                upres.pipe(res);
            }
        });
    } catch (e) {
        res.writeHead(502, { 'content-type': 'text/plain' });
        res.end('Web application error: ' + e.message);
        return;
    }

    upstream.on('timeout', function () { try { upstream.destroy(new Error('timeout')); } catch (e) { } });
    upstream.on('error', function (e) {
        try {
            if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' });
            res.end('Web application unreachable: ' + e.message);
        } catch (ex) { }
    });
    if ((req.method === 'GET') || (req.method === 'HEAD')) upstream.end(); else req.pipe(upstream);
}

module.exports = {
    proxyRequest: proxyRequest,
    rewriteText: rewriteText,
    storeCookies: storeCookies,
    cookieHeader: cookieHeader,
    jarFor: jarFor
};

// NT WinRM client - full WSMan-over-NTLM for NT Control Center.
//
// WinRM on plain HTTP (5985) requires message encryption: the NTLM
// authenticate message must negotiate KEY_EXCH + SIGN + SEAL, carry the
// RC4-encrypted session key, and every SOAP message afterwards is sealed and
// signed (MS-NLMP GSS_WrapEx) in a multipart/encrypted body.
//
// Used to give the relays a command channel to agentless Windows targets:
// the restrict-apps watchdog is installed and cleaned up through it
// (session-0 context: process kills work, screen popups are raised with
// msg.exe so they appear in the user's RDP session).
'use strict';

const http = require('http');
const crypto = require('crypto');
const zlib = require('zlib');

// ---- MD4 (RFC 1320), pure JS (OpenSSL 3 blocks crypto md4) ----
function md4(input) {
    function rotl(x, c) { return ((x << c) | (x >>> (32 - c))) >>> 0; }
    function F(x, y, z) { return (x & y) | (~x & z); }
    function G(x, y, z) { return (x & y) | (x & z) | (y & z); }
    function H(x, y, z) { return x ^ y ^ z; }

    let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476;
    const msg = Buffer.from(input);
    const bitLen = msg.length * 8;
    const padded = Buffer.alloc((((msg.length + 8) >>> 6) + 1) << 6);
    msg.copy(padded);
    padded[msg.length] = 0x80;
    padded.writeUInt32LE(bitLen >>> 0, padded.length - 8);
    padded.writeUInt32LE(Math.floor(bitLen / 0x100000000), padded.length - 4);

    const cycle = ['A', 'D', 'C', 'B'];
    const argsFor = { A: ['B', 'C', 'D'], D: ['A', 'B', 'C'], C: ['D', 'A', 'B'], B: ['C', 'D', 'A'] };
    const K2 = [0, 4, 8, 12, 1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15];
    const K3 = [0, 8, 4, 12, 2, 10, 6, 14, 1, 9, 5, 13, 3, 11, 7, 15];
    const S1 = [3, 7, 11, 19], S2 = [3, 5, 9, 13], S3 = [3, 9, 11, 15];

    for (let off = 0; off < padded.length; off += 64) {
        const reg = { A: h0, B: h1, C: h2, D: h3 };
        const X = new Array(16);
        for (let i = 0; i < 16; i++) { X[i] = padded.readUInt32LE(off + i * 4); }
        function step(rname, k, s, fn, add) {
            const xyz = argsFor[rname];
            const v = (reg[rname] + fn(reg[xyz[0]], reg[xyz[1]], reg[xyz[2]]) + (X[k] >>> 0) + add) >>> 0;
            reg[rname] = rotl(v, s);
        }
        for (let i = 0; i < 16; i++) step(cycle[i % 4], i, S1[i % 4], F, 0);
        for (let i = 0; i < 16; i++) step(cycle[i % 4], K2[i], S2[i % 4], G, 0x5A827999);
        for (let i = 0; i < 16; i++) step(cycle[i % 4], K3[i], S3[i % 4], H, 0x6ED9EBA1);
        h0 = (h0 + reg.A) >>> 0; h1 = (h1 + reg.B) >>> 0; h2 = (h2 + reg.C) >>> 0; h3 = (h3 + reg.D) >>> 0;
    }
    const out = Buffer.alloc(16);
    out.writeUInt32LE(h0, 0); out.writeUInt32LE(h1, 4); out.writeUInt32LE(h2, 8); out.writeUInt32LE(h3, 12);
    return out;
}

function hmacMd5(key, data) { return crypto.createHmac('md5', key).update(data).digest(); }

// ---- RC4 (pure JS, persistent stream state) ----
function Rc4(key) {
    this.S = new Array(256);
    for (let i = 0; i < 256; i++) this.S[i] = i;
    let j = 0;
    for (let i = 0; i < 256; i++) {
        j = (j + this.S[i] + key[i % key.length]) & 255;
        const t = this.S[i]; this.S[i] = this.S[j]; this.S[j] = t;
    }
    this.i = 0; this.j = 0;
}
Rc4.prototype.update = function (data) {
    const out = Buffer.alloc(data.length);
    const S = this.S;
    let i = this.i, j = this.j;
    for (let n = 0; n < data.length; n++) {
        i = (i + 1) & 255;
        j = (j + S[i]) & 255;
        const t = S[i]; S[i] = S[j]; S[j] = t;
        out[n] = data[n] ^ S[(S[i] + S[j]) & 255];
    }
    this.i = i; this.j = j;
    return out;
};

// ---- NTLM constants ----
// Mirror the reference client (ntlm-auth) negotiation flags: UNICODE | VERSION
// | TARGET_INFO | 128 | 56 | KEY_EXCH | ALWAYS_SIGN | SIGN | SEAL |
// EXT_SESSION_SECURITY | OEM_DOMAIN_SUPPLIED.
const TYPE1_FLAGS = 0xE2889031;
const FLAG_UNICODE = 0x00000001, FLAG_SIGN = 0x00000010, FLAG_SEAL = 0x00000020;
const FLAG_EXT_SESSION = 0x00080000, FLAG_TARGET_INFO = 0x00800000;
const FLAG_VERSION = 0x02000000, FLAG_KEY_EXCH = 0x40000000;

const MAGIC_CLIENT_SIGNING = Buffer.from('session key to client-to-server signing key magic constant\0', 'binary');
const MAGIC_SERVER_SIGNING = Buffer.from('session key to server-to-client signing key magic constant\0', 'binary');
const MAGIC_CLIENT_SEALING = Buffer.from('session key to client-to-server sealing key magic constant\0', 'binary');
const MAGIC_SERVER_SEALING = Buffer.from('session key to server-to-client sealing key magic constant\0', 'binary');

function buildType1() {
    const b = Buffer.alloc(40);
    b.write('NTLMSSP\0', 0, 'binary');
    b.writeUInt32LE(1, 8);
    b.writeUInt32LE(TYPE1_FLAGS, 12);
    // Empty domain/workstation buffers point at the end of the header (40),
    // matching the reference client.
    b.writeUInt16LE(0, 16); b.writeUInt16LE(0, 18); b.writeUInt32LE(40, 20);
    b.writeUInt16LE(0, 24); b.writeUInt16LE(0, 26); b.writeUInt32LE(40, 28);
    // Version block: Windows 6.1 build 7601 (matches the reference client).
    b[32] = 6; b[33] = 1; b.writeUInt16LE(7601, 34);
    b[36] = 0; b[37] = 0; b[38] = 0; b[39] = 15;
    return b;
}

function parseType2(b64) {
    const b = Buffer.from(b64, 'base64');
    if (b.length < 48 || b.slice(0, 8).toString('binary') !== 'NTLMSSP\0') return null;
    if (b.readUInt32LE(8) !== 2) return null;
    const challenge = b.slice(24, 32);
    const flags = b.readUInt32LE(20);
    let targetInfo = null;
    if ((flags & FLAG_TARGET_INFO) && (b.length >= 48)) {
        const tiLen = b.readUInt16LE(40), tiOffset = b.readUInt32LE(44);
        if ((tiLen > 0) && (tiOffset + tiLen <= b.length)) targetInfo = b.slice(tiOffset, tiOffset + tiLen);
    }
    return { challenge: challenge, flags: flags, targetInfo: targetInfo };
}

function buildType3(user, password, domain, type2, type1Buf, type2Buf) {
    const challenge = type2.challenge;
    const ntlmHash = md4(Buffer.from(password, 'utf16le'));
    // Reference behaviour (ntlm-auth): empty domain for local accounts, zero
    // LM response, empty workstation. Empirically required by this server.
    const domName = String(domain || '');
    const identity = Buffer.from(String(user).toUpperCase() + domName, 'utf16le');
    const ntlmv2Hash = hmacMd5(ntlmHash, identity);

    // When the challenge carries MsvAvTimestamp (AV7) the client MUST reuse it
    // as the blob timestamp. Windows 11's WinRM parser reads the payload right
    // after the version block (no MIC field), so we do NOT add MSV_AV_FLAGS /
    // MIC here — the message stays MIC-free.
    let timestamp = null;
    let targetInfo2 = null;
    if (type2.targetInfo != null) {
        const av = (type2.flags & FLAG_TARGET_INFO) ? parseAvPairs(type2.targetInfo) : {};
        if (av[7] != null) { timestamp = Buffer.from(av[7]); }
        targetInfo2 = Buffer.from(type2.targetInfo); // keep challenge AV pairs untouched
    }
    const clientNonce = crypto.randomBytes(8);
    const blobParts = [Buffer.from([0x01, 0x01, 0, 0, 0, 0, 0, 0])];
    if (timestamp == null) {
        const ftBig = BigInt(Math.round((Date.now() / 1000 + 11644473600) * 1e7));
        timestamp = Buffer.alloc(8);
        timestamp.writeUInt32LE(Number(ftBig & 0xFFFFFFFFn) >>> 0, 0);
        timestamp.writeUInt32LE(Number((ftBig >> 32n) & 0xFFFFFFFFn) >>> 0, 4);
    }
    blobParts.push(timestamp, clientNonce, Buffer.alloc(4));
    if (targetInfo2 != null) blobParts.push(targetInfo2);
    blobParts.push(Buffer.alloc(4));
    const blob = Buffer.concat(blobParts);

    const ntProof = hmacMd5(ntlmv2Hash, Buffer.concat([challenge, blob]));
    const ntlmResp = Buffer.concat([ntProof, blob]);
    // Reference behaviour (ntlm-auth, compatibility >= 3): the LM challenge
    // response is all zeros when NTLMv2 is used.
    const lmResp = Buffer.alloc(24);

    const domainB = Buffer.from(domName, 'utf16le');
    const userB = Buffer.from(String(user), 'utf16le');
    const workB = Buffer.alloc(0); // empty workstation (matches the reference)

    // Key exchange: exportedSessionKey = random; sent RC4-encrypted with the
    // key exchange key (= session base key for NTLMv2).
    const sessionBaseKey = hmacMd5(ntlmv2Hash, ntProof);
    const exportedKey = crypto.randomBytes(16);
    const encryptedSessionKey = new Rc4(sessionBaseKey).update(exportedKey);

    const hasVersion = (type2.flags & FLAG_VERSION) !== 0;
    const payload = Buffer.concat([domainB, userB, workB, lmResp, ntlmResp, encryptedSessionKey]);
    const b = Buffer.alloc(64 + (hasVersion ? 8 : 0) + payload.length);
    let off = b.length - payload.length;
    function secBuf(data, at) {
        b.writeUInt16LE(data.length, at); b.writeUInt16LE(data.length, at + 2); b.writeUInt32LE(off, at + 4);
        data.copy(b, off); off += data.length;
    }
    b.write('NTLMSSP\0', 0, 'binary');
    b.writeUInt32LE(3, 8);
    secBuf(domainB, 28);
    secBuf(userB, 36);
    secBuf(workB, 44);
    secBuf(lmResp, 12);
    secBuf(ntlmResp, 20);
    secBuf(encryptedSessionKey, 52);
    // Flags mirror the challenge (key exchange kept: we exchange the key).
    b.writeUInt32LE(type2.flags, 60);
    if (hasVersion) {
        // Version struct = 8 bytes at 64..71: major, minor, build(2), reserved(3), revision.
        b[64] = 6; b[65] = 1; b.writeUInt16LE(7601, 66);
        b[68] = 0; b[69] = 0; b[70] = 0; b[71] = 15;
    }
    return { buf: b, exportedKey: exportedKey };
}

// ---- WinRM session (NTLM authenticate + sealed transport) ----
const MIME_BOUNDARY = '--Encrypted Boundary\r\n';
const PROTOCOL_STRING = 'application/HTTP-SPNEGO-session-encrypted';

function crc32(buf) {
    const v = zlib.crc32 ? zlib.crc32(buf) : manualCrc32(buf);
    return v >>> 0;
}
function manualCrc32(buf) {
    let table = manualCrc32.table;
    if (!table) {
        table = manualCrc32.table = new Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) { c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); }
            table[n] = c >>> 0;
        }
    }
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 255] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
}

function NtlmSession(host, port, username, password, domain) {
    this.host = host; this.port = port;
    this.username = username; this.password = password; this.domain = domain || '';
    this.agent = new http.Agent({ keepAlive: true, maxSockets: 1, keepAliveMsecs: 180000 });
    this.authenticated = false;
    this.session = null; // { exportedKey, outSeal, inSeal, outSign, inSign, outHandle, inHandle, outSeq, inSeq }
}

NtlmSession.prototype.request = function (payload, timeoutMs, cb) {
    const self = this;
    const to = 'http://' + this.host + ':' + this.port + '/wsman';

    // WinRM/http.sys authenticates each request individually: every message
    // runs its own NTLM handshake and the sealed SOAP body rides ON the
    // type3 (authenticate) request — exactly how requests_ntlm/pywinrm work.
    // The type1 request also carries the payload body. Fresh session keys per
    // message, sequence numbers restart at zero.
    const type1 = buildType1();
    const message0 = Buffer.from(payload, 'utf8');
    const headers1 = {
        'Content-Type': 'application/soap+xml;charset=UTF-8',
        'Content-Length': message0.length,
        'Authorization': 'Negotiate ' + type1.toString('base64'),
        'Connection': 'keep-alive'
    };
    this.rawRequest(message0, headers1, timeoutMs, function (err, status, resBody, resType, resHeaders) {
        if (err) { cb(err); return; }
        if (status !== 401) { cb(new Error('WinRM: expected auth challenge, got ' + status)); return; }
        const wa = resHeaders['www-authenticate'] || '';
        const token = wa.split(',').map(function (s) { return s.trim(); }).find(function (s) { return /^(Negotiate|NTLM) /i.test(s); });
        if (token == null) { cb(new Error('WinRM: no auth challenge offered')); return; }
        const type2 = parseType2(token.replace(/^(Negotiate|NTLM) /i, ''));
        if (type2 == null) { cb(new Error('WinRM: invalid NTLM challenge')); return; }
        const t3 = buildType3(self.username, self.password, self.domain, type2, type1, Buffer.from(token.replace(/^(Negotiate|NTLM) /i, ''), 'base64'));

        // Fresh session security state for this message.
        const s = { flags: type2.flags, outSeq: 0, inSeq: 0 };
        s.outSeal = crypto.createHash('md5').update(Buffer.concat([t3.exportedKey, MAGIC_CLIENT_SEALING])).digest();
        s.outSign = crypto.createHash('md5').update(Buffer.concat([t3.exportedKey, MAGIC_CLIENT_SIGNING])).digest();
        s.inSeal = crypto.createHash('md5').update(Buffer.concat([t3.exportedKey, MAGIC_SERVER_SEALING])).digest();
        s.inSign = crypto.createHash('md5').update(Buffer.concat([t3.exportedKey, MAGIC_SERVER_SIGNING])).digest();
        s.outHandle = new Rc4(s.outSeal);
        s.inHandle = new Rc4(s.inSeal);
        self.session = s;

        // Seal + sign the message (MS-NLMP GSS_WrapEx, extended session
        // security signature path) and send it ON the type3 request.
        const message = Buffer.from(payload, 'utf8');
        let sealed = message, sig = null;
        const seq = Buffer.alloc(4); seq.writeUInt32LE(0, 0);
        if (s.flags & FLAG_SEAL) { sealed = s.outHandle.update(message); }
        if (s.flags & FLAG_SIGN) {
            const mac = hmacMd5(s.outSign, Buffer.concat([seq, message]));
            const checksum = s.outHandle.update(mac.slice(0, 8));
            sig = Buffer.concat([Buffer.from([0x01, 0x00, 0x00, 0x00]), checksum, seq]);
        }
        const sigLen = Buffer.alloc(4); sigLen.writeInt32LE(sig ? sig.length : 0, 0);
        const body = Buffer.concat([
            Buffer.from(MIME_BOUNDARY + '\tContent-Type: ' + PROTOCOL_STRING + '\r\n' +
                '\tOriginalContent: type=application/soap+xml;charset=UTF-8;Length=' + message.length + '\r\n' +
                MIME_BOUNDARY + '\tContent-Type: application/octet-stream\r\n', 'utf8'),
            sigLen, sig || Buffer.alloc(0), sealed,
            Buffer.from(MIME_BOUNDARY + '--\r\n', 'utf8')
        ]);
        const headers3 = {
            'Content-Type': 'multipart/encrypted;protocol="' + PROTOCOL_STRING + '";boundary="Encrypted Boundary"',
            'Content-Length': body.length,
            'Authorization': 'Negotiate ' + t3.buf.toString('base64'),
            'Connection': 'keep-alive'
        };
        self.rawRequest(body, headers3, timeoutMs, function (err3, status3, resBody3, resType3) {
            if (err3) { cb(err3); return; }
            if (status3 !== 200) {
                let fault = '';
                try { fault = self.unwrap(resBody3); } catch (e) { fault = safeText(resBody3); }
                cb(new Error('WinRM: request failed (' + status3 + ') ' + fault.replace(/\s+/g, ' ').substring(0, 2000)));
                return;
            }
            let text = resBody3;
            if (resType3 && (resType3.indexOf(PROTOCOL_STRING) >= 0)) { text = self.unwrap(resBody3); }
            cb(null, text);
        });
    });
};

NtlmSession.prototype.unwrap = function (buf) {
    const s = this.session;
    const data = Buffer.isBuffer(buf) ? buf.toString('binary') : String(buf);
    const parts = data.split(MIME_BOUNDARY);
    let cipher = null, sig = null;
    for (const part of parts) {
        if (part.length === 0 || part === '--\r\n') continue;
        const octIdx = part.indexOf('\tContent-Type: application/octet-stream\r\n');
        if (octIdx >= 0) {
            const raw = part.substring(octIdx + '\tContent-Type: application/octet-stream\r\n'.length);
            const d = Buffer.from(raw, 'binary');
            const sigLen = d.readInt32LE(0);
            sig = d.slice(4, 4 + sigLen);
            cipher = d.slice(4 + sigLen);
        }
    }
    if (cipher == null) throw new Error('WinRM: no encrypted payload in response');
    const plain = s.inHandle.update(cipher);
    s.inSeq++;
    return plain.toString('utf8');
};

NtlmSession.prototype.rawRequest = function (bodyBuf, headers, timeoutMs, cb) {
    const req = http.request({ host: this.host, port: this.port, path: '/wsman', method: 'POST', headers: headers, agent: this.agent, timeout: timeoutMs }, function (res) {
        const chunks = [];
        res.on('data', function (d) { chunks.push(d); });
        res.on('end', function () {
            cb(null, res.statusCode, Buffer.concat(chunks), res.headers['content-type'] || '', res.headers);
        });
    });
    req.on('error', function (e) { cb(e); });
    req.on('timeout', function () { req.destroy(new Error('WinRM: request timed out')); });
    req.end(bodyBuf);
};

NtlmSession.prototype.close = function () {
    try { this.agent.destroy(); } catch (e) { }
};

function safeText(buf) {
    try { return Buffer.from(buf).toString('utf8').substring(0, 200).replace(/\s+/g, ' '); } catch (e) { return ''; }
}

// ---- WSMan command flow ----
function uuid() {
    const b = crypto.randomBytes(16);
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = b.toString('hex');
    return h.substring(0, 8) + '-' + h.substring(8, 12) + '-' + h.substring(12, 16) + '-' + h.substring(16, 20) + '-' + h.substring(20);
}

function xmlEscape(s) {
    return String(s == null ? '' : s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; });
}

function envelope(action, to, extraHeader, body) {
    return '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:a="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:w="http://schemas.dmtf.org/wbem/wsman/1/wsman.xsd" xmlns:rsp="http://schemas.microsoft.com/wbem/wsman/1/windows/shell">' +
        '<s:Header>' +
        '<a:To>' + xmlEscape(to) + '</a:To>' +
        '<a:ReplyTo><a:Address mustUnderstand="true">http://schemas.xmlsoap.org/ws/2004/08/addressing/role/anonymous</a:Address></a:ReplyTo>' +
        '<a:MessageID>uuid:' + uuid() + '</a:MessageID>' +
        '<w:MaxEnvelopeSize mustUnderstand="true">512000</w:MaxEnvelopeSize>' +
        '<w:Locale xml:lang="en-US" mustUnderstand="false"/>' +
        '<a:Action mustUnderstand="true">' + xmlEscape(action) + '</a:Action>' +
        extraHeader +
        '</s:Header><s:Body>' + body + '</s:Body></s:Envelope>';
}

const NS_SHELL = 'http://schemas.microsoft.com/wbem/wsman/1/windows/shell/cmd';

function createShellEnvelope(to) {
    return envelope('http://schemas.xmlsoap.org/ws/2004/09/transfer/Create', to,
        '<w:OptionSet mustUnderstand="true"><w:Option Name="WINRS_NOPROFILE">FALSE</w:Option><w:Option Name="WINRS_CODEPAGE">437</w:Option></w:OptionSet>' +
        '<w:OperationTimeout>PT60S</w:OperationTimeout>' +
        '<w:ResourceURI mustUnderstand="true">' + NS_SHELL + '</w:ResourceURI>',
        '<rsp:Shell mustUnderstand="true"><rsp:InputStreams>stdin</rsp:InputStreams><rsp:OutputStreams>stdout stderr</rsp:OutputStreams></rsp:Shell>');
}

function commandEnvelope(to, shellId, command, options) {
    return envelope('http://schemas.microsoft.com/wbem/wsman/1/windows/shell/Command', to,
        '<w:ResourceURI mustUnderstand="true">' + NS_SHELL + '</w:ResourceURI>' +
        '<w:SelectorSet><w:Selector Name="ShellId">' + xmlEscape(shellId) + '</w:Selector></w:SelectorSet>' +
        (options || '') +
        '<w:OperationTimeout>PT60S</w:OperationTimeout>',
        '<rsp:CommandLine mustUnderstand="true"><rsp:Command>' + xmlEscape(command) + '</rsp:Command></rsp:CommandLine>');
}

function receiveEnvelope(to, shellId, commandId) {
    return envelope('http://schemas.microsoft.com/wbem/wsman/1/windows/shell/Receive', to,
        '<w:ResourceURI mustUnderstand="true">' + NS_SHELL + '</w:ResourceURI>' +
        '<w:SelectorSet><w:Selector Name="ShellId">' + xmlEscape(shellId) + '</w:Selector></w:SelectorSet>' +
        '<w:OperationTimeout>PT60S</w:OperationTimeout>',
        '<rsp:Receive><rsp:DesiredStream CommandId="' + xmlEscape(commandId) + '">stdout stderr</rsp:DesiredStream></rsp:Receive>');
}

function signalEnvelope(to, shellId, commandId) {
    return envelope('http://schemas.microsoft.com/wbem/wsman/1/windows/shell/Signal', to,
        '<w:ResourceURI mustUnderstand="true">' + NS_SHELL + '</w:ResourceURI>' +
        '<w:SelectorSet><w:Selector Name="ShellId">' + xmlEscape(shellId) + '</w:Selector></w:SelectorSet>',
        '<rsp:Signal CommandId="' + xmlEscape(commandId) + '"><rsp:Code>http://schemas.microsoft.com/wbem/wsman/1/windows/shell/signal/terminate</rsp:Code></rsp:Signal>');
}

function sendEnvelope(to, shellId, commandId, dataBase64, end) {
    // MS-WSMV wraps the Stream in a Send element and always carries End.
    const stream = '<rsp:Stream Name="stdin" CommandId="' + xmlEscape(commandId) + '" End="' + (end ? 'true' : 'false') +
        '" xmlns:rsp="http://schemas.microsoft.com/wbem/wsman/1/windows/shell">' + dataBase64 + '</rsp:Stream>';
    return envelope('http://schemas.microsoft.com/wbem/wsman/1/windows/shell/Send', to,
        '<w:ResourceURI mustUnderstand="true">' + NS_SHELL + '</w:ResourceURI>' +
        '<w:SelectorSet><w:Selector Name="ShellId">' + xmlEscape(shellId) + '</w:Selector></w:SelectorSet>',
        '<rsp:Send xmlns:rsp="http://schemas.microsoft.com/wbem/wsman/1/windows/shell">' + stream + '</rsp:Send>');
}

function extractTag(xml, tag) {
    const m = new RegExp('<(?:[a-zA-Z0-9]+:)?' + tag + '(?:\s[^>]*)?>([^<]*)</(?:[a-zA-Z0-9]+:)?' + tag + '>', 'i').exec(xml);
    return m == null ? null : m[1].trim();
}

// Run one command line on the target. cb(err, stdout, stderr, exitCode)
function exec(opts, cb) {
    const session = new NtlmSession(opts.host, opts.port || 5985, opts.username, opts.password, opts.domain);
    const timeoutMs = opts.timeout || 40000;
    const start = Date.now();
    let stdout = '', stderr = '', exitCode = null;
    let finished = false;
    const to = 'http://' + opts.host + ':' + (opts.port || 5985) + '/wsman';

    function done(err) {
        if (finished) return;
        finished = true;
        session.close();
        cb(err, stdout, stderr, exitCode);
    }
    const overall = setTimeout(function () { done(new Error('WinRM: overall timeout')); }, timeoutMs);

    session.request(createShellEnvelope(to), timeoutMs, function (err, body) {
        if (err) { done(err); return; }
        const shellId = extractTag(body, 'ShellId');
        if (shellId == null) { done(new Error('WinRM: no ShellId in response: ' + body.substring(0, 200))); return; }
        session.request(commandEnvelope(to, shellId, opts.command), timeoutMs, function (err2, body2) {
            if (err2) { done(err2); return; }
            const commandId = extractTag(body2, 'CommandId');
            if (commandId == null) { done(new Error('WinRM: no CommandId in response: ' + body2.substring(0, 200))); return; }
            (function receiveLoop() {
                if (Date.now() - start > timeoutMs) { done(new Error('WinRM: receive timeout')); return; }
                session.request(receiveEnvelope(to, shellId, commandId), timeoutMs, function (err3, body3) {
                    if (err3) { done(err3); return; }
                    const streamRe = /<(?:rsp:)?Stream[^>]*Name="(stdout|stderr)"[^>]*>([^<]*)<\//g;
                    let m;
                    while ((m = streamRe.exec(body3)) !== null) {
                        const chunk = Buffer.from(m[2], 'base64').toString('utf8');
                        if (m[1] === 'stdout') stdout += chunk; else stderr += chunk;
                    }
                    const state = body3.match(/CommandState[\s\S]{0,200}?State="([^"]+)"/);
                    const ec = /<(?:rsp:)?ExitCode[^>]*>([-0-9]+)</.exec(body3);
                    if (ec != null) exitCode = parseInt(ec[1], 10);
                    if (state != null) {
                        if (state[1].indexOf('Done') >= 0) {
                            // Command finished: signal close and call back.
                            session.request(signalEnvelope(to, shellId, commandId), Math.min(timeoutMs, 10000), function () {
                                clearTimeout(overall);
                                done(null);
                            });
                            return;
                        }
                    }
                    if (false) {
                        session.request(signalEnvelope(to, shellId, commandId), Math.min(timeoutMs, 10000), function () {
                            clearTimeout(overall);
                            done(null);
                        });
                        return;
                    }
                    setTimeout(receiveLoop, 300);
                });
            })();
        });
    });
}

// Run one command line and stream a Buffer to its stdin. Used for file
// uploads: the command is a PowerShell sink that copies stdin to a file.
// cb(err, stdout, stderr, exitCode)
function execWithInput(opts, input, cb) {
    const session = new NtlmSession(opts.host, opts.port || 5985, opts.username, opts.password, opts.domain);
    const timeoutMs = opts.timeout || 120000;
    const start = Date.now();
    const inputBuf = Buffer.isBuffer(input) ? input : Buffer.from(input || '');
    let stdout = '', stderr = '', exitCode = null, finished = false;
    const to = 'http://' + opts.host + ':' + (opts.port || 5985) + '/wsman';

    function done(err) {
        if (finished) return;
        finished = true;
        session.close();
        cb(err, stdout, stderr, exitCode);
    }
    const overall = setTimeout(function () { done(new Error('WinRM: overall timeout')); }, timeoutMs);

    session.request(createShellEnvelope(to), timeoutMs, function (err, body) {
        if (err) { done(err); return; }
        const shellId = extractTag(body, 'ShellId');
        if (shellId == null) { done(new Error('WinRM: no ShellId in response: ' + body.substring(0, 200))); return; }
        session.request(commandEnvelope(to, shellId, opts.command, '<w:OptionSet><w:Option Name="WINRS_CONSOLEMODE_STDIN">TRUE</w:Option><w:Option Name="WINRS_SKIP_CMD_SHELL">FALSE</w:Option></w:OptionSet>'), timeoutMs, function (err2, body2) {
            if (err2) { done(err2); return; }
            const commandId = extractTag(body2, 'CommandId');
            if (commandId == null) { done(new Error('WinRM: no CommandId in response: ' + body2.substring(0, 200))); return; }

            const CHUNK = 64 * 1024;
            let offset = 0;
            (function sendNext() {
                if (offset >= inputBuf.length) {
                    session.request(sendEnvelope(to, shellId, commandId, '', true), timeoutMs, function (err3) {
                        if (err3) { done(err3); return; }
                        receiveLoop();
                    });
                    return;
                }
                const chunk = inputBuf.slice(offset, Math.min(offset + CHUNK, inputBuf.length));
                offset += chunk.length;
                session.request(sendEnvelope(to, shellId, commandId, chunk.toString('base64'), false), timeoutMs, function (err3) {
                    if (err3) { done(err3); return; }
                    sendNext();
                });
            })();

            function receiveLoop() {
                if (Date.now() - start > timeoutMs) { done(new Error('WinRM: receive timeout')); return; }
                session.request(receiveEnvelope(to, shellId, commandId), timeoutMs, function (err3, body3) {
                    if (err3) { done(err3); return; }
                    const streamRe = /<(?:rsp:)?Stream[^>]*Name="(stdout|stderr)"[^>]*>([^<]*)<\//g;
                    let m;
                    while ((m = streamRe.exec(body3)) !== null) {
                        const chunk = Buffer.from(m[2], 'base64').toString('utf8');
                        if (m[1] === 'stdout') stdout += chunk; else stderr += chunk;
                    }
                    const state = body3.match(/CommandState[\s\S]{0,200}?State="([^"]+)"/);
                    const ec = /<(?:rsp:)?ExitCode[^>]*>([-0-9]+)</.exec(body3);
                    if (ec != null) exitCode = parseInt(ec[1], 10);
                    if ((state != null) && (state[1].indexOf('Done') >= 0)) {
                        session.request(signalEnvelope(to, shellId, commandId), Math.min(timeoutMs, 10000), function () {
                            clearTimeout(overall);
                            done(null);
                        });
                        return;
                    }
                    setTimeout(receiveLoop, 200);
                });
            }
        });
    });
}

module.exports = {
    exec: exec,
    execWithInput: execWithInput,
    _internals: { md4: md4, parseType2: parseType2, buildType3: buildType3, buildType1: buildType1, Rc4: Rc4, parseAvPairs: parseAvPairs }
};

function parseAvPairs(buf) {
    const pairs = {};
    let p = 0;
    while (p + 4 <= buf.length) {
        const id = buf.readUInt16LE(p), len = buf.readUInt16LE(p + 2);
        if ((p + 4 + len) > buf.length) break;
        pairs[id] = buf.slice(p + 4, p + 4 + len);
        p += 4 + len;
        if (id === 0) break;
    }
    return pairs;
}

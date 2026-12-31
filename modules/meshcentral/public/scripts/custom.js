(function () {
    'use strict';

    // Web-SSH uses a browser-side SSH client, so the native relay recording
    // contains encrypted SSH packets. Capture terminal input before it is
    // encrypted and send a small audit-only event through the same relay.
    (function installWebSshAuditCapture() {
        // ssh-min.handlebars performs the capture at the terminal boundary.
        // Keep this legacy hook disabled so every key is recorded exactly once.
        return;
        if (!/\/ssh\.html$/i.test(window.location.pathname) || !window.WebSocket || window.__ntSshAuditCapture) return;
        window.__ntSshAuditCapture = true;
        var nativeSend = window.WebSocket.prototype.send;
        window.WebSocket.prototype.send = function (data) {
            var relay = typeof this.url === 'string' && this.url.indexOf('/sshrelay.ashx') >= 0;
            var terminalInput = relay && typeof data === 'string' && data.charAt(0) === '~' ? data.substring(1) : null;
            var resize = null;
            if (relay && typeof data === 'string' && data.charAt(0) === '{') {
                try {
                    var command = JSON.parse(data);
                    if (command && command.action === 'resize') resize = command;
                } catch (ignore) { }
            }
            var result = nativeSend.apply(this, arguments);
            if (this.readyState === 1 && relay) {
                try {
                    if (terminalInput) nativeSend.call(this, JSON.stringify({ type: 'nt-audit-event', action: 'nt-audit-event', kind: 'input', text: terminalInput, ts: Date.now() }));
                    if (resize) nativeSend.call(this, JSON.stringify({ type: 'nt-audit-event', action: 'nt-audit-event', kind: 'resize', cols: resize.cols, rows: resize.rows, ts: Date.now() }));
                } catch (ignore2) { }
            }
            return result;
        };
    }());

    /* Terminal clipboard bridge (Web-SSH and agent xterm pages).
       Silent keyboard copy/paste like a normal remote desktop: Ctrl/Cmd+C with
       a selection and Ctrl/Cmd+V, gated by Session Policy. */
    (function installTerminalClipboard() {
        'use strict';
        var isSshPage = /\/ssh\.html$/i.test(window.location.pathname);
        var isXtermPage = /\/xterm(?:\/)?$/i.test(window.location.pathname);
        if (!isSshPage && !isXtermPage) return;
        if (window.__ntTerminalClipboardInstalled) return;
        window.__ntTerminalClipboardInstalled = true;

        var clipboardAllowed = true;

        function getTerm() {
            return window.term || null;
        }

        function legacyCopy(text) {
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
            document.body.appendChild(ta);
            var ok = false;
            try {
                ta.select();
                ta.setSelectionRange(0, ta.value.length);
                ok = document.execCommand('copy');
            } catch (e) { ok = false; }
            document.body.removeChild(ta);
            return ok;
        }

        function writeClipboard(text) {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
            }
            return Promise.resolve(legacyCopy(text));
        }

        function readClipboard() {
            if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
                return navigator.clipboard.readText();
            }
            return Promise.reject(new Error('Clipboard API unavailable'));
        }

        function copySelection() {
            if (!clipboardAllowed) return false;
            var term = getTerm();
            var selected = (term && typeof term.getSelection === 'function') ? term.getSelection() : '';
            if (!selected) return false;
            writeClipboard(selected);
            return true;
        }

        function canPasteNow() {
            if (!getTerm()) return false;
            if (isSshPage && Number(window.state) !== 3) return false;
            return true;
        }

        function sendTerminalText(text) {
            if (!clipboardAllowed || !text || !canPasteNow()) return false;
            var term = getTerm();
            try {
                if (typeof term.paste === 'function') {
                    term.paste(text);
                    return true;
                }
                if (window.socket && window.socket.readyState === 1) {
                    window.socket.send('~' + text);
                    try { window.socket.send(JSON.stringify({ type: 'nt-audit-event', action: 'nt-audit-event', kind: 'input', text: text, ts: Date.now() })); } catch (e) { }
                    return true;
                }
                if (window.tunnel && typeof window.tunnel.sendText === 'function') {
                    window.tunnel.sendText(text);
                    return true;
                }
            } catch (e) { }
            return false;
        }

        function pasteFromClipboard() {
            if (!clipboardAllowed || !canPasteNow()) return;
            readClipboard().then(function (text) {
                if (text) sendTerminalText(text);
            }).catch(function () { /* permission unavailable: do nothing */ });
        }

        function isEditableTarget(target) {
            if (!target) return false;
            var tag = target.tagName ? String(target.tagName).toUpperCase() : '';
            return (tag === 'INPUT') || (tag === 'TEXTAREA') || (tag === 'SELECT') || target.isContentEditable === true;
        }

        function authDialogOpen() {
            var dialog = document.getElementById('dialog');
            if (!dialog) return false;
            var display = dialog.style.display || (window.getComputedStyle ? window.getComputedStyle(dialog).display : '');
            return display !== 'none' && display !== '';
        }

        function hasSelection() {
            var term = getTerm();
            return !!(term && typeof term.hasSelection === 'function' && term.hasSelection());
        }

        function onKeyDown(ev) {
            if (!ev || ev.altKey) return;
            if (isEditableTarget(ev.target) || authDialogOpen()) return;
            if (!ev.ctrlKey && !ev.metaKey) {
                if (ev.shiftKey && ev.key === 'Insert') {
                    ev.preventDefault();
                    ev.stopImmediatePropagation();
                    pasteFromClipboard();
                }
                return;
            }
            var key = (ev.key && ev.key.length === 1) ? ev.key.toLowerCase() : ev.key;
            if ((key === 'c' || key === 'C') && (ev.shiftKey || hasSelection())) {
                if (!clipboardAllowed) return; // disabled: leave normal terminal keys untouched
                ev.preventDefault();
                ev.stopImmediatePropagation();
                copySelection();
                return;
            }
            if (key === 'v' || key === 'V') {
                ev.preventDefault();
                ev.stopImmediatePropagation();
                if (clipboardAllowed) pasteFromClipboard();
                return;
            }
            if (ev.key === 'Insert') {
                if (!clipboardAllowed) return;
                ev.preventDefault();
                ev.stopImmediatePropagation();
                copySelection();
            }
        }

        window.addEventListener('keydown', onKeyDown, true);

        document.addEventListener('copy', function (ev) {
            if (isEditableTarget(ev.target) || authDialogOpen()) return;
            var term = getTerm();
            var selected = (term && typeof term.getSelection === 'function') ? term.getSelection() : '';
            if (!selected) return;
            ev.preventDefault();
            if (clipboardAllowed && ev.clipboardData) ev.clipboardData.setData('text/plain', selected);
        }, true);

        document.addEventListener('paste', function (ev) {
            if (isEditableTarget(ev.target) || authDialogOpen()) return;
            ev.preventDefault();
            if (!clipboardAllowed) return;
            var text = ev.clipboardData ? ev.clipboardData.getData('text/plain') : '';
            if (text) sendTerminalText(text);
        }, true);

        // The Web-SSH relay announces the effective clipboard policy over the
        // session WebSocket. Wrap WebSocket so the listener is attached before
        // the page's own inline script creates the relay socket.
        if (isSshPage && window.WebSocket && !window.WebSocket.__ntClipboardPolicyWrapped) {
            var NativeWebSocket = window.WebSocket;
            var WrappedWebSocket = function (url, protocols) {
                var sock = (arguments.length > 1) ? new NativeWebSocket(url, protocols) : new NativeWebSocket(url);
                try {
                    if ((typeof url === 'string') && (url.indexOf('sshrelay.ashx') >= 0) && (typeof sock.addEventListener === 'function')) {
                        sock.addEventListener('message', function (ev) {
                            if (!ev || (typeof ev.data !== 'string') || (ev.data.charAt(0) !== '{')) return;
                            try {
                                var msg = JSON.parse(ev.data);
                                if (msg && (msg.action === 'ntClipboardPolicy')) clipboardAllowed = (msg.enabled !== false);
                            } catch (ignoreMsg) { }
                        });
                    }
                } catch (ignoreWrap) { }
                return sock;
            };
            WrappedWebSocket.prototype = NativeWebSocket.prototype;
            try {
                ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].forEach(function (key) {
                    if (NativeWebSocket[key] != null) WrappedWebSocket[key] = NativeWebSocket[key];
                });
            } catch (ignoreConst) { }
            try { WrappedWebSocket.__ntClipboardPolicyWrapped = true; } catch (ignoreFlag) { }
            window.WebSocket = WrappedWebSocket;
        }
    }());

    /* Single shared message dispatcher for custom handlers. Previously each
       interval-driven panel chained into server.onMessage again whenever
       another panel had wrapped it, growing the chain forever and slowing or
       freezing the page. Register handlers here instead. */
    (function installNtServerMessageHub() {
        if (window.__ntServerMessageHubInstalled) return;
        window.__ntServerMessageHubInstalled = true;
        var handlers = window.__ntServerMessageHandlers = window.__ntServerMessageHandlers || [];

        function attachHub(server) {
            if (!server || typeof server.send !== 'function') return;
            if (server.__ntMessageHubAttached === true) return;
            server.__ntMessageHubAttached = true;
            var previous = server.onMessage;
            server.onMessage = function (obj, message) {
                if (typeof previous === 'function') {
                    try { previous(obj, message); } catch (e) { }
                }
                var list = window.__ntServerMessageHandlers || [];
                for (var i = 0; i < list.length; i++) {
                    try { list[i](message, obj); } catch (e2) { }
                }
            };
        }

        window.ntRegisterServerMessageHandler = function (handler, targetServer) {
            if (typeof handler !== 'function') return;
            var list = window.__ntServerMessageHandlers || (window.__ntServerMessageHandlers = []);
            if (list.indexOf(handler) < 0) list.push(handler);
            attachHub(targetServer || window.meshserver);
        };

        window.ntAttachServerMessageHub = function () {
            attachHub(window.meshserver);
        };
    }());

    /* MeshCentral installs document-level key handlers that redirect all typing
       into the native device search box while view 1 is active. Custom overlay
       panels live on top of view 1, so stop keyboard events from reaching those
       document handlers; the focused input still receives normal typing. */
    window.ntShieldKeyboardEvents = function (el) {
        if (!el || el.__ntKeyShield === true) return;
        el.__ntKeyShield = true;
        ['keydown', 'keypress', 'keyup'].forEach(function (type) {
            el.addEventListener(type, function (ev) {
                if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
            }, false);
        });
    };

    'use strict';

    function openLogin() {
        var body = document.body;
        if (!body || body.classList.contains('nt-login-open')) return;
        body.classList.add('nt-login-open');
        window.setTimeout(function () {
            var username = document.getElementById('username');
            if (username && username.offsetParent !== null && !username.value) username.focus();
        }, 280);
    }

    function installLogoGate() {
        var body = document.body;
        if (!body || !body.classList.contains('login')) return;
        // The login form is always visible immediately; no logo click gate.
        openLogin();
    }

    function internalEmailFor(username) {
        var localPart = (username || 'user')
            .toLowerCase()
            .replace(/[^a-z0-9._-]/g, '_')
            .replace(/^[._-]+|[._-]+$/g, '') || 'user';
        return localPart.substring(0, 64) + '@local.invalid';
    }

    function passwordState(password) {
        var rules = {
            length: password.length >= 8,
            upper: /[A-Z]/.test(password),
            lower: /[a-z]/.test(password),
            number: /[0-9]/.test(password),
            special: /[^A-Za-z0-9]/.test(password)
        };
        var score = Object.keys(rules).filter(function (key) { return rules[key]; }).length;
        return { rules: rules, score: score, strong: score === 5 };
    }

    function updateStrengthMeter() {
        var password = document.getElementById('apassword1');
        var confirmation = document.getElementById('apassword2');
        var meter = document.getElementById('ntPasswordStrength');
        var requirements = document.getElementById('ntPasswordRules');
        if (!password || !meter || !requirements) return;

        var state = passwordState(password.value);
        var level = password.value.length === 0 ? 'empty' : (state.strong ? 'strong' : (state.score >= 3 ? 'medium' : 'weak'));
        var label = level === 'strong' ? 'Strong' : (level === 'medium' ? 'Medium' : (level === 'weak' ? 'Weak' : 'Enter password'));

        meter.className = 'nt-password-strength nt-' + level;
        meter.querySelector('.nt-strength-label').textContent = label;
        Object.keys(state.rules).forEach(function (key) {
            var item = requirements.querySelector('[data-rule="' + key + '"]');
            if (item) item.classList.toggle('nt-rule-ok', state.rules[key]);
        });

        if (confirmation) {
            confirmation.classList.toggle('nt-password-match', confirmation.value.length > 0 && confirmation.value === password.value);
            confirmation.classList.toggle('nt-password-mismatch', confirmation.value.length > 0 && confirmation.value !== password.value);
        }
    }

    function installSimpleRegistration() {
        var username = document.getElementById('ausername');
        var email = document.getElementById('aemail');
        var password = document.getElementById('apassword1');
        var confirmation = document.getElementById('apassword2');
        if (!username || !email || !password || !confirmation) return;

        var emailRow = email.closest('tr');
        if (emailRow) emailRow.classList.add('nt-hidden-registration-field');
        email.setAttribute('aria-hidden', 'true');
        email.tabIndex = -1;
        var confirmationLabel = document.getElementById('nuPass2');
        if (confirmationLabel) confirmationLabel.textContent = 'Confirm Password:';

        var passwordCell = password.parentElement;
        var meter = document.createElement('div');
        meter.id = 'ntPasswordStrength';
        meter.className = 'nt-password-strength nt-empty';
        meter.innerHTML = '<span class="nt-strength-bars"><i></i><i></i><i></i><i></i></span><strong class="nt-strength-label">Enter password</strong>';
        passwordCell.appendChild(meter);

        var rules = document.createElement('div');
        rules.id = 'ntPasswordRules';
        rules.className = 'nt-password-rules';
        rules.innerHTML = '<span data-rule="length">8+ characters</span><span data-rule="upper">Uppercase</span><span data-rule="lower">Lowercase</span><span data-rule="number">Number</span><span data-rule="special">Special character</span>';
        passwordCell.appendChild(rules);

        function syncHiddenEmail() {
            email.value = internalEmailFor(username.value);
        }

        function refreshRegistration() {
            syncHiddenEmail();
            updateStrengthMeter();
            if (typeof window.validateCreate === 'function') window.validateCreate(3);
        }

        username.addEventListener('input', refreshRegistration);
        password.addEventListener('input', refreshRegistration);
        confirmation.addEventListener('input', refreshRegistration);
        syncHiddenEmail();
        updateStrengthMeter();
    }

    function resetPasswordRules(password) {
        var value = String(password == null ? '' : password);
        var rules = {
            length: (value.length > 12) && (value.length <= 128),
            upper: /[A-Z]/.test(value),
            lower: /[a-z]/.test(value),
            number: /[0-9]/.test(value),
            special: /[^A-Za-z0-9]/.test(value)
        };
        var score = 0;
        Object.keys(rules).forEach(function (key) { if (rules[key]) score++; });
        var strong = (value.length > 0) && rules.length && rules.upper && rules.lower && rules.number && rules.special;
        var level = value.length === 0 ? 'empty' : (strong ? 'strong' : (score >= 3 ? 'medium' : 'weak'));
        return { rules: rules, score: score, strong: strong, level: level };
    }

    function installResetPasswordStrength() {
        if (window.__ntResetPasswordStrengthInstalled) return;
        var password = document.getElementById('rapassword1');
        var confirmation = document.getElementById('rapassword2');
        if (!password || !confirmation) return;
        window.__ntResetPasswordStrengthInstalled = true;

        var label1 = document.getElementById('rnuPass1');
        var label2 = document.getElementById('rnuPass2');
        if (label1) label1.textContent = 'Enter New Password';
        if (label2) label2.textContent = 'Confirm Enter New Password';
        password.placeholder = 'Enter new password';
        confirmation.placeholder = 'Confirm new password';
        password.setAttribute('autocomplete', 'new-password');
        confirmation.setAttribute('autocomplete', 'new-password');

        var legacyWarning = document.getElementById('rpassWarning');
        if (legacyWarning) legacyWarning.style.display = 'none';
        var legacyPolicy = document.getElementById('rpasswordPolicyCallout');
        if (legacyPolicy) legacyPolicy.style.display = 'none';

        var confirmationRow = confirmation.closest ? confirmation.closest('tr') : confirmation.parentNode;
        if (!document.getElementById('ntResetStrengthRow') && confirmationRow && confirmationRow.parentNode) {
            var row = document.createElement('tr');
            row.id = 'ntResetStrengthRow';
            row.innerHTML = '<td></td><td>' +
                '<div id="ntResetStrength" class="nt-reset-strength nt-empty">' +
                    '<div class="nt-reset-strength-head"><div class="nt-reset-bars"><i></i><i></i><i></i><i></i></div><strong class="nt-reset-strength-label">Enter a strong password</strong></div>' +
                    '<div class="nt-reset-rules">' +
                        '<span data-rule="length">More than 12 characters</span>' +
                        '<span data-rule="upper">Uppercase</span>' +
                        '<span data-rule="lower">Lowercase</span>' +
                        '<span data-rule="number">Number</span>' +
                        '<span data-rule="special">Symbol</span>' +
                    '</div>' +
                    '<div class="nt-reset-match" id="ntResetMatch"></div>' +
                '</div></td>';
            confirmationRow.parentNode.insertBefore(row, confirmationRow.nextSibling);
        }

        function updateResetPasswordUi() {
            var state = resetPasswordRules(password.value);
            var match = (confirmation.value.length > 0) && (confirmation.value === password.value);
            var ok = state.strong && match;
            var meter = document.getElementById('ntResetStrength');
            if (meter) {
                meter.className = 'nt-reset-strength nt-' + state.level;
                var label = meter.querySelector('.nt-reset-strength-label');
                if (label) {
                    label.textContent = (state.level === 'empty') ? 'Enter a strong password' :
                        (state.level === 'strong' ? 'Strong password' : (state.level === 'medium' ? 'Medium — keep adding' : 'Weak password'));
                }
                Object.keys(state.rules).forEach(function (key) {
                    var item = meter.querySelector('[data-rule="' + key + '"]');
                    if (item) item.classList.toggle('nt-rule-ok', !!state.rules[key]);
                });
            }
            var matchEl = document.getElementById('ntResetMatch');
            if (matchEl) {
                matchEl.textContent = (confirmation.value.length === 0) ? '' : (match ? 'Passwords match.' : 'Passwords do not match.');
                matchEl.className = 'nt-reset-match' + ((confirmation.value.length === 0) ? '' : (match ? ' is-match' : ' is-mismatch'));
            }
            var l1 = document.getElementById('rnuPass1');
            var l2 = document.getElementById('rnuPass2');
            if (l1) l1.style.color = (password.value.length > 0 && state.strong) ? 'black' : '#7b241c';
            if (l2) l2.style.color = match ? 'black' : '#7b241c';
            var button = document.getElementById('resetPassButton');
            if (button) button.disabled = !ok;
            return { ok: ok, state: state, match: match };
        }

        window.ntUpdateResetPasswordUi = updateResetPasswordUi;
        window.validatePassReset = function (box, e) {
            try { if (typeof window.setDialogMode === 'function') window.setDialogMode(0); } catch (ignoreDialog) { }
            var result = updateResetPasswordUi();
            if (e && (e.keyCode === 13 || e.which === 13)) {
                if (box === 3 || box === 2) {
                    try { confirmation.focus(); } catch (ignoreFocus1) { }
                } else if (box === 4 || box === 5 || box === 6) {
                    if (result.ok) {
                        var button = document.getElementById('resetPassButton');
                        if (button) button.click();
                    } else {
                        try { password.focus(); } catch (ignoreFocus2) { }
                    }
                }
            }
            if (e && typeof window.haltEvent === 'function') {
                try { window.haltEvent(e); } catch (ignoreHalt) { }
            }
            return updateResetPasswordUi();
        };

        password.addEventListener('input', updateResetPasswordUi);
        confirmation.addEventListener('input', updateResetPasswordUi);
        updateResetPasswordUi();
    }

    function hookLoginValidation() {
        if (window.__ntLoginValidateHooked || typeof window.validateLogin !== 'function') return;
        window.__ntLoginValidateHooked = true;
        var orig = window.validateLogin;
        window.validateLogin = function (box, e) {
            if (box === 2 && e && (e.keyCode === 13 || e.which === 13)) {
                var tok = document.getElementById('ntLoginMfaToken');
                var pass = document.getElementById('password');
                if (tok && pass && pass.value && String(tok.value || '').replace(/\D/g, '').length !== 6) {
                    if (e.preventDefault) e.preventDefault();
                    try { tok.focus(); } catch (ignore) { }
                    return;
                }
            }
            return orig.apply(this, arguments);
        };
    }

    function installCombinedLogin() {
        var form = document.getElementById('loginpanelform');
        if (!form) return;
        if (document.getElementById('ntLoginMfaToken')) { hookLoginValidation(); return; }
        var flag = document.createElement('input');
        flag.type = 'hidden';
        flag.name = 'ntcombined';
        flag.value = '1';
        form.appendChild(flag);
        var row = document.createElement('tr');
        row.id = 'ntLoginMfaRow';
        row.innerHTML = '<td><input id="ntLoginMfaToken" title="Authenticator code" style="box-sizing:border-box;width:280px;border:0;border-radius:4px;padding:8px;background-color:#FFF8CC" autocomplete="one-time-code" inputmode="numeric" maxlength="6" pattern="[0-9]*" placeholder="Authenticator code (6 digits)" type="text" name="token" /></td>';
        var pass = document.getElementById('password');
        var passRow = (pass && pass.closest) ? pass.closest('tr') : null;
        if (passRow && passRow.parentNode) {
            passRow.parentNode.insertBefore(row, passRow.nextSibling);
        } else {
            var table = form.querySelector('table');
            if (table) { var newRow = document.createElement('tr'); newRow.appendChild(row.cells[0]); table.appendChild(newRow); }
            else { var td = document.createElement('div'); td.innerHTML = row.innerHTML; form.appendChild(td); }
        }
        var tok = document.getElementById('ntLoginMfaToken');
        if (tok) {
            tok.addEventListener('input', function () {
                var v = String(this.value || '').replace(/\D/g, '').slice(0, 6);
                if (this.value !== v) this.value = v;
            });
            tok.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' || e.keyCode === 13) {
                    e.preventDefault();
                    var btn = document.getElementById('loginButton');
                    if (btn) btn.click();
                }
            });
        }
        hookLoginValidation();
    }

    function installCustomLogin() {
        installLogoGate();
        installSimpleRegistration();
        installCombinedLogin();
        installResetPasswordStrength();
        var username = document.getElementById('username');
        var label = document.getElementById('loginusername');
        if (username) username.placeholder = 'Email';
        if (label) label.textContent = 'Email:';
        window.setTimeout(function () { installCombinedLogin(); installResetPasswordStrength(); hookLoginValidation(); }, 300);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', installCustomLogin);
    } else {
        installCustomLogin();
    }
}());

/* A device-scoped operator lands on their assigned devices. Server-side
 * MeshCentral rights, not this navigation treatment, enforce the boundary.
 * Admin nav items are created centrally and the sidebar stays hidden until
 * every custom panel has bound its handler, so all entries appear together. */
(function () {
    'use strict';
    var adminSeenAt = 0;
    if (document.body && !document.body.classList.contains('login')) document.body.classList.add('nt-nav-loading');

    function ensureNavItem(id, afterId, iconCls, label) {
        var nav = document.getElementById(id);
        if (nav) return nav;
        var ref = document.getElementById(afterId);
        if (!ref || !ref.parentNode) return null;
        nav = document.createElement('a');
        nav.id = id;
        nav.className = 'nav-link text-center text-white';
        nav.href = '#';
        nav.title = label;
        nav.setAttribute('aria-label', label);
        if (id === 'LeftMenuRecordedEvents') nav.setAttribute('data-target', 'recorded-events');
        nav.innerHTML = '<i class="fa-solid ' + iconCls + ' me-2"></i>';
        ref.parentNode.insertBefore(nav, ref.nextSibling);
        return nav;
    }
    function ensureAdminNavItems() {
        ensureNavItem('LeftMenuRecordedEvents', 'LeftMenuMyEvents', 'fa-video', 'Session Audit');
        ensureNavItem('LeftMenuSessionPolicy', 'LeftMenuRecordedEvents', 'fa-user-shield', 'Session Policy');
        ensureNavItem('LeftMenuLiveSessions', 'LeftMenuSessionPolicy', 'fa-tower-broadcast', 'Live Sessions');
        ensureNavItem('LeftMenuVault', 'LeftMenuLiveSessions', 'fa-key', 'Credential Vault');
        ensureNavItem('LeftMenuAccess', 'LeftMenuVault', 'fa-user-lock', 'Access Control');
        ensureNavItem('LeftMenuSettings', 'LeftMenuAccess', 'fa-gear', 'Settings');
    }
    function adminNavReady() {
        if (!document.getElementById('LeftMenuMyDevices')) return false;
        var checks = [['LeftMenuRecordedEvents', 'data-nt-recordings-bound'], ['LeftMenuSessionPolicy', 'data-nt-policy-nav'], ['LeftMenuLiveSessions', 'data-nt-live-nav'], ['LeftMenuVault', 'data-nt-vault-bound'], ['LeftMenuAccess', 'data-nt-access-bound'], ['LeftMenuSettings', 'data-nt-settings-bound']];
        for (var i = 0; i < checks.length; i++) {
            var el = document.getElementById(checks[i][0]);
            if (!el || el.getAttribute(checks[i][1]) !== '1') return false;
        }
        return true;
    }
    function syncRoleClass() {
        if (!document.body || document.body.classList.contains('login') || !window.userinfo) return false;
        var sa = Number(window.userinfo.siteadmin || 0);
        document.body.classList.toggle('nt-full-admin', sa === 0xFFFFFFFF);
        document.body.classList.toggle('nt-auditor', sa === 2560);
        return true;
    }
    syncRoleClass();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', syncRoleClass); else syncRoleClass();

    function operatorNavigation() {
        if (!document.body || document.body.classList.contains('login')) return;
        if (!document.body.classList.contains('nt-nav-loading')) {
            var navEl = document.getElementById('page_leftbar');
            if (navEl && !navEl.getAttribute('data-nt-nav-shown')) { /* role/nav already settled */ }
        }
        if (!window.userinfo) return;
        var sa = Number(window.userinfo.siteadmin || 0);
        var isAdmin = sa === 0xFFFFFFFF;
        var isAuditor = sa === 2560; // recordings (512) + all events (2048), read-only
        document.body.classList.toggle('nt-full-admin', isAdmin);
        document.body.classList.toggle('nt-auditor', isAuditor);
        document.body.classList.toggle('nt-operator-view', !isAdmin && !isAuditor);
        if (isAdmin) {
            ensureAdminNavItems();
            if (!adminSeenAt) adminSeenAt = Date.now();
            if ((adminNavReady() || ((Date.now() - adminSeenAt) > 5000)) && document.body.classList.contains('nt-nav-loading')) {
                document.body.classList.remove('nt-nav-loading');
            }
            return;
        }
        if (isAuditor) {
            ensureNavItem('LeftMenuRecordedEvents', 'LeftMenuMyEvents', 'fa-video', 'Session Audit');
            if (document.body.classList.contains('nt-nav-loading')) document.body.classList.remove('nt-nav-loading');
            if (!window.__ntAuditorLanded) {
                window.__ntAuditorLanded = true;
                window.setTimeout(function () {
                    try {
                        if (typeof window.go === 'function' && (typeof window.xxcurrentView === 'undefined' || Number(window.xxcurrentView) <= 1)) window.go(52);
                    } catch (e) { }
                }, 900);
            }
            return;
        }
        ['LeftMenuMyAccount', 'LeftMenuMyEvents', 'LeftMenuMyFiles', 'LeftMenuMyUsers', 'LeftMenuMyServer', 'LeftMenuRecordedEvents', 'LeftMenuSessionPolicy', 'MainMenuMyAccount', 'MainMenuMyEvents', 'MainMenuMyFiles', 'MainMenuMyUsers', 'MainMenuMyServer', 'AddDevicesButton', 'ntAddGroupButton', 'ntEnforceCmdButton'].forEach(function (id) {
            var item = document.getElementById(id);
            if (item) item.style.display = 'none';
        });
        var accountTitle = document.getElementById('p2title');
        if (accountTitle && !document.getElementById('ntAccountBackToDevices')) {
            var back = document.createElement('button');
            back.id = 'ntAccountBackToDevices';
            back.type = 'button';
            back.textContent = 'Back to My Devices';
            back.addEventListener('click', function () {
                var devices = document.getElementById('LeftMenuMyDevices');
                if (devices) devices.click();
                else if (typeof window.go === 'function') window.go(1);
            });
            accountTitle.insertBefore(back, accountTitle.firstChild);
        }
        if (document.getElementById('LeftMenuMyDevices') && document.body.classList.contains('nt-nav-loading')) document.body.classList.remove('nt-nav-loading');
        var urlView = new URLSearchParams(window.location.search).get('viewmode');
        if (urlView && Number(urlView) > 1 && Number(urlView) < 10 && Number(urlView) !== 2 && typeof window.go === 'function') window.go(1);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', operatorNavigation);
    else operatorNavigation();
    window.setInterval(operatorNavigation, 200);
}());

/* Login aliases: MeshCentral remains the authority for authentication. The
 * server-side prototype accepts either the verified email or this username. */
(function () {
    'use strict';

    function openLoginUsernameDialog() {
        if (!window.meshserver || typeof window.meshserver.send !== 'function' || typeof window.setModalContent !== 'function' || typeof window.showModal !== 'function') return;
        var current = (window.userinfo && (window.userinfo.loginusername || window.userinfo.name)) || '';
        var html = '<div class="nt-ssh-intro">Choose a short username for signing in. You can continue to use your verified email address as well.</div>';
        html += '<label class="nt-ssh-field">Login username<input id="ntLoginUsername" class="form-control" maxlength="64" autocomplete="username" value="' + String(current).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;') + '" placeholder="admin"></label>';
        window.setModalContent('xxAddAgent', 'Edit login username', html);
        window.showModal('xxAddAgentModal', 'idx_dlgOkButton', function () {
            var input = document.getElementById('ntLoginUsername');
            if (!input) return;
            var value = input.value.trim();
            if (!/^[^\s",]{1,64}$/.test(value) || value === '~') return;
            window.meshserver.send({ action: 'changeloginusername', username: value });
        });
        var input = document.getElementById('ntLoginUsername');
        var ok = document.getElementById('idx_dlgOkButton');
        var validate = function () { if (ok && input) ok.disabled = !/^[^\s",]{1,64}$/.test(input.value.trim()) || input.value.trim() === '~'; };
        if (input) { input.addEventListener('input', validate); input.focus(); }
        validate();
    }

    function installAccountUsernameAction() {
        if (!document.body || document.body.classList.contains('login')) return;
        var actions = document.getElementById('p2AccountPassActions');
        if (!actions || document.getElementById('ntAccountUsernameAction')) return;
        var row = document.createElement('span');
        row.id = 'ntAccountUsernameAction';
        row.innerHTML = '<a href="#">Edit login username</a><br>';
        row.querySelector('a').addEventListener('click', function (event) { event.preventDefault(); openLoginUsernameDialog(); });
        actions.insertBefore(row, actions.firstChild);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installAccountUsernameAction);
    else installAccountUsernameAction();
    window.setInterval(installAccountUsernameAction, 800);
}());

/* Authenticated footer: local branding plus a live Malaysia time display. */
(function () {
    'use strict';

    function installNtFooter() {
        if (!document.body || document.body.classList.contains('login')) return;
        var footer = document.getElementById('footer');
        if (!footer || document.getElementById('ntFooterCopyright')) return;
        var left = document.createElement('span');
        left.id = 'ntFooterCopyright';
        left.textContent = 'Copyright © NT360 Sdn Bhd';
        var clock = document.createElement('span');
        clock.id = 'ntFooterClock';
        footer.insertBefore(left, footer.firstChild);
        footer.appendChild(clock);
        var formatter = new Intl.DateTimeFormat('en-MY', { timeZone: 'Asia/Kuala_Lumpur', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
        function updateClock() { clock.textContent = formatter.format(new Date()) + ' GMT+8 · Malaysia'; }
        updateClock();
        window.setInterval(updateClock, 1000);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installNtFooter);
    else installNtFooter();
    window.setTimeout(installNtFooter, 800);
}());

/* Add Agent flow. MeshCentral's native agent installer remains the Windows
 * path; Linux/network devices use the existing local-device SSH workflow. */
(function () {
    'use strict';

    function firstLocalMesh() {
        if (typeof window.meshes !== 'object' || window.meshes == null) return null;
        for (var id in window.meshes) {
            if (window.meshes[id] && window.meshes[id].mtype === 3) return window.meshes[id];
        }
        return null;
    }

    function firstAgentMesh() {
        if (typeof window.meshes !== 'object' || window.meshes == null) return null;
        var fallback = null;
        for (var id in window.meshes) {
            var mesh = window.meshes[id];
            if (!mesh || mesh.mtype !== 2) continue;
            if (!fallback) fallback = mesh;
            if (typeof mesh.name === 'string' && /linux/i.test(mesh.name)) return mesh;
        }
        return fallback;
    }

    function firstRelayNode() {
        if (typeof window.nodes !== 'object' || window.nodes == null) return null;
        for (var id in window.nodes) {
            var node = window.nodes[id];
            if (node && node.agent && ((node.conn & 1) !== 0)) return node;
        }
        return null;
    }

    function localMeshes() {
        var list = [];
        if (typeof window.meshes !== 'object' || window.meshes == null) return list;
        for (var id in window.meshes) {
            var mesh = window.meshes[id];
            if (mesh && (mesh.mtype === 3)) list.push(mesh);
        }
        list.sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || '')); });
        return list;
    }

    function findMeshByName(name) {
        if (typeof window.meshes !== 'object' || window.meshes == null) return null;
        for (var id in window.meshes) {
            var mesh = window.meshes[id];
            if (mesh && (mesh.mtype === 3) && (mesh.name === name)) return mesh;
        }
        return null;
    }

    // Create a device group and call back with it once the server's mesh event
    // has reached this browser (or with null after ~10 seconds).
    function createGroup(name, cb) {
        if (typeof window.meshserver.send !== 'function') { cb(null); return; }
        var create = { action: 'createmesh', meshname: name, meshtype: 3, desc: 'Agentless managed devices (admin vault)' };
        var relay = firstRelayNode();
        if (relay) create.relayid = relay._id;
        window.meshserver.send(create);
        var tries = 0;
        var timer = window.setInterval(function () {
            tries++;
            var mesh = findMeshByName(name);
            if (mesh || (tries > 20)) { window.clearInterval(timer); cb(mesh); }
        }, 500);
    }

    window.ntLocalMeshes = localMeshes;
    window.ntCreateGroup = createGroup;

    function addLocalSshDevice(meshid, name, host, port, type, username, password, opts) {
        if (typeof window.meshserver !== 'object' || !window.meshserver) return;
        // Use addagentlessdevice (the proper agentless path). Credentials are
        // stored in the NTCD admin vault by the server so any user
        // granted access can connect without seeing the device credential.
        opts = opts || {};
        var payload = {
            action: 'addagentlessdevice',
            meshid: meshid,
            name: name,
            hostname: host,
            type: type,                 // 'windows' | 'linux' | 'network'
            username: username || '',
            password: password || ''
        };
        // Linux GUI vs SSH sub-type (only meaningful when type === 'linux').
        if (type === 'linux' && opts.linuxsubtype) { payload.linuxsubtype = opts.linuxsubtype; }
        // Root credential for Linux GUI provisioning (optional).
        if (type === 'linux' && opts.linuxsubtype === 'gui' && (opts.rootusername || opts.rootpassword)) {
            payload.rootusername = opts.rootusername || '';
            payload.rootpassword = opts.rootpassword || '';
        }
        if (port && port !== (type === 'linux' ? 3389 : 22)) {
            if (type === 'linux') { payload.rdpport = port; }
            else { payload.sshport = port; }
        }
        window.meshserver.send(payload);
    }

    function agentMeshId(meshid) {
        // MeshCentral's download endpoints expect the group identifier only
        // (the base64 token), not the internal node key "mesh/<domain>/<id>".
        // Passing mesh._id verbatim makes /meshsettings return 401, so the
        // downloaded agent never receives a valid group configuration.
        var value = String(meshid || '');
        var prefix = 'mesh/' + String(window.domain || '') + '/';
        if (value.indexOf(prefix) === 0) value = value.substring(prefix.length);
        else if (value.indexOf('mesh//') === 0) value = value.substring(6);
        return value;
    }

    function agentDownloadUrl(meshid, agentId, extra) {
        // macOS packages are built by MeshCentral's dedicated OSX endpoint;
        // /meshagents serves only the raw executable for non-Windows targets,
        // which has no embedded .msh settings and therefore cannot enroll.
        var route = (Number(agentId) === 16 || Number(agentId) === 29) ? 'meshosxagent' : 'meshagents';
        return window.location.origin + (window.domainurl || '/') + route + '?id=' + agentId + '&meshid=' + encodeURIComponent(agentMeshId(meshid)) + (extra || '');
    }

    function ntTextDownloadUrl(text) {
        return 'data:text/plain;charset=utf-8,' + encodeURIComponent(text);
    }

    function ntWindowsGatewayScript() {
        return [
            '# NT Central WireGuard gateway bootstrap',
            '# Run as Administrator on the Windows WireGuard gateway.',
            '[CmdletBinding()]',
            'param(',
            '    [string]$InterfaceAlias = "nt-vipien-site",',
            '    [string]$GatewayAddress = "10.255.1.33",',
            '    [int]$PrefixLength = 27,',
            '    [string]$ClientPrefix = "10.255.1.32/27",',
            '    [string]$NatName = "NT-Vipien-Customer"',
            ')',
            '$ErrorActionPreference = "Stop"',
            '$adapter = Get-NetAdapter -Name $InterfaceAlias -ErrorAction Stop',
            '$address = Get-NetIPAddress -InterfaceIndex $adapter.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -eq $GatewayAddress }',
            'if (-not $address) {',
            '    New-NetIPAddress -InterfaceIndex $adapter.ifIndex -IPAddress $GatewayAddress -PrefixLength $PrefixLength -AddressFamily IPv4 | Out-Null',
            '    Write-Host "Added $GatewayAddress/$PrefixLength to $InterfaceAlias"',
            '} else { Write-Host "$GatewayAddress is already present on $InterfaceAlias" }',
            'Set-NetIPInterface -InterfaceAlias $InterfaceAlias -AddressFamily IPv4 -Forwarding Enabled',
            'Set-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Services\Tcpip\Parameters" -Name IPEnableRouter -Type DWord -Value 1',
            '$nat = Get-NetNat | Where-Object { $_.InternalIPInterfaceAddressPrefix -eq $ClientPrefix } | Select-Object -First 1',
            'if (-not $nat) {',
            '    New-NetNat -Name $NatName -InternalIPInterfaceAddressPrefix $ClientPrefix | Out-Null',
            '    Write-Host "Created WinNAT $NatName for $ClientPrefix"',
            '} else { Write-Host "WinNAT already exists: $($nat.Name) ($($nat.InternalIPInterfaceAddressPrefix))" }',
            'Write-Host "Gateway bootstrap complete. A reboot is recommended after the maintenance window."'
        ].join('\r\n') + '\r\n';
    }

    function ntUbuntuGatewayScript() {
        return [
            '#!/usr/bin/env bash',
            '# NT Central WireGuard gateway bootstrap for Ubuntu.',
            '# Usage: sudo WG_IF=wg0 ./ntcentral-wireguard-gateway.sh',
            'set -Eeuo pipefail',
            'WG_IF="${WG_IF:-wg0}"',
            'GATEWAY_CIDR="${GATEWAY_CIDR:-10.255.1.33/27}"',
            'CLIENT_PREFIX="${CLIENT_PREFIX:-10.255.1.32/27}"',
            'if ! ip link show "$WG_IF" >/dev/null 2>&1; then',
            '  WG_IF="$(ip -o link show | awk -F": " \'$2 ~ /^(wg|nt-vipien-site)/ { print $2; exit }\')"',
            'fi',
            'if [[ -z "${WG_IF:-}" ]] || ! ip link show "$WG_IF" >/dev/null 2>&1; then',
            '  echo "WireGuard interface not found. Set WG_IF to the correct interface (for example wg0)." >&2',
            '  exit 1',
            'fi',
            'if ! ip -4 addr show dev "$WG_IF" | grep -Fq "${GATEWAY_CIDR%/*}"; then',
            '  ip address add "$GATEWAY_CIDR" dev "$WG_IF"',
            '  echo "Added $GATEWAY_CIDR to $WG_IF"',
            'else',
            '  echo "$GATEWAY_CIDR is already present on $WG_IF"',
            'fi',
            'install -d -m 0755 /etc/sysctl.d',
            'printf "net.ipv4.ip_forward=1\\n" > /etc/sysctl.d/99-ntcentral-forwarding.conf',
            'sysctl --system >/dev/null',
            'echo "Gateway bootstrap complete. Persist the address in the WireGuard profile if the tunnel recreates its interface."'
        ].join('\n') + '\n';
    }

    function ntGatewaySetupLinks(mesh, container) {
        if (!container) return;
        var windows = ntWindowsGatewayScript();
        var ubuntu = ntUbuntuGatewayScript();
        container.innerHTML = '<strong>WireGuard gateway bootstrap</strong>' +
            '<p class="nt-ssh-intro">Run the matching helper once on the site gateway. It adds the internal gateway address <code>10.255.1.33/27</code>, enables forwarding, and safely reuses an existing WinNAT prefix.</p>' +
            '<div class="nt-agent-download-grid">' +
            '<a class="nt-agent-download" download="ntcentral-wireguard-gateway.ps1" href="' + ntTextDownloadUrl(windows) + '">Windows gateway<span>PowerShell setup</span></a>' +
            '<a class="nt-agent-download" download="ntcentral-wireguard-gateway.sh" href="' + ntTextDownloadUrl(ubuntu) + '">Ubuntu gateway<span>Bash setup</span></a></div>' +
            '<label class="nt-ssh-field">Windows command<textarea readonly rows="2">Set-ExecutionPolicy -Scope Process Bypass; .\\ntcentral-wireguard-gateway.ps1</textarea></label>' +
            '<label class="nt-ssh-field">Ubuntu command<textarea readonly rows="2">chmod 755 ./ntcentral-wireguard-gateway.sh &amp;&amp; sudo ./ntcentral-wireguard-gateway.sh</textarea></label>';
    }

    function renderAgentDownloads(container, mesh) {
        if (!container) return;
        if (!mesh) { container.innerHTML = '<p class="nt-ssh-intro">Create an agent device group first to generate a paired installer.</p>'; return; }
        var server = window.location.origin + (window.domainurl || '/');
        var linuxCommand = '(wget "' + server + 'meshagents?script=1" --no-check-certificate -O ./meshinstall.sh || curl -kL "' + server + 'meshagents?script=1" -o ./meshinstall.sh) && chmod 755 ./meshinstall.sh && sudo -E ./meshinstall.sh "' + server.replace(/\/$/, '') + '" "' + agentMeshId(mesh._id || '') + '"';
        container.innerHTML = '<strong>Download an endpoint installer</strong><div class="nt-agent-download-grid">' +
            '<a class="nt-agent-download" download href="' + agentDownloadUrl(mesh._id, 4) + '">Windows x64<span>MeshAgent.exe</span></a>' +
            '<a class="nt-agent-download" download href="' + agentDownloadUrl(mesh._id, 6) + '">Linux x86-64<span>meshagent</span></a>' +
            '<a class="nt-agent-download" download href="' + agentDownloadUrl(mesh._id, 32) + '">Linux ARM64<span>meshagent</span></a>' +
            '<a class="nt-agent-download" download href="' + agentDownloadUrl(mesh._id, 16) + '">macOS Intel<span>Installer ZIP</span></a>' +
            '<a class="nt-agent-download" download href="' + agentDownloadUrl(mesh._id, 29) + '">macOS Apple silicon<span>Installer ZIP</span></a></div>' +
            '<p class="nt-ssh-intro">macOS: choose the matching architecture, unzip the download, then open MeshAgent.pkg. If macOS blocks it, use Control-click → Open and approve it in Privacy &amp; Security.</p>' +
            '<label class="nt-ssh-field">Linux installer command<textarea readonly rows="2" id="ntLinuxInstallerCommand">' + linuxCommand.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</textarea></label>' +
            '<div id="ntGatewaySetupLinks" class="nt-agent-choice"></div>';
        ntGatewaySetupLinks(mesh, document.getElementById('ntGatewaySetupLinks'));
    }

    function openAddAgentFlow(nativeControl) {
        if (typeof window.setModalContent !== 'function' || typeof window.showModal !== 'function') return;
        // NTCD Add Device dialog. The admin stores the device credential
        // ONCE in the admin vault (user//admin) and grants access per user; the
        // connecting user never sees the credential.
        var html = '<div class="nt-add-agent-flow">';
        html += '<p class="nt-ssh-intro">Add a device to the admin vault. The credential is stored once under <code>admin</code> and never exposed to the connecting users.</p>';
        html += '<label class="nt-ssh-field">Device group<select id="ntAgentGroup" class="form-control"></select></label>';
        html += '<div id="ntNewGroupRow" style="display:none"><label class="nt-ssh-field">New group name<input id="ntNewGroupName" class="form-control" maxlength="64" autocomplete="off" placeholder="For example: Branch office"></label></div>';
        // 1. Type: windows / linux / network
        html += '<label class="nt-ssh-field">Device type<select id="ntAgentType" class="form-control"><option value="windows">Windows</option><option value="linux">Linux</option><option value="network">Network (SSH CLI)</option></select></label>';
        // 2. Linux sub-option: gui vs ssh (shown only for linux)
        html += '<div id="ntLinuxSubtypeRow" style="display:none"><label class="nt-ssh-field">Linux access type<select id="ntLinuxSubtype" class="form-control"><option value="gui">GUI (RDP desktop via auto-provision)</option><option value="ssh">SSH (terminal only)</option></select></label></div>';
        // 3. IP address
        html += '<label class="nt-ssh-field">IP address<input id="ntSshHost" class="form-control" maxlength="256" autocomplete="off" placeholder="10.20.30.200"></label>';
        // 4. Username
        html += '<label class="nt-ssh-field">Username<input id="ntSshUser" class="form-control" maxlength="64" autocomplete="username" placeholder="admin"></label>';
        // 5. Password
        html += '<label class="nt-ssh-field">Password<input id="ntSshPassword" class="form-control" type="password" maxlength="256" autocomplete="current-password" placeholder="Device password"></label>';
        // 6. Root credential (linux gui only)
        html += '<div id="ntRootCredRow" style="display:none"><p class="nt-ssh-intro">Root credential (optional) is required to auto-provision the RDP desktop on this Linux host.</p><div class="nt-ssh-grid"><label class="nt-ssh-field">Root username<input id="ntRootUser" class="form-control" maxlength="64" autocomplete="off" placeholder="root"></label><label class="nt-ssh-field">Root password<input id="ntRootPassword" class="form-control" type="password" maxlength="256" autocomplete="new-password" placeholder="Root password"></label></div></div>';
        html += '</div>';
        window.setModalContent('xxAddAgent', 'Add Device', html);
        var groupSelectEl = document.getElementById('ntAgentGroup');
        var groupRowEl = document.getElementById('ntNewGroupRow');
        localMeshes().forEach(function (m) {
            var opt = document.createElement('option');
            opt.value = m._id;
            opt.textContent = m.name || m._id;
            groupSelectEl.appendChild(opt);
        });
        var newGroupOpt = document.createElement('option');
        newGroupOpt.value = '__new__';
        newGroupOpt.textContent = '+ Create a new group';
        groupSelectEl.appendChild(newGroupOpt);
        if (groupSelectEl.options.length === 1) { groupSelectEl.value = '__new__'; groupRowEl.style.display = ''; }
        groupSelectEl.addEventListener('change', function () {
            groupRowEl.style.display = (groupSelectEl.value === '__new__') ? '' : 'none';
            validate();
        });
        window.showModal('xxAddAgentModal', 'idx_dlgOkButton', function () {
            var type = document.getElementById('ntAgentType').value;
            var linuxsubtype = (type === 'linux') ? document.getElementById('ntLinuxSubtype').value : null;
            var host = document.getElementById('ntSshHost').value.trim();
            var username = document.getElementById('ntSshUser').value.trim();
            var password = document.getElementById('ntSshPassword').value;
            var rootusername = '';
            var rootpassword = '';
            if (type === 'linux' && linuxsubtype === 'gui') {
                rootusername = document.getElementById('ntRootUser').value.trim();
                rootpassword = document.getElementById('ntRootPassword').value;
            }
            if (!host || !username || !password) return;
            // Map to agentless type the server understands.
            var deviceType = type; // 'windows' | 'linux' | 'network'
            var addToMesh = function (mesh) {
                if (mesh) addLocalSshDevice(mesh._id, host, host, 0, deviceType, username, password, { linuxsubtype: linuxsubtype, rootusername: rootusername, rootpassword: rootpassword });
            };
            var groupVal = groupSelectEl ? groupSelectEl.value : '';
            if (groupVal === '__new__') {
                var gname = document.getElementById('ntNewGroupName').value.trim();
                if (!gname) return;
                createGroup(gname, addToMesh);
            } else if ((window.meshes || {})[groupVal]) {
                addToMesh(window.meshes[groupVal]);
            }
        });
        var typeSelect = document.getElementById('ntAgentType');
        var linuxSubtypeRow = document.getElementById('ntLinuxSubtypeRow');
        var rootCredRow = document.getElementById('ntRootCredRow');
        var ok = document.getElementById('idx_dlgOkButton');
        var validate = function () {
            var type = typeSelect && typeSelect.value;
            var isLinux = (type === 'linux');
            var linuxsubtype = isLinux && document.getElementById('ntLinuxSubtype') ? document.getElementById('ntLinuxSubtype').value : null;
            if (linuxSubtypeRow) linuxSubtypeRow.style.display = isLinux ? '' : 'none';
            if (rootCredRow) rootCredRow.style.display = (isLinux && linuxsubtype === 'gui') ? '' : 'none';
            var h = document.getElementById('ntSshHost');
            var u = document.getElementById('ntSshUser');
            var pw = document.getElementById('ntSshPassword');
            var gs = document.getElementById('ntAgentGroup');
            var gn = document.getElementById('ntNewGroupName');
            var groupOk = gs && ((gs.value !== '__new__') || (gn && gn.value.trim()));
            // Root cred is optional; only host/username/password are mandatory.
            if (ok) { ok.disabled = !(groupOk && h && u && pw && h.value.trim() && u.value.trim() && pw.value); ok.value = 'Add device'; ok.textContent = ok.value; }
        };
        ['ntAgentType', 'ntLinuxSubtype', 'ntSshHost', 'ntSshUser', 'ntSshPassword', 'ntRootUser', 'ntRootPassword', 'ntNewGroupName'].forEach(function (id) {
            var el = document.getElementById(id);
            if (el) el.addEventListener('input', validate);
            if (el && el.tagName === 'SELECT') el.addEventListener('change', validate);
        });
        validate();
        var first = document.getElementById('ntAgentType');
        if (first) first.focus();
    }
    function installAddAgentFlow() {
        if (!document.body || document.body.classList.contains('login') || document.getElementById('ntAddSshDevice')) return;
        var controls = document.querySelectorAll('button, input[type="button"], input[type="submit"], a');
        for (var i = 0; i < controls.length; i++) {
            var control = controls[i];
            var label = (control.innerText || control.value || control.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().toLowerCase();
            if (label !== 'add agent' || control.getAttribute('data-nt-add-agent-flow') === '1') continue;
            control.setAttribute('data-nt-add-agent-flow', '1');
            control.addEventListener('click', function (event) {
                if (window.ntBypassAddAgent) { window.ntBypassAddAgent = false; return; }
                event.preventDefault(); event.stopImmediatePropagation();
                openAddAgentFlow(this);
            }, true);
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installAddAgentFlow);
    else installAddAgentFlow();
    window.setTimeout(installAddAgentFlow, 1200);
    window.setInterval(installAddAgentFlow, 2500);
}());

/* My Server disk statistic. The native server stats stream already carries
 * CPU and memory values; this adds a matching disk ring without replacing the
 * native stats view or changing its permission model. */
(function () {
    'use strict';

    function ntDiskFormatBytes(value) {
        var bytes = Number(value) || 0;
        if (bytes < 1024) return bytes.toFixed(0) + ' B';
        var units = ['Kb', 'Mb', 'Gb', 'Tb'];
        var unit = -1;
        do { bytes = bytes / 1024; unit++; } while (bytes >= 1024 && unit < units.length - 1);
        return bytes.toFixed(bytes >= 100 || unit === 0 ? 0 : 1) + ' ' + units[unit];
    }

    function ntDrawDiskRing(canvas, usedRatio) {
        if (!canvas || typeof canvas.getContext !== 'function') return;
        var ctx = canvas.getContext('2d');
        if (!ctx) return;
        var size = 64;
        canvas.width = size;
        canvas.height = size;
        ctx.clearRect(0, 0, size, size);
        ctx.lineWidth = 8;
        ctx.lineCap = 'butt';
        ctx.strokeStyle = '#394b61';
        ctx.beginPath();
        ctx.arc(32, 32, 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = usedRatio >= 0.9 ? '#ff6b6b' : '#70d27c';
        ctx.beginPath();
        ctx.arc(32, 32, 22, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * Math.max(0, Math.min(1, usedRatio))));
        ctx.stroke();
    }

    function ntEnsureDiskView() {
        var stats = document.getElementById('serverStats');
        var memory = document.getElementById('serverMemoryChartView');
        if (!stats || !memory || document.getElementById('serverDiskChartView')) return;
        var view = document.createElement('div');
        view.id = 'serverDiskChartView';
        view.style.display = 'inline-block';
        view.style.marginLeft = '24px';
        view.style.verticalAlign = 'top';
        view.innerHTML = '<div class="chartViewCanvas" style="height:40px;text-align:center"><canvas id="serverDiskChart" style="display:inline-block;box-sizing:border-box;height:40px;width:40px" width="64" height="64"></canvas></div>' +
            '<div class="chartViewText" id="serverDiskChartText"><div style="margin-bottom:5px">Disk Usage</div><div>Waiting for disk data…</div></div>';
        var table = document.getElementById('serverStatsTable');
        stats.insertBefore(view, table || null);
    }

    function ntRenderDiskStats(message) {
        if (!message) return;
        var total = Number(message.disktotal || message.diskTotalBytes || 0);
        var free = Number(message.diskfree || message.diskFreeBytes || 0);
        if (!(total > 0) || !(free >= 0)) return;
        ntEnsureDiskView();
        var text = document.getElementById('serverDiskChartText');
        var canvas = document.getElementById('serverDiskChart');
        var used = Math.max(0, total - Math.min(total, free));
        var usedRatio = total > 0 ? used / total : 0;
        ntDrawDiskRing(canvas, usedRatio);
        if (text) {
            text.innerHTML = '<div style="margin-bottom:5px">Disk Usage</div><div><b>' + ntDiskFormatBytes(free) + '</b> free, <b>' + ntDiskFormatBytes(total) + '</b> total <span title="Disk used percentage">(' + (usedRatio * 100).toFixed(1) + '% used)</span></div>';
            if (message.diskpath) text.setAttribute('title', message.diskpath);
        }
    }

    function ntHandleServerMessage(message) {
        if (message && message.action === 'serverstats') {
            window.ntServerStats = message;
            window.ntServerStatsAt = Date.now();
            ntRenderDiskStats(message);
        }
    }
    function ntBindServer(server) {
        if (!server || typeof server.send !== 'function') return;
        if (typeof window.ntRegisterServerMessageHandler === 'function') window.ntRegisterServerMessageHandler(ntHandleServerMessage, server);
    }

    function ntHookServerStats() {
        // MeshCentral keeps its control object in a script-local variable. Wrap
        // the factory so the disk listener still receives serverstats messages
        // even when window.meshserver is not exposed.
        if (typeof window.MeshServerCreateControl === 'function' && window.__ntDiskServerFactory !== true) {
            var createServer = window.MeshServerCreateControl;
            window.MeshServerCreateControl = function () {
                var server = createServer.apply(this, arguments);
                window.setTimeout(function () { ntBindServer(server); }, 0);
                return server;
            };
            window.__ntDiskServerFactory = true;
        }
        ntBindServer(window.meshserver);
    }

    function ntInstallDiskStatistic() {
        if (!document.body || document.body.classList.contains('login')) return;
        ntEnsureDiskView();
        ntHookServerStats();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ntInstallDiskStatistic);
    else ntInstallDiskStatistic();
    window.setInterval(ntInstallDiskStatistic, 1500);
}());

/* Accessibility labels only. Native MeshCentral click handlers remain unchanged. */
(function () {
    'use strict';

    var navigationLabels = {
        LeftMenuMyDevices: 'My Devices',
        LeftMenuMyAccount: 'Account',
        LeftMenuMyEvents: 'Summary',
        LeftMenuMyFiles: '',
        LeftMenuMyUsers: 'Users Account',
        LeftMenuMyServer: 'My Server',
        LeftMenuRecordedEvents: 'Session Audit',
        LeftMenuSessionPolicy: 'Session Policy',
        LeftMenuLiveSessions: 'Live Sessions',
        LeftMenuVault: 'Credential Vault',
        LeftMenuAccess: 'Access Control',
        LeftMenuSettings: 'Settings'
    };
    var activeNavId = null;
    var lockedNavId = null; // set while a custom panel owns the highlight

    function syncActiveNavigation(clickedId) {
        // When an explicit id is passed, treat it as the sole active item and
        // own the native MeshCentral highlight too (so the old item never stays
        // lit). When no id is passed, re-derive from MeshCentral's own
        // 'lbbuttonsel' so native clicks (My Devices, My Users, etc.) still win,
        // but only after the caller clears any stale custom highlight.
        if (clickedId) {
            lockedNavId = clickedId;
            activeNavId = clickedId;
            Object.keys(navigationLabels).forEach(function (id) {
                var item = document.getElementById(id);
                if (!item) return;
                if (id === 'LeftMenuMyFiles') { item.style.display = 'none'; return; }
                var on = (id === activeNavId);
                item.classList.toggle('nt-active', on);
                item.classList.toggle('lbbuttonsel', on);
                item.classList.toggle('lbbuttonsel2', on);
                item.classList.toggle('is-active', on);
            });
            return;
        }
        // A custom panel owns the highlight: keep re-applying it against the
        // native re-render ticker until the panel is closed.
        if (lockedNavId != null) {
            var owned = lockedNavId;
            lockedNavId = null;
            syncActiveNavigation(owned);
            return;
        }
        // No explicit id: follow MeshCentral's native highlight, and mirror it
        // onto our custom 'nt-active' marker without clobbering the native class.
        var nativeActive = null;
        Object.keys(navigationLabels).some(function (id) {
            var candidate = document.getElementById(id);
            if (candidate && candidate.classList.contains('lbbuttonsel')) { nativeActive = id; return true; }
            return false;
        });
        activeNavId = nativeActive;
        Object.keys(navigationLabels).forEach(function (id) {
            var item = document.getElementById(id);
            if (!item) return;
            if (id === 'LeftMenuMyFiles') { item.style.display = 'none'; return; }
            item.classList.toggle('nt-active', id === nativeActive);
        });
    }

    // Expose the single source-of-truth highlighter so the Live Sessions and
    // Session Policy panels reuse it rather than maintaining their own copies
    // (which were the cause of the "old item stays highlighted" clash).
    window.ntSyncActiveNav = function (id) {
        // Force-clear the native highlight everywhere first, then highlight the
        // requested item so custom panels win over a lingering native selection.
        syncActiveNavigation(id);
    };
    window.ntClearActiveNav = function () { lockedNavId = null; activeNavId = null; syncActiveNavigation(); };

    function labelNativeNavigation() {
        if (!document.body || document.body.classList.contains('login')) return;
        installRecordedEventsEntry();
        var adminView = (window.userinfo != null) && (window.userinfo.siteadmin != null) && (Number(window.userinfo.siteadmin) === 0xFFFFFFFF);
        var devicesLabel = adminView ? 'All Devices' : 'My Devices';
        Object.keys(navigationLabels).forEach(function (id) {
            var control = document.getElementById(id);
            if (!control) return;
            if (id === 'LeftMenuMyFiles') { control.style.display = 'none'; return; }
            var label = (id === 'LeftMenuMyDevices') ? devicesLabel : navigationLabels[id];
            control.title = label;
            control.setAttribute('aria-label', label);
            if (control.getAttribute('data-nt-nav-bound') !== '1') {
                control.setAttribute('data-nt-nav-bound', '1');
                control.addEventListener('click', function () { syncActiveNavigation(id); }, false);
            }
        });
        var topDevices = document.getElementById('MainMenuMyDevices');
        if (topDevices) { topDevices.textContent = devicesLabel; topDevices.setAttribute('aria-label', devicesLabel); }
        var mobileDevices = document.querySelector('#userDropdownMenu [data-action="devices"] span');
        if (mobileDevices) mobileDevices.textContent = devicesLabel;
        var topFiles = document.getElementById('MainMenuMyFiles');
        if (topFiles) topFiles.style.display = 'none';
        var topServer = document.getElementById('MainMenuMyServer');
        if (topServer) { topServer.textContent = 'My Server'; topServer.setAttribute('aria-label', 'My Server'); }
        var terms = document.getElementById('termsLinkFooter');
        if (terms) terms.style.display = 'none';
        syncActiveNavigation();
    }

    /* MeshCentral's recording screen is its authenticated, server-side
       viewer. This entry exposes it directly in the NT navigation without
       duplicating recordings or bypassing the native access controls. */
    function installRecordedEventsEntry() {
        var existing = document.getElementById('LeftMenuRecordedEvents');
        if (!existing) {
            var reference = document.getElementById('LeftMenuMyEvents');
            if (!reference || !reference.parentNode) return;
            existing = document.createElement('a');
            existing.id = 'LeftMenuRecordedEvents';
            existing.className = 'nav-link text-center text-white';
            existing.href = '#';
            existing.setAttribute('data-target', 'recorded-events');
            existing.innerHTML = '<i class="fa-solid fa-video me-2"></i>';
            reference.parentNode.insertBefore(existing, reference.nextSibling);
        }
        existing.title = navigationLabels.LeftMenuRecordedEvents;
        existing.setAttribute('aria-label', navigationLabels.LeftMenuRecordedEvents);
        if (existing.getAttribute('data-nt-recordings-bound') !== '1') {
            existing.setAttribute('data-nt-recordings-bound', '1');
            existing.addEventListener('click', function (event) {
                event.preventDefault();
                syncActiveNavigation('LeftMenuRecordedEvents');
                if (typeof window.go === 'function') window.go(52, event);
            });
            existing.addEventListener('keydown', function (event) {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    syncActiveNavigation('LeftMenuRecordedEvents');
                    if (typeof window.go === 'function') window.go(52, event);
                }
            });
        }

        var title = document.querySelector('#p52title .fs-4');
        if (title) title.textContent = 'Session Audit';
        var panel = document.getElementById('p52');
        if (panel && !document.getElementById('ntRecordedEventsIntro')) {
            var intro = document.createElement('div');
            intro.id = 'ntRecordedEventsIntro';
            intro.className = 'nt-recorded-events-intro';
            intro.textContent = 'Replay recorded sessions and inspect connection metadata, terminal input/output and activity events.';
            var toolbar = panel.querySelector('.pTable');
            if (toolbar) panel.insertBefore(intro, toolbar);
        }
        if (panel) installSessionAuditWorkspace(panel);
    }

    var auditState = {
        signature: '',
        selectedFile: '',
        selectedWeb: null,
        activeTab: 'replay',
        analysis: {},
        replayCache: {},
        metaMap: {},
        metaLoadedAt: 0,
        metaPending: false,
        messageBound: false
    };

    function auditEscape(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function auditProtocol(rowText) {
        // Check the precise protocol suffix first. The recordings table renders
        // protocol 2 as " - Desktop Session", so a desktop recording must win
        // even when the device sits inside a mesh named "SSH Devices" (which
        // would otherwise trip the generic "ssh" match below).
        if (/Desktop Session|Remote Desktop|\bRDP\b/i.test(rowText)) return 'Desktop';
        if (/Terminal Session|Web-SSH|SSH-TERM|PowerShell|User Shell|\bssh\b|shell/i.test(rowText)) return 'SSH';
        return 'Session';
    }

    // Streamed-browser recordings are published with meshname "Web Applications"
    // and the application as name, so the native recordings table renders
    // "Web Applications - <app> - <user> - Desktop Session". Parse that back out
    // and group the recording under Web with Guacamole visual replay.
    function auditBrowserSid(file) {
        var m = /-([a-f0-9]{16})\.mcrec$/i.exec(String(file || ''));
        return m ? m[1].toLowerCase() : '';
    }

    function auditBrowserAppName(rowText, username) {
        var marker = 'Web Applications - ';
        var idx = rowText.indexOf(marker);
        if (idx < 0) return '';
        var rest = rowText.substring(idx + marker.length);
        var suffix = (username && username !== 'Unknown user') ? (' - ' + username + ' - Desktop Session') : ' - Desktop Session';
        var at = rest.indexOf(suffix);
        if (at >= 0) return rest.substring(0, at).trim();
        var end = rest.indexOf(' - Desktop Session');
        if (end >= 0) return rest.substring(0, end).trim();
        return rest.trim();
    }

    // A streamed-browser session is written both to the web-activity log and as
    // a native Guacamole recording. Prefer the recording entry (it carries the
    // video replay, metadata, keystrokes and activity) and hide the duplicate
    // activity row; unrecorded/legacy browser sessions remain visible.
    function auditFilterWebSessions(webSessions, recordings) {
        var covered = {};
        (recordings || []).forEach(function (item) {
            if (item && item.browserRecording && item.webSessionSid) covered[item.webSessionSid] = true;
        });
        return (webSessions || []).filter(function (session) {
            if (session == null) return false;
            if ((session.ua === 'streamed-browser') && covered[String(session.sid || '').toLowerCase()]) return false;
            return true;
        });
    }

    function readNativeRecordings(panel) {
        var rows = panel.querySelectorAll('#p52recordings tbody tr');
        var dateLabel = '';
        var recordings = [];
        Array.prototype.forEach.call(rows, function (row) {
            if (row.querySelector('.userTableHeader')) {
                dateLabel = row.textContent.replace(/\s+/g, ' ').trim();
                return;
            }
            var play = row.querySelector('a[href*="player.htm"][href*="stream="]');
            if (!play) return;
            var cells = row.querySelectorAll('td');
            var href = play.getAttribute('href') || '';
            var file = '';
            try { file = new URL(href, window.location.href).searchParams.get('stream') || ''; } catch (ignore) { }
            var meta = (auditState.metaMap && auditState.metaMap[file]) ? auditState.metaMap[file] : null;
            var deviceLink = row.querySelector('a[onclick^="gotoDevice"]');
            var userLink = row.querySelector('a[onclick^="gotoUser"]');
            var rowText = row.textContent.replace(/\s+/g, ' ').trim();
            var username = userLink ? userLink.textContent.trim() : 'Unknown user';
            if (meta && meta.username && (username === 'Unknown user' || !userLink)) username = meta.username;
            var metaBrowser = !!(meta && (meta.ntbrowser === true || (meta.nodeid && meta.nodeid.indexOf('browser/') === 0)));
            var isBrowserRow = (rowText.indexOf('Web Applications - ') >= 0) || metaBrowser;
            var browserApp = isBrowserRow ? auditBrowserAppName(rowText, username) : '';
            if (isBrowserRow && !browserApp && meta && meta.devicename) browserApp = meta.devicename;
            var deviceName = 'Unknown device';
            if (isBrowserRow) deviceName = browserApp || (meta && meta.devicename) || 'Web application';
            else if (deviceLink) deviceName = deviceLink.textContent.trim();
            else if (meta && meta.devicename) deviceName = meta.devicename;
            var recording = {
                file: file,
                href: href,
                date: dateLabel,
                time: cells[1] ? cells[1].textContent.trim() : '',
                duration: cells[2] ? cells[2].textContent.trim() : '',
                size: cells[3] ? cells[3].textContent.trim() : '',
                device: deviceName,
                username: username,
                protocol: isBrowserRow ? 'Web' : auditProtocol(rowText),
                browserRecording: isBrowserRow,
                browserApp: browserApp || '',
                guiReplay: isBrowserRow,
                webSessionSid: isBrowserRow ? auditBrowserSid(file) : '',
                row: row
            };
            recordings.push(recording);
        });
        return recordings;
    }

    function auditInitials(name) {
        var bits = String(name || '?').split(/[\s@._-]+/).filter(Boolean);
        return ((bits[0] || '?').charAt(0) + (bits[1] || '').charAt(0)).toUpperCase();
    }

    function auditTimeLabel(seconds) {
        var value = Math.max(0, Number(seconds) || 0);
        var hours = Math.floor(value / 3600);
        var minutes = Math.floor((value % 3600) / 60);
        var secs = Math.floor(value % 60);
        return (hours ? String(hours).padStart(2, '0') + ':' : '') + String(minutes).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
    }

    function findAuditRecording(recordings, file) {
        for (var i = 0; i < recordings.length; i++) if (recordings[i].file === file) return recordings[i];
        return recordings[0] || null;
    }

    function auditRecordingFormatLabel(recording, metadata, format) {
        if (format && typeof format === 'object' && format.label) return format.label;
        if (typeof format === 'string' && format) return format;
        metadata = metadata || {};
        var file = String((recording && recording.file) || '');
        var extMatch = /\.([a-z0-9]+)$/i.exec(file);
        var ext = extMatch ? ('.' + extMatch[1].toLowerCase()) : '';
        var rf = String(metadata.recordformat || '').toLowerCase();
        var isBrowser = (metadata.ntbrowser === true) || (typeof metadata.nodeid === 'string' && metadata.nodeid.indexOf('browser/') === 0);
        if (ext === '.mcrec' || metadata.magic === 'MeshCentralRelaySession') {
            if (isBrowser) return 'MeshCentral .mcrec — streamed browser screen replay (Guacamole instructions + metadata)';
            if (rf === 'guacamole') return 'MeshCentral .mcrec — desktop screen replay (Guacamole instructions + metadata)';
            if (rf === 'ssh' || Number(metadata.protocol) === 11 || Number(metadata.protocol) === 1) return 'MeshCentral .mcrec — terminal session recording (metadata + terminal input/output)';
            if (Number(metadata.protocol) === 2) return 'MeshCentral .mcrec — desktop screen-draw replay (metadata + screen/input events)';
            return 'MeshCentral .mcrec — replay container (metadata + screen/terminal events)';
        }
        if (ext === '.mp4') return 'MP4 video recording (.mp4)';
        if (ext === '.webm') return 'WebM video recording (.webm)';
        if (ext === '.mkv') return 'Matroska video recording (.mkv)';
        return 'Unknown recording format' + (ext ? (' (' + ext + ')') : '');
    }

    function auditMetadataRows(recording, metadata, format) {
        metadata = metadata || {};
        var protocolNames = {
            1: 'MeshCentral Terminal', 2: 'MeshCentral Desktop', 6: 'Admin PowerShell',
            8: 'User Shell', 9: 'User PowerShell', 100: 'Intel AMT WSMAN',
            101: 'Intel AMT Redirection', 102: 'Intel AMT KVM', 11: 'Web-SSH (SSH-TERM)'
        };
        var protocolName = protocolNames[metadata.protocol] || recording.protocol;
        if ((metadata.ntbrowser === true) || (typeof metadata.nodeid === 'string' && metadata.nodeid.indexOf('browser/') === 0)) protocolName = 'Web application (streamed browser)';
        var rows = [
            ['Status', 'Completed'],
            ['User', metadata.username || recording.username],
            ['Device', metadata.devicename || recording.device],
            ['Protocol', protocolName],
            ['Recording format', auditRecordingFormatLabel(recording, metadata, format)],
            ['Started', metadata.time || (recording.date + ' ' + recording.time)],
            ['Duration', recording.duration],
            ['Source address', metadata.ipaddr1 || 'Available after the recording loads'],
            ['Target address', metadata.ipaddr2 || 'Available after the recording loads'],
            ['Session ID', metadata.sessionid || 'Available after the recording loads'],
            ['Recording size', recording.size],
            ['Integrity', 'Native MeshCentral recording']
        ];
        return rows.map(function (item) {
            return '<div class="nt-audit-meta-row"><dt>' + auditEscape(item[0]) + '</dt><dd>' + auditEscape(item[1]) + '</dd></div>';
        }).join('');
    }

    function auditActivityHtml(recording, analysis) {
        var items = analysis && analysis.activity ? analysis.activity : [
            { offset: 0, title: 'Session started', detail: recording.username + ' connected to ' + recording.device },
            { offset: null, title: 'Recording finalized', detail: recording.duration + ' recorded · ' + recording.size }
        ];
        return items.map(function (item) {
            var stamp = item.offset == null ? recording.duration : auditTimeLabel(item.offset);
            return '<li class="nt-audit-event"><time>' + auditEscape(stamp) + '</time><span class="nt-audit-event-dot"></span>' +
                '<div><strong>' + auditEscape(item.title) + '</strong><p>' + auditEscape(item.detail || '') + '</p></div></li>';
        }).join('');
    }

    /* MeshCentral's stock player has no protocol-11 renderer and therefore
       leaves its controls disabled for browser Web-SSH recordings.  The SSH
       relay is encrypted by design, so the audit events captured at the
       terminal boundary are the replay source. */
    function sshReplayMarkup() {
        return '<div class="nt-ssh-replay"><div class="nt-ssh-replay-toolbar">' +
            '<button type="button" data-ssh-replay-play>Play</button><button type="button" data-ssh-replay-pause>Pause</button><button type="button" data-ssh-replay-restart>Restart</button>' +
            '<label>Speed <select data-ssh-replay-speed><option value="0.25">1/4×</option><option value="0.5">1/2×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option></select></label><span data-ssh-replay-time>00:00</span></div>' +
            '<pre class="nt-ssh-replay-screen" data-ssh-replay-screen>Loading audit stream…</pre></div>';
    }

    // Domain URL prefix ('' for the default domain, '/domain/' otherwise). The
    // template exposes window.domainUrl; fall back to the page's own directory.
    function ntDomainBase() {
        if (typeof window.domainUrl === 'string' && window.domainUrl) return window.domainUrl;
        var p = window.location.pathname;
        var i = p.lastIndexOf('/');
        return p.substring(0, i + 1);
    }

    function guiReplayUrl(file, speed) {
        return window.location.origin + ntDomainBase() + 'guacamole-replay.htm?file=' + encodeURIComponent(file) + '&speed=' + (speed || 1);
    }

    // Read-only visual desktop replay. The iframe is resolved asynchronously
    // once the recording metadata is known:
    //   * Guacamole recordings (Linux/RDP agentless sessions) load
    //     guacamole-replay.htm, which replays the recorded Guacamole
    //     instructions through guacamole-common-js.
    //   * Native MeshCentral desktop recordings (Windows MeshAgent sessions)
    //     load the stock player.htm, which replays the agent KVM stream.
    function guiReplayMarkup(recording) {
        return '<div class="nt-gui-replay"><div class="nt-gui-replay-toolbar">' +
            '<label data-gui-replay-speed-wrap><i class="fa-solid fa-gauge-high"></i> Speed <select data-gui-replay-speed><option value="0.25">1/4×</option><option value="0.5">1/2×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option></select></label>' +
            '<span class="nt-gui-replay-hint" data-gui-replay-hint>Visual desktop replay — screen, keyboard and mouse activity captured from the session</span>' +
            '</div><iframe title="Desktop session replay" loading="eager" data-gui-replay-frame></iframe></div>';
    }

    function decodeAuditRecording(buffer) {
        var view = new DataView(buffer), pointer = 0, metadata = null, events = [], last = {};
        var decoder = new TextDecoder('utf-8', { fatal: false });
        function readTime(at) { var value = 0; for (var i = 0; i < 6; i++) value = value * 256 + view.getUint8(at + i); return value; }
        while (pointer + 16 <= view.byteLength) {
            var type = view.getInt16(pointer), flags = view.getInt16(pointer + 2), size = view.getUint32(pointer + 4), time = readTime(pointer + 10);
            if (size < 0 || pointer + 16 + size > view.byteLength) break;
            var bytes = new Uint8Array(buffer, pointer + 16, size);
            if (type === 1) { try { metadata = JSON.parse(decoder.decode(bytes)); } catch (ignore) { } }
            if (type === 2 && (flags & 2) !== 0) {
                var text = decoder.decode(bytes), event = null;
                try { event = JSON.parse(text); } catch (ignore2) { }
                if (event && event.type === 'nt-audit-event' && (event.kind === 'input' || event.kind === 'output' || event.kind === 'resize' || event.kind === 'idle' || event.kind === 'policy')) {
                    var dedupe = String(event.ts || time) + '|' + event.kind + '|' + String(event.text || '');
                    if (!last[dedupe]) { last[dedupe] = true; events.push({ time: time, ts: event.ts || time, kind: event.kind, text: String(event.text || ''), cols: event.cols, rows: event.rows }); }
                }
            }
            pointer += 16 + size;
        }
        events.sort(function (a, b) { return a.time - b.time; });
        var start = metadata && metadata.time ? Date.parse(metadata.time) : (events[0] ? events[0].time : Date.now());
        events.forEach(function (event) { event.offset = Math.max(0, (event.time - (events[0] ? events[0].time : event.time)) / 1000); });
        return { metadata: metadata || {}, events: events, duration: events.length ? events[events.length - 1].offset : 0 };
    }

    // Render terminal keystrokes as human-readable audit text (Enter, Tab, arrows, etc.).
    function describeKeys(text) {
        if (text == null) return '';
        text = String(text);
        var out = '';
        var arrows = { '[A': 'Up', '[B': 'Down', '[C': 'Right', '[D': 'Left', 'OA': 'Up', 'OB': 'Down', 'OC': 'Right', 'OD': 'Left', '[H': 'Home', '[F': 'End', '[2~': 'Insert', '[3~': 'Delete', '[5~': 'PageUp', '[6~': 'PageDown' };
        for (var i = 0; i < text.length; i++) {
            var ch = text.charAt(i), code = text.charCodeAt(i);
            if (ch === '\r' || ch === '\n') out += '[Enter]';
            else if (ch === '\t') out += '[Tab]';
            else if (ch === '\x7f' || ch === '\b') out += '[Backspace]';
            else if (ch === '\x1b') {
                var rest = text.substr(i + 1, 3);
                if (rest.charAt(0) === '[' || rest.charAt(0) === 'O') {
                    var name = arrows[rest] || arrows[rest.slice(0, 2)];
                    if (name) { out += '[' + name + ']'; i += rest.length; continue; }
                    out += '[Esc]'; i += 1; continue;
                }
                out += '[Esc]';
            } else if (code < 32) out += '[Ctrl+' + String.fromCharCode(64 + code) + ']';
            else out += ch;
        }
        return out;
    }

    // Render remote output into readable audit text (strip ANSI control sequences).
    function describeOutput(text) {
        if (text == null) return '';
        var clean = String(text)
            .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
            .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
        if (clean.length > 240) clean = clean.slice(0, 240) + '...';
        return clean || '(no visible output)';
    }

    function initSshReplay(detail, recording) {
        var player = detail.querySelector('.nt-ssh-replay');
        if (!player || player.getAttribute('data-loaded') === '1') return;
        player.setAttribute('data-loaded', '1');
        var screen = player.querySelector('[data-ssh-replay-screen]'), timeLabel = player.querySelector('[data-ssh-replay-time]');
        var state = { stream: null, index: 0, timer: null, started: 0, elapsed: 0, speed: 1, text: '' };
        function label(seconds) { var s = Math.max(0, Math.floor(seconds)), m = Math.floor(s / 60); return String(m).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
        function render() {
            if (state.text) screen.textContent = state.text;
            else if (!state.stream) screen.textContent = 'Loading audit stream…';
            else if (state.stream.events.length === 0) screen.textContent = 'This recording contains no keyboard or terminal event blocks.';
            else screen.textContent = 'Press Play to replay the captured keyboard input and terminal output.';
            timeLabel.textContent = label(state.elapsed);
        }
        function appendEvent(event) {
            // The live terminal is driven by server echo: the device echoes each
            // keystroke back as an 'output' event. Rendering both the 'input'
            // (typed) event and the echoed 'output' produced the same character
            // twice on the replay screen. Render only the output stream (echo +
            // command results) on the video; typed keystrokes remain captured in
            // the Activity timeline and Transcript tabs.
            if (event.kind === 'output') state.text += event.text;
            render();
        }
        function stop() { if (state.timer) { clearInterval(state.timer); state.timer = null; } }
        function tick() {
            if (!state.stream) return;
            state.elapsed = Math.min(state.stream.duration, state.elapsed + (50 / 1000) * state.speed);
            while (state.index < state.stream.events.length && state.stream.events[state.index].offset <= state.elapsed) appendEvent(state.stream.events[state.index++]);
            if (state.index >= state.stream.events.length) stop();
            render();
        }
        function play() { if (!state.stream || state.timer) return; state.started = Date.now(); state.timer = setInterval(tick, 50); }
        function restart() { stop(); state.index = 0; state.elapsed = 0; state.text = ''; render(); }
        player.querySelector('[data-ssh-replay-play]').addEventListener('click', play);
        player.querySelector('[data-ssh-replay-pause]').addEventListener('click', stop);
        player.querySelector('[data-ssh-replay-restart]').addEventListener('click', restart);
        player.querySelector('[data-ssh-replay-speed]').addEventListener('change', function (event) { state.speed = Number(event.target.value) || 1; });
        function downloadRecording(file, done, fail) {
            var request = new XMLHttpRequest();
            request.open('GET', '/ntaudit.ashx?file=' + encodeURIComponent(file), true);
            request.responseType = 'json';
            request.timeout = 10000;
            request.onload = function () { if (request.status >= 200 && request.status < 300 && request.response) done(request.response); else fail(new Error('Audit stream failed (' + request.status + ')')); };
            request.onerror = function () { fail(new Error('Audit stream failed')); };
            request.ontimeout = function () { fail(new Error('Audit stream timed out')); };
            request.send();
        }
        downloadRecording(recording.file, function (auditData) {
            state.stream = { metadata: auditData.metadata || {}, events: auditData.events || [], duration: 0 };
            state.stream.events.forEach(function (event) { state.stream.duration = Math.max(state.stream.duration, Number(event.offset) || 0); });
            state.stream.duration = Math.max(state.stream.duration, Number(String(recording.duration).replace(/[^0-9]/g, '')) || 0);
            var isDesktop = Number(state.stream.metadata.protocol) === 2;
            var protocolLabel = isDesktop ? 'Desktop' : 'Web-SSH (SSH-TERM)';
            var transcriptLabel = isDesktop ? 'Recorded desktop input' : 'Terminal replay stream';
            var transcript = state.stream.events.filter(function (event) { return event.kind === 'input' || event.kind === 'output'; }).map(function (event) { return event.kind === 'input' ? '[typed] ' + event.text : event.text; }).join('');
            var activity = [{ offset: 0, title: 'Session started', detail: (state.stream.metadata.username || recording.username) + ' connected to ' + (state.stream.metadata.devicename || recording.device) }];
            state.stream.events.forEach(function (event) { if (event.kind === 'input') activity.push({ offset: event.offset, title: 'Keyboard input', detail: 'Typed: ' + describeKeys(event.text) }); else if (event.kind === 'output') activity.push({ offset: event.offset, title: 'Terminal output', detail: describeOutput(event.text) }); else if (event.kind === 'idle') activity.push({ offset: event.offset, title: 'Idle timeout', detail: event.text || 'Disconnected by session policy' }); else if (event.kind === 'policy') activity.push({ offset: event.offset, title: 'Policy enforcement', detail: event.text || 'Restricted action' }); });
            activity.push({ offset: state.stream.duration, title: 'Session ended', detail: 'Recording finalized and available for audit' });
            auditState.analysis[recording.file] = { metadata: state.stream.metadata, format: auditData.format || null, protocol: protocolLabel, transcriptLabel: transcriptLabel, transcript: transcript, lines: state.stream.events.length, activity: activity };
            render();
            updateAuditAnalysisPanels(document.getElementById('ntSessionAuditWorkspace'), readNativeRecordings(document.getElementById('p52')), auditState.analysis[recording.file]);
        }, function (error) { screen.textContent = 'Unable to load the SSH replay: ' + error.message; });
    }

    // Wire the GUI (visual) desktop replay iframe and load the same audit event
    // stream used by the SSH replay so the Transcript / Activity / Metadata tabs
    // still show keystroke evidence for desktop sessions.
    function initGuiReplay(detail, recording) {
        var frame = detail.querySelector('[data-gui-replay-frame]');
        if (!frame) return;
        var speedWrap = detail.querySelector('[data-gui-replay-speed-wrap]');
        var speed = detail.querySelector('[data-gui-replay-speed]');
        var hint = detail.querySelector('[data-gui-replay-hint]');

        function nativeReplayUrl(file) {
            return window.location.origin + ntDomainBase() + 'player.htm?stream=' + encodeURIComponent(file) + '&autoplay=1';
        }

        function setReplay(info) {
            if (frame.getAttribute('data-replay-src') !== info.url) {
                frame.setAttribute('data-replay-src', info.url);
                frame.src = info.url;
            }
            if (info.native) {
                if (hint) hint.textContent = 'Native desktop replay — screen frames and input captured by the MeshAgent';
                if (speedWrap) speedWrap.style.display = 'none';
            } else {
                if (hint) hint.textContent = (recording.protocol === 'Web') ? 'Visual web-application replay — screen, keyboard and mouse activity captured from the session' : 'Visual desktop replay — screen, keyboard and mouse activity captured from the session';
                if (speed) {
                    speed.onchange = function () {
                        setReplay({ url: guiReplayUrl(recording.file, Number(speed.value) || 1), native: false });
                    };
                }
            }
        }

        var cached = auditState.replayCache[recording.file];
        if (cached) { setReplay(cached); return; }

        if (detail.getAttribute('data-audit-loaded') === recording.file) return;
        detail.setAttribute('data-audit-loaded', recording.file);

        var request = new XMLHttpRequest();
        request.open('GET', '/ntaudit.ashx?file=' + encodeURIComponent(recording.file), true);
        request.responseType = 'json';
        request.timeout = 10000;
        request.onload = function () {
            if (request.status < 200 || request.status >= 300 || !request.response) return;
            var auditData = request.response;
            var stream = { metadata: auditData.metadata || {}, events: auditData.events || [], duration: 0 };
            stream.events.forEach(function (event) { stream.duration = Math.max(stream.duration, Number(event.offset) || 0); });
            stream.duration = Math.max(stream.duration, Number(String(recording.duration).replace(/[^0-9]/g, '')) || 0);

            // Guacamole recordings carry recordformat:"guacamole" and replay
            // through guacamole-replay.htm. Everything else at protocol 2 is a
            // native MeshAgent desktop recording and must use the stock player.
            var isNative = (stream.metadata.recordformat !== 'guacamole');
            var info = {
                native: isNative,
                url: isNative
                    ? nativeReplayUrl(recording.file)
                    : guiReplayUrl(recording.file, Number(speed && speed.value) || 1)
            };
            auditState.replayCache[recording.file] = info;
            setReplay(info);

            var auditIsBrowser = (stream.metadata.ntbrowser === true) || (typeof stream.metadata.nodeid === 'string' && stream.metadata.nodeid.indexOf('browser/') === 0) || (recording.protocol === 'Web');
            var transcript = stream.events.filter(function (event) { return event.kind === 'input' || event.kind === 'output'; }).map(function (event) { return event.kind === 'input' ? '[typed] ' + describeKeys(event.text) : event.text; }).join('');
            var activity = [{ offset: 0, title: 'Session started', detail: (stream.metadata.username || recording.username) + ' connected to ' + (stream.metadata.devicename || recording.device) }];
            stream.events.forEach(function (event) {
                if (event.kind === 'input') activity.push({ offset: event.offset, title: 'Keyboard input', detail: 'Typed: ' + describeKeys(event.text) });
                else if (event.kind === 'output') activity.push({ offset: event.offset, title: 'Terminal output', detail: describeOutput(event.text) });
                else if (event.kind === 'idle') activity.push({ offset: event.offset, title: 'Idle timeout', detail: event.text || 'Disconnected by session policy' });
                else if (event.kind === 'policy') activity.push({ offset: event.offset, title: 'Policy enforcement', detail: event.text || 'Restricted action' });
            });
            activity.push({ offset: stream.duration, title: 'Session ended', detail: 'Recording finalized and available for audit' });
            var analysis = { metadata: stream.metadata, format: auditData.format || null, protocol: auditIsBrowser ? 'Web' : 'Desktop', transcriptLabel: auditIsBrowser ? 'Recorded browser input' : 'Recorded desktop input', transcript: transcript, lines: stream.events.length, activity: activity };
            auditState.analysis[recording.file] = analysis;
            updateAuditAnalysisPanels(document.getElementById('ntSessionAuditWorkspace'), readNativeRecordings(document.getElementById('p52')), analysis);
        };
        request.onerror = function () { };
        request.ontimeout = function () { };
        request.send();
    }

    function renderAuditDetail(workspace, recordings) {
        var detail = workspace.querySelector('.nt-audit-detail');
        if (auditState.selectedWeb) { renderWebAuditDetail(workspace, auditState.selectedWeb); return; }
        var recording = findAuditRecording(recordings, auditState.selectedFile);
        if (!detail) return;
        if (!recording) {
            detail.innerHTML = '<div class="nt-audit-empty"><i class="fa-solid fa-video"></i><h3>No recorded sessions</h3><p>Completed desktop and SSH recordings will appear here.</p></div>';
            return;
        }
        auditState.selectedFile = recording.file;
        var analysis = auditState.analysis[recording.file] || null;
        var transcriptText = analysis && analysis.transcript ? analysis.transcript : '';
        var transcriptMessage = recording.protocol === 'SSH'
            ? ((analysis && analysis.lines === 0) ? 'This recording predates terminal event capture; its encrypted transport cannot be reconstructed. Start a new Web-SSH session in a fresh tab.' : 'The full terminal stream is prepared when the replay loads. It includes typed shell input and may contain sensitive values.')
            : 'Input evidence is prepared when the replay loads. Desktop key events are reconstructed from recorded scan codes; application or password-field context is not present in the recording.';
        var transcriptLabel = analysis && analysis.transcriptLabel ? analysis.transcriptLabel : (recording.protocol === 'SSH' ? 'Full recorded terminal stream (sensitive)' : (recording.protocol === 'Web' ? 'Recorded browser input' : 'Recorded desktop input'));
        var replayUrl = recording.href + (recording.href.indexOf('?') >= 0 ? '&' : '?') + 'ntaudit=1';
        var tab = auditState.activeTab;
        var isTextReplay = (recording.protocol === 'SSH');
        var isGuiReplay = (recording.protocol === 'Desktop') || (recording.guiReplay === true);
        var replayMarkup = isGuiReplay ? guiReplayMarkup(recording) : (isTextReplay ? sshReplayMarkup() : '<iframe title="Session replay" loading="eager" src="' + auditEscape(replayUrl) + '"></iframe>');
        var nativePlayerLink = isTextReplay ? '<span class="nt-audit-native-link nt-audit-native-link-disabled">SSH replay is shown above</span>' : (isGuiReplay ? '<a class="nt-audit-native-link" target="_blank" rel="noopener noreferrer" href="' + auditEscape(recording.href) + '"><i class="fa-solid fa-arrow-up-right-from-square"></i> ' + (recording.protocol === 'Web' ? 'Open player' : 'Open native player') + '</a>' : '<a class="nt-audit-native-link" target="_blank" rel="noopener noreferrer" href="' + auditEscape(recording.href) + '"><i class="fa-solid fa-arrow-up-right-from-square"></i> Open player</a>');
        detail.innerHTML = '<div class="nt-audit-detail-head">' +
            '<div class="nt-audit-avatar">' + auditEscape(auditInitials(recording.device)) + '</div>' +
            '<div class="nt-audit-heading"><span class="nt-audit-kicker">Completed session</span><h3>' + auditEscape(recording.device) + '</h3>' +
            '<p>' + auditEscape(recording.username) + ' · ' + auditEscape(recording.protocol) + ' · ' + auditEscape(recording.duration) + '</p></div>' + nativePlayerLink + '</div>' +
            '<div class="nt-audit-tabs" role="tablist">' +
            ['replay', 'metadata', 'transcript', 'activity'].map(function (name) {
                var labels = { replay: 'Replay', metadata: 'Connection metadata', transcript: 'Transcript', activity: 'Activity events' };
                return '<button type="button" role="tab" data-audit-tab="' + name + '" class="' + (tab === name ? 'is-active' : '') + '">' + labels[name] + '</button>';
            }).join('') + '</div>' +
            '<div class="nt-audit-panel ' + (tab === 'replay' ? 'is-active' : '') + '" data-audit-panel="replay">' + replayMarkup + '</div>' +
            '<div class="nt-audit-panel ' + (tab === 'metadata' ? 'is-active' : '') + '" data-audit-panel="metadata"><dl class="nt-audit-metadata">' + auditMetadataRows(recording, analysis && analysis.metadata, analysis && analysis.format) + '</dl></div>' +
            '<div class="nt-audit-panel ' + (tab === 'transcript' ? 'is-active' : '') + '" data-audit-panel="transcript">' +
            (transcriptText ? '<div class="nt-audit-transcript-head"><span>' + auditEscape(transcriptLabel) + '</span><span>' + auditEscape(analysis.lines || 0) + ' events</span></div><pre>' + auditEscape(transcriptText) + '</pre>' : '<div class="nt-audit-notice"><i class="fa-solid fa-file-lines"></i><div><strong>Transcript status</strong><p>' + auditEscape(transcriptMessage) + '</p></div></div>') + '</div>' +
            '<div class="nt-audit-panel ' + (tab === 'activity' ? 'is-active' : '') + '" data-audit-panel="activity"><ol class="nt-audit-timeline">' + auditActivityHtml(recording, analysis) + '</ol></div>';

        Array.prototype.forEach.call(detail.querySelectorAll('[data-audit-tab]'), function (button) {
            button.addEventListener('click', function () {
                auditState.activeTab = button.getAttribute('data-audit-tab');
                Array.prototype.forEach.call(detail.querySelectorAll('[data-audit-tab]'), function (item) { item.classList.toggle('is-active', item === button); });
                Array.prototype.forEach.call(detail.querySelectorAll('[data-audit-panel]'), function (item) { item.classList.toggle('is-active', item.getAttribute('data-audit-panel') === auditState.activeTab); });
            });
        });
        if (isTextReplay) initSshReplay(detail, recording);
        else if (isGuiReplay) initGuiReplay(detail, recording);
    }

    function filterAuditList(workspace) {
        var query = (workspace.querySelector('[data-audit-search]') || {}).value || '';
        var protocol = (workspace.querySelector('[data-audit-protocol]') || {}).value || 'all';
        query = query.toLowerCase().trim();
        Array.prototype.forEach.call(workspace.querySelectorAll('[data-audit-entry]'), function (item) {
            var matchesQuery = !query || item.getAttribute('data-audit-search-text').indexOf(query) >= 0;
            var matchesProtocol = protocol === 'all' || item.getAttribute('data-audit-protocol') === protocol;
            item.hidden = !(matchesQuery && matchesProtocol);
        });
    }

    function updateAuditAnalysisPanels(workspace, recordings, analysis) {
        var recording = findAuditRecording(recordings, auditState.selectedFile);
        if (!recording || !analysis) return;
        var numericProtocol = Number(analysis.metadata && analysis.metadata.protocol);
        if (numericProtocol === 11 || /web-ssh|ssh-term/i.test(analysis.protocol || '')) recording.protocol = 'SSH';
        if (recording.protocol === 'SSH') {
            // Update the evidence tabs in place. Rebuilding the SSH replay here
            // would start another download and can create a refresh loop when an
            // older native player iframe posts its metadata asynchronously.
            var sshMetadata = workspace.querySelector('.nt-audit-metadata');
            if (sshMetadata) sshMetadata.innerHTML = auditMetadataRows(recording, analysis.metadata, analysis.format);
            var sshTranscript = workspace.querySelector('[data-audit-panel="transcript"]');
            if (sshTranscript && analysis.transcript) sshTranscript.innerHTML = '<div class="nt-audit-transcript-head"><span>' + auditEscape(analysis.transcriptLabel || 'Terminal replay stream') + '</span><span>' + auditEscape(analysis.lines || 0) + ' events</span></div><pre>' + auditEscape(analysis.transcript) + '</pre>';
            var sshTimeline = workspace.querySelector('.nt-audit-timeline');
            if (sshTimeline) sshTimeline.innerHTML = auditActivityHtml(recording, analysis);
            return;
        }
        var metadata = workspace.querySelector('.nt-audit-metadata');
        if (metadata) metadata.innerHTML = auditMetadataRows(recording, analysis.metadata, analysis.format);
        var transcript = workspace.querySelector('[data-audit-panel="transcript"]');
        if (transcript && analysis.transcript) {
            transcript.innerHTML = '<div class="nt-audit-transcript-head"><span>' + auditEscape(analysis.transcriptLabel || 'Recorded input') + '</span><span>' + auditEscape(analysis.lines || 0) + ' events</span></div><pre>' + auditEscape(analysis.transcript) + '</pre>';
        }
        var timeline = workspace.querySelector('.nt-audit-timeline');
        if (timeline) timeline.innerHTML = auditActivityHtml(recording, analysis);
    }

    function renderAuditWorkspace(panel, recordings) {
        var workspace = document.getElementById('ntSessionAuditWorkspace');
        var searchValue = '', protocolValue = 'all';
        if (workspace) {
            var sb = workspace.querySelector('[data-audit-search]'); if (sb) searchValue = sb.value;
            var pb = workspace.querySelector('[data-audit-protocol]'); if (pb) protocolValue = pb.value;
        } else {
            workspace = document.createElement('section');
            workspace.id = 'ntSessionAuditWorkspace';
            workspace.className = 'nt-audit-workspace';
            panel.appendChild(workspace);
        }
        panel.classList.add('nt-audit-enhanced');
        var webSessions = auditFilterWebSessions(webAuditState.sessions || [], recordings);
        if (auditState.selectedWeb) {
            var selectedWebVisible = false;
            for (var wi = 0; wi < webSessions.length; wi++) { if (webSessions[wi].sid === auditState.selectedWeb) selectedWebVisible = true; }
            if (!selectedWebVisible) auditState.selectedWeb = null;
        }
        if (!auditState.selectedFile && !auditState.selectedWeb && recordings[0]) auditState.selectedFile = recordings[0].file;
        var total = recordings.length + webSessions.length;
        workspace.innerHTML = '<header class="nt-audit-toolbar"><div><span class="nt-audit-eyebrow">AUDIT EVIDENCE</span><h2>Recorded sessions</h2><p>Replay privileged access and investigate who connected, where they connected and what occurred.</p></div>' +
            '<div class="nt-audit-filters"><label><i class="fa-solid fa-magnifying-glass"></i><input data-audit-search type="search" placeholder="Search user or device"></label>' +
            '<select data-audit-protocol aria-label="Filter by protocol"><option value="all">All protocols</option><option value="Desktop">Desktop</option><option value="SSH">SSH</option><option value="Web">Web</option></select>' +
            '<button type="button" data-audit-refresh title="Refresh recordings"><i class="fa-solid fa-rotate"></i></button></div></header>' +
            '<div class="nt-audit-summary"><span><strong>' + total + '</strong> sessions</span><span><i class="fa-solid fa-shield-halved"></i> Native access controls retained</span><span><i class="fa-solid fa-user-shield"></i> Auditor view</span></div>' +
            '<div class="nt-audit-layout"><aside class="nt-audit-list" aria-label="Recorded sessions">' + auditListHtml(recordings, webSessions) + '</aside><section class="nt-audit-detail" aria-live="polite"></section></div>';
        if (searchValue) { var si = workspace.querySelector('[data-audit-search]'); if (si) si.value = searchValue; }
        if (protocolValue) { var pi = workspace.querySelector('[data-audit-protocol]'); if (pi) pi.value = protocolValue; }
        bindAuditList(workspace, recordings);
        workspace.querySelector('[data-audit-search]').addEventListener('input', function () { filterAuditList(workspace); });
        workspace.querySelector('[data-audit-protocol]').addEventListener('change', function () { filterAuditList(workspace); });
        workspace.querySelector('[data-audit-refresh]').addEventListener('click', function () {
            auditState.signature = '';
            auditState.metaLoadedAt = 0;
            loadAuditMeta(true);
            webAuditState.loaded = 0;
            loadWebAudit(true);
            if (typeof window.refreshRecodings === 'function') window.refreshRecodings();
        });
        filterAuditList(workspace);
        renderAuditDetail(workspace, recordings);
    }

    // One list for every auditable session: native desktop/SSH recordings and
    // proxied web-application sessions, newest first.
    // The recordings table only exposes rendered text, and the date order
    // follows the browser locale, so parse both MM/DD/YYYY and DD/MM/YYYY.
    function auditEntryTime(recording) {
        var date = String(recording.date || '').trim();
        var time = String(recording.time || '').trim();
        var y, mo, d;
        var iso = /(\d{4})-(\d{2})-(\d{2})/.exec(date);
        if (iso) { y = +iso[1]; mo = +iso[2]; d = +iso[3]; }
        else {
            var nums = date.match(/\d+/g);
            if (!nums || nums.length < 3) return 0;
            if (nums[0].length === 4) { y = +nums[0]; mo = +nums[1]; d = +nums[2]; }
            else {
                var a = +nums[0], b = +nums[1];
                y = +nums[2];
                if (a > 12) { d = a; mo = b; } else { mo = a; d = b; }
            }
        }
        var tm = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i.exec(time);
        var hh = tm ? +tm[1] : 0, mm = tm ? +tm[2] : 0, ss = (tm && tm[3]) ? +tm[3] : 0;
        if (tm && tm[4]) {
            var ap = tm[4].toLowerCase();
            if ((ap === 'pm') && (hh < 12)) hh += 12;
            if ((ap === 'am') && (hh === 12)) hh = 0;
        }
        var t = new Date(y, mo - 1, d, hh, mm, ss).getTime();
        return isNaN(t) ? 0 : t;
    }

    function auditListHtml(recordings, webSessions) {
        var entries = [];
        recordings.forEach(function (recording) {
            var selected = (!auditState.selectedWeb) && (recording.file === auditState.selectedFile);
            entries.push({
                t: auditEntryTime(recording),
                html: '<button type="button" data-audit-entry class="nt-audit-recording ' + (selected ? 'is-selected' : '') + '" data-audit-recording="' + auditEscape(recording.file) + '" data-audit-protocol="' + auditEscape(recording.protocol) + '" data-audit-search-text="' + auditEscape((recording.device + ' ' + recording.username + ' ' + recording.protocol).toLowerCase()) + '">' +
                    '<span class="nt-audit-recording-icon"><i class="fa-solid ' + (recording.protocol === 'SSH' ? 'fa-terminal' : (recording.protocol === 'Web' ? 'fa-globe' : 'fa-display')) + '"></i></span><span class="nt-audit-recording-copy"><strong>' + auditEscape(recording.device) + '</strong><small>' + auditEscape(recording.username) + '</small><span>' + auditEscape(recording.date + ' \u00b7 ' + recording.time) + '</span></span><span class="nt-audit-duration">' + auditEscape(recording.duration) + '</span></button>'
            });
        });
        webSessions.forEach(function (session) {
            var selected = (auditState.selectedWeb === session.sid);
            var when = session.start ? new Date(session.start) : null;
            var dateText = when ? (when.toLocaleDateString() + ' \u00b7 ' + when.toLocaleTimeString()) : '-';
            entries.push({
                t: session.last || session.start || 0,
                html: '<button type="button" data-audit-entry class="nt-audit-recording ' + (selected ? 'is-selected' : '') + '" data-audit-web="' + auditEscape(session.sid) + '" data-audit-protocol="Web" data-audit-search-text="' + auditEscape(((session.appName || '') + ' ' + (session.u || '') + ' web').toLowerCase()) + '">' +
                    '<span class="nt-audit-recording-icon"><i class="fa-solid fa-globe"></i></span><span class="nt-audit-recording-copy"><strong>' + auditEscape(session.appName || session.a) + '</strong><small>' + auditEscape(String(session.u || '').split('/').pop()) + '</small><span>' + auditEscape(dateText) + '</span></span><span class="nt-audit-duration">' + auditEscape(webFmtDuration(session.dur)) + '</span></button>'
            });
        });
        entries.sort(function (a, b) { return b.t - a.t; });
        return entries.map(function (entry) { return entry.html; }).join('');
    }

    function bindAuditList(workspace, recordings) {
        Array.prototype.forEach.call(workspace.querySelectorAll('[data-audit-entry]'), function (button) {
            button.addEventListener('click', function () {
                if (button.hasAttribute('data-audit-web')) {
                    auditState.selectedWeb = button.getAttribute('data-audit-web');
                    auditState.selectedFile = '';
                } else {
                    auditState.selectedWeb = null;
                    auditState.selectedFile = button.getAttribute('data-audit-recording');
                    auditState.activeTab = 'replay';
                }
                Array.prototype.forEach.call(workspace.querySelectorAll('[data-audit-entry]'), function (item) { item.classList.toggle('is-selected', item === button); });
                renderAuditDetail(workspace, recordings);
            });
        });
    }

    function loadAuditMeta(force) {
        var now = Date.now();
        if (!force && auditState.metaLoadedAt && ((now - auditState.metaLoadedAt) < 20000)) return;
        if (auditState.metaPending) return;
        auditState.metaPending = true;
        var xhr = new XMLHttpRequest();
        xhr.open('GET', (window.domainurl || '/') + 'ntaudit.ashx?list=1', true);
        xhr.timeout = 8000;
        xhr.onload = function () {
            auditState.metaPending = false;
            if (xhr.status < 200 || xhr.status >= 300) return;
            try {
                var data = JSON.parse(xhr.responseText) || {};
                var map = {};
                (data.recordings || []).forEach(function (item) { if (item && item.file) map[item.file] = item; });
                auditState.metaMap = map;
                auditState.metaLoadedAt = Date.now();
                var panel = document.getElementById('p52');
                if (!panel) return;
                var recordings = readNativeRecordings(panel);
                auditState.signature = recordings.map(function (item) { return item.file + ':' + item.size; }).join('|');
                renderAuditWorkspace(panel, recordings);
            } catch (ignoreMeta) { }
        };
        xhr.onerror = xhr.ontimeout = function () { auditState.metaPending = false; };
        xhr.send();
    }

    function installSessionAuditWorkspace(panel) {
        var recordings = readNativeRecordings(panel);
        var signature = recordings.map(function (item) { return item.file + ':' + item.size; }).join('|');
        if (signature !== auditState.signature || !document.getElementById('ntSessionAuditWorkspace')) {
            auditState.signature = signature;
            renderAuditWorkspace(panel, recordings);
        }
        loadAuditMeta(false);
        if (!auditState.messageBound) {
            auditState.messageBound = true;
            window.addEventListener('message', function (event) {
                if (event.origin !== window.location.origin || !event.data || event.data.type !== 'nt-session-audit-analysis' || !event.data.file) return;
                auditState.analysis[event.data.file] = event.data;
                var workspace = document.getElementById('ntSessionAuditWorkspace');
                if (workspace && auditState.selectedFile === event.data.file) updateAuditAnalysisPanels(workspace, readNativeRecordings(document.getElementById('p52')), event.data);
            });
        }
            loadWebAudit(false);
        if (webAuditState.timer == null) {
            webAuditState.timer = window.setInterval(function () {
                var p52 = document.getElementById('p52');
                if (document.getElementById('ntSessionAuditWorkspace') && p52 && (p52.offsetParent !== null)) loadWebAudit(false);
            }, 10000);
        }
    }

    // ---- Web application sessions (merged into the audit list) -----------
    var webAuditState = { loaded: 0, signature: '', sessions: [], timer: null };

    function webFmtBytes(n) {
        n = Number(n) || 0;
        if (n < 1024) return n + ' B';
        if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
        if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
        return (n / 1073741824).toFixed(1) + ' GB';
    }

    function webFmtDuration(ms) {
        var s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
        var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
        function z(n) { return (n < 10 ? '0' : '') + n; }
        return (h ? (h + ':' + z(m)) : m) + ':' + z(sec);
    }

    function webApi(path) { return (window.domainurl || '/') + path; }

    function loadWebAudit(force) {
        var workspace = document.getElementById('ntSessionAuditWorkspace');
        if (!workspace) return;
        var now = Date.now();
        if (!force && ((now - webAuditState.loaded) < 8000)) return;
        webAuditState.loaded = now;
        var xhr = new XMLHttpRequest();
        xhr.open('GET', webApi('ntwebapps.ashx'), true);
        xhr.onload = function () {
            var apps = [];
            try { apps = JSON.parse(xhr.responseText).apps || []; } catch (e) { }
            if (apps.length === 0) { applyWebSessions([]); return; }
            var results = [], pending = apps.length;
            apps.forEach(function (app) {
                var r = new XMLHttpRequest();
                r.open('GET', webApi('ntwebapps.ashx?sessions=' + encodeURIComponent(app.id) + '&limit=50'), true);
                r.onload = function () {
                    try {
                        (JSON.parse(r.responseText).sessions || []).forEach(function (session) {
                            session.appName = app.name;
                            results.push(session);
                        });
                    } catch (e) { }
                    if (--pending === 0) { results.sort(function (a, b) { return (b.last || 0) - (a.last || 0); }); applyWebSessions(results); }
                };
                r.onerror = function () { if (--pending === 0) applyWebSessions(results); };
                r.send();
            });
        };
        xhr.onerror = function () { };
        xhr.send();
    }

    function applyWebSessions(sessions) {
        var signature = sessions.map(function (session) { return session.sid + ':' + (session.end || 0) + ':' + (session.req || 0); }).join('|');
        webAuditState.sessions = sessions;
        if (signature === webAuditState.signature) return;
        webAuditState.signature = signature;
        var panel = document.getElementById('p52');
        if (panel && document.getElementById('ntSessionAuditWorkspace')) {
            renderAuditWorkspace(panel, readNativeRecordings(panel));
        }
    }

    function renderWebAuditDetail(workspace, sid) {
        var detail = workspace.querySelector('.nt-audit-detail');
        if (!detail) return;
        var session = (webAuditState.sessions || []).filter(function (item) { return item.sid === sid; })[0];
        if (!session) { detail.innerHTML = ''; return; }
        var when = session.start ? new Date(session.start) : null;
        detail.innerHTML = '<div class="nt-audit-detail-head">' +
            '<div class="nt-audit-avatar">' + auditEscape(auditInitials(session.appName || 'WA')) + '</div>' +
            '<div class="nt-audit-heading"><span class="nt-audit-kicker">Web application session</span><h3>' + auditEscape(session.appName || session.a) + '</h3>' +
            '<p>' + auditEscape(String(session.u || '')) + ' \u00b7 Web \u00b7 ' + auditEscape(webFmtDuration(session.dur)) + '</p></div></div>' +
            '<dl class="nt-audit-metadata">' +
            '<dt>Session</dt><dd>' + auditEscape(session.sid || '') + '</dd>' +
            '<dt>Operator</dt><dd>' + auditEscape(session.u || '') + '</dd>' +
            '<dt>Client address</dt><dd>' + auditEscape(session.ip || '-') + '</dd>' +
            '<dt>User agent</dt><dd>' + auditEscape(session.ua || '-') + '</dd>' +
            '<dt>Started</dt><dd>' + auditEscape(when ? when.toLocaleString() : '-') + '</dd>' +
            '<dt>Ended</dt><dd>' + (session.end ? auditEscape(new Date(session.end).toLocaleString() + ' (' + (session.reason || 'closed') + ')') : 'active / awaiting end record') + '</dd>' +
            '<dt>Duration</dt><dd>' + auditEscape(webFmtDuration(session.dur)) + '</dd>' +
            '<dt>Requests</dt><dd>' + (session.req || 0) + '</dd>' +
            '<dt>Transfer</dt><dd>' + auditEscape(webFmtBytes(session.bo || 0) + ' out / ' + webFmtBytes(session.bi || 0) + ' in') + '</dd>' +
            '<dt>Recording format</dt><dd>Web proxy session metadata and request log (JSON; no screen recording file)</dd>' +
            '</dl><h4 style="margin-top:14px">Request history</h4><div data-audit-web-requests style="max-height:280px;overflow:auto"><i>Loading...</i></div>';
        var xhr = new XMLHttpRequest();
        xhr.open('GET', webApi('ntwebapps.ashx?activity=' + encodeURIComponent(session.a) + '&limit=500'), true);
        xhr.onload = function () {
            var el = detail.querySelector('[data-audit-web-requests]');
            if (!el) return;
            var entries = [];
            try { entries = (JSON.parse(xhr.responseText).activity || []).filter(function (e) { return e.sid === session.sid; }); } catch (e) { }
            if (entries.length === 0) { el.innerHTML = '<i>No request records.</i>'; return; }
            var html = '<table class="table table-sm"><thead><tr><th>Time</th><th>Event</th><th>Details</th></tr></thead><tbody>';
            entries.forEach(function (e) {
                var label = (e.ev === 'end') ? ('END (' + (e.reason || '') + ')') : (e.ev === 'start') ? 'START' : (e.ev === 'beacon') ? 'CLIENT CLOSE' : (e.m || 'REQ');
                var details = (e.ev === 'request') ? ((e.p || '') + ' ' + (e.s || '') + ' ' + webFmtBytes(e.bo || 0)) : (e.ev === 'end') ? ('duration ' + webFmtDuration(e.dur) + ', ' + (e.req || 0) + ' requests') : '';
                html += '<tr><td style="white-space:nowrap">' + auditEscape(new Date(e.t).toLocaleTimeString()) + '</td><td>' + auditEscape(label) + '</td><td style="font-family:monospace;font-size:11px;word-break:break-all">' + auditEscape(details) + '</td></tr>';
            });
            html += '</tbody></table>';
            el.innerHTML = html;
        };
        xhr.onerror = function () { var el = detail.querySelector('[data-audit-web-requests]'); if (el) el.innerHTML = '<i>Unable to load requests.</i>'; };
        xhr.send();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', labelNativeNavigation);
    } else {
        labelNativeNavigation();
    }
    window.setInterval(labelNativeNavigation, 500);
}());

/* The native player remains responsible for replay. This bridge reads the
   same authenticated .mcrec stream to expose metadata, a sanitized terminal
   transcript and non-content activity events to the parent audit workspace. */
(function () {
    'use strict';

    if (!/\/player\.htm$/i.test(window.location.pathname)) return;

    function stripTerminalControl(text) {
        return String(text || '')
            .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '')
            .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
            .replace(/\r(?!\n)/g, '\n')
            .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
    }

    function terminalChunkText(data) {
        var text = String(data == null ? '' : data);
        // Native SSH blocks can contain binary framing bytes. Keep printable
        // terminal text (plus tabs/newlines) so the audit transcript is readable.
        return text.replace(/[^\u0009\u000A\u000D\u0020-\u007E]/g, '');
    }

    function playerProtocolName(protocol) {
        var names = { 1: 'MeshCentral Terminal', 2: 'MeshCentral Desktop', 6: 'Admin PowerShell', 8: 'User Shell', 9: 'User PowerShell', 11: 'Web-SSH (SSH-TERM)', 100: 'Intel AMT WSMAN', 101: 'Intel AMT Redirection', 102: 'Intel AMT KVM', 202: 'Web-SSH' };
        return names[protocol] || 'Recorded session';
    }

    function auditOffsetLabel(seconds) {
        seconds = Math.max(0, Math.round(seconds || 0));
        var hours = Math.floor(seconds / 3600);
        var minutes = Math.floor(seconds / 60) % 60;
        var secs = seconds % 60;
        return (hours ? String(hours).padStart(2, '0') + ':' : '') + String(minutes).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
    }

    function desktopKeyLabel(code, modifiers) {
        var special = {
            8: 'Backspace', 9: 'Tab', 13: 'Enter', 16: 'Shift', 17: 'Ctrl', 18: 'Alt', 20: 'CapsLock',
            27: 'Escape', 32: 'Space', 33: 'PageUp', 34: 'PageDown', 35: 'End', 36: 'Home',
            37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown', 45: 'Insert', 46: 'Delete',
            91: 'Meta', 92: 'Meta', 93: 'ContextMenu', 144: 'NumLock', 145: 'ScrollLock'
        };
        if (code >= 112 && code <= 123) return 'F' + (code - 111);
        var key = special[code];
        if (!key && code >= 65 && code <= 90) {
            key = String.fromCharCode(code);
            if (!(modifiers.shift !== modifiers.caps)) key = key.toLowerCase();
        }
        if (!key && code >= 48 && code <= 57) {
            key = modifiers.shift ? ')!@#$%^&*('[code - 48] : String.fromCharCode(code);
        }
        if (!key) {
            var normal = { 186: ';', 187: '=', 188: ',', 189: '-', 190: '.', 191: '/', 192: '`', 219: '[', 220: '\\', 221: ']', 222: "'" };
            var shifted = { 186: ':', 187: '+', 188: '<', 189: '_', 190: '>', 191: '?', 192: '~', 219: '{', 220: '|', 221: '}', 222: '"' };
            key = (modifiers.shift ? shifted : normal)[code];
        }
        if (!key) key = 'KeyCode-' + code;
        if (modifiers.ctrl && key !== 'Ctrl') key = 'Ctrl+' + key;
        if (modifiers.alt && key !== 'Alt') key = 'Alt+' + key;
        if (modifiers.meta && key !== 'Meta') key = 'Meta+' + key;
        return key;
    }

    function analyzeNativeRecording() {
        if (!window.recFile || !window.recFileMetadata || typeof window.readBlockAt !== 'function') return;
        var file = window.recFile.name;
        var pointer = window.recFilePtr;
        var end = window.recFile.size;
        var started = window.recFileStartTime || Date.now();
        var transcript = '';
        var desktopInput = [];
        var desktopModifiers = { shift: false, ctrl: false, alt: false, meta: false, caps: false };
        var activity = [{ offset: 0, title: 'Session started', detail: (window.recFileMetadata.username || 'User') + ' connected to ' + (window.recFileMetadata.devicename || 'target') }];
        var lastEvent = {};
        var blocks = 0;
        var maxBlocks = 120000;
        var maxTranscript = 300000;

        function addActivity(offset, key, title, detail, minimumGap) {
            if (lastEvent[key] != null && offset - lastEvent[key] < minimumGap) return;
            lastEvent[key] = offset;
            activity.push({ offset: offset, title: title, detail: detail });
        }

        function addExactActivity(offset, title, detail) {
            if (activity.length < 1500) activity.push({ offset: offset, title: title, detail: detail });
        }

        function parseDesktopInput(data, offset) {
            data = String(data || '');
            for (var pos = 0; pos + 4 <= data.length;) {
                var command = data.charCodeAt(pos + 1) & 255;
                var length = ((data.charCodeAt(pos + 2) & 255) << 8) | (data.charCodeAt(pos + 3) & 255);
                if (length < 4 || pos + length > data.length) break;
                if (command === 1 && length >= 6) {
                    var action = data.charCodeAt(pos + 4) & 255;
                    var code = data.charCodeAt(pos + 5) & 255;
                    var down = action === 0 || action === 4;
                    if (code === 16) desktopModifiers.shift = down;
                    else if (code === 17) desktopModifiers.ctrl = down;
                    else if (code === 18 || code === 225) desktopModifiers.alt = down;
                    else if (code === 91 || code === 92) desktopModifiers.meta = down;
                    else if (code === 20 && down) desktopModifiers.caps = !desktopModifiers.caps;
                    if (down && ![16, 17, 18, 91, 92, 225].includes(code)) {
                        var key = desktopKeyLabel(code, desktopModifiers);
                        desktopInput.push('[' + auditOffsetLabel(offset) + '] Key: ' + key);
                        addExactActivity(offset, 'Key pressed', key);
                    }
                } else if (command === 85 && length >= 7) {
                    var unicodeAction = data.charCodeAt(pos + 4) & 255;
                    var unicodeValue = ((data.charCodeAt(pos + 5) & 255) << 8) | (data.charCodeAt(pos + 6) & 255);
                    if (unicodeAction === 0) {
                        var unicodeKey = String.fromCharCode(unicodeValue);
                        desktopInput.push('[' + auditOffsetLabel(offset) + '] Key: ' + unicodeKey);
                        addExactActivity(offset, 'Key pressed', unicodeKey);
                    }
                } else if (command === 2 && length >= 10) {
                    var mouseFlags = data.charCodeAt(pos + 5) & 255;
                    var x = ((data.charCodeAt(pos + 6) & 255) << 8) | (data.charCodeAt(pos + 7) & 255);
                    var y = ((data.charCodeAt(pos + 8) & 255) << 8) | (data.charCodeAt(pos + 9) & 255);
                    var button = null;
                    if (mouseFlags === 2) button = 'Left click';
                    else if (mouseFlags === 8) button = 'Right click';
                    else if (mouseFlags === 32) button = 'Middle click';
                    else if (mouseFlags === 136) button = 'Double click';
                    if (button) addExactActivity(offset, button, 'Screen coordinate ' + x + ', ' + y);
                }
                pos += length;
            }
        }

        function parseAuditEvent(data) {
            if (data == null) return null;
            var text = typeof data === 'string' ? data : String(data);
            if (text.indexOf('{"type":"nt-audit-event"') !== 0) return null;
            try { return JSON.parse(text); } catch (ignore) { return null; }
        }

        function finish() {
            var duration = Math.max(0, Math.round(((window.recFileEndTime || started) - started) / 1000));
            activity.push({ offset: duration, title: 'Session ended', detail: 'Recording finalized and available for audit' });
            var desktopProtocol = window.recFileMetadata.protocol === 2;
            var cleanTranscript = desktopProtocol
                ? desktopInput.join('\n')
                : stripTerminalControl(transcript).replace(/\n{4,}/g, '\n\n\n').trim();
            var payload = {
                type: 'nt-session-audit-analysis',
                file: file,
                metadata: window.recFileMetadata,
                protocol: playerProtocolName(window.recFileMetadata.protocol),
                transcriptLabel: desktopProtocol ? 'Recorded desktop key events' : 'Full recorded terminal stream (sensitive)',
                transcript: cleanTranscript,
                lines: cleanTranscript ? cleanTranscript.split('\n').length : 0,
                activity: activity.slice(0, 500)
            };
            try { window.parent.postMessage(payload, window.location.origin); } catch (ignore) { }
        }

        function next() {
            if (pointer + 16 > end || blocks++ > maxBlocks) { finish(); return; }
            var blockPointer = pointer;
            window.readBlockAt(blockPointer, function (type, flags, timestamp, data) {
                if (type < 0 || type === 3) { finish(); return; }
                pointer = blockPointer + 16 + (data ? data.length : 0);
                var offset = Math.max(0, Math.round((timestamp - started) / 1000));
                if (type === 2) {
                    var clientToTarget = (flags & 2) !== 0;
                    var protocol = window.recFileMetadata.protocol;
                    var auditEvent = clientToTarget ? parseAuditEvent(data) : null;
                    if (auditEvent != null) {
                        var eventText = String(auditEvent.text || '').replace(/\r/g, '');
                        if (auditEvent.kind === 'input' && eventText !== '') {
                            if (transcript.length < maxTranscript) transcript += eventText;
                            var visibleText = eventText.replace(/\n/g, ' [Enter] ').replace(/\t/g, ' [Tab] ');
                            if (visibleText.length > 240) visibleText = visibleText.substring(0, 237) + '...';
                            addExactActivity(offset, 'Keyboard input', 'Typed: ' + visibleText);
                        } else if (auditEvent.kind === 'resize') {
                            addExactActivity(offset, 'Terminal resized', String(auditEvent.cols || '') + ' × ' + String(auditEvent.rows || ''));
                        } else if (auditEvent.kind === 'focus') {
                            addExactActivity(offset, 'Terminal focus', 'Terminal received keyboard focus');
                        }
                        window.setTimeout(next, 0);
                        return;
                    }
                    if (protocol === 1 || protocol === 6 || protocol === 8 || protocol === 9 || protocol === 11 || protocol === 202) {
                        if (clientToTarget) {
                            if (transcript.length < maxTranscript) transcript += terminalChunkText(data);
                            addActivity(offset, 'terminal-input', 'Keyboard input', 'Captured client keystrokes', 2);
                        } else {
                            if (transcript.length < maxTranscript) transcript += terminalChunkText(data);
                            addActivity(offset, 'terminal-output', 'Terminal output', 'Remote shell output recorded', 5);
                        }
                    } else if (clientToTarget) {
                        parseDesktopInput(data, offset);
                        addActivity(offset, 'remote-input', 'Remote input activity', 'Keyboard or pointer input sent to the remote desktop', 2);
                    } else {
                        addActivity(offset, 'screen-update', 'Screen activity', 'Remote display update recorded', 5);
                    }
                }
                window.setTimeout(next, 0);
            });
        }

        next();
    }

    function installPlayerAuditBridge() {
        if (window.ntAuditBridgeInstalled || typeof window.processFirstBlock !== 'function') return;
        window.ntAuditBridgeInstalled = true;
        var originalProcessFirstBlock = window.processFirstBlock;
        window.processFirstBlock = function () {
            var result = originalProcessFirstBlock.apply(this, arguments);
            window.setTimeout(analyzeNativeRecording, 50);
            return result;
        };
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installPlayerAuditBridge);
    else installPlayerAuditBridge();
}());


/* NT Device status dashboard */
(function installNtDeviceStatusDashboard() {
    'use strict';
    if (window.__ntDeviceStatusDashboard) return;
    window.__ntDeviceStatusDashboard = true;

    var lastSignature = '';
    var refreshTimer = null;

    function escapeText(value) {
        return String(value == null ? '' : value);
    }

    function allNodes() {
        var source = window.nodes;
        if (!source) return [];
        if (Array.isArray(source)) return source.filter(function (node) { return node && node._id; });
        return Object.keys(source).map(function (key) { return source[key]; }).filter(function (node) { return node && node._id; });
    }

    function osInfo(node) {
        var agentId = node && node.agent && Number(node.agent.id);
        var hint = [node && node.os, node && node.platform, node && node.osdesc, node && node.rname].filter(Boolean).join(' ');
        if ([11, 16, 29].indexOf(agentId) >= 0 || /mac(?:intosh|os|book)|darwin|os x/i.test(hint)) return { label: 'macOS', icon: 'fa-apple', style: 'fa-brands', key: 'mac' };
        if ([6, 32].indexOf(agentId) >= 0 || /linux|ubuntu|debian|centos|red ?hat|fedora|unix/i.test(hint)) return { label: 'Linux', icon: 'fa-linux', style: 'fa-brands', key: 'linux' };
        if ([1, 2, 3, 4, 21, 22, 34, 42, 43].indexOf(agentId) >= 0 || /windows|win32|win64/i.test(hint)) return { label: 'Windows', icon: 'fa-windows', style: 'fa-brands', key: 'windows' };
        if (node && (node.ssh || node.rdp)) return { label: 'SSH / network', icon: 'fa-terminal', key: 'ssh' };
        return { label: 'Unknown OS', icon: 'fa-circle-question', key: 'unknown' };
    }

    var ntDeviceStatus = { cache: {}, fetchedAt: 0, pending: false };
    var deviceGroupTab = 'all';
    var ntSummary = null;
    var ntSummaryDays = 30;
    var ntSummaryCustom = false;
    var ntSummaryFrom = 0;
    var ntSummaryTo = 0;
    var ntSummaryLoading = false;
    var ntSummaryError = '';
    var ntSummaryLoadedAt = 0;
    var ntSummaryRequestId = 0;
    var ntGroupsView = null;
    var ntGroupsViewLoading = false;
    var ntGroupsViewError = '';
    var ntGroupsViewSearch = '';
    var ntGroupsViewLoadedAt = 0;
    var ntGroupExpanded = {};

    function isAgentless(node) {
        return node && (node.mtype === 3);
    }

    // Coarse device family used by the admin filter tabs.
    function deviceGroupKey(node) {
        var t = String((node && node.nttype) || '');
        if (t === 'windows') return 'windows';
        if (t === 'linux') return 'linux';
        if ((t === 'ssh') || (t === 'network')) return 'ssh';
        var os = osInfo(node).key;
        if ((os === 'windows') || (os === 'linux') || (os === 'ssh')) return os;
        return 'other';
    }

    function agentlessState(node) {
        var cached = ntDeviceStatus.cache[node._id];
        if (cached != null) return cached ? { label: 'Ready', key: 'agentless-on' } : { label: 'Unreachable', key: 'agentless-off' };
        return { label: 'Agentless', key: 'agentless' };
    }

    function stateInfo(node) {
        var connection = Number(node && node.conn) || 0;
        var explicitWarning = node && (node.warning || node.error || node.lastError || node.agenterror || node.alert);
        var sshConfigured = node && (node.ssh || node.sshport || node.sshRelay || node.mtype === 4);
        if (explicitWarning) return { label: 'Warning', key: 'warning' };
        if (isAgentless(node)) return agentlessState(node);
        if (connection > 0 || (node && (node.online === true || node.connected === true))) return { label: 'Online', key: 'online' };
        if (sshConfigured) return { label: 'SSH Ready', key: 'ssh' };
        return { label: 'Offline', key: 'offline' };
    }

    function displayAddress(node) {
        return node && (node.ip || node.host || node.hostname || node.address) || 'Address unavailable';
    }

    function displayIcon(node, os) {
        if (os.key === 'ssh') return 'fa-terminal';
        var hint = [node && node.name, node && node.host, node && node.rname].filter(Boolean).join(' ');
        return /server|switch|router|firewall|appliance/i.test(hint) ? 'fa-server' : 'fa-desktop';
    }

    function nodeSignature(list) {
        return list.map(function (node) {
            var agentId = node.agent && node.agent.id || '';
            return [node._id, node.conn || 0, node.name || '', node.host || '', agentId, node.warning || '', node.error || '', node.v].join('|');
        }).join('||');
    }

    function makeIcon(className, style) {
        var icon = document.createElement('i');
        icon.className = (style || 'fa-solid') + ' ' + className;
        icon.setAttribute('aria-hidden', 'true');
        return icon;
    }

    function isAdminUser() {
        return (window.userinfo != null) && (window.userinfo.siteadmin != null) && (Number(window.userinfo.siteadmin) === 0xFFFFFFFF);
    }

    // Route a device to its correct connect action: SSH-only CLI devices open the
    // web SSH terminal, agentless RDP devices open Guacamole, and real MeshAgent
    // devices open the native agent desktop (panel 11 auto-connects).
    function connectToNodeProceed(node, event) {
        if (node && node.nttype === 'ssh') {
            if (typeof window.p10ssh === 'function') { window.p10ssh(node._id, node.sshport || 22); return; }
        }
        var realAgent = (node && node.mtype === 2 && node.agent && node.agent.id);
        if (!realAgent && typeof window.p10guacd === 'function') { window.p10guacd(node._id, null); return; }
        if (typeof window.gotoDevice === 'function') { window.gotoDevice(node._id, 11, 0, event); }
    }
    function connectToNode(node, event) {
        if ((node != null) && (window.ntAccessGate != null) && (typeof window.ntAccessGate.gateConnect === 'function')) {
            window.ntAccessGate.gateConnect('node', node._id, node.name || node._id, function () { connectToNodeProceed(node, event); });
            return;
        }
        connectToNodeProceed(node, event);
    }

    function applyDevicePageHeading() {
        var heading = document.querySelector('#p1title .fs-4');
        if (!heading) return;
        var want = isAdminUser() ? 'All Devices' : 'My Devices';
        for (var i = 0; i < heading.childNodes.length; i++) {
            var node = heading.childNodes[i];
            if (node.nodeType === 3) {
                if (node.nodeValue.replace(/\s+/g, ' ').trim() !== want) node.nodeValue = want + ' ';
                return;
            }
        }
        if (heading.firstChild) heading.insertBefore(document.createTextNode(want + ' '), heading.firstChild);
    }

    function fmtServerStatBytes(value) {
        var bytes = Number(value) || 0;
        if (bytes < 1024) return bytes.toFixed(0) + ' B';
        var units = ['KB', 'MB', 'GB', 'TB'];
        var unit = -1;
        do { bytes = bytes / 1024; unit++; } while (bytes >= 1024 && unit < units.length - 1);
        return bytes.toFixed(bytes >= 100 || unit === 0 ? 0 : 1) + ' ' + units[unit];
    }

    function serverStatBar(percent) {
        var raw = Number(percent) || 0;
        var width = Math.max(0, Math.min(100, raw));
        // Keep normal gauges blue; only warn once a metric exceeds 100%.
        var tone = raw > 100 ? ' is-danger' : '';
        return '<div class="nt-server-stat-bar' + tone + '"><span style="width:' + width.toFixed(1) + '%"></span></div>';
    }

    function renderServerStatistics(panel) {
        var existing = document.getElementById('ntServerStatsSummary');
        if (!isAdminUser()) {
            if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
            return;
        }
        var stats = window.ntServerStats || null;
        var updatedAt = window.ntServerStatsAt || 0;
        var section = existing;
        if (!section) {
            section = document.createElement('section');
            section.id = 'ntServerStatsSummary';
            section.className = 'nt-server-stats-panel';
        }
        var html = '<div class="nt-server-stats-head"><div><span class="nt-server-stats-eyebrow">MY SERVER</span><h2>Server Statistics</h2></div>' +
            '<span class="nt-server-stats-updated">' + (stats ? ('Live' + (updatedAt ? (' \u00b7 ' + new Date(updatedAt).toLocaleTimeString()) : '')) : 'Waiting for statistics...') + '</span></div>';
        html += '<div class="nt-server-stats-grid">';
        if (!stats) {
            html += '<div class="nt-server-stat-card is-loading"><div class="nt-server-stat-top"><span class="nt-server-stat-icon"><i class="fa-solid fa-microchip"></i></span><span class="nt-server-stat-label">CPU Load</span></div><div class="nt-server-stat-value">&mdash;</div><div class="nt-server-stat-sub">Waiting for server statistics...</div></div>' +
                '<div class="nt-server-stat-card is-loading"><div class="nt-server-stat-top"><span class="nt-server-stat-icon"><i class="fa-solid fa-memory"></i></span><span class="nt-server-stat-label">Available Memory</span></div><div class="nt-server-stat-value">&mdash;</div><div class="nt-server-stat-sub">Waiting for memory data...</div></div>' +
                '<div class="nt-server-stat-card is-loading"><div class="nt-server-stat-top"><span class="nt-server-stat-icon"><i class="fa-solid fa-hard-drive"></i></span><span class="nt-server-stat-label">Disk</span></div><div class="nt-server-stat-value">&mdash;</div><div class="nt-server-stat-sub">Waiting for disk data...</div></div>';
        } else {
            var cpu = Array.isArray(stats.cpuavg) ? stats.cpuavg : [];
            var cpuText = function (i) { var v = Number(cpu[i]); return isFinite(v) ? (Math.round(v * 100) / 100).toFixed(2) : '&mdash;'; };
            var cpuPct = cpu.length && isFinite(Number(cpu[0])) ? Math.max(0, Number(cpu[0])) : 0;
            html += '<div class="nt-server-stat-card"><div class="nt-server-stat-top"><span class="nt-server-stat-icon"><i class="fa-solid fa-microchip"></i></span><span class="nt-server-stat-label">CPU Load</span></div>' +
                '<div class="nt-server-stat-metrics"><div><span>1 min</span><strong>' + cpuText(0) + '</strong></div><div><span>5 min</span><strong>' + cpuText(1) + '</strong></div><div><span>15 min</span><strong>' + cpuText(2) + '</strong></div></div>' +
                serverStatBar(cpuPct) + '<div class="nt-server-stat-sub">Load average (1m / 5m / 15m)</div></div>';

            var totalMem = Number(stats.totalmem) || 0;
            var availMem = Number(stats.availablemem);
            if (!isFinite(availMem) || availMem < 0) availMem = Number(stats.freemem) || 0;
            var memPct = totalMem > 0 ? Math.max(0, Math.min(100, ((totalMem - availMem) / totalMem) * 100)) : 0;
            if (totalMem > 0) {
                html += '<div class="nt-server-stat-card"><div class="nt-server-stat-top"><span class="nt-server-stat-icon"><i class="fa-solid fa-memory"></i></span><span class="nt-server-stat-label">Available Memory</span></div>' +
                    '<div class="nt-server-stat-value">' + fmtServerStatBytes(availMem) + ' <small>free</small></div>' + serverStatBar(memPct) +
                    '<div class="nt-server-stat-sub">' + fmtServerStatBytes(totalMem) + ' total \u00b7 ' + memPct.toFixed(1) + '% used</div></div>';
            } else {
                html += '<div class="nt-server-stat-card is-loading"><div class="nt-server-stat-top"><span class="nt-server-stat-icon"><i class="fa-solid fa-memory"></i></span><span class="nt-server-stat-label">Available Memory</span></div><div class="nt-server-stat-value">&mdash;</div><div class="nt-server-stat-sub">Memory data unavailable</div></div>';
            }

            var diskTotal = Number(stats.disktotal || stats.diskTotalBytes) || 0;
            var diskFree = Number(stats.diskfree || stats.diskFreeBytes) || 0;
            if (diskTotal > 0 && diskFree >= 0) {
                var diskPct = Math.max(0, Math.min(100, ((diskTotal - Math.min(diskTotal, diskFree)) / diskTotal) * 100));
                html += '<div class="nt-server-stat-card"><div class="nt-server-stat-top"><span class="nt-server-stat-icon"><i class="fa-solid fa-hard-drive"></i></span><span class="nt-server-stat-label">Disk</span></div>' +
                    '<div class="nt-server-stat-value">' + fmtServerStatBytes(diskFree) + ' <small>free</small></div>' + serverStatBar(diskPct) +
                    '<div class="nt-server-stat-sub">' + fmtServerStatBytes(diskTotal) + ' total \u00b7 ' + diskPct.toFixed(1) + '% used' + (stats.diskpath ? (' \u00b7 ' + escapeHtml(stats.diskpath)) : '') + '</div></div>';
            } else {
                html += '<div class="nt-server-stat-card is-loading"><div class="nt-server-stat-top"><span class="nt-server-stat-icon"><i class="fa-solid fa-hard-drive"></i></span><span class="nt-server-stat-label">Disk</span></div><div class="nt-server-stat-value">&mdash;</div><div class="nt-server-stat-sub">Waiting for disk data...</div></div>';
            }
        }
        html += '</div>';
        section.innerHTML = html;
        // Place My Server statistics at the very top of the My Devices tab,
        // above the native My Devices / Add Devices header row.
        if (panel.firstChild !== section) panel.insertBefore(section, panel.firstChild);
    }

    function render(list) {
        var panel = document.getElementById('p1');
        var native = document.getElementById('xdevices');
        if (!panel || !native || panel.offsetParent === null) return;
        var root = document.getElementById('ntDeviceDashboard');
        if (!root) {
            root = document.createElement('section');
            root.id = 'ntDeviceDashboard';
            root.className = 'nt-device-dashboard';
            panel.insertBefore(root, native);
        }
        root.textContent = '';

        renderServerStatistics(panel);

        var title = document.createElement('div');
        title.className = 'nt-device-grid-heading';
        title.innerHTML = isAdminUser()
            ? '<h2>All Devices</h2><span>All devices and web applications managed by this administrator</span>'
            : '<h2>My Devices</h2><span>Devices available to this account</span>';
        root.appendChild(title);

        // Admin-only view tabs: all devices, or one device family.
        if (isAdminUser()) {
            var all = allNodes();
            var counts = { all: all.length + ntWebApps.length, ssh: 0, windows: 0, linux: 0, webapp: ntWebApps.length };
            all.forEach(function (n) { var k = deviceGroupKey(n); if (counts[k] != null) counts[k]++; });
            var tabs = document.createElement('div');
            tabs.className = 'nt-device-tabs';
            [['all', 'All devices'], ['ssh', 'SSH'], ['windows', 'Windows'], ['linux', 'Linux'], ['webapp', 'Web Application']].forEach(function (t) {
                var tab = document.createElement('button');
                tab.type = 'button';
                tab.className = 'nt-device-tab' + (deviceGroupTab === t[0] ? ' is-active' : '');
                tab.textContent = t[1] + ' (' + counts[t[0]] + ')';
                tab.addEventListener('click', function () {
                    deviceGroupTab = t[0];
                    lastSignature = '';
                    refresh();
                });
                tabs.appendChild(tab);
            });
            root.appendChild(tabs);
        }


        var grid = document.createElement('div');
        grid.id = 'ntDeviceCards';
        grid.className = 'nt-device-cards';
        list.slice().sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || '')); }).forEach(function (node) {
            var os = osInfo(node);
            var agentDesktopCap = (node && node.agent && node.agent.caps != null && (node.agent.caps & 1) !== 0);
            var connectable = isAgentless(node) || (node && (node.rdp || node.nttype === 'windows' || node.nttype === 'linux' || node.nttype === 'ssh' || node.ssh)) || agentDesktopCap;

            var card = document.createElement('div');
            card.className = 'nt-device-card';
            card.title = escapeText(node.name || 'device');

            var top = document.createElement('div');
            top.className = 'nt-device-card-top';
            var devicePlate = document.createElement('span');
            devicePlate.className = 'nt-device-icon';
            devicePlate.appendChild(makeIcon(displayIcon(node, os), 'fa-solid'));
            top.appendChild(devicePlate);
            var nameWrap = document.createElement('span');
            nameWrap.className = 'nt-device-name-wrap';
            var name = document.createElement('strong');
            name.className = 'nt-device-name';
            name.textContent = escapeText(node.name || node.rname || 'Unnamed device');
            var address = document.createElement('small');
            address.className = 'nt-device-address';
            address.textContent = 'IP / Host: ' + escapeText(displayAddress(node));
            nameWrap.appendChild(name);
            if (node && (node.critical === true || node.critical === 1 || node.critical === 'true')) {
                var critBadge = document.createElement('span');
                critBadge.className = 'nt-critical-badge';
                critBadge.title = 'Critical device';
                critBadge.appendChild(makeIcon('fa-triangle-exclamation', 'fa-solid'));
                critBadge.appendChild(document.createTextNode(' Critical'));
                nameWrap.appendChild(critBadge);
            }
            nameWrap.appendChild(address);
            top.appendChild(nameWrap);
            card.appendChild(top);

            var meta = document.createElement('div');
            meta.className = 'nt-device-card-meta';
            var platform = document.createElement('span');
            platform.className = 'nt-device-platform is-' + os.key;
            platform.appendChild(makeIcon(os.icon, os.style));
            platform.appendChild(document.createTextNode(' ' + os.label));
            meta.appendChild(platform);

            // NTCD single-click connect: an icon button on
            // the card launches the RDP (Guacamole) session in a new tab without
            // requiring the user to open the device page first.
            if (connectable) {
                var connectBtn = document.createElement('button');
                connectBtn.type = 'button';
                connectBtn.className = 'nt-device-connect';
                connectBtn.title = 'Connect to ' + (node.name || 'device');
                connectBtn.setAttribute('aria-label', connectBtn.title);
                connectBtn.appendChild(makeIcon('fa-arrow-right-to-bracket', 'fa-solid'));
                connectBtn.appendChild(document.createTextNode(' Connect'));
                connectBtn.addEventListener('click', function (event) {
                    event.preventDefault();
                    event.stopPropagation();
                    connectToNode(node, event);
                });
                meta.appendChild(connectBtn);
            }

            // Admins can assign a device to access groups from its card.
            if (isAdminUser()) {
                var editBtn = document.createElement('button');
                editBtn.type = 'button';
                editBtn.className = 'nt-device-connect nt-device-edit';
                editBtn.title = 'Assign access groups for ' + (node.name || 'device');
                editBtn.setAttribute('aria-label', editBtn.title);
                editBtn.appendChild(makeIcon('fa-users-gear', 'fa-solid'));
                editBtn.addEventListener('click', function (event) {
                    event.preventDefault();
                    event.stopPropagation();
                    if (typeof window.ntAssignDeviceGroups === 'function') window.ntAssignDeviceGroups(node);
                });
                meta.appendChild(editBtn);
            }

            card.appendChild(meta);

            // Restore single-click on the device card: administrators open the
            // device details page, while other users can only launch a connection
            // (they never see the credential-backed device details).
            card.style.cursor = 'pointer';
            card.addEventListener('click', function (event) {
                if (event.target && event.target.closest && event.target.closest('.nt-device-connect')) return;
                event.preventDefault();
                event.stopPropagation();
                if (isAdminUser()) {
                    if (typeof window.gotoDevice === 'function') { window.gotoDevice(node._id, 10, 0, event); }
                } else if (connectable) {
                    connectToNode(node, event);
                }
            });

            grid.appendChild(card);
        });
        var showWebApps = (deviceGroupTab === 'all') || (deviceGroupTab === 'webapp');
        var visibleWebApps = showWebApps ? filteredWebApps(ntWebApps) : [];
        if (showWebApps) renderWebAppCards(grid, visibleWebApps);
        if (!list.length && !visibleWebApps.length) {
            var empty = document.createElement('div');
            empty.className = 'nt-device-empty';
            var searchInput = document.getElementById('SearchInput');
            empty.textContent = (searchInput && searchInput.value.trim())
                ? 'No resources match your search.'
                : ((deviceGroupTab === 'webapp') ? 'No web applications are currently available.' : 'No devices or web applications are currently available.');
            grid.appendChild(empty);
        }
        root.appendChild(grid);
        if (isAdminUser()) renderGroupsSection(root);
        native.classList.add('nt-native-devices-hidden');
    }

    function renderWebAppCards(grid, apps) {
        apps.forEach(function (app) {
            var card = document.createElement('div');
            card.className = 'nt-device-card nt-webapp-card';
            card.title = app.name + ' - ' + app.url;

            var top = document.createElement('div');
            top.className = 'nt-device-card-top';
            var plate = document.createElement('span');
            plate.className = 'nt-device-icon';
            plate.appendChild(makeIcon('fa-globe', 'fa-solid'));
            top.appendChild(plate);
            var wrap = document.createElement('span');
            wrap.className = 'nt-device-name-wrap';
            var name = document.createElement('strong');
            name.className = 'nt-device-name';
            name.textContent = app.name;
            var address = document.createElement('small');
            address.className = 'nt-device-address';
            address.textContent = app.url;
            wrap.appendChild(name);
            wrap.appendChild(address);
            top.appendChild(wrap);
            card.appendChild(top);

            var meta = document.createElement('div');
            meta.className = 'nt-device-card-meta';
            var platform = document.createElement('span');
            platform.className = 'nt-device-platform is-ssh';
            platform.appendChild(makeIcon('fa-globe', 'fa-solid'));
            platform.appendChild(document.createTextNode(' Web application'));
            meta.appendChild(platform);
            var connect = document.createElement('button');
            connect.type = 'button';
            connect.className = 'nt-device-connect';
            connect.setAttribute('aria-label', 'Connect to ' + (app.name || 'web application'));
            connect.appendChild(makeIcon('fa-arrow-right-to-bracket', 'fa-solid'));
            connect.appendChild(document.createTextNode(' Connect'));
            connect.addEventListener('click', function (event) { event.preventDefault(); event.stopPropagation(); openWebApp(app); });
            meta.appendChild(connect);
            if (isFullAdminUser()) {
                var appGroupBtn = document.createElement('button');
                appGroupBtn.type = 'button';
                appGroupBtn.className = 'nt-device-connect nt-device-edit nt-webapp-groups';
                appGroupBtn.title = 'Assign access groups for ' + (app.name || 'web application');
                appGroupBtn.setAttribute('aria-label', appGroupBtn.title);
                appGroupBtn.appendChild(makeIcon('fa-users-gear', 'fa-solid'));
                appGroupBtn.addEventListener('click', function (event) {
                    event.preventDefault();
                    event.stopPropagation();
                    renderWebAppGroupsDialog(app, null, function () { lastSignature = ''; refresh(); });
                });
                meta.appendChild(appGroupBtn);
            }
            card.appendChild(meta);
            card.addEventListener('click', function (event) {
                if (event.target && event.target.closest && event.target.closest('.nt-device-connect')) return;
                if (isFullAdminUser()) openWebAppGeneral(app);
                else openWebApp(app);
            });
            grid.appendChild(card);
        });
    }

    // ---- NTCD Groups tab: every Access Group with its assigned devices ----
    function loadGroupsView(force) {
        if (!isAdminUser() || !window.ntAccessGroups || typeof window.ntAccessGroups.fetchGroups !== 'function') return;
        if (ntGroupsViewLoading && !force) return;
        ntGroupsViewLoading = true;
        ntGroupsViewError = '';
        window.ntAccessGroups.fetchGroups(function (groups, status) {
            ntGroupsViewLoading = false;
            ntGroupsViewLoadedAt = Date.now();
            if (status && (status < 200 || status >= 300)) {
                ntGroupsViewError = 'Unable to load groups (' + status + ')';
                if (!ntGroupsView) ntGroupsView = [];
            } else {
                ntGroupsView = Array.isArray(groups) ? groups : [];
                ntGroupsViewError = '';
            }
            lastSignature = '';
            refresh();
        });
    }

    function groupDeviceRowHtml(nodeId, nodeMap) {
        var node = nodeMap[nodeId];
        if (!node) {
            return '<div class="nt-group-device" data-device-search="' + escapeHtml(String(nodeId || '').toLowerCase()) + '">' +
                '<span class="nt-group-device-icon"><i class="fa-solid fa-circle-question"></i></span>' +
                '<span class="nt-group-device-copy"><strong>' + escapeHtml(nodeId || 'Unknown device') + '</strong><small>Device not currently available</small></span>' +
                '<span class="nt-group-device-actions"></span></div>';
        }
        var os = osInfo(node);
        var address = displayAddress(node);
        var searchText = [node.name, node.rname, node.host, address, os.label].filter(Boolean).join(' ').toLowerCase();
        var connectable = isAgentless(node) || (node && (node.rdp || node.nttype === 'windows' || node.nttype === 'linux' || node.nttype === 'ssh' || node.ssh));
        var actions = '<button type="button" class="nt-group-device-btn" data-nt-group-device-details="' + escapeHtml(node._id) + '">Details</button>';
        if (connectable && typeof connectToNode === 'function') {
            actions += '<button type="button" class="nt-group-device-btn is-connect" data-nt-group-device-connect="' + escapeHtml(node._id) + '">Connect</button>';
        }
        return '<div class="nt-group-device" data-device-search="' + escapeHtml(searchText) + '">' +
            '<span class="nt-group-device-icon"><i class="fa-solid ' + displayIcon(node, os) + '"></i></span>' +
            '<span class="nt-group-device-copy"><strong>' + escapeHtml(node.name || node.rname || node._id) + '</strong><small>' + escapeHtml(os.label + ' · ' + address) + '</small></span>' +
            '<span class="nt-group-device-actions">' + actions + '</span></div>';
    }

    function filterGroupsDashboard(panel) {
        var q = String(ntGroupsViewSearch || '').trim().toLowerCase();
        Array.prototype.forEach.call(panel.querySelectorAll('.nt-group-card'), function (card) {
            var groupText = card.getAttribute('data-group-search') || '';
            var groupMatch = !q || groupText.indexOf(q) >= 0;
            var anyDevice = false;
            Array.prototype.forEach.call(card.querySelectorAll('.nt-group-device'), function (row) {
                var devText = row.getAttribute('data-device-search') || '';
                var show = !q || groupMatch || devText.indexOf(q) >= 0;
                row.style.display = show ? '' : 'none';
                if (show && devText) anyDevice = true;
            });
            card.style.display = (!q || groupMatch || anyDevice) ? '' : 'none';
            var body = card.querySelector('.nt-group-accordion-body');
            if (body) body.style.display = (card.classList.contains('is-open') || q) ? '' : 'none';
        });
    }

    function renderGroupsSection(root) {
        var panel = document.createElement('section');
        panel.id = 'ntGroupsSection';
        panel.className = 'nt-groups-section';
        var html = '<div class="nt-group-separator-heading"><div><span class="nt-summary-eyebrow">ACCESS CONTROL</span><h2>Group</h2><p>Access Groups and the devices assigned to each group.</p></div>' +
            '<div class="nt-groups-controls"><label class="nt-groups-search"><i class="fa-solid fa-magnifying-glass"></i><input id="ntGroupsSearch" type="search" placeholder="Search groups or devices..." value="' + escapeHtml(ntGroupsViewSearch) + '"></label>' +
            '<button type="button" class="nt-summary-btn" id="ntGroupsRefresh"><i class="fa-solid fa-rotate"></i> Refresh</button>' +
            '<button type="button" class="nt-summary-btn is-primary" id="ntGroupsManageGroups"><i class="fa-solid fa-users-gear"></i> Manage Groups</button></div></div>';

        if (ntGroupsViewError && (!ntGroupsView || ntGroupsView.length === 0)) {
            html += '<div class="nt-group-empty-state is-error"><i class="fa-solid fa-triangle-exclamation"></i><strong>Unable to load groups</strong><p>' + escapeHtml(ntGroupsViewError) + '</p><button type="button" class="nt-summary-btn is-primary" id="ntGroupsRetry">Try again</button></div>';
            panel.innerHTML = html;
            root.appendChild(panel);
            bindGroupsSection(panel);
            return;
        }
        if (!ntGroupsView) {
            html += '<div class="nt-group-empty-state"><i class="fa-solid fa-users"></i><strong>Loading groups...</strong><p>Gathering Access Groups and their assigned devices.</p></div>';
            panel.innerHTML = html;
            root.appendChild(panel);
            bindGroupsSection(panel);
            return;
        }
        if (ntGroupsView.length === 0) {
            html += '<div class="nt-group-empty-state"><i class="fa-solid fa-users"></i><strong>No access groups yet</strong><p>Create an Access Group using + Add Group or the Manage Groups button.</p><button type="button" class="nt-summary-btn is-primary" id="ntGroupsManageEmpty">Open Group Manager</button></div>';
            panel.innerHTML = html;
            root.appendChild(panel);
            bindGroupsSection(panel);
            return;
        }

        var nodeMap = {};
        allNodes().forEach(function (node) { if (node && node._id) nodeMap[node._id] = node; });
        var groups = ntGroupsView.slice().sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || '')); });
        html += '<div class="nt-group-cards nt-group-accordion">';
        groups.forEach(function (g) {
            var gid = g.id || '';
            var nodes = (g.nodes || []).slice();
            var users = g.users || [];
            var apps = g.apps || [];
            var isOpen = !!ntGroupExpanded[gid];
            var groupSearch = (String(g.name || '') + ' ' + String(g.desc || '')).toLowerCase();
            var deviceHtml = '';
            if (nodes.length === 0) {
                deviceHtml = '<div class="nt-group-empty"><i class="fa-solid fa-circle-info"></i> No devices assigned to this group yet. Use Manage Devices to add devices.</div>';
            } else {
                var sortedNodes = nodes.slice().sort(function (a, b) {
                    var na = nodeMap[a] ? (nodeMap[a].name || nodeMap[a].rname || a) : a;
                    var nb = nodeMap[b] ? (nodeMap[b].name || nodeMap[b].rname || b) : b;
                    return String(na).localeCompare(String(nb));
                });
                deviceHtml = '<div class="nt-group-devices">' + sortedNodes.map(function (id) { return groupDeviceRowHtml(id, nodeMap); }).join('') + '</div>';
            }
            html += '<section class="nt-group-card nt-group-accordion-item' + (isOpen ? ' is-open' : '') + '" data-nt-group-card="' + escapeHtml(gid) + '" data-group-search="' + escapeHtml(groupSearch) + '">' +
                '<div class="nt-group-head"><button type="button" class="nt-group-expand-btn" data-nt-group-toggle="' + escapeHtml(gid) + '" aria-expanded="' + (isOpen ? 'true' : 'false') + '" title="Show devices"><i class="fa-solid fa-chevron-right"></i></button>' +
                '<button type="button" class="nt-group-title nt-group-title-btn" data-nt-group-toggle="' + escapeHtml(gid) + '"><span class="nt-group-title-icon"><i class="fa-solid fa-users"></i></span><span><h3>' + escapeHtml(g.name || gid) + '</h3>' +
                (g.desc ? '<p>' + escapeHtml(g.desc) + '</p>' : '') + '</span></button>' +
                '<div class="nt-group-meta"><span class="nt-group-count">' + nodes.length + ' device' + (nodes.length === 1 ? '' : 's') + '</span><span class="nt-group-count">' + users.length + ' user' + (users.length === 1 ? '' : 's') + '</span><span class="nt-group-count">' + apps.length + ' web app' + (apps.length === 1 ? '' : 's') + '</span></div>' +
                '<div class="nt-group-actions"><button type="button" class="nt-group-action-btn is-primary" data-nt-group-manage="' + escapeHtml(gid) + '"><i class="fa-solid fa-desktop"></i> Manage Devices</button>' +
                '<button type="button" class="nt-group-action-btn is-danger" data-nt-group-delete="' + escapeHtml(gid) + '" data-nt-group-name="' + escapeHtml(g.name || gid) + '"><i class="fa-solid fa-trash"></i> Delete</button></div></div>' +
                '<div class="nt-group-accordion-body" style="' + (isOpen ? '' : 'display:none;') + '">' + deviceHtml + '</div></section>';
        });
        html += '</div>';
        panel.innerHTML = html;
        root.appendChild(panel);
        bindGroupsSection(panel);
    }

    function saveGroupDeviceChanges(gid, adds, removes, nodeMap, cb) {
        var api = window.ntAccessGroups;
        if (!api || typeof api.request !== 'function') { cb({ ok: false, errors: ['Access Groups API unavailable'] }); return; }
        var ops = [];
        adds.forEach(function (id) {
            var n = nodeMap[id]; if (n) ops.push({ action: 'adddeviceuser', nodeid: n._id, nodename: n.name, userids: [gid], rights: 8, remove: false });
        });
        removes.forEach(function (id) {
            var n = nodeMap[id]; if (n) ops.push({ action: 'adddeviceuser', nodeid: n._id, nodename: n.name, userids: [gid], rights: 0, remove: true });
        });
        if (ops.length === 0) { cb({ ok: true, errors: [] }); return; }
        var remaining = ops.length, errors = [];
        ops.forEach(function (cmd) {
            api.request(cmd, function (msg) {
                if (msg.result !== 'ok') errors.push(msg.result || 'unknown error');
                remaining--;
                if (remaining === 0) cb({ ok: errors.length === 0, errors: errors });
            });
        });
    }

    function openGroupDevicesDialog(gid) {
        var api = window.ntAccessGroups;
        if (!api || typeof api.fetchGroups !== 'function' || typeof window.setModalContent !== 'function' || typeof window.showModal !== 'function') return;
        if (document.querySelector('#xxAddAgentModal.show') || document.querySelector('.modal-backdrop')) {
            window.setTimeout(function () { openGroupDevicesDialog(gid); }, 350);
            return;
        }
        api.fetchGroups(function (groups, status) {
            if (status && (status < 200 || status >= 300)) { window.alert('Unable to load groups.'); return; }
            var group = null;
            (groups || []).forEach(function (g) { if (g.id === gid) group = g; });
            if (!group) { window.alert('Access group no longer exists.'); loadGroupsView(true); return; }
            var nodeMap = {};
            var devices = allNodes().slice().sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || '')); });
            devices.forEach(function (n) { if (n && n._id) nodeMap[n._id] = n; });
            var current = {};
            (group.nodes || []).forEach(function (id) { current[id] = true; });
            var html = '<p class="nt-ssh-intro">Choose the devices that belong to <b>' + escapeHtml(group.name || gid) + '</b>. Members of this group can access the selected devices.</p>' +
                '<label class="nt-ssh-field">Search devices<input id="ntGroupDeviceSearch" class="form-control" autocomplete="off" placeholder="Filter devices..."></label>' +
                '<div class="nt-access-check-list" id="ntGroupDeviceList" style="margin-top:10px">';
            devices.forEach(function (n) {
                var os = osInfo(n);
                var searchText = [n.name, n.rname, n.host, displayAddress(n), os.label].filter(Boolean).join(' ').toLowerCase();
                var checked = current[n._id] ? ' checked' : '';
                html += '<label class="nt-access-check-row" data-group-device-search="' + escapeHtml(searchText) + '"><input type="checkbox" name="ntGroupDeviceCheck" value="' + escapeHtml(n._id) + '"' + checked + '>' +
                    '<span><strong>' + escapeHtml(n.name || n.rname || n._id) + '</strong><small>' + escapeHtml(os.label + ' · ' + displayAddress(n)) + '</small></span></label>';
            });
            if (devices.length === 0) html += '<div class="nt-access-empty-note">No devices are available.</div>';
            html += '</div>';
            window.setModalContent('xxAddAgent', 'Manage Group Devices', html);
            window.showModal('xxAddAgentModal', 'idx_dlgOkButton', function () {
                var selected = {};
                Array.prototype.forEach.call(document.querySelectorAll('input[name="ntGroupDeviceCheck"]:checked'), function (cb) { selected[cb.value] = true; });
                var adds = [], removes = [];
                Object.keys(selected).forEach(function (id) { if (!current[id]) adds.push(id); });
                Object.keys(current).forEach(function (id) { if (nodeMap[id] && !selected[id]) removes.push(id); });
                saveGroupDeviceChanges(gid, adds, removes, nodeMap, function (result) {
                    if (!result.ok) window.alert('Some device assignments failed: ' + (result.errors || []).join(', '));
                    loadGroupsView(true);
                    lastSignature = '';
                    refresh();
                });
            });
            var search = document.getElementById('ntGroupDeviceSearch');
            if (search) search.addEventListener('input', function () {
                var q = search.value.toLowerCase().trim();
                Array.prototype.forEach.call(document.querySelectorAll('#ntGroupDeviceList .nt-access-check-row'), function (row) {
                    row.style.display = ((row.getAttribute('data-group-device-search') || '').indexOf(q) >= 0) ? '' : 'none';
                });
            });
        });
    }

    function bindGroupsSection(panel) {
        if (!panel) return;
        var search = panel.querySelector('#ntGroupsSearch');
        if (search) {
            search.value = ntGroupsViewSearch;
            search.addEventListener('input', function () {
                ntGroupsViewSearch = search.value;
                filterGroupsDashboard(panel);
            });
        }
        var refreshBtn = panel.querySelector('#ntGroupsRefresh');
        if (refreshBtn) refreshBtn.addEventListener('click', function () { loadGroupsView(true); });
        var retryBtn = panel.querySelector('#ntGroupsRetry');
        if (retryBtn) retryBtn.addEventListener('click', function () { loadGroupsView(true); });
        var manageBtn = panel.querySelector('#ntGroupsManageGroups');
        if (manageBtn) manageBtn.addEventListener('click', function () { if (window.ntAccessGroups && typeof window.ntAccessGroups.openGroupManager === 'function') window.ntAccessGroups.openGroupManager(); });
        var manageEmpty = panel.querySelector('#ntGroupsManageEmpty');
        if (manageEmpty) manageEmpty.addEventListener('click', function () { if (window.ntAccessGroups && typeof window.ntAccessGroups.openGroupManager === 'function') window.ntAccessGroups.openGroupManager(); });
        Array.prototype.forEach.call(panel.querySelectorAll('[data-nt-group-toggle]'), function (btn) {
            btn.addEventListener('click', function (event) {
                event.preventDefault();
                event.stopPropagation();
                var gid = btn.getAttribute('data-nt-group-toggle');
                var card = btn.closest ? btn.closest('.nt-group-card') : null;
                if (!card) return;
                var open = !card.classList.contains('is-open');
                card.classList.toggle('is-open', open);
                var body = card.querySelector('.nt-group-accordion-body');
                if (body) body.style.display = open ? '' : 'none';
                Array.prototype.forEach.call(card.querySelectorAll('[data-nt-group-toggle]'), function (b) { b.setAttribute('aria-expanded', open ? 'true' : 'false'); });
                ntGroupExpanded[gid] = open;
                if (ntGroupsViewSearch) filterGroupsDashboard(panel);
            });
        });
        Array.prototype.forEach.call(panel.querySelectorAll('[data-nt-group-manage]'), function (btn) {
            btn.addEventListener('click', function (event) { event.stopPropagation(); openGroupDevicesDialog(btn.getAttribute('data-nt-group-manage')); });
        });
        Array.prototype.forEach.call(panel.querySelectorAll('[data-nt-group-delete]'), function (btn) {
            btn.addEventListener('click', function (event) {
                event.stopPropagation();
                var gid = btn.getAttribute('data-nt-group-delete');
                var name = btn.getAttribute('data-nt-group-name') || gid;
                if (!window.confirm('Delete access group "' + name + '"? Users and devices will lose the access granted by this group.')) return;
                var api = window.ntAccessGroups;
                if (!api || typeof api.request !== 'function') return;
                btn.disabled = true;
                api.request({ action: 'deleteusergroup', ugrpid: gid }, function (msg) {
                    if (msg.result === 'ok') {
                        api.pruneGroups(function () { loadGroupsView(true); });
                    } else {
                        btn.disabled = false;
                        window.alert('Delete failed: ' + (msg.result || 'unknown error'));
                    }
                });
            });
        });
        var currentNodes = {};
        allNodes().forEach(function (n) { if (n && n._id) currentNodes[n._id] = n; });
        Array.prototype.forEach.call(panel.querySelectorAll('[data-nt-group-device-details]'), function (btn) {
            btn.addEventListener('click', function (event) {
                var nodeid = btn.getAttribute('data-nt-group-device-details');
                if (typeof window.gotoDevice === 'function') window.gotoDevice(nodeid, 10, 0, event);
            });
        });
        Array.prototype.forEach.call(panel.querySelectorAll('[data-nt-group-device-connect]'), function (btn) {
            btn.addEventListener('click', function (event) {
                var node = currentNodes[btn.getAttribute('data-nt-group-device-connect')];
                if (node && typeof connectToNode === 'function') connectToNode(node, event);
            });
        });
        filterGroupsDashboard(panel);
    }

    // ---- NTCD Access Summary tab (full admin analytics) ----
    function fmtSummaryDuration(totalSeconds) {
        var s = Math.max(0, Math.round(Number(totalSeconds) || 0));
        var d = Math.floor(s / 86400); s %= 86400;
        var h = Math.floor(s / 3600); s %= 3600;
        var m = Math.floor(s / 60); var sec = s % 60;
        if (d > 0) return d + 'd ' + h + 'h';
        if (h > 0) return h + 'h ' + (m < 10 ? '0' : '') + m + 'm';
        if (m > 0) return m + 'm ' + (sec < 10 ? '0' : '') + sec + 's';
        return sec + 's';
    }

    function fmtSummaryLongDuration(seconds) {
        var s = Math.max(0, Math.round(Number(seconds) || 0));
        var days = Math.floor(s / 86400); s %= 86400;
        var h = Math.floor(s / 3600); s %= 3600;
        var m = Math.floor(s / 60); var sec = s % 60;
        function z(n) { return (n < 10 ? '0' : '') + n; }
        return days + ' days ' + z(h) + ':' + z(m) + ':' + z(sec);
    }

    function loadSummary(force) {
        if (!isAdminUser()) return;
        if (ntSummaryLoading && !force) return;
        if (!force && ntSummary && (Date.now() - ntSummaryLoadedAt) < 30000) return;
        ntSummaryLoading = true;
        ntSummaryError = '';
        var requestId = ++ntSummaryRequestId;
        var xhr = new XMLHttpRequest();
        var query = 'days=' + encodeURIComponent(String(ntSummaryCustom ? '0' : ntSummaryDays));
        if (ntSummaryCustom && ntSummaryFrom && ntSummaryTo) query = 'from=' + encodeURIComponent(String(ntSummaryFrom)) + '&to=' + encodeURIComponent(String(ntSummaryTo));
        xhr.open('GET', (window.domainurl || '/') + 'ntsummary.ashx?' + query, true);
        xhr.timeout = 20000;
        xhr.onload = function () {
            if (requestId !== ntSummaryRequestId) return;
            ntSummaryLoading = false;
            if (xhr.status >= 200 && xhr.status < 300) {
                try { ntSummary = JSON.parse(xhr.responseText); ntSummaryLoadedAt = Date.now(); ntSummaryError = ''; }
                catch (e) { ntSummaryError = 'Unable to parse the summary response'; }
            } else {
                ntSummaryError = 'Unable to load access summary (' + xhr.status + ')';
            }
            lastSignature = '';
            refresh();
        };
        xhr.onerror = function () {
            if (requestId !== ntSummaryRequestId) return;
            ntSummaryLoading = false; ntSummaryError = 'Unable to reach the summary service'; lastSignature = ''; refresh();
        };
        xhr.ontimeout = function () {
            if (requestId !== ntSummaryRequestId) return;
            ntSummaryLoading = false; ntSummaryError = 'Summary request timed out'; lastSignature = ''; refresh();
        };
        xhr.send();
    }

    function summaryTypeBadge(type) {
        var isWeb = String(type || '') === 'Web Application';
        return '<span class="nt-summary-badge' + (isWeb ? ' is-web' : '') + '">' + (isWeb ? 'Web Application' : 'Device') + '</span>';
    }

    function summaryRangeLabel() {
        if (ntSummaryCustom && ntSummaryFrom && ntSummaryTo) {
            return new Date(ntSummaryFrom).toLocaleString() + ' \u2013 ' + new Date(ntSummaryTo).toLocaleString();
        }
        return ntSummaryDays === 0 ? 'All time' : ('Last ' + ntSummaryDays + ' days');
    }

    function summaryLocalInputValue(ms) {
        var d = new Date(Number(ms) || Date.now());
        function z(n) { return (n < 10 ? '0' : '') + n; }
        return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + 'T' + z(d.getHours()) + ':' + z(d.getMinutes());
    }

    function summaryDateLabel(ms) {
        if (!ms) return '-';
        var d = new Date(ms);
        if (isNaN(d.getTime())) return '-';
        return d.toLocaleDateString() + ' ' + d.toLocaleTimeString();
    }

    function summaryLineChartMarkup(series, labels, opts) {
        opts = opts || {};
        if (!labels || labels.length === 0) return '';
        var count = labels.length;
        var padL = 42, padR = 18, padT = 26, padB = 34;
        var pointSpacing = (series.length > 1) ? 34 : 30;
        var width = Math.max(760, Math.min(6000, (Math.max(1, count - 1) * pointSpacing + padL + padR + 16)));
        var height = opts.height || 230;
        var plotW = width - padL - padR, plotH = height - padT - padB;
        var maxVal = 0;
        series.forEach(function (s) { (s.values || []).forEach(function (v) { if (Number(v) > maxVal) maxVal = Number(v); }); });
        if (maxVal <= 0) maxVal = 4;
        var tickCount = 4;
        var step = Math.ceil(maxVal / tickCount);
        if (step <= 0) step = 1;
        var niceMax = step * tickCount;
        function xAt(i) { return (count <= 1) ? (padL + plotW / 2) : (padL + (plotW * i / (count - 1))); }
        function yAt(v) { return padT + plotH - (Math.max(0, Number(v) || 0) / niceMax) * plotH; }
        var labelHalo = opts.labelHalo || '#ffffff';
        var svg = '<svg class="nt-summary-line-svg" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height + '" role="img" style="width:' + width + 'px;max-width:none;height:auto;display:block">';
        for (var ti = 0; ti <= tickCount; ti++) {
            var val = step * ti;
            var y = yAt(val);
            svg += '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (width - padR) + '" y2="' + y.toFixed(1) + '" stroke="rgba(112,169,220,.16)" stroke-width="1"/>';
            svg += '<text x="' + (padL - 7) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" fill="#8fa8c3" font-size="10">' + val + '</text>';
        }
        var maxDateLabels = Math.max(1, Math.floor(plotW / 46));
        var labelStep = Math.max(1, Math.ceil(count / maxDateLabels));
        for (var li = 0; li < count; li += labelStep) {
            svg += '<text x="' + xAt(li).toFixed(1) + '" y="' + (height - 10) + '" text-anchor="middle" fill="#8fa8c3" font-size="10">' + escapeText(String(labels[li]).slice(5)) + '</text>';
        }
        if (count > 1 && ((count - 1) % labelStep) !== 0) {
            svg += '<text x="' + xAt(count - 1).toFixed(1) + '" y="' + (height - 10) + '" text-anchor="end" fill="#8fa8c3" font-size="10">' + escapeText(String(labels[count - 1]).slice(5)) + '</text>';
        }
        series.forEach(function (s, sIndex) {
            var vals = s.values || [];
            if (!vals.length) return;
            var color = s.color || '#6fa8ff';
            var pts = vals.map(function (v, i) { return xAt(i).toFixed(1) + ',' + yAt(v).toFixed(1); }).join(' ');
            if (s.fill) {
                var firstX = xAt(0).toFixed(1), lastX = xAt(count - 1).toFixed(1);
                var baseline = (padT + plotH).toFixed(1);
                svg += '<polygon points="' + firstX + ',' + baseline + ' ' + pts + ' ' + lastX + ',' + baseline + '" fill="' + color + '" fill-opacity="' + (s.fillOpacity || 0.22) + '"/>';
            }
            svg += '<polyline fill="none" stroke="' + color + '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="' + pts + '"/>';
            var baseOffset = (series.length > 1) ? ((sIndex % 2 === 0) ? -10 : 15) : -10;
            vals.forEach(function (v, i) {
                var px = xAt(i), py = yAt(v);
                svg += '<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="2.4" fill="' + color + '"><title>' + escapeText(labels[i] + ': ' + v + ' ' + (s.unit || '')) + '</title></circle>';
                var labelY = Math.max(padT + 4, Math.min(padT + plotH - 2, py + baseOffset));
                svg += '<text x="' + px.toFixed(1) + '" y="' + labelY.toFixed(1) + '" text-anchor="middle" fill="' + color + '" font-size="9.5" font-weight="700" paint-order="stroke" stroke="' + labelHalo + '" stroke-width="2.6" stroke-linejoin="round">' + escapeText(String(v)) + '</text>';
            });
        });
        svg += '</svg>';
        var legend = '<div class="nt-summary-chart-legend">' + series.map(function (s) {
            return '<span><i style="background:' + (s.color || '#6fa8ff') + '"></i>' + escapeText(s.name || '') + '</span>';
        }).join('') + '</div>';
        return '<div class="nt-summary-chart">' + legend + svg + '</div>';
    }

    function summaryGroupTableHtml(rows, emptyText) {
        if (!rows || rows.length === 0) return '<div class="nt-summary-empty">' + escapeText(emptyText || 'No group activity found.') + '</div>';
        var maxSessions = 1;
        rows.forEach(function (r) { if ((r.sessions || 0) > maxSessions) maxSessions = r.sessions || 0; });
        var html = '<table class="nt-summary-table"><thead><tr><th>Date</th><th>Group</th><th>Sessions</th><th>Connection Time</th></tr></thead><tbody>';
        rows.forEach(function (r) {
            html += '<tr><td>' + escapeText(r.lastDate || '-') + '</td><td><strong>' + escapeText(r.name || 'Unassigned') + '</strong></td>' +
                '<td><div class="nt-summary-table-bar"><span style="width:' + Math.max(6, Math.round(((r.sessions || 0) / maxSessions) * 100)) + '%"></span></div><b>' + (r.sessions || 0) + '</b></td>' +
                '<td>' + escapeText(fmtSummaryDuration(r.duration || 0)) + '</td></tr>';
        });
        return html + '</tbody></table>';
    }

    function summaryKpiHtml(icon, label, value, sub) {
        return '<div class="nt-summary-kpi"><span class="nt-summary-kpi-icon"><i class="fa-solid ' + icon + '"></i></span><div class="nt-summary-kpi-copy"><span>' + escapeHtml(label) + '</span><strong>' + escapeHtml(String(value)) + '</strong><small>' + escapeHtml(sub || '') + '</small></div></div>';
    }

    function renderSummaryDashboard(root) {
        var panel = document.createElement('div');
        panel.id = 'ntSummaryDashboard';
        panel.className = 'nt-summary-dashboard';
        var html = '<div class="nt-summary-head"><div><span class="nt-summary-eyebrow">CONNECT ANALYTICS</span><h2>Access Summary</h2><p>Most accessed devices, user access patterns and peak connection times for ' + escapeHtml(summaryRangeLabel().toLowerCase()) + '.</p></div>' +
            '<div class="nt-summary-controls">' +
            '<div class="nt-summary-range">' +
            [[7, 'Last 7 days'], [30, 'Last 30 days'], [0, 'All time'], ['custom', 'Custom']].map(function (r) {
                var active = (r[0] === 'custom') ? ntSummaryCustom : (!ntSummaryCustom && ntSummaryDays === r[0]);
                return '<button type="button" class="nt-summary-range-btn' + (active ? ' is-active' : '') + '" data-nt-summary-days="' + r[0] + '">' + r[1] + '</button>';
            }).join('') +
            '</div>' +
            '<button type="button" class="nt-summary-btn" id="ntSummaryRefresh"><i class="fa-solid fa-rotate"></i> Refresh</button>' +
            '<button type="button" class="nt-summary-btn is-primary" id="ntSummaryDownloadCsv"><i class="fa-solid fa-file-lines"></i> Download CSV</button>' +
            '<button type="button" class="nt-summary-btn is-accent" id="ntSummaryDownloadHtml"><i class="fa-solid fa-file-code"></i> Download HTML Report</button>' +
            '</div></div>';
        var customFrom = ntSummaryFrom || (ntSummary && ntSummary.from) || (Date.now() - 30 * 86400000);
        var customTo = ntSummaryTo || (ntSummary && ntSummary.to) || Date.now();
        html += '<div class="nt-summary-custom-range' + (ntSummaryCustom ? ' is-open' : '') + '" id="ntSummaryCustomRange">' +
            '<label>From <input type="datetime-local" id="ntSummaryFrom" value="' + escapeHtml(summaryLocalInputValue(customFrom)) + '"></label>' +
            '<label>To <input type="datetime-local" id="ntSummaryTo" value="' + escapeHtml(summaryLocalInputValue(customTo)) + '"></label>' +
            '<button type="button" class="nt-summary-btn is-primary" id="ntSummaryApplyRange">Apply range</button>' +
            '<span class="nt-summary-custom-hint">Choose any start and end date/time.</span>' +
            '</div>';

        if (ntSummaryError && !ntSummary) {
            html += '<div class="nt-summary-state is-error"><i class="fa-solid fa-triangle-exclamation"></i><strong>Unable to load summary</strong><p>' + escapeHtml(ntSummaryError) + '</p><button type="button" class="nt-summary-btn is-primary" id="ntSummaryRetry">Try again</button></div>';
            panel.innerHTML = html;
            root.appendChild(panel);
            bindSummaryControls(panel);
            return;
        }
        if (!ntSummary) {
            html += '<div class="nt-summary-state"><i class="fa-solid fa-chart-column"></i><strong>Loading access analytics...</strong><p>Reading session history and calculating top devices, user access and peak hours.</p></div>';
            panel.innerHTML = html;
            root.appendChild(panel);
            bindSummaryControls(panel);
            return;
        }

        var t = ntSummary.totals || {};
        html += '<div class="nt-summary-kpis">' +
            summaryKpiHtml('fa-bolt', 'Total Sessions', t.sessions || 0, 'Recorded access sessions') +
            summaryKpiHtml('fa-clock', 'Total Connection Time', fmtSummaryDuration(t.duration || 0), 'Across all sessions') +
            summaryKpiHtml('fa-users', 'Active Users', t.users || 0, 'Users who accessed targets') +
            summaryKpiHtml('fa-server', 'Targets Accessed', t.targets || 0, (t.devices || 0) + ' device' + ((t.devices || 0) === 1 ? '' : 's') + ' · ' + (t.apps || 0) + ' web app' + ((t.apps || 0) === 1 ? '' : 's')) +
            '</div>';

        html += '<div class="nt-summary-grid">';
        var daily = ntSummary.daily || [];
        var dayLabels = daily.map(function (d) { return d.date; });
        // Session and Account activity
        html += '<section class="nt-summary-panel nt-summary-panel-wide"><div class="nt-summary-panel-head"><div><h3>Sessions and Account Activity</h3><p>Sessions started and successful account logins per day</p></div><span class="nt-summary-panel-pill">' + daily.length + (daily.length === 1 ? ' day' : ' days') + '</span></div>';
        if (!daily.length) html += '<div class="nt-summary-empty">No activity in this time range.</div>';
        else html += summaryLineChartMarkup([
            { name: 'Sessions', color: '#bd762c', values: daily.map(function (d) { return d.sessions || 0; }), unit: 'sessions' },
            { name: 'Account activity', color: '#5379db', values: daily.map(function (d) { return d.accountLogins || 0; }), unit: 'logins' }
        ], dayLabels, { height: 220 });
        html += '</section>';

        // Peak Connection Times per day
        var maxDay = 1;
        daily.forEach(function (d) { if ((d.sessions || 0) > maxDay) maxDay = d.sessions || 0; });
        html += '<section class="nt-summary-panel"><div class="nt-summary-panel-head"><div><h3>Peak Connection Times (per day)</h3><p>Total connections on each day</p></div></div>';
        if (!daily.length) html += '<div class="nt-summary-empty">No daily activity.</div>';
        else {
            html += '<div class="nt-summary-days">';
            daily.forEach(function (d) {
                var height = (d.sessions || 0) > 0 ? Math.max(3, Math.round(((d.sessions || 0) / maxDay) * 100)) : 0;
                html += '<div class="nt-summary-day" title="' + escapeHtml(d.date) + ' \u2014 ' + (d.sessions || 0) + ' connection' + ((d.sessions || 0) === 1 ? '' : 's') + ' \u00b7 ' + fmtSummaryDuration(d.duration) + ' \u00b7 ' + (d.accountLogins || 0) + ' account login' + ((d.accountLogins || 0) === 1 ? '' : 's') + '"><em class="nt-summary-day-value">' + (d.sessions || 0) + '</em><div class="nt-summary-day-track"><span style="height:' + height + '%"></span></div><small>' + escapeHtml(String(d.date || '').slice(5)) + '</small></div>';
            });
            html += '</div><div class="nt-summary-foot">Busiest days: ' + ((ntSummary.topDays || []).slice(0, 3).map(function (d) { return '<strong>' + escapeHtml(d.date) + '</strong> (' + (d.sessions || 0) + ')'; }).join(' \u00b7 ') || '\u2014') + '</div>';
        }
        html += '</section>';

        // Concurrent target sessions
        var concurrent = ntSummary.concurrentDaily || [];
        var maxConcurrent = ntSummary.maxConcurrent || 0;
        html += '<section class="nt-summary-panel nt-summary-panel-wide"><div class="nt-summary-panel-head"><div><h3>Concurrent Target Sessions</h3><p>Maximum simultaneous sessions on each day</p></div><span class="nt-summary-panel-pill">Peak ' + maxConcurrent + '</span></div>';
        if (!concurrent.length || !dayLabels.length) html += '<div class="nt-summary-empty">No concurrency data.</div>';
        else html += summaryLineChartMarkup([
            { name: 'Max concurrent', color: '#5379db', fill: true, values: concurrent.map(function (d) { return d.max || 0; }), unit: 'sessions' },
            { name: 'Average concurrent', color: '#168b7e', values: concurrent.map(function (d) { return d.avg || 0; }), unit: 'sessions' }
        ], dayLabels, { height: 200 });
        html += '</section>';

        // Top targets
        var topTargets = ntSummary.topTargets || [];
        var maxTarget = 1;
        topTargets.forEach(function (x) { if ((x.sessions || 0) > maxTarget) maxTarget = x.sessions || 0; });
        html += '<section class="nt-summary-panel nt-summary-panel-wide"><div class="nt-summary-panel-head"><div><h3>Top 10 Most Accessed Devices &amp; Web Apps</h3><p>Ranked by number of access sessions</p></div><span class="nt-summary-panel-pill">' + topTargets.length + '</span></div>';
        if (topTargets.length === 0) html += '<div class="nt-summary-empty">No sessions found for this time range.</div>';
        else {
            html += '<div class="nt-summary-bars">';
            topTargets.forEach(function (x, i) {
                var pct = Math.max(3, Math.round(((x.sessions || 0) / maxTarget) * 100));
                html += '<div class="nt-summary-bar-row"><span class="nt-summary-rank">' + (i + 1) + '</span><div class="nt-summary-bar-main"><div class="nt-summary-bar-label"><strong>' + escapeHtml(x.name || 'Unknown') + '</strong>' + summaryTypeBadge(x.type) + '</div><div class="nt-summary-bar-track"><span style="width:' + pct + '%"></span></div></div><div class="nt-summary-bar-value"><strong>' + (x.sessions || 0) + '</strong><small>' + fmtSummaryDuration(x.duration) + '</small></div></div>';
            });
            html += '</div>';
        }
        html += '</section>';

        // Top longest sessions
        var longest = ntSummary.longestSessions || [];
        html += '<section class="nt-summary-panel nt-summary-panel-wide"><div class="nt-summary-panel-head"><div><h3>Top Longest Sessions</h3><p>Longest individual connections in the selected range</p></div><span class="nt-summary-panel-pill">' + longest.length + '</span></div>';
        if (!longest.length) html += '<div class="nt-summary-empty">No sessions found for this range.</div>';
        else {
            html += '<div class="nt-summary-table-wrap"><table class="nt-summary-table"><thead><tr><th>Start date</th><th>User</th><th>User group</th><th>Protocol</th><th>Target</th><th>Target group</th><th>Duration</th></tr></thead><tbody>';
            longest.forEach(function (row) {
                html += '<tr><td class="nt-summary-nowrap">' + escapeHtml(summaryDateLabel(row.time)) + '</td>' +
                    '<td>' + escapeHtml(row.user || 'Unknown user') + '</td>' +
                    '<td>' + escapeHtml((row.userGroups || []).join(', ')) + '</td>' +
                    '<td>' + escapeHtml(row.protocol || row.type || 'Remote Session') + '</td>' +
                    '<td>' + escapeHtml(row.target || 'Unknown') + '</td>' +
                    '<td>' + escapeHtml((row.targetGroups || []).join(', ')) + '</td>' +
                    '<td class="nt-summary-nowrap"><strong>' + escapeHtml(fmtSummaryLongDuration(row.duration)) + '</strong></td></tr>';
            });
            html += '</tbody></table></div>';
        }
        html += '</section>';

        // Groups
        html += '<section class="nt-summary-panel"><div class="nt-summary-panel-head"><div><h3>Top 10 Most Active User Groups</h3><p>Groups ranked by user session activity</p></div></div>' +
            summaryGroupTableHtml(ntSummary.topUserGroups || [], 'No user group activity found.') + '</section>';
        html += '<section class="nt-summary-panel"><div class="nt-summary-panel-head"><div><h3>Top 10 Most Used Target Groups</h3><p>Access groups ranked by target usage</p></div></div>' +
            summaryGroupTableHtml(ntSummary.topTargetGroups || [], 'No target group activity found.') + '</section>';

        // Peak hourly chart
        var hourly = ntSummary.hourly || [];
        var maxHour = 1;
        hourly.forEach(function (h) { if ((h.sessions || 0) > maxHour) maxHour = h.sessions || 0; });
        var topHours = ntSummary.topHours || [];
        html += '<section class="nt-summary-panel"><div class="nt-summary-panel-head"><div><h3>Peak Connection Times</h3><p>Sessions by hour of day</p></div></div>';
        if (!t.sessions) html += '<div class="nt-summary-empty">No connection time data.</div>';
        else {
            html += '<div class="nt-summary-hours">';
            hourly.forEach(function (h) {
                var height = (h.sessions || 0) > 0 ? Math.max(4, Math.round(((h.sessions || 0) / maxHour) * 100)) : 0;
                var isPeak = (h.sessions || 0) > 0 && topHours.some(function (p) { return p.hour === h.hour; });
                html += '<div class="nt-summary-hour' + (isPeak ? ' is-peak' : '') + '" title="' + escapeHtml(h.label) + ' — ' + (h.sessions || 0) + ' session' + ((h.sessions || 0) === 1 ? '' : 's') + ' · ' + fmtSummaryDuration(h.duration) + '"><em class="nt-summary-hour-value">' + (h.sessions || 0) + '</em><div class="nt-summary-hour-track"><span style="height:' + height + '%"></span></div><small>' + escapeHtml(h.label.slice(0, 2)) + '</small></div>';
            });
            html += '</div><div class="nt-summary-foot">Top hours: ' + (topHours.length ? topHours.map(function (h) { return '<strong>' + escapeHtml(h.label) + '</strong> (' + (h.sessions || 0) + ')'; }).join(' · ') : '—') + '</div>';
        }
        html += '</section>';

        // User -> Device access
        var pairs = (ntSummary.topUserAccess || []).slice(0, 10);
        var maxPair = 1;
        pairs.forEach(function (p) { if ((p.sessions || 0) > maxPair) maxPair = p.sessions || 0; });
        html += '<section class="nt-summary-panel nt-summary-panel-wide"><div class="nt-summary-panel-head"><div><h3>User → Device Access</h3><p>Which users access which devices or web applications most</p></div></div>';
        if (pairs.length === 0) html += '<div class="nt-summary-empty">No user access pairs found.</div>';
        else {
            html += '<div class="nt-summary-pairs">';
            pairs.forEach(function (p, i) {
                var pct = Math.max(3, Math.round(((p.sessions || 0) / maxPair) * 100));
                html += '<div class="nt-summary-pair"><span class="nt-summary-rank">' + (i + 1) + '</span><div class="nt-summary-pair-main"><div class="nt-summary-pair-label"><strong>' + escapeHtml(p.user || 'Unknown user') + '</strong><span class="nt-summary-arrow">→</span><strong>' + escapeHtml(p.target || 'Unknown') + '</strong>' + summaryTypeBadge(p.type) + '</div><div class="nt-summary-bar-track"><span style="width:' + pct + '%"></span></div></div><div class="nt-summary-bar-value"><strong>' + (p.sessions || 0) + '</strong><small>' + fmtSummaryDuration(p.duration) + '</small></div></div>';
            });
            html += '</div>';
        }
        html += '</section>';

        // Active users
        var topUsers = ntSummary.topUsers || [];
        html += '<section class="nt-summary-panel"><div class="nt-summary-panel-head"><div><h3>Most Active Users</h3><p>Users by session count and total time</p></div></div>';
        if (topUsers.length === 0) html += '<div class="nt-summary-empty">No user activity found.</div>';
        else {
            html += '<div class="nt-summary-list">';
            topUsers.forEach(function (u, i) {
                html += '<div class="nt-summary-list-row"><span class="nt-summary-rank">' + (i + 1) + '</span><div class="nt-summary-list-main"><strong>' + escapeHtml(u.user || 'Unknown user') + '</strong><small>' + (u.targetCount || 0) + ' target' + ((u.targetCount || 0) === 1 ? '' : 's') + '</small></div><div class="nt-summary-bar-value"><strong>' + (u.sessions || 0) + '</strong><small>' + fmtSummaryDuration(u.duration) + '</small></div></div>';
            });
            html += '</div>';
        }
        html += '</section>';
        html += '</div>';
        panel.innerHTML = html;
        root.appendChild(panel);
        bindSummaryControls(panel);
    }

    function bindSummaryControls(panel) {
        if (!panel) return;
        Array.prototype.forEach.call(panel.querySelectorAll('[data-nt-summary-days]'), function (btn) {
            btn.addEventListener('click', function () {
                var raw = btn.getAttribute('data-nt-summary-days');
                if (raw === 'custom') {
                    ntSummaryCustom = true;
                    var nowMs = Date.now();
                    if (!ntSummaryFrom) ntSummaryFrom = (ntSummary && ntSummary.from) || (nowMs - 30 * 86400000);
                    if (!ntSummaryTo) ntSummaryTo = (ntSummary && ntSummary.to) || nowMs;
                    lastSignature = '';
                    refresh();
                    return;
                }
                var days = parseInt(raw, 10);
                if (isNaN(days)) days = 30;
                if (!ntSummaryCustom && days === ntSummaryDays && ntSummary) return;
                ntSummaryCustom = false;
                ntSummaryDays = days;
                ntSummary = null;
                ntSummaryError = '';
                ntSummaryLoading = false;
                loadSummary(true);
                lastSignature = '';
                refresh();
            });
        });
        var applyRangeBtn = panel.querySelector('#ntSummaryApplyRange');
        if (applyRangeBtn) applyRangeBtn.addEventListener('click', function () {
            var fromEl = panel.querySelector('#ntSummaryFrom');
            var toEl = panel.querySelector('#ntSummaryTo');
            var fromMs = fromEl ? new Date(fromEl.value).getTime() : NaN;
            var toMs = toEl ? new Date(toEl.value).getTime() : NaN;
            if (!isFinite(fromMs) || !isFinite(toMs)) return;
            if (fromMs > toMs) { var tmp = fromMs; fromMs = toMs; toMs = tmp; }
            ntSummaryCustom = true;
            ntSummaryFrom = fromMs;
            ntSummaryTo = toMs;
            ntSummary = null;
            ntSummaryError = '';
            ntSummaryLoading = false;
            loadSummary(true);
            lastSignature = '';
            refresh();
        });
        var refreshBtn = panel.querySelector('#ntSummaryRefresh');
        if (refreshBtn) refreshBtn.addEventListener('click', function () { loadSummary(true); lastSignature = ''; refresh(); });
        var retryBtn = panel.querySelector('#ntSummaryRetry');
        if (retryBtn) retryBtn.addEventListener('click', function () { loadSummary(true); lastSignature = ''; refresh(); });
        var csvBtn = panel.querySelector('#ntSummaryDownloadCsv');
        if (csvBtn) csvBtn.addEventListener('click', downloadSummaryCsv);
        var htmlBtn = panel.querySelector('#ntSummaryDownloadHtml');
        if (htmlBtn) htmlBtn.addEventListener('click', downloadSummaryHtmlReport);
    }

    function summaryCsvText() {
        if (!ntSummary) return '';
        var rows = [['Started', 'User', 'Target', 'Type', 'Protocol', 'Duration Seconds', 'Duration']];
        (ntSummary.sessions || []).forEach(function (s) {
            rows.push([
                s.time ? new Date(s.time).toISOString() : '',
                s.user || '', s.target || '', s.type || '', s.protocol || '',
                Number(s.duration) || 0, fmtSummaryDuration(s.duration)
            ]);
        });
        return rows.map(function (row) {
            return row.map(function (cell) { return '"' + String(cell == null ? '' : cell).replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n');
    }

    function summaryHtmlReport() {
        if (!ntSummary) return '';
        var t = ntSummary.totals || {};
        var topTargets = ntSummary.topTargets || [];
        var topUsers = ntSummary.topUsers || [];
        var pairs = (ntSummary.topUserAccess || []).slice(0, 10);
        var hourly = ntSummary.hourly || [];
        var daily = ntSummary.daily || [];
        var longest = ntSummary.longestSessions || [];
        var concurrent = ntSummary.concurrentDaily || [];
        var maxTarget = 1; topTargets.forEach(function (x) { if ((x.sessions || 0) > maxTarget) maxTarget = x.sessions || 0; });
        var maxHour = 1; hourly.forEach(function (h) { if ((h.sessions || 0) > maxHour) maxHour = h.sessions || 0; });
        var maxPair = 1; pairs.forEach(function (p) { if ((p.sessions || 0) > maxPair) maxPair = p.sessions || 0; });
        var maxDay = 1; daily.forEach(function (d) { if ((d.sessions || 0) > maxDay) maxDay = d.sessions || 0; });
        var css = 'body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;margin:0;background:#f2f5f9;color:#172336}main{max-width:1100px;margin:0 auto;padding:28px}h1{margin:0 0 4px;font-size:28px}header{background:linear-gradient(135deg,#0f2239,#1b416b);color:#fff;padding:26px 30px;border-radius:14px;margin-bottom:20px}h1{color:#fff}header p{margin:4px 0 0;color:#cbe0f5}.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:18px}.kpi{background:#fff;border:1px solid #dbe5ef;border-radius:10px;padding:14px}.kpi span{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#65798f}.kpi strong{display:block;font-size:22px;margin:4px 0}.kpi small{color:#65798f}.panel{background:#fff;border:1px solid #dbe5ef;border-radius:10px;padding:16px 18px;margin-bottom:16px}.panel h2{font-size:16px;margin:0 0 12px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:7px 8px;border-bottom:1px solid #e7edf4;text-align:left}th{color:#65798f;text-transform:uppercase;font-size:10px;letter-spacing:.05em}.bar{height:7px;background:#e6eef7;border-radius:99px;overflow:hidden;min-width:60px}.bar span{display:block;height:100%;background:linear-gradient(90deg,#2f8cff,#69c0ff)}.hours{display:grid;grid-template-columns:repeat(24,1fr);gap:5px;align-items:end;height:150px;margin-top:10px}.hour{display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%;gap:4px}.hour-track{width:100%;height:115px;display:flex;align-items:flex-end;background:#eef3f9;border-radius:4px;overflow:hidden}.hour-track span{display:block;width:100%;background:linear-gradient(180deg,#2f8cff,#69c0ff)}.hour.is-peak .hour-track span{background:linear-gradient(180deg,#0b6ed6,#28a0ff)}.hour small{font-size:9px;color:#65798f}.days{display:flex;gap:5px;align-items:flex-end;height:130px;overflow-x:auto}.day{min-width:22px;flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:3px;height:100%}.day-track{width:100%;height:100px;display:flex;align-items:flex-end;background:#eef3f9;border-radius:3px;overflow:hidden}.day-track span{display:block;width:100%;background:linear-gradient(180deg,#2f8cff,#69c0ff)}.day small{font-size:8px;color:#65798f;white-space:nowrap}.badge{display:inline-block;font-size:9px;padding:1px 6px;border-radius:99px;background:#e8f1fb;color:#28669f;margin-left:5px}.badge.web{background:#e8f7ef;color:#1c7a53}.meta{color:#65798f;font-size:12px}.foot{margin-top:20px;color:#65798f;font-size:11px;text-align:center}.nt-summary-chart{margin-top:6px;overflow-x:auto}.hour-value,.day-value{display:block;min-height:10px;font-style:normal;font-size:9px;font-weight:700;color:#65798f;line-height:1.1;text-align:center}.nt-summary-chart-legend{display:flex;gap:14px;flex-wrap:wrap;margin:2px 0 6px;font-size:11px;color:#4b5f76}.nt-summary-chart-legend span{display:inline-flex;align-items:center;gap:5px}.nt-summary-chart-legend i{display:inline-block;width:9px;height:9px;border-radius:50%}.nt-summary-line-svg{width:100%;height:auto;display:block}.nt-summary-table-wrap{overflow-x:auto}.nt-summary-table{width:100%;border-collapse:collapse;font-size:11px}.nt-summary-table th,.nt-summary-table td{padding:6px 7px;border-bottom:1px solid #e7edf4;text-align:left;vertical-align:middle}.nt-summary-table th{color:#65798f;text-transform:uppercase;font-size:9px;letter-spacing:.04em}.nt-summary-table-bar{display:inline-block;width:70px;height:6px;background:#e6eef7;border-radius:99px;overflow:hidden;vertical-align:middle;margin-right:6px}.nt-summary-table-bar span{display:block;height:100%;background:linear-gradient(90deg,#f0a26b,#f7c59f)}.nt-summary-nowrap{white-space:nowrap}@media print{body{background:#fff}main{padding:0}.panel,.kpi{break-inside:avoid}}';
        var html = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>NTCD Access Summary Report</title><style>' + css + '</style></head><body><main>';
        html += '<header><h1>NTCD Access Summary Report</h1><p>Range: ' + escapeHtml(summaryRangeLabel()) + ' · Generated: ' + escapeHtml(new Date(ntSummary.generatedAt || Date.now()).toLocaleString()) + '</p></header>';
        html += '<div class="kpis">' +
            '<div class="kpi"><span>Total Sessions</span><strong>' + (t.sessions || 0) + '</strong><small>Recorded access sessions</small></div>' +
            '<div class="kpi"><span>Total Connection Time</span><strong>' + fmtSummaryDuration(t.duration || 0) + '</strong><small>Across all sessions</small></div>' +
            '<div class="kpi"><span>Active Users</span><strong>' + (t.users || 0) + '</strong><small>Users who accessed targets</small></div>' +
            '<div class="kpi"><span>Targets Accessed</span><strong>' + (t.targets || 0) + '</strong><small>' + (t.devices || 0) + ' devices · ' + (t.apps || 0) + ' web apps</small></div>' +
            '</div>';
        var reportLabels = daily.map(function (d) { return d.date; });
        html += '<div class="panel"><h2>Sessions and Account Activity</h2>' + (daily.length ? summaryLineChartMarkup([
            { name: 'Sessions', color: '#f0a26b', values: daily.map(function (d) { return d.sessions || 0; }), unit: 'sessions' },
            { name: 'Account activity', color: '#365e9e', values: daily.map(function (d) { return d.accountLogins || 0; }), unit: 'logins' }
        ], reportLabels, { height: 230, labelHalo: '#ffffff' }) : '<p class="meta">No activity in this range.</p>') + '</div>';
        html += '<div class="panel"><h2>Concurrent Target Sessions</h2>' + (concurrent.length ? summaryLineChartMarkup([
            { name: 'Max concurrent', color: '#4f83e8', fill: true, values: concurrent.map(function (d) { return d.max || 0; }), unit: 'sessions' },
            { name: 'Average concurrent', color: '#8fb8f5', values: concurrent.map(function (d) { return d.avg || 0; }), unit: 'sessions' }
        ], reportLabels, { height: 210, labelHalo: '#ffffff' }) + '<p class="meta">Peak concurrent sessions: <strong>' + (ntSummary.maxConcurrent || 0) + '</strong></p>' : '<p class="meta">No concurrency data.</p>') + '</div>';
        html += '<div class="panel"><h2>Top 10 Most Accessed Devices &amp; Web Apps</h2>' + (topTargets.length ? '<table><thead><tr><th>#</th><th>Target</th><th>Type</th><th>Sessions</th><th>Connection Time</th><th>Share</th></tr></thead><tbody>' + topTargets.map(function (x, i) {
            return '<tr><td>' + (i + 1) + '</td><td><strong>' + escapeHtml(x.name || 'Unknown') + '</strong></td><td>' + escapeHtml(x.type || 'Device') + '</td><td>' + (x.sessions || 0) + '</td><td>' + fmtSummaryDuration(x.duration) + '</td><td><div class="bar"><span style="width:' + Math.max(3, Math.round(((x.sessions || 0) / maxTarget) * 100)) + '%"></span></div></td></tr>';
        }).join('') + '</tbody></table>' : '<p class="meta">No sessions found.</p>') + '</div>';
        html += '<div class="panel"><h2>Peak Connection Times (Hour of Day)</h2>' + (t.sessions ? '<div class="hours">' + hourly.map(function (h) {
            var height = (h.sessions || 0) > 0 ? Math.max(4, Math.round(((h.sessions || 0) / maxHour) * 100)) : 0;
            var isPeak = (ntSummary.topHours || []).some(function (p) { return p.hour === h.hour; });
            return '<div class="hour' + (isPeak ? ' is-peak' : '') + '" title="' + escapeHtml(h.label) + ' — ' + (h.sessions || 0) + ' sessions"><em class="hour-value">' + (h.sessions || 0) + '</em><div class="hour-track"><span style="height:' + height + '%"></span></div><small>' + escapeHtml(h.label.slice(0, 2)) + '</small></div>';
        }).join('') + '</div><p class="meta">Peak hours: ' + ((ntSummary.topHours || []).map(function (h) { return escapeHtml(h.label) + ' (' + (h.sessions || 0) + ' sessions)'; }).join(' · ') || '—') + '</p>' : '<p class="meta">No connection time data.</p>') + '</div>';
        html += '<div class="panel"><h2>User → Device Access</h2>' + (pairs.length ? '<table><thead><tr><th>#</th><th>User</th><th>Target</th><th>Type</th><th>Sessions</th><th>Connection Time</th><th>Share</th></tr></thead><tbody>' + pairs.map(function (p, i) {
            return '<tr><td>' + (i + 1) + '</td><td>' + escapeHtml(p.user || 'Unknown user') + '</td><td>' + escapeHtml(p.target || 'Unknown') + '</td><td>' + escapeHtml(p.type || 'Device') + '</td><td>' + (p.sessions || 0) + '</td><td>' + fmtSummaryDuration(p.duration) + '</td><td><div class="bar"><span style="width:' + Math.max(3, Math.round(((p.sessions || 0) / maxPair) * 100)) + '%"></span></div></td></tr>';
        }).join('') + '</tbody></table>' : '<p class="meta">No user access pairs.</p>') + '</div>';
        html += '<div class="panel"><h2>Most Active Users</h2>' + (topUsers.length ? '<table><thead><tr><th>#</th><th>User</th><th>Sessions</th><th>Connection Time</th><th>Targets</th></tr></thead><tbody>' + topUsers.map(function (u, i) {
            return '<tr><td>' + (i + 1) + '</td><td><strong>' + escapeHtml(u.user || 'Unknown user') + '</strong></td><td>' + (u.sessions || 0) + '</td><td>' + fmtSummaryDuration(u.duration) + '</td><td>' + (u.targetCount || 0) + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p class="meta">No user activity.</p>') + '</div>';
        html += '<div class="panel"><h2>Top Longest Sessions</h2>' + (longest.length ? '<div class="nt-summary-table-wrap"><table class="nt-summary-table"><thead><tr><th>Start date</th><th>User</th><th>User group</th><th>Protocol</th><th>Target</th><th>Target group</th><th>Duration</th></tr></thead><tbody>' + longest.map(function (row) {
            return '<tr><td class="nt-summary-nowrap">' + escapeHtml(summaryDateLabel(row.time)) + '</td><td>' + escapeHtml(row.user || 'Unknown user') + '</td><td>' + escapeHtml((row.userGroups || []).join(', ')) + '</td><td>' + escapeHtml(row.protocol || row.type || 'Remote Session') + '</td><td>' + escapeHtml(row.target || 'Unknown') + '</td><td>' + escapeHtml((row.targetGroups || []).join(', ')) + '</td><td class="nt-summary-nowrap"><strong>' + escapeHtml(fmtSummaryLongDuration(row.duration)) + '</strong></td></tr>';
        }).join('') + '</tbody></table></div>' : '<p class="meta">No sessions found.</p>') + '</div>';
        html += '<div class="panel"><h2>Top 10 Most Active User Groups</h2>' + summaryGroupTableHtml(ntSummary.topUserGroups || [], 'No user group activity.') + '</div>';
        html += '<div class="panel"><h2>Top 10 Most Used Target Groups</h2>' + summaryGroupTableHtml(ntSummary.topTargetGroups || [], 'No target group activity.') + '</div>';
        html += '<div class="panel"><h2>Peak Connection Times (per day)</h2>' + (daily.length ? '<div class="days">' + daily.map(function (d) {
            return '<div class="day" title="' + escapeHtml(d.date) + ' — ' + (d.sessions || 0) + ' connections"><em class="day-value">' + (d.sessions || 0) + '</em><div class="day-track"><span style="height:' + Math.max(3, Math.round(((d.sessions || 0) / maxDay) * 100)) + '%"></span></div><small>' + escapeHtml(String(d.date || '').slice(5)) + '</small></div>';
        }).join('') + '</div><p class="meta">Busiest days: ' + ((ntSummary.topDays || []).slice(0, 5).map(function (d) { return escapeHtml(d.date) + ' (' + (d.sessions || 0) + ')'; }).join(' · ') || '—') + '</p>' : '<p class="meta">No daily activity.</p>') + '</div>';
        html += '<p class="foot">Generated by NTCD Control Center · ' + escapeHtml(summaryRangeLabel()) + '</p>';
        html += '</main></body></html>';
        return html;
    }

    function downloadSummaryFile(filename, content, mime) {
        var blob = new Blob([content], { type: mime || 'application/octet-stream' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { try { URL.revokeObjectURL(url); } catch (e) { } if (a.parentNode) a.parentNode.removeChild(a); }, 500);
    }

    function summaryFileStamp() {
        return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    }

    function downloadSummaryCsv() {
        if (!ntSummary) return;
        downloadSummaryFile('NTCD-Access-Summary-' + summaryFileStamp() + '.csv', summaryCsvText(), 'text/csv;charset=utf-8');
    }

    function downloadSummaryHtmlReport() {
        if (!ntSummary) return;
        downloadSummaryFile('NTCD-Access-Summary-Report-' + summaryFileStamp() + '.html', summaryHtmlReport(), 'text/html;charset=utf-8');
    }

    function filterState() {
        var input = document.getElementById('SearchInput');
        var select = document.getElementById('DevFilterSelect');
        var sort = document.getElementById('sortselect');
        return ((input && input.value) || '') + '::' + ((select && select.value) || '') + '::' + ((sort && sort.value) || '');
    }

    // Apply the same free-text search to web application cards. Device-only
    // status filters do not imply a web application's availability.
    function filteredWebApps(apps) {
        var input = document.getElementById('SearchInput');
        var query = input && input.value ? input.value.trim().toLowerCase() : '';
        if (!query) return apps;
        return apps.filter(function (app) {
            return [app.name, app.url].filter(Boolean).join(' ').toLowerCase().indexOf(query) >= 0;
        });
    }

    function filteredNodes(list) {
        var input = document.getElementById('SearchInput');
        var select = document.getElementById('DevFilterSelect');
        var query = input && input.value ? input.value.trim().toLowerCase() : '';
        var filter = select && select.value ? select.value : '';
        return list.filter(function (node) {
            // MeshCentral computes the complete filter and prefixed-search
            // semantics on node.v, including stars, tags, sessions and AMT.
            if ((filter && filter !== '0') || /(?:^|\s)!?(?:user|u|ip|group|g|tag|t|atag|a|os|amt|desc|wsc|connectivity|c):/i.test(query)) return node.v === true;
            if (query) {
                var haystack = [node.name, node.rname, node.host, node.ip, node.hostname, node.desc].filter(Boolean).join(' ').toLowerCase();
                if (haystack.indexOf(query) < 0) return false;
            }
            return true;
        });
    }

    function syncDeviceCardLayout() {
        var root = document.getElementById('ntDeviceDashboard');
        var view = document.getElementById('viewselect');
        var native = document.getElementById('xdevices');
        if (!root || !view || !native) return;
        var operatorNative = !isAdminUser() && String(view.value) !== '1';
        root.hidden = operatorNative;
        native.classList.toggle('nt-native-devices-hidden', !operatorNative || String(view.value) === '4');
        root.classList.toggle('nt-device-list-view', isAdminUser() && String(view.value) === '2');
        var notice = document.getElementById('ntPreviewEmpty');
        if (!notice) {
            notice = document.createElement('p');
            notice.id = 'ntPreviewEmpty';
            notice.setAttribute('role', 'status');
            notice.textContent = 'No desktop previews are available. Previews require an online device with a compatible agent and desktop access.';
            native.parentNode.insertBefore(notice, native.nextSibling);
        }
        notice.hidden = isAdminUser() || (view.value !== '3' && view.value !== '5') || !!native.querySelector('[id^="xkvmid_"]');
    }

    function refresh() {
        syncDeviceCardLayout();
        var list = allNodes();
        var visible = filteredNodes(list).filter(function (node) {
            return (deviceGroupTab === 'all') || (deviceGroupKey(node) === deviceGroupTab);
        });
        var groupsSig = '';
        if (isAdminUser()) {
            groupsSig = '::groups:' + (ntGroupsViewLoading ? '1' : '0') + ':' + (ntGroupsViewError || '') + ':' + (ntGroupsView ? ntGroupsView.map(function (g) {
                return [g.id, g.name || '', (g.nodes || []).join(','), (g.users || []).length, (g.apps || []).length].join(':');
            }).join('|') : '');
        }
        var signature = nodeSignature(list) + '::' + filterState() + '::' + deviceGroupTab + '::' + ntWebApps.map(function (a) { return a.id + a.name + a.url + (a.groups ? a.groups.join(',') : ''); }).join('|') + '::' + (window.ntServerStatsAt || 0) + groupsSig;
        if (signature !== lastSignature || !document.getElementById('ntDeviceDashboard')) {
            lastSignature = signature;
            render(visible);
            syncDeviceCardLayout();
        }
    }

    // Agentless devices never report an agent connection, so the native
    // connectivity state shows "Offline" even when RDP/SSH is reachable.
    // The server probes the target ports for us and we badge the cards.
    function fetchAgentlessStatus(list) {
        var now = Date.now();
        var ids = list.filter(function (node) { return isAgentless(node) && (ntDeviceStatus.cache[node._id] == null || (now - ntDeviceStatus.fetchedAt) > 30000); }).map(function (node) { return node._id; });
        if (ids.length === 0 || ntDeviceStatus.pending || ((now - ntDeviceStatus.fetchedAt) < 5000)) return;
        ntDeviceStatus.pending = true;
        var request = new XMLHttpRequest();
        request.open('GET', '/ntdevstatus.ashx?ids=' + encodeURIComponent(ids.join(',')), true);
        request.responseType = 'json';
        request.timeout = 8000;
        request.onload = function () {
            ntDeviceStatus.pending = false;
            ntDeviceStatus.fetchedAt = Date.now();
            if (request.status >= 200 && request.status < 300 && request.response) {
                var data = request.response;
                for (var id in data) { ntDeviceStatus.cache[id] = !!data[id].reachable; }
                if (document.getElementById('ntDeviceDashboard')) { lastSignature = ''; refresh(); }
            }
        };
        request.onerror = function () { ntDeviceStatus.pending = false; ntDeviceStatus.fetchedAt = Date.now(); };
        request.ontimeout = function () { ntDeviceStatus.pending = false; ntDeviceStatus.fetchedAt = Date.now(); };
        request.send();
    }

    // One-time Windows enforcement command, shown beside "+ Add Devices" so
    // it is easy to copy when preparing a new Windows target.
    var NT_ENFORCE_PS = 'New-ItemProperty -Path "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System" -Name LocalAccountTokenFilterPolicy -Value 1 -PropertyType DWord -Force';
    var NT_ENFORCE_CMD = 'reg add "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System" /v LocalAccountTokenFilterPolicy /t REG_DWORD /d 1 /f';

    function installEnforcementButton() {
        var addBtn = document.getElementById('AddDevicesButton');
        if (!addBtn || document.getElementById('ntEnforceCmdButton')) return;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'ntEnforceCmdButton';
        btn.className = 'btn btn-secondary btn-sm ms-2';
        btn.title = 'Show the one-time Windows enforcement command';
        btn.textContent = 'Enforcement command';
        btn.addEventListener('click', showEnforcementCommand);
        addBtn.parentNode.insertBefore(btn, addBtn.nextSibling);
    }

    function showEnforcementCommand() {
        if (typeof xxdialogMode !== 'undefined' && xxdialogMode) return;
        var x = '<p style="font-size:12px;margin-top:0">Run once on each Windows target from an <b>elevated</b> PowerShell (right-click &rarr; Run as administrator). The setting is machine-wide and only affects network logons coming from NTCD &mdash; local and RDP use is unchanged.</p>' +
            '<div style="font-weight:700;margin:8px 0 4px">PowerShell</div>' +
            '<textarea readonly id="ntEnforceCmd" rows="3" style="width:100%;font-family:monospace;font-size:11px" onclick="this.select()">' + escapeText(NT_ENFORCE_PS) + '</textarea>' +
            '<button type="button" class="btn btn-primary btn-sm" onclick="ntCopyEnforceCmd()">Copy</button>' +
            '<div style="font-weight:700;margin:12px 0 4px">Command prompt (alternative)</div>' +
            '<textarea readonly rows="2" style="width:100%;font-family:monospace;font-size:11px" onclick="this.select()">' + escapeText(NT_ENFORCE_CMD) + '</textarea>' +
            '<p style="font-size:11px;margin-top:8px">Not needed when the device has the NT agent installed, or when connecting with the built-in Administrator account.</p>';
        setModalContent('xxAddAgent', 'Enforcement command', x);
        showModal('xxAddAgentModal', 'idx_dlgOkButton', null);
    }

    window.ntCopyEnforceCmd = function () {
        var el = document.getElementById('ntEnforceCmd');
        if (!el) return;
        el.select();
        try { document.execCommand('copy'); } catch (e) { }
        try { if (navigator.clipboard) navigator.clipboard.writeText(el.value); } catch (e) { }
    };

    // ---- Web applications: authenticated proxy sessions ----
    var ntWebApps = [];
    var ntWebAppsFetchedAt = 0;
    var ntActivityApp = null;
    var ntActivityRaw = false;

    function webAppsUrl() { return (window.domainurl || '/') + 'ntwebapps.ashx'; }

    function canManageWebApps() {
        var u = window.userinfo;
        if ((u == null) || (u.siteadmin == null)) return false;
        return (Number(u.siteadmin) === 0xFFFFFFFF) || ((Number(u.siteadmin) & 2) != 0);
    }

    function fetchWebApps(cb) {
        var request = new XMLHttpRequest();
        request.open('GET', webAppsUrl(), true);
        request.onload = function () {
            try { ntWebApps = (JSON.parse(request.responseText).apps) || []; } catch (e) { ntWebApps = []; }
            if (cb) cb();
        };
        request.onerror = function () { if (cb) cb(); };
        request.send();
    }

    function postWebApps(payload, cb) {
        var request = new XMLHttpRequest();
        request.open('POST', webAppsUrl(), true);
        request.setRequestHeader('Content-Type', 'application/json');
        request.onload = function () {
            try { ntWebApps = (JSON.parse(request.responseText).apps) || ntWebApps; } catch (e) { }
            if (cb) cb();
        };
        request.onerror = function () { if (cb) cb(); };
        request.send(JSON.stringify(payload));
    }

    function openWebAppProceed(app) {
        // Streamed browser session on the NTCD server (guacamole VNC view).
        window.open((window.domainurl || '/') + 'ntbrowser.ashx?app=' + encodeURIComponent(app.id), '_blank', 'noopener');
    }
    function openWebApp(app) {
        if (!app || !app.id) return;
        if ((window.ntAccessGate != null) && (typeof window.ntAccessGate.gateConnect === 'function')) {
            window.ntAccessGate.gateConnect('webapp', app.id, app.name || app.id, function () { openWebAppProceed(app); });
            return;
        }
        openWebAppProceed(app);
    }

    function fmtBytes(n) {
        n = Number(n) || 0;
        if (n < 1024) return n + ' B';
        if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
        if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
        return (n / 1073741824).toFixed(1) + ' GB';
    }

    function fmtDuration(ms) {
        var s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
        var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
        function z(n) { return (n < 10 ? '0' : '') + n; }
        return (h ? (h + ':' + z(m)) : m) + ':' + z(sec);
    }

    function renderActivityView() {
        var app = ntWebApps.filter(function (a) { return a.id === ntActivityApp; })[0];
        var html = '<button type="button" class="btn btn-secondary btn-sm mb-2" id="ntWebActivityBack">&larr; Back</button>';
        html += '<button type="button" class="btn btn-secondary btn-sm mb-2 ms-1" id="ntWebActivityToggle">' + (ntActivityRaw ? 'Session summary' : 'Request log') + '</button>';
        html += '<h4 style="margin:4px 0 8px">' + escapeText(app ? app.name : ntActivityApp) + '</h4>';
        html += '<div id="ntWebActivityBody" style="max-height:420px;overflow:auto"><i>Loading...</i></div>';
        window.setModalContent('xxAddAgent', 'Web Applications', html);
        window.showModal('xxAddAgentModal', 'idx_dlgOkButton', null);
        document.getElementById('ntWebActivityBack').addEventListener('click', function () { ntActivityApp = null; renderWebAppsDialog(); });
        document.getElementById('ntWebActivityToggle').addEventListener('click', function () { ntActivityRaw = !ntActivityRaw; renderActivityView(); });
        if (ntActivityRaw) { loadRawActivity(); } else { loadSessionSummary(); }
    }

    // Session-level audit: one row per connection with its start/end metadata.
    function loadSessionSummary() {
        var request = new XMLHttpRequest();
        request.open('GET', webAppsUrl() + '?sessions=' + encodeURIComponent(ntActivityApp) + '&limit=100', true);
        request.onload = function () {
            var bodyEl = document.getElementById('ntWebActivityBody');
            if (!bodyEl) return;
            var sessions = [];
            try { sessions = (JSON.parse(request.responseText).sessions) || []; } catch (e) { }
            if (sessions.length === 0) { bodyEl.innerHTML = '<i>No sessions recorded yet.</i>'; return; }
            var table = '<table class="table table-sm table-hover"><thead><tr><th>Started</th><th>User</th><th>IP</th><th>Duration</th><th>Requests</th><th>Transfer</th><th>Ended</th></tr></thead><tbody>';
            sessions.forEach(function (sn) {
                var ended = sn.end ? ('<span style="color:#b45309">' + escapeText(sn.reason || 'closed') + '</span>') :
                    '<span style="color:#15803d">active / awaiting end record</span>';
                table += '<tr><td style="white-space:nowrap">' + escapeText(sn.start ? new Date(sn.start).toLocaleString() : '-') + '</td><td>' +
                    escapeText(String(sn.u || '').split('/').pop()) + '</td><td>' + escapeText(sn.ip || '-') + '</td><td>' +
                    escapeText(fmtDuration(sn.dur)) + '</td><td>' + (sn.req || 0) + '</td><td>' +
                    escapeText(fmtBytes(sn.bo || 0) + ' out / ' + fmtBytes(sn.bi || 0) + ' in') + '</td><td>' + ended + '</td></tr>';
            });
            table += '</tbody></table>';
            bodyEl.innerHTML = table;
        };
        request.onerror = function () { var el = document.getElementById('ntWebActivityBody'); if (el) el.innerHTML = '<i>Unable to load sessions.</i>'; };
        request.send();
    }

    // Request-level audit: every proxied request plus start/beacon/end records.
    function loadRawActivity() {
        var request = new XMLHttpRequest();
        request.open('GET', webAppsUrl() + '?activity=' + encodeURIComponent(ntActivityApp) + '&limit=200', true);
        request.onload = function () {
            var bodyEl = document.getElementById('ntWebActivityBody');
            if (!bodyEl) return;
            var entries = [];
            try { entries = (JSON.parse(request.responseText).activity) || []; } catch (e) { }
            if (entries.length === 0) { bodyEl.innerHTML = '<i>No activity recorded yet.</i>'; return; }
            var table = '<table class="table table-sm table-hover"><thead><tr><th>Time</th><th>User</th><th>Event</th><th>Details</th></tr></thead><tbody>';
            entries.forEach(function (e) {
                var ev = e.ev || 'request', label, details;
                if (ev === 'start') {
                    label = 'SESSION START';
                    details = 'IP ' + (e.ip || '-') + (e.p ? (' \u00b7 ' + e.p) : '');
                } else if (ev === 'end') {
                    label = 'SESSION END (' + (e.reason || 'closed') + ')';
                    details = 'duration ' + fmtDuration(e.dur) + ' \u00b7 ' + (e.req || 0) + ' requests \u00b7 ' + fmtBytes(e.bo || 0) + ' out / ' + fmtBytes(e.bi || 0) + ' in \u00b7 IP ' + (e.ip || '-');
                } else if (ev === 'beacon') {
                    label = 'CLIENT CLOSE';
                    details = 'tab closed, confirming disconnect...';
                } else {
                    label = e.m || 'REQ';
                    details = (e.p || '') + ' \u00b7 ' + (e.s || '') + (e.bo ? (' \u00b7 ' + fmtBytes(e.bo) + ' out') : '') + (e.bi ? (' \u00b7 ' + fmtBytes(e.bi) + ' in') : '');
                }
                table += '<tr><td style="white-space:nowrap">' + escapeText(new Date(e.t).toLocaleString()) + '</td><td>' +
                    escapeText(String(e.u || '').split('/').pop()) + '</td><td style="white-space:nowrap">' + escapeText(label) +
                    '</td><td style="font-family:monospace;font-size:11px;word-break:break-all">' + escapeText(details) + '</td></tr>';
            });
            table += '</tbody></table>';
            bodyEl.innerHTML = table;
        };
        request.onerror = function () { var el = document.getElementById('ntWebActivityBody'); if (el) el.innerHTML = '<i>Unable to load activity.</i>'; };
        request.send();
    }

    var ntWebAppGroups = [];

    function isFullAdminUser() {
        var u = window.userinfo;
        return (u != null) && (u.siteadmin != null) && (Number(u.siteadmin) === 0xFFFFFFFF);
    }

    function escapeHtml(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function loadWebAppGroups(cb) {
        if (window.ntAccessGroups && typeof window.ntAccessGroups.fetchGroups === 'function') {
            window.ntAccessGroups.fetchGroups(function (groups) {
                ntWebAppGroups = Array.isArray(groups) ? groups : [];
                if (cb) cb(ntWebAppGroups);
            });
        } else {
            ntWebAppGroups = [];
            if (cb) cb(ntWebAppGroups);
        }
    }

    function webAppGroupName(groupId) {
        for (var i = 0; i < ntWebAppGroups.length; i++) {
            if (ntWebAppGroups[i].id === groupId) return ntWebAppGroups[i].name || groupId;
        }
        return groupId;
    }

    function webAppGroupTags(app) {
        var ids = (app && Array.isArray(app.groups)) ? app.groups : [];
        if (ids.length === 0) return '<span class="nt-group-none">Not assigned</span>';
        return ids.map(function (id) {
            return '<span class="nt-group-tag">' + escapeHtml(webAppGroupName(id)) + '</span>';
        }).join(' ');
    }

    function webAppGroupChecklistHtml(name, selectedIds) {
        selectedIds = Array.isArray(selectedIds) ? selectedIds : [];
        if (ntWebAppGroups.length === 0) {
            return '<div class="nt-access-empty-note">No access groups yet. Create one first using <b>+ Add Group</b> on All Devices.</div>';
        }
        var html = '<div class="nt-access-check-list">';
        ntWebAppGroups.forEach(function (g) {
            var checked = selectedIds.indexOf(g.id) >= 0 ? ' checked' : '';
            var meta = [];
            if (g.desc) meta.push(g.desc);
            meta.push((g.nodes ? g.nodes.length : 0) + ' device' + ((g.nodes && g.nodes.length === 1) ? '' : 's'));
            meta.push((g.users ? g.users.length : 0) + ' user' + ((g.users && g.users.length === 1) ? '' : 's'));
            html += '<label class="nt-access-check-row"><input type="checkbox" name="' + escapeHtml(name) + '" value="' + escapeHtml(g.id) + '"' + checked + '>' +
                '<span><strong>' + escapeHtml(g.name || g.id) + '</strong><small>' + escapeHtml(meta.join(' · ')) + '</small></span></label>';
        });
        return html + '</div>';
    }

    function renderWebAppGroupsDialog(app, errorMessage, afterSave) {
        if (!isFullAdminUser() || !app) return;
        loadWebAppGroups(function () {
            var html = '<p class="nt-ssh-intro">Choose the access groups that can see and open <b>' + escapeHtml(app.name) + '</b>. Administrators always have access; regular users only see applications assigned to one of their groups.</p>';
            if (errorMessage) html += '<div class="nt-access-error">' + escapeHtml(errorMessage) + '</div>';
            html += webAppGroupChecklistHtml('ntWebAppAppGroup', app.groups || []);
            window.setModalContent('xxAddAgent', 'Assign Web Application Groups', html);
            if (ntWebAppGroups.length === 0) {
                window.showModal('xxAddAgentModal', 'idx_dlgOkButton', null);
                return;
            }
            window.showModal('xxAddAgentModal', 'idx_dlgOkButton', function () {
                var groups = [];
                Array.prototype.forEach.call(document.querySelectorAll('input[name="ntWebAppAppGroup"]:checked'), function (cb) { groups.push(cb.value); });
                postWebApps({ action: 'setgroups', id: app.id, groups: groups }, function () {
                    if (typeof afterSave === 'function') afterSave(); else renderWebAppsDialog();
                });
            });
        });
    }

    function renderWebAppsDialog() {
        if (typeof window.setModalContent !== 'function') return;
        if (ntActivityApp != null) { renderActivityView(); return; }
        var admin = canManageWebApps();
        var fullAdmin = isFullAdminUser();
        var html = '<p class="nt-ssh-intro">Web applications open in an isolated browser session on the NTCD server, so targets reachable only from the NTCD network still work.</p>';
        html += '<table class="table table-hover" style="margin-bottom:10px"><tbody><tr class="table-active"><th scope=col>Application</th><th scope=col>Address</th>' + (fullAdmin ? '<th scope=col>Access Groups</th>' : '') + '<th scope=col></th></tr>';
        if (ntWebApps.length === 0) { html += '<tr><td colspan="' + (fullAdmin ? 4 : 3) + '"><i>No web applications yet.</i></td></tr>'; }
        ntWebApps.forEach(function (a) {
            html += '<tr><td>' + escapeHtml(a.name) + '</td><td style="font-family:monospace;font-size:11px;word-break:break-all">' + escapeHtml(a.url) + '</td>' +
                (fullAdmin ? '<td>' + webAppGroupTags(a) + '</td>' : '') +
                '<td style="white-space:nowrap">' +
                '<button type="button" class="btn btn-primary btn-sm me-1" data-nt-web-open="' + escapeHtml(a.id) + '">Connect</button>' +
                (fullAdmin ? '<button type="button" class="btn btn-secondary btn-sm me-1" data-nt-web-groups="' + escapeHtml(a.id) + '">Assign Groups</button>' : '') +
                (admin ? '<button type="button" class="btn btn-secondary btn-sm me-1" data-nt-web-log="' + escapeHtml(a.id) + '">Activity</button>' : '') +
                (admin ? '<button type="button" class="btn btn-danger btn-sm" data-nt-web-del="' + escapeHtml(a.id) + '">Delete</button>' : '') +
                '</td></tr>';
        });
        html += '</tbody></table>';
        if (admin) {
            html += '<div class="nt-ssh-grid"><label class="nt-ssh-field">Name<input id="ntWebAppName" class="form-control" maxlength="64" placeholder="browser"></label>' +
                '<label class="nt-ssh-field">URL<input id="ntWebAppUrl" class="form-control" maxlength="2048" placeholder="https://10.20.30.1:8443"></label></div>';
            if (fullAdmin) {
                html += '<div class="nt-access-group-section"><label class="nt-access-section-label">Access Groups for new application</label>' +
                    webAppGroupChecklistHtml('ntWebAppNewGroup', []) + '</div>';
            }
            html += '<button type="button" class="btn btn-success btn-sm mt-2" id="ntWebAppAdd"><i class="fa-solid fa-circle-plus me-1"></i>Add Web Application</button>' +
                '<div id="ntWebAppStatus" style="color:#8fa3bd;font-size:11px;margin-top:6px"></div>';
        }
        window.setModalContent('xxAddAgent', 'Web Applications', html);
        window.showModal('xxAddAgentModal', 'idx_dlgOkButton', null);

        Array.prototype.forEach.call(document.querySelectorAll('[data-nt-web-open]'), function (b) {
            b.addEventListener('click', function () {
                var app = ntWebApps.filter(function (a) { return a.id === b.getAttribute('data-nt-web-open'); })[0];
                openWebApp(app);
            });
        });
        Array.prototype.forEach.call(document.querySelectorAll('[data-nt-web-del]'), function (b) {
            b.addEventListener('click', function () {
                if (ntActivityApp === b.getAttribute('data-nt-web-del')) ntActivityApp = null;
                postWebApps({ action: 'delete', id: b.getAttribute('data-nt-web-del') }, renderWebAppsDialog);
            });
        });
        Array.prototype.forEach.call(document.querySelectorAll('[data-nt-web-log]'), function (b) {
            b.addEventListener('click', function () { ntActivityApp = b.getAttribute('data-nt-web-log'); ntActivityRaw = false; renderActivityView(); });
        });
        Array.prototype.forEach.call(document.querySelectorAll('[data-nt-web-groups]'), function (b) {
            b.addEventListener('click', function () {
                var app = ntWebApps.filter(function (a) { return a.id === b.getAttribute('data-nt-web-groups'); })[0];
                if (app) renderWebAppGroupsDialog(app);
            });
        });
        var add = document.getElementById('ntWebAppAdd');
        if (add) {
            add.addEventListener('click', function () {
                var name = document.getElementById('ntWebAppName').value.trim();
                var appUrl = document.getElementById('ntWebAppUrl').value.trim();
                var status = document.getElementById('ntWebAppStatus');
                if (!name || !appUrl) { if (status) status.textContent = 'Enter a name and a URL.'; return; }
                var payload = { action: 'add', name: name, url: appUrl };
                if (fullAdmin) {
                    payload.groups = [];
                    Array.prototype.forEach.call(document.querySelectorAll('input[name="ntWebAppNewGroup"]:checked'), function (cb) { payload.groups.push(cb.value); });
                }
                postWebApps(payload, renderWebAppsDialog);
            });
        }
    }

    function openWebAppGeneral(app) {
        if (!app || !isFullAdminUser() || typeof window.setModalContent !== 'function' || typeof window.showModal !== 'function') return;
        var html = '<div class="nt-webapp-general">' +
            '<p class="nt-ssh-intro">Web application details.</p>' +
            '<div class="nt-webapp-general-row"><span>Name</span><strong>' + escapeHtml(app.name || '') + '</strong></div>' +
            '<div class="nt-webapp-general-row"><span>URL</span><strong>' + escapeHtml(app.url || '') + '</strong></div>' +
            '<div class="nt-webapp-general-actions"><button type="button" class="btn btn-danger btn-sm" id="ntWebAppGeneralDelete"><i class="fa-solid fa-trash me-1"></i>Delete Web Application</button></div>' +
            '</div>';
        window.setModalContent('xxAddAgent', 'Web Application', html);
        window.showModal('xxAddAgentModal', 'idx_dlgOkButton', null);
        var del = document.getElementById('ntWebAppGeneralDelete');
        if (del) del.addEventListener('click', function () {
            if (!window.confirm('Delete web application "' + app.name + '"? Users will lose access to this application.')) return;
            del.disabled = true;
            postWebApps({ action: 'delete', id: app.id }, function () {
                if (ntActivityApp === app.id) ntActivityApp = null;
                lastSignature = '';
                refresh();
                var modalEl = document.getElementById('xxAddAgentModal');
                var inst = (window.bootstrap && window.bootstrap.Modal && modalEl) ? window.bootstrap.Modal.getInstance(modalEl) : null;
                if (inst) inst.hide();
            });
        });
    }

    function openWebAppsDialog() {
        ntActivityApp = null;
        if (canManageWebApps()) {
            loadWebAppGroups(function () { fetchWebApps(renderWebAppsDialog); });
        } else {
            ntWebAppGroups = [];
            fetchWebApps(renderWebAppsDialog);
        }
    }

    var ntAddDialogOpening = false;

    function ntField(label, inputHtml) {
        if (typeof window.addHtmlFormFloating === 'function') return window.addHtmlFormFloating(label, inputHtml);
        return '<label class="nt-ssh-field">' + escapeHtml(label) + inputHtml + '</label>';
    }

    // Unified Add Devices dialog: Type comes first. Windows/Linux/SSH keep the
    // existing device fields; Web Application shows only name, URL and (for
    // administrators) Access Groups. There is no device-group field for apps.
    function ntShowAddDevicesDialog() {
        if (ntAddDialogOpening) return false;
        if (document.querySelector('#xxAddAgentModal.show')) return false;
        if (typeof window.setModalContent !== 'function' || typeof window.showModal !== 'function') return false;
        var canWeb = canManageWebApps();
        var fullAdmin = isFullAdminUser();
        var open = function () {
            var typeOptions = '<option value="windows">Windows</option><option value="linux">Linux</option><option value="network">SSH</option>';
            if (canWeb) typeOptions += '<option value="webapp">Web Application</option>';
            var html = '<div class="nt-add-agent-flow">';
            html += '<p class="nt-ssh-intro">Select the type to add. Device credentials are stored once in the admin vault; a Web Application opens in an isolated browser session on the NTCD server.</p>';
            html += ntField('Type', '<select id="dpAddDevType" class="form-select">' + typeOptions + '</select>');
            html += '<div id="ntAddDeviceFields">';
            html += ntField('IP Address', '<input id="dpAddDevIp" class="form-control" maxlength="256" autocomplete="off" />');
            html += ntField('Nickname', '<input id="dpAddDevName" class="form-control" maxlength="256" autocomplete="off" />');
            html += '<div id="dpAddDevLinuxRow" style="display:none">' + ntField('Linux Access', '<select id="dpAddDevLinux" class="form-select"><option value="gui">Graphical Desktop (RDP)</option><option value="ssh">Terminal (SSH)</option></select>') + '</div>';
            html += ntField('Username', '<input id="dpAddDevUser" class="form-control" maxlength="256" autocomplete="off" />');
            html += ntField('Password', '<input id="dpAddDevPass" type="password" class="form-control" maxlength="256" autocomplete="off" />');
            html += '<div id="dpAddDevLinuxPrivRow" style="display:none">' + ntField('Linux elevation', '<select id="dpAddDevLinuxPriv" class="form-select"><option value="sudo">Sudo — use the same username &amp; password</option><option value="root">Root credential — enter root username &amp; password</option></select>') + '<div class="nt-ssh-intro" style="margin-top:-4px">Sudo uses the username and password above (the account must have sudo rights). Root requires the root credential below.</div></div>';
            html += '<div id="dpAddDevRootRow" style="display:none">' + ntField('Root Username', '<input id="dpAddDevRootUser" class="form-control" maxlength="256" autocomplete="off" value="root" />') + ntField('Root Password', '<input id="dpAddDevRootPass" type="password" class="form-control" maxlength="256" autocomplete="off" />') + '</div>';
            html += '<div id="dpAddDevSshCustomRow" style="display:none"><label class="nt-ssh-field" style="display:flex;align-items:center;gap:8px;cursor:pointer"><input type="checkbox" id="dpAddDevSshCustom" style="width:auto"> <span>Custom SSH port</span></label><div id="dpAddDevSshPortRow" style="display:none">' + ntField('SSH Port', '<input id="dpAddDevSshPort" class="form-control" maxlength="5" autocomplete="off" value="22" />') + '</div></div>';
            html += '<div id="dpAddDevCriticalRow"><label class="nt-ssh-field" style="display:flex;align-items:center;gap:8px;cursor:pointer"><input type="checkbox" id="dpAddDevCritical" style="width:auto"> <span>Critical device</span></label><div class="nt-ssh-intro" style="margin-top:-4px">Mark this device as critical (shown with a Critical badge on the device card).</div></div>';
            if (fullAdmin) {
                html += '<div id="ntAddDeviceGroupSection" class="nt-access-group-section"><label class="nt-access-section-label">Access Groups</label><div class="nt-access-group-help">Choose the Access Groups that can access this device. Members of these groups can see it; Access Group policy (JIT/approval) applies per group. You can also change this later with Assign Groups.</div>' + webAppGroupChecklistHtml('ntAddDeviceGroup', []) + '</div>';
            }
            html += '</div>';
            if (canWeb) {
                html += '<div id="ntAddWebAppFields" style="display:none">';
                html += '<div class="nt-ssh-grid"><label class="nt-ssh-field">Name<input id="ntAddWebAppName" class="form-control" maxlength="64" autocomplete="off" placeholder="e.g. Stormshield"></label><label class="nt-ssh-field">URL<input id="ntAddWebAppUrl" class="form-control" maxlength="2048" autocomplete="off" placeholder="https://10.20.30.1:8443"></label></div>';
                if (fullAdmin) {
                    html += '<div class="nt-access-group-section"><label class="nt-access-section-label">Access Groups</label><div class="nt-access-group-help">Choose the access groups that can open this Web Application. Unassigned applications are visible only to administrators.</div>' + webAppGroupChecklistHtml('ntAddWebAppGroup', []) + '</div>';
                }
                html += '<div id="ntAddWebAppStatus" class="nt-access-status"></div>';
                html += '</div>';
            }
            html += '</div>';
            window.setModalContent('xxAddAgent', 'Add Devices', html);

            var typeSel = document.getElementById('dpAddDevType');
            var deviceFields = document.getElementById('ntAddDeviceFields');
            var webFields = document.getElementById('ntAddWebAppFields');
            var ipInput = document.getElementById('dpAddDevIp');
            var nicknameInput = document.getElementById('dpAddDevName');
            var userInput = document.getElementById('dpAddDevUser');
            var passInput = document.getElementById('dpAddDevPass');
            var linuxSel = document.getElementById('dpAddDevLinux');
            var linuxRow = document.getElementById('dpAddDevLinuxRow');
            var privRow = document.getElementById('dpAddDevLinuxPrivRow');
            var privSel = document.getElementById('dpAddDevLinuxPriv');
            var rootRow = document.getElementById('dpAddDevRootRow');
            var rootUserInput = document.getElementById('dpAddDevRootUser');
            var rootPassInput = document.getElementById('dpAddDevRootPass');
            var sshCustomRow = document.getElementById('dpAddDevSshCustomRow');
            var sshCustomCb = document.getElementById('dpAddDevSshCustom');
            var sshPortRow = document.getElementById('dpAddDevSshPortRow');
            var sshPortInput = document.getElementById('dpAddDevSshPort');
            var criticalCb = document.getElementById('dpAddDevCritical');
            var nameInput = document.getElementById('ntAddWebAppName');
            var urlInput = document.getElementById('ntAddWebAppUrl');
            var statusEl = document.getElementById('ntAddWebAppStatus');
            var okBtn = document.getElementById('idx_dlgOkButton');

            function validateAddDialog() {
                var t = typeSel ? typeSel.value : 'windows';
                var ok;
                if (t === 'webapp') {
                    var name = nameInput ? nameInput.value.trim() : '';
                    var appUrl = urlInput ? urlInput.value.trim() : '';
                    ok = (name.length > 0) && /^https?:\/\//i.test(appUrl);
                    if (statusEl) {
                        if ((name.length > 0 || appUrl.length > 0) && !ok) statusEl.textContent = 'Enter a name and a URL starting with http:// or https://.';
                        else statusEl.textContent = '';
                    }
                } else {
                    ok = !!(ipInput && userInput && passInput && ipInput.value.trim().length > 0 && userInput.value.trim().length > 0 && passInput.value.length > 0);
                    if (ok && (t === 'linux') && ((linuxSel ? linuxSel.value : 'gui') === 'gui') && privSel && (privSel.value === 'root')) {
                        ok = !!(rootUserInput && rootUserInput.value.trim().length > 0 && rootPassInput && rootPassInput.value.length > 0);
                    }
                    if (ok && ((t === 'linux') || (t === 'network')) && sshCustomCb && sshCustomCb.checked) {
                        var spv = parseInt(sshPortInput ? sshPortInput.value : '', 10);
                        ok = !isNaN(spv) && spv > 0 && spv < 65536;
                    }
                }
                if (okBtn) okBtn.disabled = !ok;
            }

            function updateAddFields() {
                var t = typeSel ? typeSel.value : 'windows';
                var isWeb = (t === 'webapp');
                if (deviceFields) deviceFields.style.display = isWeb ? 'none' : '';
                if (webFields) webFields.style.display = isWeb ? '' : 'none';
                if (linuxRow) linuxRow.style.display = (t === 'linux') ? '' : 'none';
                var l = (t === 'linux' && linuxSel) ? linuxSel.value : '';
                if (privRow) privRow.style.display = (t === 'linux' && l === 'gui') ? '' : 'none';
                if (rootRow) rootRow.style.display = (t === 'linux' && l === 'gui' && privSel && privSel.value === 'root') ? '' : 'none';
                var sshCapable = ((t === 'linux') || (t === 'network'));
                if (sshCustomRow) sshCustomRow.style.display = sshCapable ? '' : 'none';
                if (sshPortRow) sshPortRow.style.display = (sshCapable && sshCustomCb && sshCustomCb.checked) ? '' : 'none';
                validateAddDialog();
            }

            window.showModal('xxAddAgentModal', 'idx_dlgOkButton', function () {
                var t = typeSel ? typeSel.value : 'windows';
                if (t === 'webapp') {
                    var name = nameInput ? nameInput.value.trim() : '';
                    var appUrl = urlInput ? urlInput.value.trim() : '';
                    if (!name || !/^https?:\/\//i.test(appUrl)) return false;
                    var groups = [];
                    if (fullAdmin) {
                        Array.prototype.forEach.call(document.querySelectorAll('input[name="ntAddWebAppGroup"]:checked'), function (cb) { groups.push(cb.value); });
                    }
                    var payload = { action: 'add', name: name, url: appUrl };
                    if (fullAdmin) payload.groups = groups;
                    postWebApps(payload, function () { lastSignature = ''; refresh(); });
                    return true;
                }
                var l = (t === 'linux') ? (linuxSel ? linuxSel.value : 'gui') : '';
                var devicePayload = {
                    action: 'addagentlessdevice',
                    hostname: ipInput ? ipInput.value.trim() : '',
                    name: nicknameInput ? nicknameInput.value.trim() : '',
                    username: userInput ? userInput.value.trim() : '',
                    password: passInput ? passInput.value : '',
                    type: t
                };
                if (t === 'linux') devicePayload.linuxsubtype = (l === 'ssh') ? 'ssh' : 'gui';
                if ((t === 'linux') && (l === 'gui')) {
                    var priv = privSel ? privSel.value : 'sudo';
                    if (priv === 'root') {
                        var ru = rootUserInput ? rootUserInput.value.trim() : '';
                        var rp = rootPassInput ? rootPassInput.value : '';
                        devicePayload.rootusername = (ru === '') ? 'root' : ru;
                        devicePayload.rootpassword = rp;
                    } else {
                        devicePayload.linuxpriv = 'sudo';
                    }
                }
                // Ports are defaulted (RDP 3389 / SSH 22) unless a custom SSH port is ticked.
                if (((t === 'linux') || (t === 'network')) && sshCustomCb && sshCustomCb.checked) {
                    var sp = parseInt(sshPortInput ? sshPortInput.value : '22', 10);
                    if (!isNaN(sp) && sp > 0 && sp < 65536) devicePayload.sshport = sp;
                }
                if (criticalCb && criticalCb.checked) devicePayload.critical = true;
                if (fullAdmin) {
                    var devGroups = [];
                    Array.prototype.forEach.call(document.querySelectorAll('input[name="ntAddDeviceGroup"]:checked'), function (cb) { devGroups.push(cb.value); });
                    if (devGroups.length > 0) { devicePayload.groups = devGroups; }
                }
                if (window.meshserver && typeof window.meshserver.send === 'function') window.meshserver.send(devicePayload);
                return true;
            });

            if (typeSel) typeSel.addEventListener('change', updateAddFields);
            if (linuxSel) linuxSel.addEventListener('change', updateAddFields);
            if (privSel) privSel.addEventListener('change', updateAddFields);
            if (sshCustomCb) sshCustomCb.addEventListener('change', updateAddFields);
            ['dpAddDevIp', 'dpAddDevName', 'dpAddDevUser', 'dpAddDevPass', 'dpAddDevRootUser', 'dpAddDevRootPass', 'dpAddDevSshPort', 'dpAddDevCritical', 'ntAddWebAppName', 'ntAddWebAppUrl'].forEach(function (id) {
                var el = document.getElementById(id);
                if (el) { el.addEventListener('input', validateAddDialog); el.addEventListener('change', validateAddDialog); }
            });
            updateAddFields();
            if (typeSel) typeSel.focus();
        };
        if (!canWeb) { open(); return false; }
        ntAddDialogOpening = true;
        loadWebAppGroups(function () {
            ntAddDialogOpening = false;
            if (document.querySelector('#xxAddAgentModal.show')) return;
            open();
        });
        return false;
    }

    function installAddDevicesEntry() {
        var legacy = document.getElementById('ntWebAppButton');
        if (legacy && legacy.parentNode) legacy.parentNode.removeChild(legacy);
        if (!document.body || document.body.classList.contains('login')) return;
        var addBtn = document.getElementById('AddDevicesButton');
        if (addBtn) addBtn.title = 'Add a device or web application';
        if (isAdminUser() && addBtn && !document.getElementById('ntAgentInstallerButton')) {
            var agentButton = document.createElement('button');
            agentButton.type = 'button';
            agentButton.id = 'ntAgentInstallerButton';
            agentButton.className = 'btn btn-secondary btn-sm ms-1';
            agentButton.textContent = 'Agent Devices';
            agentButton.addEventListener('click', function () {
                var groups = Object.keys(window.meshes || {}).map(function (id) { return window.meshes[id]; }).filter(function (mesh) { return mesh && mesh.mtype === 2; });
                if (!groups.length) {
                    if (typeof window.account_createMesh === 'function') window.account_createMesh();
                    return;
                }
                var options = groups.map(function (mesh) { return '<option value="' + escapeHtml(mesh._id) + '">' + escapeHtml(mesh.name || 'Agent Device Group') + '</option>'; }).join('');
                window.setModalContent('xxAddAgent', 'Agent Devices', '<p>Select a device group to download its endpoint installer.</p><label class="nt-ssh-field">Device Group<select id="ntAgentInstallGroup" class="form-select">' + options + '</select></label>');
                window.showModal('xxAddAgentModal', 'idx_dlgOkButton', function () {
                    var select = document.getElementById('ntAgentInstallGroup');
                    var id = select && select.value;
                    if (!id || typeof window.addAgentToMesh !== 'function') return false;
                    window.setTimeout(function () { window.addAgentToMesh(id); }, 400);
                });
            });
            addBtn.insertAdjacentElement('afterend', agentButton);
        }
        if (typeof window.showAddDevicesDialog === 'function' && window.showAddDevicesDialog !== ntShowAddDevicesDialog) {
            window.showAddDevicesDialog = ntShowAddDevicesDialog;
        } else if (typeof window.showAddDevicesDialog !== 'function') {
            window.showAddDevicesDialog = ntShowAddDevicesDialog;
        }
    }

    function installOperatorPreviewGate() {
        if (window.__ntPreviewGateInstalled || typeof window.connectMultiDesktop !== 'function' || typeof window.connectAllKvmFunction !== 'function') return;
        var nativeConnect = window.connectMultiDesktop;
        var nativeConnectAll = window.connectAllKvmFunction;
        var pending = {};
        window.connectMultiDesktop = function (node, type) {
            if (!node || !node._id) return;
            if (isAdminUser() || (window.multiDesktop && window.multiDesktop[node._id])) return nativeConnect.apply(this, arguments);
            if (pending[node._id] || !window.ntAccessGate) return;
            var id = node._id;
            pending[id] = true;
            window.ntAccessGate.gateConnect('node', id, node.name || id, function () {
                delete pending[id];
                var view = document.getElementById('viewselect');
                if (view && (view.value === '3' || view.value === '5') && !(window.multiDesktop && window.multiDesktop[id])) nativeConnect(node, type);
            }, function () { delete pending[id]; });
        };
        window.connectAllKvmFunction = function () {
            if (isAdminUser()) return nativeConnectAll.apply(this, arguments);
            if (!window.ntAccessGate || typeof window.ntAccessGate.checkAccess !== 'function') return;
            var selection = window.checkedNodeids || {};
            var selected = Object.keys(selection);
            var targets = allNodes().filter(function (node) {
                var shortid = node._id && node._id.split('/')[2];
                return node.v === true && (!selected.length || selection[node._id]) && shortid && document.getElementById('kvmid_' + shortid) && !(window.multiDesktop && window.multiDesktop[node._id]);
            });
            var skipped = 0;
            function next() {
                var view = document.getElementById('viewselect');
                if (!view || (view.value !== '3' && view.value !== '5')) return;
                var node = targets.shift();
                if (!node) {
                    if (skipped) window.alert(skipped + ' preview(s) require access or could not be checked. Select a preview individually to request access.');
                    return;
                }
                window.ntAccessGate.checkAccess('node', node._id, function (err, result) {
                    var currentView = document.getElementById('viewselect');
                    if (!currentView || (currentView.value !== '3' && currentView.value !== '5')) return;
                    if (!err && result && result.allowed === true && !(window.multiDesktop && window.multiDesktop[node._id])) nativeConnect(node, 1);
                    else skipped++;
                    next();
                });
            }
            next();
        };
        var nativeAutoConnect = window.autoConnectDesktops;
        window.autoConnectDesktops = function () {
            if (isAdminUser()) return nativeAutoConnect.apply(this, arguments);
            var control = document.getElementById('autoConnectDesktopCheckbox');
            if (control) control.checked = false;
            window.connectAllKvmFunction();
        };
        window.__ntPreviewGateInstalled = true;
    }

    function installOperatorSessionGate() {
        ['connectbutton1', 'connectbutton1r', 'connectbutton1v', 'connectbutton1h',
         'connectbutton2', 'connectbutton2s', 'p13Connect', 'p13Connects'].forEach(function (id) {
            var button = document.getElementById(id);
            if (!button || button.__ntSessionGateBound) return;
            button.__ntSessionGateBound = true;
            button.addEventListener('click', function (event) {
                if (isAdminUser() || button.__ntSessionGateOnce) return;
                event.preventDefault(); event.stopImmediatePropagation();
                var node = window.currentNode;
                if (!node || !node._id || !window.ntAccessGate) {
                    window.alert('Unable to check access. Return to My Devices and try again.'); return;
                }
                window.ntAccessGate.gateConnect('node', node._id, node.name || node._id, function () {
                    if (window.currentNode !== node || !button.isConnected) return;
                    button.__ntSessionGateOnce = true;
                    try { button.click(); } finally { button.__ntSessionGateOnce = false; }
                });
            }, true);
        });
    }

    function install() {
        var p1 = document.getElementById('p1');
        if (p1) { p1.classList.add('nt-device-enhanced'); }
        applyDevicePageHeading();
        installEnforcementButton();
        installAddDevicesEntry();
        if (isAdminUser() && !ntGroupsViewLoading && (ntGroupsView === null || (Date.now() - ntGroupsViewLoadedAt) > 15000)) {
            loadGroupsView(false);
        }
        var now = Date.now();
        if ((now - ntWebAppsFetchedAt) > 30000) {
            ntWebAppsFetchedAt = now;
            fetchWebApps(function () { lastSignature = ''; });
        }
        installOperatorPreviewGate();
        installOperatorSessionGate();
        var autoPreview = document.getElementById('autoConnectDesktopCheckbox');
        if (!isAdminUser() && autoPreview) { autoPreview.checked = false; autoPreview.disabled = true; autoPreview.title = 'Use Connect All to check access for each preview.'; }
        refresh();
        if (!refreshTimer) refreshTimer = window.setInterval(refresh, 1500);
        ['devViewButton1', 'devViewButton2', 'devViewButton3', 'devViewButton5'].forEach(function (id) {
            var button = document.getElementById(id);
            if (button && !button.__ntCardLayoutListener) {
                button.__ntCardLayoutListener = true;
                button.addEventListener('click', function () { window.setTimeout(syncDeviceCardLayout, 0); });
            }
        });
        var selectAll = document.getElementById('SelectAllButton');
        if (selectAll && !selectAll.__ntOperatorSelectionListener) {
            selectAll.__ntOperatorSelectionListener = true;
            selectAll.addEventListener('click', function (event) {
                var view = document.getElementById('viewselect');
                if (isAdminUser() || !view || String(view.value) !== '1') return;
                // Native selection operates on native rows. Show those rows first,
                // then select after MeshCentral's scheduled view update completes.
                event.preventDefault();
                event.stopImmediatePropagation();
                window.onDeviceViewChange(2);
                syncDeviceCardLayout();
                window.setTimeout(function () {
                    if (String(view.value) === '2') window.selectallButtonFunction();
                }, 250);
            }, true);
        }
        ['SearchInput', 'DevFilterSelect'].forEach(function (id) {
            var control = document.getElementById(id);
            if (control && !control.__ntDeviceFilterListener) {
                control.__ntDeviceFilterListener = true;
                control.addEventListener('input', refresh);
                control.addEventListener('change', refresh);
            }
        });
        var native = document.getElementById('xdevices');
        if (native && !native.__ntDeviceObserver) {
            native.addEventListener('mouseup', function (event) {
                if (isAdminUser() || event.target.closest('input, button, a')) return;
                var row = event.target.closest('tr[name="xxdevice2"]');
                if (!row) return;
                event.preventDefault();
                event.stopImmediatePropagation();
                var id = row.id.substring(3);
                var node = allNodes().filter(function (item) { return item._id === id; })[0];
                if (node) connectToNode(node, event);
            }, true);
            native.addEventListener('keypress', function (event) {
                if (isAdminUser() || event.key !== 'Enter' || event.target.closest('input, button, a')) return;
                var row = event.target.closest('tr[name="xxdevice2"]');
                if (!row) return;
                event.preventDefault();
                event.stopImmediatePropagation();
                var id = row.id.substring(3);
                var node = allNodes().filter(function (item) { return item._id === id; })[0];
                if (node) connectToNode(node, event);
            }, true);
            native.__ntDeviceObserver = new MutationObserver(refresh);
            native.__ntDeviceObserver.observe(native, { childList: true, subtree: true });
        }
    }

    window.ntSummaryExports = { csv: function () { return summaryCsvText(); }, html: function () { return summaryHtmlReport(); } };
    window.ntSummaryStandalone = {
        renderInto: function (root) { if (root) renderSummaryDashboard(root); },
        load: function (force) { loadSummary(force); },
        stateSig: function () { return (ntSummaryCustom ? ('c:' + ntSummaryFrom + ':' + ntSummaryTo) : String(ntSummaryDays)) + ':' + (ntSummaryLoading ? '1' : '0') + ':' + (ntSummaryError || '') + ':' + (ntSummary && ntSummary.generatedAt ? ntSummary.generatedAt : '') + ':' + (ntSummary && ntSummary.totals ? ntSummary.totals.sessions : ''); },
        hasData: function () { return !!ntSummary; },
        isLoading: function () { return ntSummaryLoading; },
        error: function () { return ntSummaryError; }
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
    else install();
    window.setTimeout(install, 500);
    window.setTimeout(install, 2000);
}());



/* ============================================================
   NT Session Policy side panel (NTCD policy manager).
   Left column: device chooser (or the global default). Right
   column: idle timeout, warning banner, blocked keys, restrict
   apps (process names) and clipboard.
   ============================================================ */
(function () {
    'use strict';

    var PANEL_ID = 'ntSessionPolicyPanel';
    var NAV_ID = 'LeftMenuSessionPolicy';
    var state = {
        open: false,
        canEdit: false,
        global: null,
        groupPolicies: {},   // ugrpId -> { priority, policy }
        groups: [],          // Access Groups (id, name, desc, nodes, users)
        devicePolicy: null,  // override of the currently inspected device
        inspectNodeid: null,
        scope: 'global',     // 'global' | 'groups' | 'devices'
        selectedGroup: null,
        selected: {},
        pendingSaves: 0,
        notifySave: false,
        saveHadError: false
    };

    function escapeText(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function allNodes() {
        var source = window.nodes;
        if (!source) return [];
        if (Array.isArray(source)) return source.filter(function (node) { return node && node._id; });
        return Object.keys(source).map(function (key) { return source[key]; }).filter(function (node) { return node && node._id; });
    }

    function isFullAdmin() {
        return (window.userinfo != null) && (window.userinfo.siteadmin != null) && ((window.userinfo.siteadmin & 8) != 0);
    }

    function isAuditor() {
        return (window.userinfo != null) && (window.userinfo.siteadmin != null) && (Number(window.userinfo.siteadmin) === 2560);
    }

    function canViewLive() { return isFullAdmin() || isAuditor(); }
    function canDisconnect() { return isFullAdmin() && !isAuditor(); }

    function send(command) {
        if (window.meshserver && typeof window.meshserver.send === 'function') { window.meshserver.send(command); }
    }

    function requestGlobalPolicy() {
        state.inspectNodeid = null;
        send({ action: 'ntGetPolicy', responseid: 'ntp' + Date.now() });
    }

    function requestDevicePolicy(nodeid) {
        state.inspectNodeid = nodeid;
        send({ action: 'ntGetPolicy', nodeid: nodeid, responseid: 'ntp' + Date.now() });
    }

    function loadPolicyGroups(cb) {
        if (window.ntAccessGroups && typeof window.ntAccessGroups.fetchGroups === 'function') {
            window.ntAccessGroups.fetchGroups(function (groups) {
                state.groups = Array.isArray(groups) ? groups : [];
                renderPanel();
                if (cb) cb();
            });
        } else {
            state.groups = [];
            if (cb) cb();
        }
    }

    function findPolicyGroup(gid) {
        for (var i = 0; i < state.groups.length; i++) {
            if (state.groups[i].id === gid) return state.groups[i];
        }
        return null;
    }

    function groupPolicyForNode(nodeid) {
        var best = null;
        (state.groups || []).forEach(function (g) {
            if (!g || (g.nodes || []).indexOf(nodeid) < 0) return;
            var entry = state.groupPolicies[g.id];
            if (!entry) return;
            var cand = { id: g.id, name: g.name || g.id, priority: Number(entry.priority) || 0 };
            if ((best == null) || (cand.priority > best.priority) || ((cand.priority === best.priority) && (cand.name.toLowerCase() < best.name.toLowerCase()))) best = cand;
        });
        return best;
    }

    function handleMessage(message) {
        if (!message || !message.action) return;
        if (message.action === 'ntGetPolicy') {
            state.canEdit = !!message.canEdit || isFullAdmin();
            if (message.global) state.global = message.global;
            if (message.groups && typeof message.groups === 'object') state.groupPolicies = message.groups;
            if (message.nodeid) { state.devicePolicy = message.device || null; }
            renderPanel();
            return;
        }
        if (message.action === 'ntSetPolicy') {
            state.pendingSaves = Math.max(0, state.pendingSaves - 1);
            var status = document.getElementById('ntPolicySaveState');
            if (message.result === 'ok') {
                if (status && state.pendingSaves === 0) status.textContent = 'Saved.';
            } else {
                state.saveHadError = true;
                if (status) status.textContent = 'Save failed: ' + (message.result || 'unknown');
            }
            if (state.pendingSaves === 0) {
                var notify = (state.notifySave === true) && (state.saveHadError !== true);
                state.notifySave = false;
                state.saveHadError = false;
                // Re-fetch so the panel reflects what is now stored.
                if ((state.scope === 'global') || (state.scope === 'groups')) requestGlobalPolicy();
                else if (state.inspectNodeid) requestDevicePolicy(state.inspectNodeid);
                if (notify) showPolicySavedNotice();
                setTimeout(function () { var s = document.getElementById('ntPolicySaveState'); if (s && s.textContent === 'Saved.') s.textContent = ''; }, 2500);
            }
            return;
        }
    }

    function hookServerMessages() {
        if (typeof window.ntRegisterServerMessageHandler === 'function') window.ntRegisterServerMessageHandler(handleMessage);
    }

    function listHtml() {
        var tabs = '<div class="nt-policy-tabs">' +
            '<button type="button" class="nt-policy-tab' + (state.scope === 'global' ? ' is-active' : '') + '" data-nt-policy-tab="global"><i class="fa-solid fa-globe"></i><span>Global</span></button>' +
            '<button type="button" class="nt-policy-tab' + (state.scope === 'groups' ? ' is-active' : '') + '" data-nt-policy-tab="groups"><i class="fa-solid fa-users"></i><span>Group Policy</span></button>' +
            '<button type="button" class="nt-policy-tab' + (state.scope === 'devices' ? ' is-active' : '') + '" data-nt-policy-tab="devices"><i class="fa-solid fa-desktop"></i><span>Devices</span></button>' +
            '</div>';
        var html = tabs;
        if (state.scope === 'global') {
            html += '<div class="nt-policy-scope"><div class="nt-policy-note" style="margin-bottom:0">Global default applies to every session unless a group policy or per-device override exists.</div></div>';
            return html;
        }
        if (state.scope === 'groups') {
            var groups = (state.groups || []).slice().sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || '')); });
            html += '<div class="nt-policy-devices-head"><span>Access Groups</span><input type="search" id="ntPolicyGroupSearch" placeholder="Filter groups"></div>';
            html += '<div class="nt-policy-devices" id="ntPolicyGroups">';
            groups.forEach(function (g) {
                var entry = state.groupPolicies[g.id];
                var selected = (state.selectedGroup === g.id);
                var deviceCount = (g.nodes || []).length;
                var userCount = (g.users || []).length;
                html += '<button type="button" class="nt-policy-group-item' + (selected ? ' is-active' : '') + '" data-nt-policy-group="' + escapeText(g.id) + '" data-search="' + escapeText((String(g.name || '') + ' ' + String(g.desc || '')).toLowerCase()) + '">' +
                    '<span class="nt-policy-group-icon"><i class="fa-solid fa-users"></i></span>' +
                    '<span class="nt-policy-group-copy"><strong>' + escapeText(g.name || g.id) + '</strong><small>' + deviceCount + ' device' + (deviceCount === 1 ? '' : 's') + ' \u00b7 ' + userCount + ' user' + (userCount === 1 ? '' : 's') + '</small></span>' +
                    '<span class="nt-policy-group-state' + (entry ? ' is-custom' : '') + '">' + (entry ? ('Custom' + ((entry.priority != null) ? (' \u00b7 P' + entry.priority) : '')) : 'Global') + '</span></button>';
            });
            if (groups.length === 0) html += '<div class="nt-policy-empty">No access groups yet. Create one using + Add Group on All Devices.</div>';
            html += '</div>';
            return html;
        }
        var nodes = allNodes();
        html += '<div class="nt-policy-devices-head"><span>Devices</span><input type="search" id="ntPolicyDeviceSearch" placeholder="Filter devices"></div>';
        html += '<div class="nt-policy-devices" id="ntPolicyDevices">';
        nodes.sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || '')); }).forEach(function (node) {
            var selected = (state.scope === 'devices') && (state.selected && state.selected[node._id]);
            html += '<label class="nt-policy-device' + (selected ? ' is-active' : '') + '" data-nodeid="' + escapeText(node._id) + '" data-search="' + escapeText(String(node.name || '') + ' ' + String(node.host || '')).toLowerCase() + '">' +
                '<input type="checkbox" data-nt-policy-device="' + escapeText(node._id) + '"' + (selected ? ' checked' : '') + '>' +
                '<span class="nt-policy-device-name">' + escapeText(node.name || 'Unnamed') + '</span>' +
                '<small>' + escapeText(node.host || '') + '</small></label>';
        });
        if (nodes.length === 0) html += '<div class="nt-policy-empty">No devices available.</div>';
        html += '</div>';
        return html;
    }

    function formHtml() {
        var eff = state.global || {};
        var overrideNote = '';
        if (state.scope === 'global') {
            overrideNote = '<div class="nt-policy-note">Global default applies to all sessions unless overridden by a group policy or per-device policy.</div>';
        } else if (state.scope === 'groups') {
            if (!state.selectedGroup) return '<div class="nt-policy-form"><div class="nt-policy-note">Select an access group from the Group Policy tab to view or edit its session policy.</div></div>';
            var g = findPolicyGroup(state.selectedGroup);
            var entry = state.groupPolicies[state.selectedGroup];
            eff = (entry && entry.policy) ? entry.policy : (state.global || {});
            var gname = g ? (g.name || g.id) : state.selectedGroup;
            if (entry) {
                overrideNote = '<div class="nt-policy-note">Group policy active for devices in <b>' + escapeText(gname) + '</b>. <button type="button" id="ntPolicyRemoveGroupOverride">Remove group policy</button></div>';
            } else {
                overrideNote = '<div class="nt-policy-note">Devices in <b>' + escapeText(gname) + '</b> follow the global default. Saving creates a group policy override.</div>';
            }
        } else if (state.scope === 'devices' && state.inspectNodeid) {
            var inherited = state.devicePolicy ? null : groupPolicyForNode(state.inspectNodeid);
            if (state.devicePolicy) {
                eff = state.devicePolicy;
                overrideNote = '<div class="nt-policy-note">Per-device override active. <button type="button" id="ntPolicyRemoveOverride">Remove override</button></div>';
            } else if (inherited) {
                var inheritedEntry = state.groupPolicies[inherited.id];
                eff = (inheritedEntry && inheritedEntry.policy) ? inheritedEntry.policy : (state.global || {});
                overrideNote = '<div class="nt-policy-note">This device inherits the <b>' + escapeText(inherited.name) + '</b> group policy. Saving creates a per-device override.</div>';
            } else {
                eff = state.global || {};
                overrideNote = '<div class="nt-policy-note">This device follows the global default. Saving creates an override.</div>';
            }
        }
        var disabled = state.canEdit ? '' : ' disabled';
        var x = '<div class="nt-policy-form">';
        if (!state.canEdit) x += '<div class="nt-policy-note">Administrator rights are required to edit session policies.</div>';
        x += overrideNote;
        if (state.scope === 'groups' && state.selectedGroup) {
            var priority = (state.groupPolicies[state.selectedGroup] && state.groupPolicies[state.selectedGroup].priority != null) ? state.groupPolicies[state.selectedGroup].priority : 100;
            x += '<div class="nt-policy-grid2"><label>Group priority (higher wins when a device is in multiple groups)<input id="ntGroupPriority" type="number" min="0" max="10000" value="' + priority + '"' + disabled + '></label><div></div></div>';
        }
        x += '<div class="nt-policy-field"><label class="nt-policy-switch"><input type="checkbox" id="ntIdleEnabled"' + (eff.idleEnabled !== false ? ' checked' : '') + disabled + '><span>Idle auto-disconnect (AFK)</span></label></div>';
        x += '<div class="nt-policy-grid2"><label>Idle timeout (minutes)<input id="ntIdleMin" type="number" min="0" max="1440" value="' + ((eff.idleMinutes != null) ? eff.idleMinutes : 15) + '"' + disabled + '></label>' +
            '<label>Warning banner (seconds before)<input id="ntWarnSec" type="number" min="0" max="3600" value="' + ((eff.warnSeconds != null) ? eff.warnSeconds : 5) + '"' + disabled + '></label></div>';
        x += '<label>Blocked key combinations (comma separated)<input id="ntCombos" type="text" value="' + escapeText((eff.blockedCombos || []).join(', ')) + '"' + disabled + '><small>e.g. ctrl+shift+esc (Task Manager), ctrl+esc, win, win+r, alt+tab, alt+f4</small></label>';
        x += '<label>Restrict apps - process names that may not run (comma separated)<input id="ntBlacklist" type="text" value="' + escapeText((eff.processBlacklist || []).join(', ')) + '"' + disabled + '><small>e.g. taskmgr, cmd, powershell. Enforced while a session is open: agent devices via the MeshAgent, agentless Windows/Linux via an in-session watcher that force-kills the app and shows a "blocked" popup on the remote screen. The "explorer" process is always allowed.</small></label>';
        x += '<label class="nt-policy-switch"><input type="checkbox" id="ntClipboard"' + (eff.clipboard === true ? ' checked' : '') + disabled + '><span>Allow clipboard copy/paste</span></label>';
        x += '<div class="nt-policy-actions"><button type="button" id="ntPolicySave">Save policy</button><span id="ntPolicySaveState"></span></div>';
        x += '</div>';
        return x;
    }

    function renderPanel() {
        var panel = document.getElementById(PANEL_ID);
        if (!panel || !state.open) return;
        var listCol = panel.querySelector('[data-nt-policy-list]');
        var formCol = panel.querySelector('[data-nt-policy-form]');
        if (listCol) {
            listCol.innerHTML = listHtml();
            Array.prototype.forEach.call(listCol.querySelectorAll('[data-nt-policy-tab]'), function (btn) {
                btn.addEventListener('click', function () {
                    var next = btn.getAttribute('data-nt-policy-tab');
                    state.scope = next;
                    if (next !== 'devices') state.selected = {};
                    renderPanel();
                    if (next === 'groups') loadPolicyGroups();
                    if (next === 'global') requestGlobalPolicy();
                });
            });
            var search = listCol.querySelector('#ntPolicyDeviceSearch');
            if (search) search.addEventListener('input', function () {
                var q = search.value.toLowerCase().trim();
                Array.prototype.forEach.call(listCol.querySelectorAll('.nt-policy-device'), function (row) {
                    row.hidden = q && (row.getAttribute('data-search') || '').indexOf(q) < 0;
                });
            });
            var groupSearch = listCol.querySelector('#ntPolicyGroupSearch');
            if (groupSearch) groupSearch.addEventListener('input', function () {
                var q = groupSearch.value.toLowerCase().trim();
                Array.prototype.forEach.call(listCol.querySelectorAll('.nt-policy-group-item'), function (row) {
                    row.hidden = q && (row.getAttribute('data-search') || '').indexOf(q) < 0;
                });
            });
            Array.prototype.forEach.call(listCol.querySelectorAll('[data-nt-policy-group]'), function (btn) {
                btn.addEventListener('click', function () {
                    state.scope = 'groups';
                    state.selectedGroup = btn.getAttribute('data-nt-policy-group');
                    state.selected = {};
                    renderPanel();
                });
            });
            Array.prototype.forEach.call(listCol.querySelectorAll('[data-nt-policy-device]'), function (cb) {
                cb.addEventListener('change', function () {
                    var nodeid = cb.getAttribute('data-nt-policy-device');
                    state.scope = 'devices';
                    state.selected = state.selected || {};
                    if (cb.checked) state.selected[nodeid] = true; else delete state.selected[nodeid];
                    var chosen = Object.keys(state.selected);
                    renderPanel();
                    if (chosen.length > 0) { requestDevicePolicy(chosen[0]); }
                });
            });
        }
        if (formCol) {
            // Background policy responses / group loads can re-render the form
            // while the operator is already typing. Preserve the focused field's
            // value, caret and focus so keystrokes are never silently lost.
            var activeEl = document.activeElement;
            var preserveId = null;
            var preserveValue = null;
            var preserveChecked = null;
            var preserveStart = null;
            var preserveEnd = null;
            if (activeEl && formCol.contains(activeEl)) {
                var activeTag = String(activeEl.tagName || '').toUpperCase();
                if ((activeTag === 'INPUT') || (activeTag === 'TEXTAREA') || (activeTag === 'SELECT')) {
                    preserveId = activeEl.id || null;
                    if (preserveId) {
                        preserveChecked = (activeEl.type === 'checkbox') ? activeEl.checked : null;
                        preserveValue = (activeEl.type === 'checkbox') ? null : activeEl.value;
                        try { preserveStart = activeEl.selectionStart; preserveEnd = activeEl.selectionEnd; } catch (ignoreSel) { }
                    }
                }
            }
            formCol.innerHTML = formHtml();
            if (preserveId) {
                var restored = formCol.querySelector('#' + preserveId);
                if (restored) {
                    if (preserveChecked != null) restored.checked = preserveChecked;
                    else if (preserveValue != null) restored.value = preserveValue;
                    try {
                        restored.focus();
                        if ((preserveStart != null) && (preserveEnd != null) && (typeof restored.setSelectionRange === 'function')) restored.setSelectionRange(preserveStart, preserveEnd);
                    } catch (ignoreFocus) { }
                }
            }
            var save = formCol.querySelector('#ntPolicySave');
            if (save) save.addEventListener('click', applyPolicy);
            var removeOverride = formCol.querySelector('#ntPolicyRemoveOverride');
            if (removeOverride) removeOverride.addEventListener('click', function () {
                state.pendingSaves = 1;
                send({ action: 'ntSetPolicy', nodeid: state.inspectNodeid, remove: true, responseid: 'ntp' + Date.now() });
                var status = document.getElementById('ntPolicySaveState');
                if (status) status.textContent = 'Removing override...';
            });
            var removeGroupOverride = formCol.querySelector('#ntPolicyRemoveGroupOverride');
            if (removeGroupOverride) removeGroupOverride.addEventListener('click', function () {
                if (!state.selectedGroup) return;
                state.pendingSaves = 1;
                send({ action: 'ntSetPolicy', ugrpid: state.selectedGroup, remove: true, responseid: 'ntp' + Date.now() });
                var status = document.getElementById('ntPolicySaveState');
                if (status) status.textContent = 'Removing group policy...';
            });
        }
    }

    function collectForm() {
        function num(id, def) { var v = parseInt(document.getElementById(id).value); return (isNaN(v) || v < 0) ? def : v; }
        function list(id) {
            var out = [];
            String(document.getElementById(id).value).split(',').forEach(function (p) {
                p = p.trim(); if (p !== '') out.push(p.substring(0, 64));
            });
            return out.slice(0, 32);
        }
        return {
            idleEnabled: document.getElementById('ntIdleEnabled').checked,
            idleMinutes: num('ntIdleMin', 15),
            warnSeconds: num('ntWarnSec', 5),
            blockedCombos: list('ntCombos'),
            processBlacklist: list('ntBlacklist'),
            clipboard: document.getElementById('ntClipboard').checked
        };
    }

    function showPolicySavedNotice() {
        var msg = 'Session policy saved successfully.';
        if ((typeof window.setModalContent === 'function') && (typeof window.showModal === 'function')) {
            // Let the confirm dialog finish closing before opening the saved notice.
            window.setTimeout(function () {
                window.setModalContent('xxAddAgent', 'Session Policy', '<div style="padding:8px 2px;font-size:13px;line-height:1.5">' + msg + '</div>');
                window.showModal('xxAddAgentModal', 'idx_dlgOkButton', null);
                var ntCancelBtn = document.getElementById('idx_dlgCancelButton');
                if (ntCancelBtn) { ntCancelBtn.style.display = 'none'; }
            }, 400);
        } else {
            window.setTimeout(function () { window.alert(msg); }, 400);
        }
    }

    function applyPolicy() {
        if (!state.canEdit) return;
        var doSave = function () { applyPolicyConfirmed(); };
        if ((typeof window.setModalContent === 'function') && (typeof window.showModal === 'function')) {
            window.setModalContent('xxAddAgent', 'Session Policy', '<div style="padding:8px 2px;font-size:13px;line-height:1.5">Save Session policy?</div>');
            window.showModal('xxAddAgentModal', 'idx_dlgOkButton', function () { doSave(); return true; });
        } else if (window.confirm('Save Session policy?')) {
            doSave();
        }
    }

    function applyPolicyConfirmed() {
        if (!state.canEdit) return;
        var pol = collectForm();
        var status = document.getElementById('ntPolicySaveState');
        state.notifySave = true;
        state.saveHadError = false;
        if (state.scope === 'groups') {
            if (!state.selectedGroup) return;
            var priorityEl = document.getElementById('ntGroupPriority');
            var priority = parseInt(priorityEl ? priorityEl.value : '100', 10);
            if (isNaN(priority)) priority = 100;
            state.pendingSaves = 1;
            send({ action: 'ntSetPolicy', ugrpid: state.selectedGroup, priority: priority, policy: pol, responseid: 'ntp' + Date.now() });
        } else if (state.scope === 'global' || !(state.selected && Object.keys(state.selected).length)) {
            state.pendingSaves = 1;
            send({ action: 'ntSetPolicy', policy: pol, responseid: 'ntp' + Date.now() });
        } else {
            var ids = Object.keys(state.selected);
            state.pendingSaves = ids.length;
            ids.forEach(function (nodeid) {
                send({ action: 'ntSetPolicy', nodeid: nodeid, policy: pol, responseid: 'ntp' + Date.now() });
            });
        }
        if (status) status.textContent = 'Saving...';
    }

    function ensurePanel() {
        var panel = document.getElementById(PANEL_ID);
        if (!panel) {
            panel = document.createElement('section');
            panel.id = PANEL_ID;
            panel.className = 'nt-session-policy-panel';
            panel.style.display = 'none';
            panel.innerHTML = '<header class="nt-policy-head"><div><span class="nt-policy-eyebrow">ACCESS CONTROL</span><h2>Session Policy</h2><p>NTCD session policy: idle timeout, warning banner, blocked keys, restricted apps and clipboard.</p></div></header>' +
                '<div class="nt-policy-layout"><aside class="nt-policy-list" data-nt-policy-list></aside><section class="nt-policy-editor" data-nt-policy-form></section></div>';
            document.body.appendChild(panel);
        }
        try { if (typeof window.ntShieldKeyboardEvents === 'function') window.ntShieldKeyboardEvents(panel); } catch (eShield) { }
        return panel;
    }

    function showPanel() {
        state.open = true;
        // Only one admin panel is visible at a time: the sidebar tabs switch
        // between Session Policy, Live Sessions, Credential Vault and Access Control.
        try { if (typeof window.ntHideLiveSessions === 'function') window.ntHideLiveSessions(); } catch (e) { }
        try { if (typeof window.ntAccessHidePanel === 'function') window.ntAccessHidePanel(false); } catch (e) { }
        try { if (typeof window.ntSettingsHidePanel === 'function') window.ntSettingsHidePanel(false); } catch (e) { }
        var vaultPanel = document.getElementById('ntVaultPanel');
        if (vaultPanel) vaultPanel.style.display = 'none';
        // Highlight only Session Policy (single source of truth).
        try {
            if (typeof window.ntSyncActiveNav === 'function') { window.ntSyncActiveNav(NAV_ID); }
            else { var navLabels = ['LeftMenuMyDevices', 'LeftMenuMyAccount', 'LeftMenuMyEvents', 'LeftMenuMyFiles', 'LeftMenuMyUsers', 'LeftMenuMyServer', 'LeftMenuRecordedEvents']; for (var ni in navLabels) { var ne = document.getElementById(navLabels[ni]); if (ne) { ne.classList.remove('nt-active'); ne.classList.remove('lbbuttonsel'); } } }
        } catch (e) { }
        var panel = ensurePanel();
        // Start the panel to the right of the navigation rail so it never
        // covers the menu (the rail width varies between layouts).
        var rail = document.getElementById('page_leftbar');
        var left = 78;
        if (rail) {
            var railRect = rail.getBoundingClientRect();
            if (railRect && (railRect.width > 40)) { left = Math.round(railRect.right); }
        }
        panel.style.left = left + 'px';
        panel.style.display = 'block';
        if (!state.selected) state.selected = {};
        requestGlobalPolicy();
        loadPolicyGroups();
        hookServerMessages();
        renderPanel();
    }

    function hidePanel() {
        state.open = false;
        try { if (typeof window.ntClearActiveNav === 'function') { window.ntClearActiveNav(); } else { var dm = document.getElementById('LeftMenuMyDevices'); if (dm) { dm.classList.add('nt-active'); } } } catch (e) { }
        var panel = document.getElementById(PANEL_ID);
        if (panel) panel.style.display = 'none';
        var nav = document.getElementById(NAV_ID);
        if (nav) nav.classList.remove('is-active');
    }

    // Close the policy panel whenever the user navigates anywhere else. The
    // wide sidebar and the icon rail both end up calling window.go(), so wrap
    // it once - this covers every navigation path.
    function hookGo() {
        if ((window.__ntPolicyGoHooked === true) || (typeof window.go !== 'function')) return;
        window.__ntPolicyGoHooked = true;
        var origGo = window.go;
        window.go = function (panel, event) {
            try { hidePanel(); } catch (e) { }
            return origGo.apply(this, arguments);
        };
    }

    // Hide the panel when any native navigation is used.
    function bindNavHiding() {
        ['LeftMenuMyDevices', 'LeftMenuMyAccount', 'LeftMenuMyEvents', 'LeftMenuMyUsers', 'LeftMenuMyServer', 'LeftMenuRecordedEvents'].forEach(function (id) {
            var item = document.getElementById(id);
            if (item && !item.__ntPolicyHideBound) {
                item.__ntPolicyHideBound = true;
                item.addEventListener('click', function () { hidePanel(); }, false);
            }
        });
    }

    function installNav() {
        if (!document.body || document.body.classList.contains('login')) return;
        if (!canViewLive()) return;
        hookGo();
        bindNavHiding();
        var nav = document.getElementById(NAV_ID);
        if (!nav) {
            var reference = document.getElementById('LeftMenuRecordedEvents');
            if (!reference || !reference.parentNode) return;
            nav = document.createElement('a');
            nav.id = NAV_ID;
            nav.className = 'nav-link text-center text-white';
            nav.href = '#';
            nav.title = 'Session Policy';
            nav.setAttribute('aria-label', 'Session Policy');
            nav.innerHTML = '<i class="fa-solid fa-user-shield me-2"></i>';
            reference.parentNode.insertBefore(nav, reference.nextSibling);
        }
        if (nav.getAttribute('data-nt-policy-nav') !== '1') {
            nav.setAttribute('data-nt-policy-nav', '1');
            nav.addEventListener('click', function (event) {
                event.preventDefault();
                showPanel();
            });
            nav.addEventListener('keydown', function (event) {
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); showPanel(); }
            });
        }
        hookServerMessages();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installNav);
    else installNav();
    window.setInterval(installNav, 1500);
    // Cross-panel control (each panel hides the other when opened).
    window.ntShowSessionPolicy = showPanel;
    window.ntHideSessionPolicy = hidePanel;
}());

/* ============================================================
   NTCD Live Sessions (NTCD real-time audit panel).
   Full admins see every currently-active guacd relay session:
   who initiated it, which device, live duration, and can
   (a) silently watch the live screen, and (b) force-disconnect
   the user (with a reason logged to the audit trail).
   ============================================================ */
(function () {
    'use strict';

    var PANEL_ID = 'ntLiveSessionsPanel';
    var NAV_ID = 'LeftMenuLiveSessions';
    var REFRESH_MS = 3000;

    var state = {
        open: false,
        sessions: [],
        history: [],
        serverTime: 0,
        ticker: null,
        poll: null,
        watchedSession: null
    };

    function escapeText(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function isFullAdmin() {
        return (window.userinfo != null) && (window.userinfo.siteadmin != null) && ((window.userinfo.siteadmin & 8) != 0);
    }

    function isAuditor() {
        return (window.userinfo != null) && (window.userinfo.siteadmin != null) && (Number(window.userinfo.siteadmin) === 2560);
    }

    function canViewLive() { return isFullAdmin() || isAuditor(); }
    function canDisconnect() { return isFullAdmin() && !isAuditor(); }

    function send(command) {
        if (window.meshserver && typeof window.meshserver.send === 'function') { window.meshserver.send(command); }
    }

    function domainBase() {
        var p = window.location.pathname;
        var i = p.lastIndexOf('/');
        return p.substring(0, i + 1);
    }

    function fmtDuration(ms) {
        var s = Math.max(0, Math.floor(ms / 1000));
        var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
        function z(n) { return String(n).padStart(2, '0'); }
        return (h ? h + ':' + z(m) : m) + ':' + z(sec);
    }

    function fmtClock(ms) {
        var d = new Date(ms);
        function z(n) { return String(n).padStart(2, '0'); }
        return d.getHours() + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds());
    }

    function requestSessions() {
        send({ action: 'ntLiveSessions', responseid: 'ntlive' + Date.now() });
    }

    function handleMessage(message) {
        if (!message || message.action !== 'ntLiveSessions') return;
        state.sessions = (message.sessions && message.sessions.length) ? message.sessions : [];
        state.history = (message.history && message.history.length) ? message.history : [];
        state.serverTime = message.serverTime || Date.now();
        if (state.open) renderPanel();
    }

    function hookServerMessages() {
        if (typeof window.ntRegisterServerMessageHandler === 'function') window.ntRegisterServerMessageHandler(handleMessage);
    }

    function watchSession(sessionid, protocol) {
        if (!sessionid) return;
        var isSsh = (Number(protocol) === 202) || (Number(protocol) === 11);
        var url = window.location.origin + domainBase() + 'guacamole-live.htm?session=' + encodeURIComponent(sessionid) +
            (isSsh ? '&kind=ssh' : '') + (canDisconnect() ? '' : '&readonly=1');
        try { window.open(url, '_blank', 'noopener'); } catch (e) { window.location.href = url; }
    }

    function disconnectSession(sessionid, username, devicename) {
        if (!sessionid || !canDisconnect()) return;
        var reason = '';
        try { reason = window.prompt('Reason for disconnecting ' + (username || 'user') + ' from ' + (devicename || 'device') + '? (logged to audit)', ''); } catch (e) { }
        if (reason === null) return;
        send({ action: 'ntDisconnectSession', sessionid: sessionid, reason: (reason || ''), responseid: 'ntdc' + Date.now() });
        setTimeout(requestSessions, 800);
    }

    function rowsHtml() {
        if (!state.sessions.length) {
            return '<div class="nt-live-empty"><div class="nt-live-empty-icon">&#128065;</div>' +
                '<strong>No active sessions</strong><p>When a user connects to a device, it will appear here in real time.</p></div>';
        }
        var now = state.serverTime || Date.now();
        var html = '<table class="nt-live-table"><thead><tr>' +
            '<th>Operator</th><th>Device</th><th>Started</th><th>Duration</th><th class="nt-live-actions-col">Actions</th>' +
            '</tr></thead><tbody>';
        state.sessions.forEach(function (s) {
            var dur = fmtDuration(now - (s.startTime || now));
            html += '<tr data-nt-live-duration data-session="' + escapeText(s.sessionid) + '" data-start="' + (s.startTime || 0) + '">' +
                '<td><span class="nt-live-user-avatar">' + escapeText(initials(s.username || '?')) + '</span><span class="nt-live-user-name">' + escapeText(s.username || 'Unknown') + '</span></td>' +
                '<td>' + escapeText(s.devicename || s.nodeid || 'Unknown device') + '</td>' +
                '<td class="nt-live-monospace">' + escapeText(fmtClock(s.startTime || now)) + '</td>' +
                '<td class="nt-live-monospace nt-live-dur" data-end="' + (s.startTime || 0) + '">' + escapeText(dur) + '</td>' +
                '<td class="nt-live-actions-cell"><div class="nt-live-actions">' +
                '<button type="button" class="nt-live-watch" data-nt-live-watch="' + escapeText(s.sessionid) + '" data-nt-live-protocol="' + escapeText(s.protocol || 0) + '" title="Silently watch this session">Watch</button>' +
                (canDisconnect() ? '<button type="button" class="nt-live-disconnect" data-nt-live-disconnect="' + escapeText(s.sessionid) + '" data-user="' + escapeText(s.username || '') + '" data-dev="' + escapeText(s.devicename || '') + '" title="Disconnect this user">Disconnect</button>' : '') +
                '</div></td></tr>';
        });
        html += '</tbody></table>';
        return html;
    }

    function initials(name) {
        var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
        if (!parts.length) return '?';
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[1][0]).toUpperCase();
    }

    function liveHistoryHtml() {
        if (!state.history.length) {
            return '<div class="nt-live-history-empty">No live session access history yet.</div>';
        }
        var html = '<table class="nt-live-history-table"><thead><tr>' +
            '<th>Time</th><th>User</th><th>Action</th><th>Session User</th><th>Session</th><th>Details</th>' +
            '</tr></thead><tbody>';
        state.history.forEach(function (h) {
            var when = h.at ? new Date(h.at) : null;
            var timeText = when ? (when.toLocaleDateString() + ' \u00b7 ' + when.toLocaleTimeString()) : '-';
            var actor = h.actorName || h.actorId || 'Unknown';
            var role = h.actorRole || '';
            var isDisconnect = (h.action === 'disconnect');
            var actionText = isDisconnect ? 'Disconnected' : 'Watched';
            var actionClass = isDisconnect ? 'is-disconnect' : 'is-watch';
            var targetUser = h.targetUsername || 'Unknown';
            var kind = h.targetKind || 'Session';
            var targetName = h.targetName || h.targetNodeId || 'Unknown';
            var details = '';
            if (isDisconnect) details = h.reason ? ('Reason: ' + h.reason) : 'No reason provided';
            else if (h.endedAt) details = 'Duration ' + fmtDuration(Number(h.durationMs) || Math.max(0, Number(h.endedAt) - Number(h.at || h.endedAt)));
            else details = 'Watching / active';
            var search = (timeText + ' ' + actor + ' ' + role + ' ' + actionText + ' ' + targetUser + ' ' + kind + ' ' + targetName + ' ' + details).toLowerCase();
            html += '<tr data-nt-live-history-row data-search="' + escapeText(search) + '">' +
                '<td class="nt-live-history-time">' + escapeText(timeText) + '</td>' +
                '<td><span class="nt-live-history-actor">' + escapeText(actor) + '</span>' +
                (role ? '<small class="nt-live-history-role">' + escapeText(role) + '</small>' : '') + '</td>' +
                '<td><span class="nt-live-history-action ' + actionClass + '">' + escapeText(actionText) + '</span></td>' +
                '<td>' + escapeText(targetUser) + '</td>' +
                '<td><span class="nt-live-history-kind">' + escapeText(kind) + '</span> ' + escapeText(targetName) + '</td>' +
                '<td class="nt-live-history-details">' + escapeText(details) + '</td>' +
                '</tr>';
        });
        html += '</tbody></table>';
        return html;
    }

    function renderPanel() {
        var panel = document.getElementById(PANEL_ID);
        if (!panel || !state.open) return;
        var body = panel.querySelector('[data-nt-live-body]');
        if (body) {
            body.innerHTML = rowsHtml();
            Array.prototype.forEach.call(body.querySelectorAll('[data-nt-live-watch]'), function (b) {
                b.addEventListener('click', function () { watchSession(b.getAttribute('data-nt-live-watch'), b.getAttribute('data-nt-live-protocol')); });
            });
            Array.prototype.forEach.call(body.querySelectorAll('[data-nt-live-disconnect]'), function (b) {
                b.addEventListener('click', function () {
                    disconnectSession(b.getAttribute('data-nt-live-disconnect'), b.getAttribute('data-user'), b.getAttribute('data-dev'));
                });
            });
        }
        var count = panel.querySelector('[data-nt-live-count]');
        if (count) count.textContent = String(state.sessions.length);
        var historyBody = panel.querySelector('[data-nt-live-history]');
        if (historyBody) historyBody.innerHTML = liveHistoryHtml();
        var historyCount = panel.querySelector('[data-nt-live-history-count]');
        if (historyCount) historyCount.textContent = String(state.history.length);
    }

    function tickDuration() {
        if (!state.open) return;
        var now = Date.now();
        Array.prototype.forEach.call(document.querySelectorAll('[data-nt-live-duration]'), function (tr) {
            var start = parseInt(tr.getAttribute('data-start'), 10);
            var cell = tr.querySelector('.nt-live-dur');
            if (cell && !isNaN(start) && start > 0) cell.textContent = fmtDuration(now - start);
        });
    }

    function ensurePanel() {
        var panel = document.getElementById(PANEL_ID);
        if (!panel) {
            panel = document.createElement('section');
            panel.id = PANEL_ID;
            panel.className = 'nt-live-sessions-panel';
            panel.style.display = 'none';
            panel.innerHTML = '<header class="nt-live-head"><div><span class="nt-live-eyebrow">REAL-TIME AUDIT</span><h2>Live Sessions</h2>' +
                '<p>' + (canDisconnect() ? 'Monitor and control active connections.' : 'Monitor active connections (read-only).') + ' Watching is silent &mdash; the user is not notified.</p></div>' +
                '<div class="nt-live-count-wrap"><span class="nt-live-count-label">Active</span><span class="nt-live-count" data-nt-live-count>0</span></div></header>' +
                '<div class="nt-live-body" data-nt-live-body></div>' +
                '<section class="nt-live-history" aria-label="Live session access history">' +
                    '<div class="nt-live-history-head"><div><span class="nt-live-history-eyebrow">AUDIT HISTORY</span><h3>Live Session Access History</h3>' +
                    '<p>Who viewed or disconnected a live session, including watched device and web-application sessions.</p></div>' +
                    '<span class="nt-live-history-count" data-nt-live-history-count>0</span></div>' +
                    '<div class="nt-live-history-body" data-nt-live-history></div>' +
                '</section>' +
                '<footer class="nt-live-foot"><span class="nt-live-hint"><i class="fa-solid fa-circle"></i> Live &middot; refreshes automatically</span><button type="button" class="nt-live-refresh">Refresh now</button></footer>';
            document.body.appendChild(panel);
            var refresh = panel.querySelector('.nt-live-refresh');
            if (refresh) refresh.addEventListener('click', requestSessions);
        }
        try { if (typeof window.ntShieldKeyboardEvents === 'function') window.ntShieldKeyboardEvents(panel); } catch (eShield) { }
        return panel;
    }

    function showPanel() {
        state.open = true;
        // Only one admin panel is visible at a time: the sidebar tabs switch
        // between Session Policy, Live Sessions, Credential Vault and Access Control.
        try { if (typeof window.ntHideSessionPolicy === 'function') window.ntHideSessionPolicy(); } catch (e) { }
        try { if (typeof window.ntAccessHidePanel === 'function') window.ntAccessHidePanel(false); } catch (e) { }
        try { if (typeof window.ntSettingsHidePanel === 'function') window.ntSettingsHidePanel(false); } catch (e) { }
        var vaultPanel = document.getElementById('ntVaultPanel');
        if (vaultPanel) vaultPanel.style.display = 'none';
        // Single source of truth: highlight only the Live Sessions nav item (and
        // clear every other item, including the native MeshCentral highlight).
        try {
            if (typeof window.ntSyncActiveNav === 'function') { window.ntSyncActiveNav(NAV_ID); }
            else {
                var navIds = ['LeftMenuMyDevices', 'LeftMenuMyAccount', 'LeftMenuMyEvents', 'LeftMenuMyFiles', 'LeftMenuMyUsers', 'LeftMenuMyServer', 'LeftMenuRecordedEvents', 'LeftMenuSessionPolicy', 'LeftMenuLiveSessions'];
                for (var ni in navIds) { var ne = document.getElementById(navIds[ni]); if (ne) { ne.classList.remove('nt-active'); ne.classList.remove('lbbuttonsel'); ne.classList.remove('is-active'); } }
            }
        } catch (e) { }
        var panel = ensurePanel();
        var rail = document.getElementById('page_leftbar');
        var left = 78;
        if (rail) { var r = rail.getBoundingClientRect(); if (r && r.width > 40) left = Math.round(r.right); }
        panel.style.left = left + 'px';
        panel.style.display = 'block';
        var nav = document.getElementById(NAV_ID);
        if (nav) nav.classList.add('is-active');
        hookServerMessages();
        requestSessions();
        renderPanel();
        if (state.ticker == null) state.ticker = setInterval(tickDuration, 1000);
        if (state.poll == null) state.poll = setInterval(requestSessions, REFRESH_MS);
    }

    function hidePanel() {
        state.open = false;
        var panel = document.getElementById(PANEL_ID);
        if (panel) panel.style.display = 'none';
        var nav = document.getElementById(NAV_ID);
        if (nav) nav.classList.remove('is-active');
        if (typeof window.ntClearActiveNav === 'function') { try { window.ntClearActiveNav(); } catch (e) { } }
    }

    function hookGo() {
        if ((window.__ntLiveGoHooked === true) || (typeof window.go !== 'function')) return;
        window.__ntLiveGoHooked = true;
        var origGo = window.go;
        window.go = function (panel, event) {
            try { hidePanel(); } catch (e) { }
            return origGo.apply(this, arguments);
        };
    }

    function installNav() {
        if (!document.body || document.body.classList.contains('login')) return;
        if (!canViewLive()) return;
        hookGo();
        var nav = document.getElementById(NAV_ID);
        if (!nav) {
            var reference = document.getElementById('LeftMenuSessionPolicy');
            if (!reference) reference = document.getElementById('LeftMenuRecordedEvents');
            if (!reference || !reference.parentNode) return;
            nav = document.createElement('a');
            nav.id = NAV_ID;
            nav.className = 'nav-link text-center text-white';
            nav.href = '#';
            nav.title = 'Live Sessions';
            nav.setAttribute('aria-label', 'Live Sessions');
            nav.innerHTML = '<i class="fa-solid fa-tower-broadcast me-2"></i>';
            reference.parentNode.insertBefore(nav, reference.nextSibling);
        }
        if (nav.getAttribute('data-nt-live-nav') !== '1') {
            nav.setAttribute('data-nt-live-nav', '1');
            nav.addEventListener('click', function (event) {
                event.preventDefault();
                showPanel();
            });
            nav.addEventListener('keydown', function (event) {
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); showPanel(); }
            });
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installNav);
    else installNav();
    window.setInterval(installNav, 1500);
    // Cross-panel control (each panel hides the other when opened).
    window.ntShowLiveSessions = showPanel;
    window.ntHideLiveSessions = hidePanel;
}());

/* ============================================================
   User account -> Access Groups.
   Replaces the legacy per-user direct "Add Devices" screen.
   Device and web-application access is granted strictly through
   access group membership; this button opens the group checklist
   for the current account and saves native group memberships.
   ============================================================ */
(function () {
    'use strict';

    function canManageUsers() {
        var u = window.userinfo;
        if ((u == null) || (u.siteadmin == null)) return false;
        return (Number(u.siteadmin) === 0xFFFFFFFF) || ((Number(u.siteadmin) & 2) != 0);
    }

    function allNodes() {
        var source = window.nodes;
        if (!source) return [];
        var list = Array.isArray(source) ? source : Object.keys(source).map(function (k) { return source[k]; });
        return list.filter(function (n) { return n && n._id; });
    }

    function meshName(node) {
        var meshes = window.meshes || {};
        var mesh = meshes[node.meshid];
        return mesh && mesh.name ? mesh.name : '';
    }

    // The device group alone is not a useful label (this deployment keeps
    // every device in one group), so show what kind of connection it is.
    function deviceKind(node) {
        var t = String(node.nttype || '');
        if (t === 'windows') return 'Windows RDP';
        if (t === 'linux') return 'Linux RDP';
        if ((t === 'ssh') || (t === 'network')) return 'SSH CLI';
        if (node.mtype === 3) return 'Agentless';
        return 'Agent';
    }

    function escapeHtml(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function openDialog() {
        var target = window.currentUser;
        if (!target || (typeof window.setModalContent !== 'function') || (typeof window.showModal !== 'function') || !window.ntAccessGroups) return;
        window.ntAccessGroups.fetchGroups(function (groups) {
            var selected = groups.filter(function (g) { return (g.users || []).indexOf(target._id) >= 0; }).map(function (g) { return g.id; });
            var html = '<p class="nt-ssh-intro">Choose the access groups for <b>' + escapeHtml(target.name || target._id) + '</b>. Membership grants access to the devices assigned to those groups and web applications shared with them.</p>';
            if (groups.length === 0) {
                html += '<div class="nt-access-empty-note">No access groups exist yet. Create one first using <b>+ Add Group</b> on All Devices.</div>';
                window.setModalContent('xxAddAgent', 'Access Groups', html);
                window.showModal('xxAddAgentModal', 'idx_dlgOkButton', null);
                return;
            }
            html += '<div class="nt-access-check-list">';
            groups.forEach(function (g) {
                var checked = selected.indexOf(g.id) >= 0 ? ' checked' : '';
                var meta = [];
                if (g.desc) meta.push(g.desc);
                meta.push((g.nodes ? g.nodes.length : 0) + ' device' + ((g.nodes && g.nodes.length === 1) ? '' : 's'));
                meta.push((g.apps ? g.apps.length : 0) + ' web app' + ((g.apps && g.apps.length === 1) ? '' : 's'));
                html += '<label class="nt-access-check-row"><input type="checkbox" class="nt-user-group-check" value="' + escapeHtml(g.id) + '"' + checked + '>' +
                    '<span><strong>' + escapeHtml(g.name || g.id) + '</strong><small>' + escapeHtml(meta.join(' · ')) + '</small></span></label>';
            });
            html += '</div>';
            window.setModalContent('xxAddAgent', 'Access Groups', html);
            window.showModal('xxAddAgentModal', 'idx_dlgOkButton', function () {
                var chosen = [];
                Array.prototype.forEach.call(document.querySelectorAll('.nt-user-group-check:checked'), function (cb) { chosen.push(cb.value); });
                window.ntAccessGroups.saveUserGroups(target, groups, chosen, function (result) {
                    if (!result.ok) { window.alert('Some access group changes failed: ' + (result.errors || []).join(', ')); }
                    window.setTimeout(function () {
                        try { if (typeof window.gotoUser === 'function') window.gotoUser(encodeURIComponent(target._id), true); } catch (e) { }
                    }, 350);
                });
            });
        });
    }

    function trimNativeUserPermissions() {
        var host = document.getElementById('p30html2');
        if (!host) return;
        Array.prototype.forEach.call(host.querySelectorAll('button'), function (btn) {
            var t = (btn.textContent || '').trim().toLowerCase();
            if ((t.indexOf('add device group') === 0) || (t.indexOf('add device') === 0) || (t.indexOf('add user group') === 0)) btn.style.display = 'none';
        });
        Array.prototype.forEach.call(host.children, function (child) {
            if ((child.tagName || '').toUpperCase() !== 'TABLE') return;
            var th = child.querySelector('th');
            var label = th ? (th.textContent || '') : '';
            if (/common device groups|common devices/i.test(label)) child.style.display = 'none';
        });
    }

    function install() {
        if (!window.ntAccessGroups || !window.ntAccessGroups.isFullAdmin()) return;
        if (typeof window.drawUserPermissions === 'function' && !window.drawUserPermissions.__ntAccessTrimmed) {
            var original = window.drawUserPermissions;
            var wrapped = function () {
                var result = original.apply(this, arguments);
                try { trimNativeUserPermissions(); } catch (e) { }
                return result;
            };
            wrapped.__ntAccessTrimmed = true;
            window.drawUserPermissions = wrapped;
            trimNativeUserPermissions();
        }
        var title = document.getElementById('p30title');
        if (!title) return;
        var legacy = document.getElementById('ntAddUserDevices');
        if (legacy && legacy.parentNode) legacy.parentNode.removeChild(legacy);
        if (document.getElementById('ntUserAccessGroups')) return;
        if (title.querySelector('#p30userName') == null) return;
        var btn = document.createElement('button');
        btn.id = 'ntUserAccessGroups';
        btn.type = 'button';
        btn.className = 'btn btn-primary btn-sm ms-3';
        btn.title = 'Assign this account to access groups';
        btn.innerHTML = '<i class="fa-solid fa-users-gear me-1"></i>Access Groups';
        btn.addEventListener('click', openDialog);
        title.appendChild(btn);
    }

    window.setInterval(install, 1000);
}());

/* ============================================================
   Device page (admin only): trim the native tab strip to
   General + Events, remove user management from General, and add
   the "Assign Groups" action next to the device title. Regular
   users only see their devices on the dashboard.
   ============================================================ */
(function () {
    'use strict';

    var HIDDEN_TABS = ['MainDevDesktop', 'MainDevTerminal', 'MainDevFiles', 'MainDevInfo', 'MainDevApps', 'MainDevAmt', 'MainDevConsole', 'MainDevPlugins'];

    function isFullAdmin() {
        var u = window.userinfo;
        return (u != null) && (u.siteadmin != null) && (Number(u.siteadmin) === 0xFFFFFFFF);
    }

    // Agentless SSH/network devices are forced onto the Terminal panel and
    // auto-connected by the native device page. Keep a device click on the
    // General details page; connecting stays an explicit action.
    function installGotoOverride() {
        if (window.__ntGotoOverride === true) return;
        if (typeof window.gotoDevice !== 'function') return;
        window.__ntGotoOverride = true;
        var origGoto = window.gotoDevice;
        window.gotoDevice = function (nodeid, panel, refresh, event) {
            var node = null;
            try { node = (typeof window.getNodeFromId === 'function') ? window.getNodeFromId(nodeid) : null; } catch (e) { }
            var isSsh = node && ((node.nttype === 'ssh') || (node.nttype === 'network'));
            if (!isSsh) return origGoto.apply(this, arguments);
            var origSsh = window.p10ssh, origGo = window.go;
            window.p10ssh = function () { };
            window.go = function (p, ev) { return origGo.call(this, 10, ev); };
            try { return origGoto.call(this, nodeid, 10, refresh, event); }
            finally { window.p10ssh = origSsh; window.go = origGo; }
        };
    }

    function install() {
        installGotoOverride();
        if (!isFullAdmin()) {
            // MeshAgent connections use the native desktop, terminal, and files workspaces.
            // Keep device administration and other detail panels out of the viewer UI.
            if ((typeof window.xxcurrentView === 'number') && (window.xxcurrentView >= 10) && (window.xxcurrentView < 20) && [11, 12, 13].indexOf(window.xxcurrentView) === -1 && (typeof window.go === 'function')) {
                try { window.go(1); } catch (e) { }
            }
            return;
        }
        HIDDEN_TABS.forEach(function (id) {
            var el = document.getElementById(id);
            if (el && (el.style.display !== 'none')) el.style.display = 'none';
        });
        // "Add User" / "Add User Group" on the General tab: unused in this console.
        var users = document.getElementById('p10html4');
        if (users) {
            Array.prototype.forEach.call(users.querySelectorAll('button, a'), function (el) {
                var t = (el.textContent || '').trim().toLowerCase();
                if (t.indexOf('add user') === 0) el.style.display = 'none';
            });
        }
        var title = document.getElementById('p10title');
        if (title && !document.getElementById('ntAssignDeviceGroupsButton')) {
            var btn = document.createElement('button');
            btn.id = 'ntAssignDeviceGroupsButton';
            btn.type = 'button';
            btn.className = 'btn btn-secondary btn-sm ms-3';
            btn.title = 'Assign this device to access groups';
            btn.innerHTML = '<i class="fa-solid fa-users-gear me-1"></i>Assign Groups';
            btn.addEventListener('click', function () {
                if (typeof window.ntAssignDeviceGroups === 'function') window.ntAssignDeviceGroups(window.currentNode);
            });
            title.appendChild(btn);
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
    else install();
    window.setInterval(install, 800);
}());

/* ============================================================
   NTCD Access Groups shared API + admin UI.
   Groups are native MeshCentral user groups (ugrp/...), so device
   and user membership is enforced by MeshCentral's own rights
   engine. Web-application membership is enforced by ntwebapps.ashx,
   ntweb/* and ntbrowser.ashx via ntgroups.js.
   ============================================================ */
(function () {
    'use strict';
    if (window.ntAccessGroups && window.ntAccessGroups.__installed) return;

    var pending = {};
    var requestCounter = 0;

    function isFullAdmin() {
        return (window.userinfo != null) && (window.userinfo.siteadmin != null) && (Number(window.userinfo.siteadmin) === 0xFFFFFFFF);
    }

    function escapeHtml(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function apiUrl(path) { return (window.domainurl || '/') + path; }

    function ensureMessageHook() {
        var server = window.meshserver;
        if (!server || typeof server.send !== 'function') return null;
        if (server.__ntAccessGroupHook !== true) {
            server.__ntAccessGroupHook = true;
            var previous = server.onMessage;
            var handler = function (obj, message) {
                if (typeof previous === 'function') { try { previous(obj, message); } catch (e) { } }
                try {
                    if (message && message.responseid && pending[message.responseid]) {
                        var cb = pending[message.responseid];
                        delete pending[message.responseid];
                        cb(message);
                    }
                } catch (e2) { }
            };
            server.onMessage = handler;
        }
        return server;
    }

    function request(command, cb) {
        var server = ensureMessageHook();
        if (!server) { if (cb) cb({ result: 'MeshCentral connection unavailable' }); return; }
        var id = 'ntg' + (++requestCounter).toString(36) + Date.now().toString(36);
        command.responseid = id;
        var settled = false;
        var timer = window.setTimeout(function () {
            if (settled) return;
            settled = true;
            delete pending[id];
            if (cb) cb({ result: 'Request timed out' });
        }, 15000);
        pending[id] = function (msg) {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            if (cb) cb(msg);
        };
        try { server.send(command); }
        catch (e) {
            if (!settled) { settled = true; window.clearTimeout(timer); delete pending[id]; if (cb) cb({ result: 'Send failed: ' + (e && e.message ? e.message : e) }); }
        }
    }

    function fetchGroups(cb) {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', apiUrl('ntgroups.ashx'), true);
        xhr.timeout = 8000;
        xhr.onload = function () {
            var groups = [];
            if (xhr.status >= 200 && xhr.status < 300) {
                try { groups = (JSON.parse(xhr.responseText).groups) || []; } catch (e) { groups = []; }
            }
            if (cb) cb(groups, xhr.status);
        };
        xhr.onerror = function () { if (cb) cb([], 0); };
        xhr.ontimeout = function () { if (cb) cb([], 0); };
        xhr.send();
    }

    function pruneGroups(cb) {
        var xhr = new XMLHttpRequest();
        xhr.open('POST', apiUrl('ntgroups.ashx'), true);
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.onload = function () { if (cb) cb(xhr.status >= 200 && xhr.status < 300); };
        xhr.onerror = function () { if (cb) cb(false); };
        xhr.send(JSON.stringify({ action: 'prune' }));
    }

    function stopUserSessions(userid, cb) {
        if (!userid) { if (cb) cb(); return; }
        var xhr = new XMLHttpRequest();
        xhr.open('POST', apiUrl('ntgroups.ashx'), true);
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.onload = xhr.onerror = xhr.ontimeout = function () { if (cb) cb(); };
        xhr.send(JSON.stringify({ action: 'stopuser', userid: userid }));
    }

    function groupMetaHtml(g) {
        var nodes = (g.nodes && g.nodes.length) || 0;
        var users = (g.users && g.users.length) || 0;
        var apps = (g.apps && g.apps.length) || 0;
        return '<span><b>' + nodes + '</b> device' + (nodes === 1 ? '' : 's') + '</span>' +
            '<span><b>' + users + '</b> user' + (users === 1 ? '' : 's') + '</span>' +
            '<span><b>' + apps + '</b> web app' + (apps === 1 ? '' : 's') + '</span>';
    }

    function openGroupManager(errorMessage) {
        if (!isFullAdmin() || (typeof window.setModalContent !== 'function') || (typeof window.showModal !== 'function')) return;
        fetchGroups(function (groups, status) {
            var html = '<p class="nt-ssh-intro">Access Groups bundle devices and web applications. Accounts can belong to more than one group; a device or web application can be shared with multiple groups.</p>';
            if (errorMessage) html += '<div class="nt-access-error">' + escapeHtml(errorMessage) + '</div>';
            if ((status && (status < 200 || status >= 300)) || status === 0) html += '<div class="nt-access-error">Unable to load access groups from the server.</div>';
            html += '<div class="nt-access-group-create">' +
                '<label class="nt-ssh-field">Group name<input id="ntNewGroupName" class="form-control" maxlength="64" placeholder="e.g. Network Team"></label>' +
                '<label class="nt-ssh-field">Description (optional)<input id="ntNewGroupDesc" class="form-control" maxlength="256" placeholder="Department or purpose"></label>' +
                '<button type="button" class="btn btn-success btn-sm" id="ntCreateGroupBtn"><i class="fa-solid fa-circle-plus me-1"></i>Create Group</button>' +
                '<span id="ntGroupStatus" class="nt-access-status"></span></div>';
            html += '<div class="nt-access-section-label">Existing groups</div>';
            if (groups.length === 0) {
                html += '<div class="nt-access-empty-note">No access groups yet. Create the first group above, then assign devices, users and web applications to it.</div>';
            } else {
                html += '<div class="nt-access-group-list">';
                groups.forEach(function (g) {
                    html += '<div class="nt-access-group-row">' +
                        '<div class="nt-access-group-info"><strong>' + escapeHtml(g.name || g.id) + '</strong>' +
                        (g.desc ? '<small>' + escapeHtml(g.desc) + '</small>' : '') +
                        '<div class="nt-access-group-meta">' + groupMetaHtml(g) + '</div></div>' +
                        '<button type="button" class="btn btn-outline-danger btn-sm" data-nt-delete-group="' + escapeHtml(g.id) + '">Delete</button></div>';
                });
                html += '</div>';
            }
            window.setModalContent('xxAddAgent', 'Access Groups', html);
            window.showModal('xxAddAgentModal', 'idx_dlgOkButton', null);

            var createBtn = document.getElementById('ntCreateGroupBtn');
            var nameEl = document.getElementById('ntNewGroupName');
            var statusEl = document.getElementById('ntGroupStatus');
            if (createBtn) {
                createBtn.addEventListener('click', function () {
                    var name = nameEl ? nameEl.value.trim() : '';
                    var desc = document.getElementById('ntNewGroupDesc') ? document.getElementById('ntNewGroupDesc').value.trim() : '';
                    if (!name) { if (statusEl) statusEl.textContent = 'Enter a group name.'; if (nameEl) nameEl.focus(); return; }
                    if (name.length > 64) { if (statusEl) statusEl.textContent = 'Group name must be 64 characters or fewer.'; return; }
                    createBtn.disabled = true;
                    if (statusEl) statusEl.textContent = 'Creating...';
                    request({ action: 'createusergroup', name: name, desc: desc }, function (msg) {
                        if (msg.result === 'ok') { openGroupManager(); }
                        else { createBtn.disabled = false; if (statusEl) statusEl.textContent = 'Create failed: ' + (msg.result || 'unknown error'); }
                    });
                });
            }
            Array.prototype.forEach.call(document.querySelectorAll('[data-nt-delete-group]'), function (btn) {
                btn.addEventListener('click', function () {
                    var gid = btn.getAttribute('data-nt-delete-group');
                    var targetGroup = groups.filter(function (g) { return g.id === gid; })[0];
                    var name = targetGroup ? (targetGroup.name || gid) : gid;
                    if (!window.confirm('Delete access group "' + name + '"? Users and devices will lose the access granted by this group.')) return;
                    btn.disabled = true;
                    request({ action: 'deleteusergroup', ugrpid: gid }, function (msg) {
                        if (msg.result === 'ok') {
                            ((targetGroup && targetGroup.users) || []).forEach(function (uid) { stopUserSessions(uid); });
                            pruneGroups(function () { openGroupManager(); });
                        } else { openGroupManager('Delete failed: ' + (msg.result || 'unknown error')); }
                    });
                });
            });
        });
    }

    function saveDeviceGroups(node, groups, selectedIds, cb) {
        var current = (groups || []).filter(function (g) { return (g.nodes || []).indexOf(node._id) >= 0; }).map(function (g) { return g.id; });
        var adds = selectedIds.filter(function (id) { return current.indexOf(id) < 0; });
        var removes = current.filter(function (id) { return selectedIds.indexOf(id) < 0; });
        var ops = [];
        adds.forEach(function (gid) {
            ops.push({ action: 'adddeviceuser', nodeid: node._id, nodename: node.name, userids: [gid], rights: 8, remove: false, _gid: gid });
        });
        removes.forEach(function (gid) {
            ops.push({ action: 'adddeviceuser', nodeid: node._id, nodename: node.name, userids: [gid], rights: 0, remove: true, _gid: gid });
        });
        if (ops.length === 0) { if (cb) cb({ ok: true, changed: 0, errors: [] }); return; }
        var remaining = ops.length, errors = [];
        ops.forEach(function (op) {
            var gid = op._gid;
            delete op._gid;
            request(op, function (msg) {
                if (msg.result !== 'ok') errors.push((msg.result || 'unknown error') + ' (' + gid + ')');
                remaining--;
                if (remaining === 0) { if (cb) cb({ ok: errors.length === 0, changed: ops.length, errors: errors }); }
            });
        });
    }

    function saveUserGroups(user, groups, selectedIds, cb) {
        var current = (groups || []).filter(function (g) { return (g.users || []).indexOf(user._id) >= 0; }).map(function (g) { return g.id; });
        var adds = selectedIds.filter(function (id) { return current.indexOf(id) < 0; });
        var removes = current.filter(function (id) { return selectedIds.indexOf(id) < 0; });
        var username = String(user._id || '').split('/')[2] || user.name || '';
        var ops = [];
        adds.forEach(function (gid) {
            ops.push({ cmd: { action: 'addusertousergroup', ugrpid: gid, usernames: [username] }, gid: gid });
        });
        removes.forEach(function (gid) {
            ops.push({ cmd: { action: 'removeuserfromusergroup', ugrpid: gid, userid: user._id }, gid: gid });
        });
        if (ops.length === 0) { if (cb) cb({ ok: true, changed: 0, errors: [] }); return; }
        var remaining = ops.length, errors = [];
        ops.forEach(function (op) {
            request(op.cmd, function (msg) {
                if (msg.result !== 'ok') errors.push((msg.result || 'unknown error') + ' (' + op.gid + ')');
                remaining--;
                if (remaining === 0) {
                    if (removes.length > 0) {
                        stopUserSessions(user._id, function () { if (cb) cb({ ok: errors.length === 0, changed: ops.length, errors: errors }); });
                    } else if (cb) cb({ ok: errors.length === 0, changed: ops.length, errors: errors });
                }
            });
        });
    }

    function openDeviceGroupsDialog(node, errorMessage) {
        if (!isFullAdmin() || !node || (typeof window.setModalContent !== 'function') || (typeof window.showModal !== 'function')) return;
        fetchGroups(function (groups, status) {
            var label = node.name || node.rname || node._id;
            var html = '<p class="nt-ssh-intro">Choose the access groups that can see and connect to <b>' + escapeHtml(label) + '</b>. Members of each selected group gain access; a device can belong to multiple groups.</p>';
            if (errorMessage) html += '<div class="nt-access-error">' + escapeHtml(errorMessage) + '</div>';
            if ((status && (status < 200 || status >= 300)) || status === 0) html += '<div class="nt-access-error">Unable to load access groups from the server.</div>';
            if (groups.length === 0) {
                html += '<div class="nt-access-empty-note">No access groups exist yet. Create one first using <b>+ Add Group</b> on All Devices, then assign this device.</div>';
                window.setModalContent('xxAddAgent', 'Assign Groups', html);
                window.showModal('xxAddAgentModal', 'idx_dlgOkButton', null);
                return;
            }
            html += '<div class="nt-access-check-list">';
            groups.forEach(function (g) {
                var checked = (g.nodes || []).indexOf(node._id) >= 0 ? ' checked' : '';
                html += '<label class="nt-access-check-row"><input type="checkbox" name="ntDeviceGroup" value="' + escapeHtml(g.id) + '"' + checked + '>' +
                    '<span><strong>' + escapeHtml(g.name || g.id) + '</strong><small>' +
                    escapeHtml((g.desc ? g.desc + ' · ' : '') + ((g.nodes && g.nodes.length) || 0) + ' device' + (((g.nodes && g.nodes.length) || 0) === 1 ? '' : 's') + ' · ' + ((g.users && g.users.length) || 0) + ' user' + (((g.users && g.users.length) || 0) === 1 ? '' : 's')) +
                    '</small></span></label>';
            });
            html += '</div>';
            window.setModalContent('xxAddAgent', 'Assign Groups', html);
            window.showModal('xxAddAgentModal', 'idx_dlgOkButton', function () {
                var selected = [];
                Array.prototype.forEach.call(document.querySelectorAll('input[name="ntDeviceGroup"]:checked'), function (cb) { selected.push(cb.value); });
                saveDeviceGroups(node, groups, selected, function (result) {
                    if (!result.ok) {
                        window.setTimeout(function () { openDeviceGroupsDialog(node, 'Some assignments failed: ' + result.errors.join(', ')); }, 80);
                    }
                });
            });
        });
    }

    window.ntAccessGroups = {
        __installed: true,
        isFullAdmin: isFullAdmin,
        request: request,
        fetchGroups: fetchGroups,
        pruneGroups: pruneGroups,
        saveDeviceGroups: saveDeviceGroups,
        saveUserGroups: saveUserGroups,
        openGroupManager: openGroupManager
    };
    window.ntAssignDeviceGroups = openDeviceGroupsDialog;

    function installAddGroupButton() {
        if (!document.body || document.body.classList.contains('login') || !window.userinfo) return;
        var existing = document.getElementById('ntAddGroupButton');
        if (!isFullAdmin()) {
            if (existing) existing.style.display = 'none';
            return;
        }
        var addBtn = document.getElementById('AddDevicesButton');
        if (!addBtn) return;
        if (existing) { existing.style.display = ''; return; }
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'ntAddGroupButton';
        btn.className = 'btn btn-secondary btn-sm ms-2';
        btn.title = 'Create and manage access groups for devices and web applications';
        btn.textContent = '+ Add Group';
        btn.addEventListener('click', function () { openGroupManager(); });
        addBtn.parentNode.insertBefore(btn, addBtn.nextSibling);
    }

    // ---- Create Account: role selection + require access group (except Auditor) ----
    var createAccountWrapped = false;
    var CREATE_ROLE_SITEADMIN = { user: 0, administrator: 0xFFFFFFFF, auditor: 2560 };

    function currentCreateAccountRole() {
        var el = document.getElementById('ntCreateAccountRole');
        var role = el ? String(el.value || 'user') : 'user';
        return (CREATE_ROLE_SITEADMIN[role] != null) ? role : 'user';
    }

    function validateCreateAccountGroups() {
        if (currentCreateAccountRole() === 'auditor') return;
        var section = document.getElementById('ntCreateAccountGroups');
        if (!section) return;
        var boxes = section.querySelectorAll('input[name="ntCreateAccountGroup"]');
        var any = false;
        for (var i = 0; i < boxes.length; i++) { if (boxes[i].checked) { any = true; break; } }
        var ok = document.getElementById('idx_dlgOkButton');
        if (ok && !any) ok.disabled = true;
    }

    function syncCreateAccountRoleUI() {
        var role = currentCreateAccountRole();
        var section = document.getElementById('ntCreateAccountGroups');
        if (section) {
            var hide = (role === 'auditor');
            section.style.display = hide ? 'none' : '';
            Array.prototype.forEach.call(section.querySelectorAll('input[name="ntCreateAccountGroup"]'), function (cb) { cb.disabled = hide; });
        }
    }

    function injectCreateAccountRole() {
        if (document.getElementById('ntCreateAccountRole')) return;
        var pass2 = document.getElementById('p4pass2');
        if (!pass2) return;
        var row = pass2.closest ? pass2.closest('.row') : null;
        if (!row || !row.parentNode) return;
        var wrap = document.createElement('div');
        wrap.className = 'row mb-1';
        wrap.id = 'ntCreateAccountRoleRow';
        wrap.innerHTML = '<div class="form-floating mb-3 col-md-12">' +
            '<select id="ntCreateAccountRole" class="form-select" aria-label="Role">' +
            '<option value="user">User</option>' +
            '<option value="administrator">Administrator</option>' +
            '<option value="auditor">Auditor</option>' +
            '</select><label class="ms-2" for="ntCreateAccountRole">Role</label></div>';
        row.parentNode.insertBefore(wrap, row.nextSibling);
        var select = document.getElementById('ntCreateAccountRole');
        if (select) {
            select.addEventListener('change', function () {
                syncCreateAccountRoleUI();
                if (typeof window.showCreateNewAccountDialogValidate === 'function') window.showCreateNewAccountDialogValidate();
            });
        }
    }

    // ---- Mandatory authenticator-app MFA enrollment for new accounts ----
    var createMfaSecret = '';
    var createMfaIssuer = 'NTCD Control Center';
    var createMfaRequestGen = 0;

    function createMfaDeferred() {
        var cb = document.getElementById('ntCreateMfaNextLogin');
        return !!(cb && cb.checked);
    }

    function syncCreateMfaMode() {
        var deferred = createMfaDeferred();
        var body = document.getElementById('ntCreateMfaBody');
        if (body) body.style.display = deferred ? 'none' : '';
        var badge = document.querySelector('#ntCreateAccountMfa .nt-mfa-enroll-title span');
        if (badge) badge.textContent = deferred ? 'next login' : 'required';
        if (deferred) {
            var st = document.getElementById('ntCreateMfaStatus');
            if (st) st.textContent = '';
        }
    }

    function createMfaCodeValue() {
        var el = document.getElementById('ntCreateMfaCode');
        return el ? String(el.value || '').replace(/\D/g, '').slice(0, 6) : '';
    }

    function validateCreateAccountMfa() {
        var wrap = document.getElementById('ntCreateAccountMfa');
        if (!wrap || createMfaDeferred()) return;
        var emailEl = document.getElementById('p4email');
        var email = emailEl ? String(emailEl.value || '').trim() : '';
        var emailOk = !!email && (typeof window.validateEmail !== 'function' || window.validateEmail(email));
        var okBtn = document.getElementById('idx_dlgOkButton');
        if (okBtn && (!createMfaSecret || createMfaCodeValue().length !== 6 || !emailOk)) okBtn.disabled = true;
        var status = document.getElementById('ntCreateMfaStatus');
        if (status) {
            if (!email) status.textContent = 'Enter the account email address first.';
            else if (!createMfaSecret) status.textContent = 'Generating MFA secret...';
            else if (createMfaCodeValue().length < 6) status.textContent = 'Scan the QR code, then enter the 6-digit code from the authenticator app.';
            else status.textContent = 'The code will be verified by the server when you click Create Account.';
        }
    }

    function createMfaUri() {
        var emailEl = document.getElementById('p4email');
        var nameEl = document.getElementById('p4name');
        var label = (emailEl && String(emailEl.value || '').trim()) || (nameEl && String(nameEl.value || '').trim()) || 'account';
        var issuer = createMfaIssuer || 'NTCD Control Center';
        return 'otpauth://totp/' + encodeURIComponent(issuer + ':' + label) + '?secret=' + encodeURIComponent(createMfaSecret) + '&issuer=' + encodeURIComponent(issuer);
    }

    function renderCreateMfaQr() {
        var qr = document.getElementById('ntCreateMfaQr');
        if (!qr) return;
        if (!createMfaSecret) {
            qr.innerHTML = '<span class="nt-mfa-loading">Generating MFA secret...</span>';
            return;
        }
        try {
            qr.innerHTML = '';
            if (typeof window.QRCode === 'function') {
                new window.QRCode(qr, { text: createMfaUri(), width: 190, height: 190, colorDark: '#0b1626', colorLight: '#ffffff', correctLevel: window.QRCode.CorrectLevel.M });
            } else {
                qr.innerHTML = '<span class="nt-mfa-loading">QR unavailable &mdash; use the manual key.</span>';
            }
        } catch (e) {
            qr.innerHTML = '<span class="nt-mfa-loading">QR unavailable &mdash; use the manual key.</span>';
        }
    }

    function formatMfaSecret(secret) {
        return String(secret || '').replace(/(.{4})/g, '$1 ').trim();
    }

    function generateCreateAccountMfa() {
        var gen = ++createMfaRequestGen;
        createMfaSecret = '';
        var secretEl = document.getElementById('ntCreateMfaSecret');
        if (secretEl) secretEl.textContent = 'Generating...';
        var status = document.getElementById('ntCreateMfaStatus');
        if (status) status.textContent = 'Generating MFA secret...';
        renderCreateMfaQr();
        request({ action: 'ntMfaGenerate' }, function (msg) {
            if (gen !== createMfaRequestGen) return;
            if (!document.getElementById('ntCreateAccountMfa')) return;
            if (!msg || msg.error || !msg.secret) {
                var s = document.getElementById('ntCreateMfaStatus');
                if (s) s.textContent = 'Unable to generate MFA secret: ' + ((msg && msg.error) || 'unknown error');
                var sec = document.getElementById('ntCreateMfaSecret');
                if (sec) sec.textContent = '-';
                return;
            }
            createMfaSecret = String(msg.secret);
            createMfaIssuer = msg.issuer || 'NTCD Control Center';
            secretEl = document.getElementById('ntCreateMfaSecret');
            if (secretEl) secretEl.textContent = formatMfaSecret(createMfaSecret);
            renderCreateMfaQr();
            if (typeof window.showCreateNewAccountDialogValidate === 'function') window.showCreateNewAccountDialogValidate();
        });
    }

    function injectCreateAccountMfa() {
        if (document.getElementById('ntCreateAccountMfa')) return;
        var roleRow = document.getElementById('ntCreateAccountRoleRow');
        if (!roleRow) {
            var pass2 = document.getElementById('p4pass2');
            if (pass2 && pass2.closest) roleRow = pass2.closest('.row');
        }
        if (!roleRow || !roleRow.parentNode) return;
        var wrap = document.createElement('div');
        wrap.className = 'row mb-1';
        wrap.id = 'ntCreateAccountMfa';
        wrap.innerHTML = '<div class="col-md-12"><div class="nt-mfa-enroll-box">' +
            '<div class="nt-mfa-enroll-title"><i class="fa-solid fa-mobile-screen-button"></i> Multi-Factor Authentication <span>required</span></div>' +
            '<label class="nt-mfa-next-login"><input type="checkbox" id="ntCreateMfaNextLogin"> <span><strong>Add MFA for next login</strong> &mdash; skip enrollment now. The user will set up the authenticator app immediately after their first login / forced password change, then will be logged out to re-login.</span></label>' +
            '<div id="ntCreateMfaBody" class="nt-mfa-enroll-body">' +
            '<div id="ntCreateMfaQr" class="nt-mfa-qr"><span class="nt-mfa-loading">Generating MFA secret...</span></div>' +
            '<div class="nt-mfa-enroll-info">' +
            '<div class="nt-mfa-enroll-help">Scan this QR code with Microsoft Authenticator, Google Authenticator or another authenticator app. The account cannot be created without a valid 6-digit code.</div>' +
            '<div class="nt-mfa-secret-row">Manual key: <code id="ntCreateMfaSecret">Generating...</code></div>' +
            '<input id="ntCreateMfaCode" type="text" class="form-control nt-mfa-code-input" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*" placeholder="6-digit MFA code" aria-label="6-digit MFA code">' +
            '<div id="ntCreateMfaStatus" class="nt-mfa-enroll-status">Generating MFA secret...</div>' +
            '</div></div></div></div>';
        roleRow.parentNode.insertBefore(wrap, roleRow.nextSibling);
        var codeInput = document.getElementById('ntCreateMfaCode');
        if (codeInput) {
            codeInput.addEventListener('input', function () {
                var v = String(this.value || '').replace(/\D/g, '').slice(0, 6);
                if (this.value !== v) this.value = v;
                if (typeof window.showCreateNewAccountDialogValidate === 'function') window.showCreateNewAccountDialogValidate();
            });
        }
        ['p4email', 'p4name'].forEach(function (id) {
            var el = document.getElementById(id);
            if (el) el.addEventListener('input', function () {
                renderCreateMfaQr();
                if (typeof window.showCreateNewAccountDialogValidate === 'function') window.showCreateNewAccountDialogValidate();
            });
        });
        var nextLoginCb = document.getElementById('ntCreateMfaNextLogin');
        if (nextLoginCb) nextLoginCb.addEventListener('change', function () {
            syncCreateMfaMode();
            if (typeof window.showCreateNewAccountDialogValidate === 'function') window.showCreateNewAccountDialogValidate();
        });
        syncCreateMfaMode();
        generateCreateAccountMfa();
    }

    function closeCreateAccountDialog() {
        try {
            if (window.xxModal && typeof window.xxModal.hide === 'function') { window.xxModal.hide(); return; }
        } catch (e) { }
        try {
            var modalEl = document.getElementById('xxAddAgentModal');
            if (window.bootstrap && window.bootstrap.Modal && modalEl) {
                var inst = window.bootstrap.Modal.getInstance(modalEl);
                if (inst) inst.hide();
            }
        } catch (e2) { }
    }

    function injectCreateAccountGroups(groups) {
        var host = document.getElementById('dialog2');
        if (!host) return;
        var titleEl = document.getElementById('xxAddAgentTitle');
        if (titleEl && (titleEl.textContent || '').trim() !== 'Create Account') return;
        var old = document.getElementById('ntCreateAccountGroups');
        if (old && old.parentNode) old.parentNode.removeChild(old);
        var section = document.createElement('div');
        section.id = 'ntCreateAccountGroups';
        section.className = 'nt-access-group-section';
        var html = '<label class="nt-access-section-label">Access Groups</label>';
        if (!Array.isArray(groups) || groups.length === 0) {
            html += '<div class="nt-access-empty-note">No access groups exist yet. Create a group first using <b>+ Add Group</b> on All Devices, then create the account and assign it here.</div>';
        } else {
            html += '<div class="nt-access-group-help">Every new account must belong to at least one access group. The account will only see devices and web applications shared with its groups.</div>';
            html += '<div class="nt-access-check-list">';
            groups.forEach(function (g) {
                html += '<label class="nt-access-check-row"><input type="checkbox" name="ntCreateAccountGroup" value="' + escapeHtml(g.id) + '">' +
                    '<span><strong>' + escapeHtml(g.name || g.id) + '</strong><small>' +
                    escapeHtml((g.desc ? g.desc + ' · ' : '') + ((g.nodes && g.nodes.length) || 0) + ' device' + (((g.nodes && g.nodes.length) || 0) === 1 ? '' : 's')) +
                    '</small></span></label>';
            });
            html += '</div>';
        }
        section.innerHTML = html;
        host.appendChild(section);
        Array.prototype.forEach.call(section.querySelectorAll('input[name="ntCreateAccountGroup"]'), function (cb) {
            cb.addEventListener('change', function () { if (typeof window.showCreateNewAccountDialogValidate === 'function') window.showCreateNewAccountDialogValidate(); });
        });
        syncCreateAccountRoleUI();
        if (typeof window.showCreateNewAccountDialogValidate === 'function') window.showCreateNewAccountDialogValidate();
    }

    function notifyAccountError(message) {
        try {
            if (typeof window.displayNotificationMessage === 'function') {
                window.displayNotificationMessage(message, 'Access Groups', 'ntAccessGroupNotice', 2, 8000);
                return;
            }
        } catch (e) { }
        window.alert(message);
    }

    function installCreateAccountGroups() {
        if (createAccountWrapped || !document.body || document.body.classList.contains('login')) return;
        if (typeof window.showCreateNewAccountDialog !== 'function' || typeof window.showCreateNewAccountDialogEx !== 'function') return;
        // userinfo arrives asynchronously over the WebSocket. Do not latch a
        // non-admin decision before it is available, otherwise the admin
        // Create Account wrapper would never be installed.
        if (!isFullAdmin()) return;
        createAccountWrapped = true;

        var originalShow = window.showCreateNewAccountDialog;
        var originalValidate = window.showCreateNewAccountDialogValidate;
        if (typeof originalValidate === 'function') {
            window.showCreateNewAccountDialogValidate = function () {
                var result = originalValidate.apply(this, arguments);
                validateCreateAccountGroups();
                validateCreateAccountMfa();
                return result;
            };
        }

        window.showCreateNewAccountDialog = function () {
            if (typeof window.xxdialogMode !== 'undefined' && window.xxdialogMode) return;
            var self = this, args = arguments;
            fetchGroups(function (groups) {
                originalShow.apply(self, args);
                injectCreateAccountRole();
                injectCreateAccountMfa();
                injectCreateAccountGroups(groups);
                syncCreateAccountRoleUI();
                validateCreateAccountMfa();
            });
        };

        window.showCreateNewAccountDialogEx = function () {
            function fieldValue(id) { var el = document.getElementById(id); return el ? String(el.value || '') : ''; }
            function fieldChecked(id) { var el = document.getElementById(id); return !!(el && el.checked); }
            var role = currentCreateAccountRole();
            var selectedGroups = [];
            if (role !== 'auditor') {
                Array.prototype.forEach.call(document.querySelectorAll('input[name="ntCreateAccountGroup"]:checked'), function (cb) { selectedGroups.push(cb.value); });
                if (selectedGroups.length === 0) { notifyAccountError('Select at least one access group for the new account.'); return false; }
            }
            var email = fieldValue('p4email').trim();
            if (!email || (typeof window.validateEmail === 'function' && !window.validateEmail(email))) {
                notifyAccountError('Enter a valid email address. Login uses email only.');
                return false;
            }
            var mfaDeferred = createMfaDeferred();
            var mfaCode = '';
            if (!mfaDeferred) {
                if (!createMfaSecret) {
                    notifyAccountError('MFA setup is still loading. Please wait and try again.');
                    return false;
                }
                mfaCode = createMfaCodeValue();
                if (mfaCode.length !== 6) {
                    notifyAccountError('Enter the 6-digit MFA code from the authenticator app.');
                    var ci = document.getElementById('ntCreateMfaCode');
                    if (ci) ci.focus();
                    return false;
                }
            }
            var useEmailAsUsername = (Number(window.features || 0) & 0x200000) !== 0;
            var username = useEmailAsUsername ? email : fieldValue('p4name').trim();
            var cmd = {
                action: 'adduser',
                username: username,
                email: email,
                pass: fieldValue('p4pass1'),
                siteadmin: CREATE_ROLE_SITEADMIN[role],
                ntMfaNextLogin: mfaDeferred,
                resetNextLogin: fieldChecked('p4resetNextLogin'),
                randomPassword: fieldChecked('p4randomPassword'),
                removeEvents: fieldChecked('p4removeEvents')
            };
            if (!mfaDeferred) { cmd.mfaSecret = createMfaSecret; cmd.mfaToken = mfaCode; }
            var serverinfo = window.serverinfo || {};
            if (serverinfo.emailcheck) {
                cmd.emailVerified = fieldChecked('p4verifiedEmail');
                cmd.emailInvitation = fieldChecked('p4invitationEmail');
            }
            if (serverinfo.crossDomain) {
                var domainEl = document.getElementById('p4domain');
                cmd.domain = serverinfo.crossDomain[parseInt(domainEl ? domainEl.value : '0', 10)];
            }
            var okBtn = document.getElementById('idx_dlgOkButton');
            if (okBtn) okBtn.disabled = true;
            request(cmd, function (msg) {
                if (!msg || msg.result !== 'ok') {
                    var reason = (msg && msg.result) || 'unknown error';
                    var text = 'Account creation failed: ' + reason;
                    if (reason === 'InvalidMfaCode') text = 'Invalid MFA code. Account was not created. Enter the current 6-digit code from the authenticator app and try again.';
                    else if (reason === 'InvalidEmail') text = 'Enter a valid email address. Account was not created.';
                    else if (reason === 'MfaRequired') text = 'MFA enrollment is required to create an account.';
                    notifyAccountError(text);
                    var codeEl = document.getElementById('ntCreateMfaCode');
                    if (codeEl) { codeEl.focus(); if (codeEl.select) codeEl.select(); }
                    if (typeof window.showCreateNewAccountDialogValidate === 'function') window.showCreateNewAccountDialogValidate();
                    return;
                }
                closeCreateAccountDialog();
                if (selectedGroups.length === 0) return;
                var remaining = selectedGroups.length, errors = [];
                selectedGroups.forEach(function (gid) {
                    request({ action: 'addusertousergroup', ugrpid: gid, usernames: [username] }, function (res) {
                        if (res.result !== 'ok') errors.push((res.result || 'unknown error') + ' (' + gid + ')');
                        remaining--;
                        if (remaining === 0 && errors.length) notifyAccountError('Account created, but access group assignment failed: ' + errors.join(', '));
                    });
                });
            });
            return false; // keep dialog open while server verifies MFA and creates the account
        };
    }

    function installAccessGroupsUi() {
        installAddGroupButton();
        installCreateAccountGroups();
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installAccessGroupsUi);
    else installAccessGroupsUi();
    window.setTimeout(installAccessGroupsUi, 500);
    window.setInterval(installAccessGroupsUi, 1000);
}());

/* ============================================================
   NTCD Summary view: left sidebar entry replacing My Events,
   with Summary / Events / Report sub-tabs. Summary is the first
   and default view; Events and Report are the existing native
   screens (p3 and p60).
   ============================================================ */
(function () {
    'use strict';
    var SUMMARY_VIEW = 53;
    var PANEL_ID = 'p53';
    var NAV_ID = 'LeftMenuMyEvents';
    var MAIN_NAV_ID = 'MainMenuMyEvents';
    var lastSummaryViewSignature = '';

    function ensureSummaryPanel() {
        var panel = document.getElementById(PANEL_ID);
        if (panel) return panel;
        var reference = document.getElementById('p60') || document.getElementById('p4');
        if (!reference || !reference.parentNode) return null;
        panel = document.createElement('div');
        panel.id = PANEL_ID;
        panel.style.display = 'none';
        panel.innerHTML = '<div id="ntSummaryViewRoot" class="nt-summary-view"></div>';
        reference.parentNode.insertBefore(panel, reference);
        return panel;
    }

    function ensureEventsSubMenu() {
        var sub = document.getElementById('EventsSubMenu');
        if (!sub) return;
        var row = sub.querySelector('tr') || sub;
        var summaryTab = document.getElementById('EventsSummary');
        if (!summaryTab) {
            summaryTab = document.createElement('td');
            summaryTab.id = 'EventsSummary';
            summaryTab.className = 'topbar_td style3x';
            summaryTab.tabIndex = 0;
            summaryTab.textContent = 'Summary';
            summaryTab.addEventListener('mouseup', function (event) { if (typeof window.go === 'function') window.go(SUMMARY_VIEW, event); });
            summaryTab.addEventListener('click', function (event) { if (typeof window.go === 'function') window.go(SUMMARY_VIEW, event); });
            summaryTab.addEventListener('keypress', function (event) { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (typeof window.go === 'function') window.go(SUMMARY_VIEW); } });
            row.insertBefore(summaryTab, row.firstChild);
        }
        var live = document.getElementById('EventsLive');
        if (live) live.textContent = 'Events';
        var report = document.getElementById('EventsReport');
        if (report) report.textContent = 'Report';
    }

    function ensureNavLabels() {
        var left = document.getElementById(NAV_ID);
        if (left) {
            left.title = 'Summary';
            left.setAttribute('aria-label', 'Summary');
            left.setAttribute('data-target', 'summary');
            if (!left.querySelector('.fa-chart-pie')) {
                left.innerHTML = '<i class="fa-solid fa-chart-pie me-2"></i>';
            }
            if (left.getAttribute('data-nt-summary-nav') !== '1') {
                left.setAttribute('data-nt-summary-nav', '1');
                left.onclick = function (event) { if (event) event.preventDefault(); if (typeof window.go === 'function') window.go(SUMMARY_VIEW, event); return false; };
                left.onkeypress = function (event) { if (event && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); if (typeof window.go === 'function') window.go(SUMMARY_VIEW); } };
            }
        }
        var top = document.getElementById(MAIN_NAV_ID);
        if (top) {
            top.textContent = 'Summary';
            top.title = 'Summary';
            top.setAttribute('aria-label', 'Summary');
            if (top.getAttribute('data-nt-summary-nav') !== '1') {
                top.setAttribute('data-nt-summary-nav', '1');
                top.onmouseup = function (event) { if (typeof window.go === 'function') window.go(SUMMARY_VIEW, event); return false; };
                top.onkeypress = function (event) { if (event && event.key === 'Enter') { if (typeof window.go === 'function') window.go(SUMMARY_VIEW); } };
            }
        }
        var t3 = document.querySelector('#p3title .fs-4');
        if (t3) t3.textContent = 'Events';
        var t60 = document.querySelector('#p60title .fs-4');
        if (t60) t60.textContent = 'Report';
    }

    function syncSummaryView(forcedView) {
        ensureSummaryPanel();
        ensureEventsSubMenu();
        ensureNavLabels();
        var view = (typeof forcedView === 'number') ? forcedView : (typeof window.xxcurrentView === 'number' ? window.xxcurrentView : 0);
        var inSummary = (view === SUMMARY_VIEW) || (view === 3) || (view === 60);
        var subSpan = document.getElementById('EventsSubMenuSpan');
        if (subSpan) subSpan.style.display = inSummary ? '' : 'none';
        var summaryTab = document.getElementById('EventsSummary');
        var eventsTab = document.getElementById('EventsLive');
        var reportTab = document.getElementById('EventsReport');
        function setTabState(el, active) {
            if (!el) return;
            el.classList.toggle('style3sel', !!active);
            el.classList.toggle('style3x', !active);
        }
        if (view === SUMMARY_VIEW) {
            setTabState(summaryTab, true);
            setTabState(eventsTab, false);
            setTabState(reportTab, false);
            var mainNav = document.getElementById(MAIN_NAV_ID);
            if (mainNav) { mainNav.classList.remove('semiselect'); mainNav.classList.add('fullselect'); }
            var leftNav = document.getElementById(NAV_ID);
            if (leftNav) { leftNav.classList.add('lbbuttonsel'); leftNav.classList.add('lbbuttonsel2'); leftNav.classList.add('nt-active'); }
        } else if ((view === 3) || (view === 60)) {
            setTabState(summaryTab, false);
        }
        if (view !== SUMMARY_VIEW) return;
        var panel = document.getElementById(PANEL_ID);
        if (panel) panel.style.display = 'block';
        var root = document.getElementById('ntSummaryViewRoot');
        var api = window.ntSummaryStandalone;
        if (!root || !api) return;
        if (!api.hasData() && !api.isLoading() && !api.error()) api.load(false);
        var sig = api.stateSig();
        if (sig !== lastSummaryViewSignature || !root.querySelector('#ntSummaryDashboard')) {
            lastSummaryViewSignature = sig;
            root.textContent = '';
            api.renderInto(root);
        }
    }

    function installSummaryGoHook() {
        if (typeof window.go !== 'function' || window.__ntSummaryGoHooked === true) return;
        window.__ntSummaryGoHooked = true;
        var originalGo = window.go;
        window.go = function (x, event) {
            var result = originalGo.apply(this, arguments);
            try { syncSummaryView(x); } catch (e) { }
            return result;
        };
    }

    function installSummaryView() {
        if (!document.body || document.body.classList.contains('login')) return;
        ensureSummaryPanel();
        ensureEventsSubMenu();
        ensureNavLabels();
        installSummaryGoHook();
        var view = (typeof window.xxcurrentView === 'number') ? window.xxcurrentView : 0;
        if (view === SUMMARY_VIEW || view === 3 || view === 60) syncSummaryView(view);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installSummaryView);
    else installSummaryView();
    window.setTimeout(installSummaryView, 500);
    window.setInterval(installSummaryView, 500);
}());

/* Hide top navigation tabs/sub-tabs on focus views so Session Audit,
   Session Policy, Live Sessions and account/user pages show only their
   own content. The topbar's user/logout control remains available. */
(function () {
    'use strict';

    function viewHidesTopNav(view) {
        return (view === 2) || (view === 4) || (view === 30) || (view === 31) || (view === 50) || (view === 51) || (view === 52);
    }

    function panelIsOpen(id) {
        var el = document.getElementById(id);
        return !!(el && (el.style.display === 'block' || el.style.display === 'flex'));
    }

    function syncTopNavFocus() {
        if (!document.body || document.body.classList.contains('login')) {
            if (document.body) document.body.classList.remove('nt-topnav-hidden');
            return;
        }
        var view = Number(window.xxcurrentView || 0);
        var hide = viewHidesTopNav(view) ||
            panelIsOpen('ntSessionPolicyPanel') ||
            panelIsOpen('ntLiveSessionsPanel');
        document.body.classList.toggle('nt-topnav-hidden', hide);
    }

    function installTopNavGoHook() {
        if (window.__ntTopNavGoHooked || typeof window.go !== 'function') return;
        window.__ntTopNavGoHooked = true;
        var origGo = window.go;
        window.go = function (x, event) {
            var result = origGo.apply(this, arguments);
            try { syncTopNavFocus(); } catch (e) { }
            return result;
        };
    }

    window.ntSyncTopNavFocus = syncTopNavFocus;
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { syncTopNavFocus(); installTopNavGoHook(); });
    } else {
        syncTopNavFocus();
        installTopNavGoHook();
    }
    // Native navigation uses inline onclick/onmouseup handlers, so run after
    // them (bubble phase) and hide the old top tabs in the same frame.
    document.addEventListener('click', function () { try { syncTopNavFocus(); } catch (e) { } }, false);
    document.addEventListener('mouseup', function () { try { syncTopNavFocus(); } catch (e) { } }, false);
    window.setInterval(function () { installTopNavGoHook(); syncTopNavFocus(); }, 250);
}());

/* ============================================================
   NTCD Credential Vault side panel (full administrators only).
   Talks to ntvault.ashx (SQLite vault API). Secrets are never
   listed; "Reveal" is an explicit, audited action.
   Phase 2: rotation status / Rotate now / policy / history and
   Account Discovery findings with one-click vaulting.
   ============================================================ */
(function () {
    'use strict';
    var PANEL_ID = 'ntVaultPanel';
    var NAV_ID = 'LeftMenuVault';
    var state = { open: false, loading: false, data: null, error: '', search: '', pending: false, tab: 'credentials', notice: '', noticeType: '', poll: null, busy: {} };

    function isFullAdmin() {
        return (window.userinfo != null) && (window.userinfo.siteadmin != null) && (Number(window.userinfo.siteadmin) === 0xFFFFFFFF);
    }
    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function apiUrl(path) { return (window.domainurl || '/') + path; }
    function fmtTime(ms) {
        if (!ms) return '—';
        try { var d = new Date(Number(ms)); return d.toLocaleString(); } catch (e) { return String(ms); }
    }
    function fmtShort(ms) {
        if (!ms) return '—';
        try { var d = new Date(Number(ms)); return d.toLocaleDateString() + ' ' + d.toLocaleTimeString(); } catch (e) { return String(ms); }
    }
    function ageLabel(ms) {
        if (!ms) return 'never';
        var s = Math.max(0, Math.floor((Date.now() - Number(ms)) / 1000));
        if (s < 60) return 'just now';
        var m = Math.floor(s / 60); if (m < 60) return m + 'm ago';
        var h = Math.floor(m / 60); if (h < 24) return h + 'h ago';
        var d = Math.floor(h / 24); return d + 'd ago';
    }
    function untilLabel(ms) {
        if (!ms) return '—';
        var left = Number(ms) - Date.now();
        if (left <= 0) return ageLabel(ms);
        var h = Math.floor(left / 3600000);
        if (h < 1) return Math.max(1, Math.round(left / 60000)) + 'm';
        if (h < 24) return h + 'h';
        return Math.floor(h / 24) + 'd';
    }
    function typeLabel(t) { return (t === 'ssh_key') ? 'SSH key' : ((t === 'token') ? 'Token' : 'Password'); }
    function kindLabel(k) { return ({ node_rdp: 'RDP', node_ssh: 'SSH', node_root: 'Root', webapp_basic: 'Web App' })[k] || k || 'Binding'; }
    function triggerLabel(t) { return ({ manual: 'Manual', schedule: 'Schedule', 'post-use': 'After use', cli: 'CLI' })[t] || t || '—'; }
    function statusLabel(s) { return ({ success: 'Success', failed: 'Failed', 'rolled-back': 'Rolled back', 'rollback-failed': 'Rollback failed', skipped: 'Skipped', manual: 'Manual', 'dry-run': 'Dry run', running: 'Running' })[s] || s || '—'; }
    function principalName(principal, users, groups) {
        var list = (String(principal).indexOf('ugrp') === 0) ? groups : users;
        for (var i = 0; i < (list || []).length; i++) { if (list[i].id === principal) return list[i].name + ((list[i].admin) ? ' (admin)' : ''); }
        return principal;
    }
    function closeAddModal() {
        try {
            var el = document.getElementById('xxAddAgentModal');
            if (window.bootstrap && window.bootstrap.Modal && el) {
                var m = window.bootstrap.Modal.getInstance(el);
                if (m) m.hide();
            }
        } catch (e) { }
    }
    function api(method, body, cb) {
        var xhr = new XMLHttpRequest();
        xhr.open(method, apiUrl('ntvault.ashx?audit=1&limit=80'), true);
        xhr.timeout = 120000;
        if (body) xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.onload = function () {
            var obj = null; try { obj = JSON.parse(xhr.responseText); } catch (e) { obj = null; }
            if ((xhr.status >= 200) && (xhr.status < 300) && obj) { cb(null, obj); }
            else { cb((obj && obj.error) || ('Request failed (' + xhr.status + ')')); }
        };
        xhr.onerror = function () { cb('Server unreachable'); };
        xhr.ontimeout = function () { cb('Request timed out'); };
        xhr.send(body ? JSON.stringify(body) : null);
    }
    function setNotice(text, type) { state.notice = text || ''; state.noticeType = type || ''; }

    function load(silent) {
        if (state.pending) return;
        state.pending = true;
        if (!silent) { state.loading = true; render(); }
        api('GET', null, function (err, data) {
            state.pending = false;
            state.loading = false;
            if (err) { state.error = err; }
            else { state.error = ''; state.data = data; }
            render();
        });
    }

    function targetName(b, d) {
        if (b.targetName) return b.targetName;
        var list = (b.kind === 'webapp_basic') ? (d.apps || []) : (d.nodes || []);
        for (var i = 0; i < list.length; i++) { if (list[i].id === b.ref) return list[i].name; }
        return b.ref;
    }

    // ---- rotation helpers ----
    function rotationsData(d) { return (d && d.rotation) ? d.rotation : {}; }
    function perSecret(d, id) {
        var h = rotationsData(d).health;
        return (h && h.perSecret && h.perSecret[id]) ? h.perSecret[id] : null;
    }
    function ruleSummary(ps) {
        if (!ps || !ps.rule) return '';
        var r = ps.rule;
        var parts = [];
        if (r.manualOnly) parts.push('Manual rotation' + ((r.maxAgeDays > 0) ? (' (reminder every ' + r.maxAgeDays + 'd)') : ''));
        else if (r.maxAgeDays === 0) parts.push('Scheduled rotation off');
        else parts.push('Every ' + r.maxAgeDays + 'd' + ((r.maxAgeSource === 'credential') ? ' (custom)' : '') + (r.nextDueAt ? (' · ' + (r.due ? ('due ' + ageLabel(r.nextDueAt)) : ('next due in ' + untilLabel(r.nextDueAt)))) : ''));
        parts.push('after-use ' + (r.rotateAfterUse ? 'on' : 'off') + ((r.rotateAfterUseSource === 'credential') ? ' (custom)' : ''));
        return parts.join(' · ');
    }
    function rotationBadge(s, ps) {
        if (!ps) return '';
        var cls = 'is-ok', text = 'rotated ' + ageLabel(ps.rule.lastRotatedAt);
        if (ps.status === 'failed') { cls = 'is-danger'; text = 'rotation failed'; }
        else if (ps.status === 'due-manual') { cls = 'is-manual'; text = 'manual rotation due'; }
        else if (ps.status === 'due') { cls = 'is-stale'; text = 'rotation due ' + ageLabel(ps.rule.nextDueAt); }
        if (ps.shared) return '<span class="nt-vault-badge ' + cls + '" title="Last rotated ' + esc(fmtTime(ps.rule.lastRotatedAt)) + '">' + esc(text) + '</span> <span class="nt-vault-badge is-danger" title="Same secret material is used by another vault credential">shared secret</span>';
        return '<span class="nt-vault-badge ' + cls + '" title="Last rotated ' + esc(fmtTime(ps.rule.lastRotatedAt)) + '">' + esc(text) + '</span>';
    }

    function render() {
        var panel = document.getElementById(PANEL_ID);
        if (!panel) return;
        var body = document.getElementById('ntVaultBody');
        if (!body) return;
        if (state.error) {
            body.innerHTML = '<div class="nt-vault-empty nt-vault-error"><i class="fa-solid fa-triangle-exclamation"></i> ' + esc(state.error) + '<br><button type="button" class="nt-vault-btn" data-nt-vault="refresh">Retry</button></div>';
            return;
        }
        if (!state.data) { body.innerHTML = '<div class="nt-vault-empty"><i class="fa-solid fa-spinner fa-spin"></i> Loading credential vault...</div>'; return; }
        var d = state.data;
        var st = d.stats || {};
        var rot = rotationsData(d);
        var health = rot.health || {};
        var totals = health.totals || {};
        var disc = rot.discovery || { scan: null, accounts: [], summary: {}, running: false };
        var runs = rot.runs || [];

        var statsEl = document.getElementById('ntVaultStats');
        if (statsEl) {
            statsEl.innerHTML = '<span><b>' + (st.secrets || 0) + '</b> credentials</span>' +
                '<span><b>' + (st.boundSecrets || 0) + '</b> bound</span>' +
                '<span><b>' + (st.grants || 0) + '</b> grants</span>' +
                '<span><b>' + (st.auditEntries || 0) + '</b> audit events</span>';
        }
        var keyEl = document.getElementById('ntVaultKeyInfo');
        if (keyEl) {
            var g = rot.global || {};
            keyEl.textContent = 'AES-256-GCM · master key ' + (st.keySource === 'env' ? 'from environment' : 'file') + ' · DEK rotated ' + fmtShort(st.dekRotatedAt || st.dekCreatedAt) +
                ' · rotation ' + (g.enabled ? 'on' : 'PAUSED') + ' · default every ' + (g.maxAgeDays == null ? 90 : g.maxAgeDays) + 'd · discovery every ' + (g.discoveryIntervalHours ? (g.discoveryIntervalHours + 'h') : 'never (manual)');
        }

        // ---- health strip ----
        var healthHtml = '<div class="nt-vault-health">' +
            healthCard('due', totals.stale || 0, 'Due for rotation', totals.stale ? 'is-warn' : 'is-ok', 'credentials') +
            healthCard('failed', totals.failed || 0, 'Last rotation failed', totals.failed ? 'is-danger' : 'is-ok', 'credentials') +
            healthCard('shared', totals.shared || 0, 'Shared credentials', totals.shared ? 'is-warn' : 'is-ok', 'credentials') +
            healthCard('unvaulted', totals.unvaulted || 0, 'Unvaulted privileged accounts', totals.unvaulted ? 'is-warn' : 'is-ok', 'discovery') +
            healthCard('manual', totals.manual || 0, 'Manual-only credentials', '', 'credentials') +
            healthCard('orphaned', totals.orphaned || 0, 'Orphaned bindings', totals.orphaned ? 'is-warn' : 'is-ok', 'credentials') +
            '</div>';
        function healthCard(key, value, label, cls, tab) {
            return '<button type="button" class="nt-vault-health-card ' + (cls || '') + '" data-nt-vault="tab" data-tab="' + tab + '"><b>' + value + '</b><span>' + esc(label) + '</span></button>';
        }

        // ---- tabs ----
        var unv = (disc.summary && disc.summary.unvaulted) || 0;
        var tabsHtml = '<div class="nt-vault-tabs">' +
            tabBtn('credentials', 'Credentials', (d.secrets || []).length) +
            tabBtn('history', 'Rotation History', runs.length) +
            tabBtn('discovery', 'Account Discovery' + (disc.running ? ' <i class="fa-solid fa-spinner fa-spin"></i>' : ''), unv) +
            (state.notice ? ('<span class="nt-vault-notice ' + esc(state.noticeType) + '">' + esc(state.notice) + '</span>') : '') +
            '</div>';
        function tabBtn(id, label, badge) {
            return '<button type="button" class="nt-vault-tab' + (state.tab === id ? ' is-active' : '') + '" data-nt-vault="tab" data-tab="' + id + '">' + label +
                (badge ? (' <span class="nt-vault-tab-badge">' + badge + '</span>') : '') + '</button>';
        }

        var mainHtml = '', sideHtml = '';
        if (state.tab === 'credentials') {
            sideHtml = renderAuditSide(d);
            mainHtml = renderCredentialsMain(d, rot);
        } else if (state.tab === 'history') {
            mainHtml = renderHistoryMain(runs);
        } else {
            mainHtml = renderDiscoveryMain(d, disc);
        }
        body.innerHTML = healthHtml + tabsHtml + '<div class="nt-vault-grid' + ((state.tab !== 'credentials') ? ' is-wide' : '') + '">' + mainHtml + sideHtml + '</div>';

        var searchEl = document.getElementById('ntVaultSearch');
        if (searchEl) {
            searchEl.addEventListener('input', function () {
                state.search = searchEl.value || '';
                render();
                var el = document.getElementById('ntVaultSearch');
                if (el) { el.focus(); var v = el.value; el.value = ''; el.value = v; }
            });
        }
    }

    function renderCredentialsMain(d, rot) {
        var q = state.search.trim().toLowerCase();
        var secrets = (d.secrets || []).filter(function (s) {
            if (!q) return true;
            var hay = [s.name, s.username, s.domain, typeLabel(s.type)].join(' ').toLowerCase();
            (s.bindings || []).forEach(function (b) { hay += ' ' + targetName(b, d) + ' ' + kindLabel(b.kind); });
            return hay.indexOf(q) >= 0;
        });
        var listHtml = '';
        if ((d.secrets || []).length === 0) {
            listHtml = '<div class="nt-vault-empty"><i class="fa-solid fa-key"></i> No credentials in the vault yet. Use <b>Add Credential</b> to store one, or add a device — new device credentials are saved here automatically.</div>';
        } else if (secrets.length === 0) {
            listHtml = '<div class="nt-vault-empty">No credentials match your search.</div>';
        } else {
            secrets.forEach(function (s) {
                var ps = perSecret(d, s.id);
                var rule = (ps && ps.rule) || {};
                var binds = (s.bindings || []).map(function (b) { return '<span class="nt-vault-badge is-bind">' + esc(kindLabel(b.kind)) + ' → ' + esc(targetName(b, d)) + '</span>'; }).join(' ');
                if (!binds) binds = '<span class="nt-vault-badge is-unbound">Unbound</span>';
                var grants = (s.grants || []).map(function (g) { return principalName(g.principal, d.users, d.groups); });
                var grantText = grants.length ? ('Restricted to: ' + esc(grants.join(', '))) : 'No grants — any operator with device/app access can use it';
                var usage = s.lastUsedAt ? ('last used ' + ageLabel(s.lastUsedAt) + (s.lastUsedBy ? ' by ' + esc(s.lastUsedBy) : '') + ' · ' + (s.useCount || 0) + ' use' + ((s.useCount || 0) === 1 ? '' : 's')) : 'never used';
                var lastRunTxt = '';
                if (ps && ps.lastRun) {
                    var lr = ps.lastRun;
                    var msg = (lr.detail && typeof lr.detail === 'object' && lr.detail.message) ? lr.detail.message : '';
                    lastRunTxt = ' · last run: <span class="nt-vault-run-status is-' + esc(lr.status) + '">' + esc(statusLabel(lr.status)) + '</span> ' + ageLabel(lr.startedAt) + ' (' + esc(triggerLabel(lr.trigger)) + ')' + (msg ? (' — ' + esc(String(msg).substring(0, 140))) : '');
                }
                var busy = state.busy[s.id] === true;
                var rotateBtn;
                if (rule.manualOnly) {
                    rotateBtn = '<button type="button" class="nt-vault-btn" data-nt-vault="mark-rotated" data-id="' + esc(s.id) + '"><i class="fa-solid fa-check"></i> Mark rotated</button>';
                } else {
                    rotateBtn = '<button type="button" class="nt-vault-btn" data-nt-vault="rotate-now" data-id="' + esc(s.id) + '"' + (busy ? ' disabled' : '') + '><i class="fa-solid fa-arrows-rotate' + (busy ? ' fa-spin' : '') + '"></i> ' + (busy ? 'Rotating…' : 'Rotate now') + '</button>';
                    if (ps && ps.lastRun && ps.lastRun.status === 'manual') rotateBtn += '<button type="button" class="nt-vault-btn" data-nt-vault="mark-rotated" data-id="' + esc(s.id) + '"><i class="fa-solid fa-check"></i> Mark rotated</button>';
                }
                listHtml += '<div class="nt-vault-row">' +
                    '<div class="nt-vault-row-main">' +
                    '<div class="nt-vault-row-title"><strong>' + esc(s.name) + '</strong>' +
                    '<span class="nt-vault-badge">' + esc(typeLabel(s.type)) + '</span>' +
                    rotationBadge(s, ps) +
                    '</div>' +
                    '<div class="nt-vault-row-sub">' + (s.username ? esc(s.username) + (s.domain ? ' @ ' + esc(s.domain) : '') : '<i>no username</i>') + ' · ' + binds + '</div>' +
                    '<div class="nt-vault-row-meta">' + usage + ' · ' + grantText + '</div>' +
                    '<div class="nt-vault-row-meta">' + esc(ruleSummary(ps)) + lastRunTxt + '</div>' +
                    '</div>' +
                    '<div class="nt-vault-row-actions">' +
                    '<button type="button" class="nt-vault-btn" data-nt-vault="edit" data-id="' + esc(s.id) + '"><i class="fa-solid fa-pen"></i> Edit</button>' +
                    rotateBtn +
                    '<button type="button" class="nt-vault-btn" data-nt-vault="reveal" data-id="' + esc(s.id) + '"><i class="fa-solid fa-eye"></i> Reveal</button>' +
                    '<button type="button" class="nt-vault-btn is-danger" data-nt-vault="delete" data-id="' + esc(s.id) + '"><i class="fa-solid fa-trash"></i> Delete</button>' +
                    '</div></div>';
            });
        }
        return '<div class="nt-vault-main">' +
            '<div class="nt-vault-toolbar">' +
            '<label class="nt-vault-search"><i class="fa-solid fa-magnifying-glass"></i><input id="ntVaultSearch" type="search" autocomplete="off" placeholder="Search credentials, users, devices..." value="' + esc(state.search) + '"></label>' +
            '<span class="nt-vault-count">' + secrets.length + ' of ' + (d.secrets || []).length + ' shown</span>' +
            '</div>' +
            '<div class="nt-vault-list">' + listHtml + '</div>' +
            '</div>';
    }

    function renderAuditSide(d) {
        var auditHtml = '';
        (d.audit || []).forEach(function (a) {
            var target = '';
            if (a.kind || a.ref) {
                var refName = a.ref || '';
                if (refName.indexOf('node/') === 0) { for (var i = 0; i < (d.nodes || []).length; i++) { if (d.nodes[i].id === a.ref) { refName = d.nodes[i].name; break; } } }
                target = esc(kindLabel(a.kind)) + (a.ref ? ' → ' + esc(refName) : '');
            }
            var detail = '';
            if (a.detail && typeof a.detail === 'object') {
                if (a.detail.reason) detail = a.detail.reason;
                else detail = JSON.stringify(a.detail);
            } else if (a.detail) detail = String(a.detail);
            var cls = 'is-' + String(a.action || '').replace(/[^a-z-]/g, '');
            auditHtml += '<tr><td class="nt-vault-audit-time" title="' + esc(fmtTime(a.ts)) + '">' + esc(fmtShort(a.ts)) + '</td>' +
                '<td><span class="nt-vault-action ' + cls + '">' + esc(a.action) + '</span></td>' +
                '<td>' + esc(a.actorName || a.actor || '—') + '</td>' +
                '<td>' + esc(a.secretName || a.secretId || '—') + '</td>' +
                '<td>' + target + '</td>' +
                '<td class="nt-vault-audit-detail">' + esc(detail) + (a.ip ? ' <span class="nt-vault-audit-ip">' + esc(a.ip) + '</span>' : '') + '</td></tr>';
        });
        if (!auditHtml) auditHtml = '<tr><td colspan="6" class="nt-vault-empty-cell">No audit events yet.</td></tr>';
        return '<div class="nt-vault-side">' +
            '<div class="nt-vault-side-head"><i class="fa-solid fa-clipboard-list"></i> <b>Vault audit trail</b><span>latest ' + ((d.audit || []).length) + '</span></div>' +
            '<div class="nt-vault-audit-wrap"><table class="nt-vault-audit"><thead><tr><th>Time</th><th>Action</th><th>Actor</th><th>Credential</th><th>Target</th><th>Detail</th></tr></thead><tbody>' + auditHtml + '</tbody></table></div>' +
            '</div>';
    }

    function renderHistoryMain(runs) {
        if (!runs.length) return '<div class="nt-vault-empty"><i class="fa-solid fa-clock-rotate-left"></i> No rotation attempts recorded yet.</div>';
        var rows = '';
        runs.forEach(function (r) {
            var msg = (r.detail && typeof r.detail === 'object') ? (r.detail.message || (r.detail.rotator ? ('rotator: ' + r.detail.rotator) : '')) : (r.detail || '');
            rows += '<tr>' +
                '<td class="nt-vault-audit-time" title="' + esc(fmtTime(r.startedAt)) + '">' + esc(fmtShort(r.startedAt)) + '</td>' +
                '<td>' + esc(r.secretName || r.secretId) + '</td>' +
                '<td><span class="nt-vault-badge">' + esc(triggerLabel(r.trigger)) + '</span></td>' +
                '<td><span class="nt-vault-action is-rot-' + esc(r.status) + '">' + esc(statusLabel(r.status)) + '</span></td>' +
                '<td>' + esc(r.actorName || r.actor || '—') + '</td>' +
                '<td>' + (r.durationMs != null ? esc((Math.round(r.durationMs / 100) / 10) + 's') : '—') + '</td>' +
                '<td class="nt-vault-audit-detail">' + esc(String(msg).substring(0, 220)) + '</td>' +
                '</tr>';
        });
        return '<div class="nt-vault-table-wrap"><div class="nt-vault-section-head"><b>Rotation history</b><span>latest ' + runs.length + ' attempts</span></div>' +
            '<table class="nt-vault-table"><thead><tr><th>Started</th><th>Credential</th><th>Trigger</th><th>Status</th><th>Actor</th><th>Duration</th><th>Detail</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    }

    function renderDiscoveryMain(d, disc) {
        var scan = disc.scan;
        var sum = disc.summary || {};
        var html = '<div class="nt-vault-discovery-head">' +
            '<div class="nt-vault-discovery-summary">' +
            (scan ? ('<span>Last scan <b>#' + scan.id + '</b> · ' + esc(fmtShort(scan.startedAt)) + ' · status <b>' + esc(scan.status) + '</b> · devices ' + scan.devicesOk + ' ok / ' + scan.devicesFailed + ' failed · findings ' + scan.findingsTotal + '</span>') : '<span>No discovery scan has run yet.</span>') +
            (disc.running ? ' <span class="nt-vault-notice"><i class="fa-solid fa-spinner fa-spin"></i> Scanning devices…</span>' : '') +
            '</div>' +
            '<div class="nt-vault-discovery-counts"><span><b>' + (sum.vaulted || 0) + '</b> vaulted</span><span class="is-warn"><b>' + (sum.unvaulted || 0) + '</b> unvaulted (' + (sum.unvaultedPrivileged || 0) + ' privileged)</span></div>' +
            '</div>';
        if (scan && scan.detail && Array.isArray(scan.detail.errors) && scan.detail.errors.length) {
            html += '<div class="nt-vault-scan-errors">' + scan.detail.errors.map(function (e) { return '<div><i class="fa-solid fa-triangle-exclamation"></i> ' + esc(e.node || '') + ': ' + esc(e.error || '') + '</div>'; }).join('') + '</div>';
        }
        if (!scan || !(disc.accounts || []).length) {
            if (disc.running) html += '<div class="nt-vault-empty"><i class="fa-solid fa-spinner fa-spin"></i> Discovery in progress…</div>';
            else html += '<div class="nt-vault-empty"><i class="fa-solid fa-magnifying-glass"></i> No findings' + (scan ? ' from this scan' : '') + '. Use <b>Run Discovery</b> to enumerate privileged local accounts, sudoers entries, SSH keys and service accounts — findings are reconciled against vault bindings.</div>';
            return html;
        }
        var rows = '';
        disc.accounts.forEach(function (a) {
            var vb = (a.vaultStatus === 'vaulted')
                ? '<span class="nt-vault-badge is-ok">vaulted' + (a.bindingKind ? (' · ' + esc(kindLabel(a.bindingKind))) : '') + '</span>'
                : '<span class="nt-vault-badge is-danger">unvaulted</span>';
            var action = '';
            if (a.vaultStatus !== 'vaulted') action = '<button type="button" class="nt-vault-btn" data-nt-vault="vault-account" data-id="' + a.id + '"><i class="fa-solid fa-plus"></i> Vault account</button>';
            rows += '<tr class="' + ((a.vaultStatus !== 'vaulted') ? 'is-unvaulted' : '') + '">' +
                '<td>' + esc(a.nodeName) + '</td>' +
                '<td><b>' + esc(a.account) + '</b>' + (a.enabled === false ? ' <span class="nt-vault-badge is-unbound">disabled</span>' : '') + '</td>' +
                '<td>' + esc(a.source) + '</td>' +
                '<td>' + esc(a.privilege) + '</td>' +
                '<td>' + vb + '</td>' +
                '<td class="nt-vault-audit-detail">' + esc(a.detail || '') + '</td>' +
                '<td>' + action + '</td></tr>';
        });
        html += '<div class="nt-vault-table-wrap"><div class="nt-vault-section-head"><b>Discovered privileged accounts</b><span>' + disc.accounts.length + ' findings</span></div>' +
            '<table class="nt-vault-table"><thead><tr><th>Device</th><th>Account</th><th>Source</th><th>Privilege</th><th>Vault</th><th>Detail</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';
        return html;
    }

    // ---- dialogs ----
    function grantCheckboxes(d, selected) {
        var have = {};
        (selected || []).forEach(function (g) { have[g.principal] = true; });
        var html = '';
        if ((d.groups || []).length) {
            html += '<div class="nt-vault-grant-col"><div class="nt-vault-grant-title">Access Groups</div>';
            d.groups.forEach(function (g) { html += '<label class="nt-vault-grant"><input type="checkbox" name="ntVaultGrant" value="' + esc(g.id) + '"' + (have[g.id] ? ' checked' : '') + '> <span>' + esc(g.name) + '</span></label>'; });
            html += '</div>';
        }
        if ((d.users || []).length) {
            html += '<div class="nt-vault-grant-col"><div class="nt-vault-grant-title">Users</div>';
            d.users.forEach(function (u) { html += '<label class="nt-vault-grant"><input type="checkbox" name="ntVaultGrant" value="' + esc(u.id) + '"' + (have[u.id] ? ' checked' : '') + '> <span>' + esc(u.name) + (u.admin ? ' <em>(admin)</em>' : '') + '</span></label>'; });
            html += '</div>';
        }
        if (!html) html = '<div class="nt-vault-grant-col">No users or groups available.</div>';
        return html;
    }

    function bindingSelect(d, kind, ref) {
        var sel = (kind && ref) ? (kind + '|' + ref) : '';
        var html = '<option value="">Not bound</option><optgroup label="Devices">';
        var nodes = d.nodes || [];
        nodes.forEach(function (n) {
            var host = n.host ? (' — ' + n.host) : '';
            [['node_rdp', 'RDP'], ['node_ssh', 'SSH'], ['node_root', 'Root (Linux provisioning)']].forEach(function (k) {
                var val = k[0] + '|' + n.id;
                html += '<option value="' + esc(val) + '"' + (val === sel ? ' selected' : '') + '>' + esc(k[1] + ' → ' + n.name + host) + '</option>';
            });
        });
        html += '</optgroup>';
        if ((d.apps || []).length) {
            html += '<optgroup label="Web Applications">';
            d.apps.forEach(function (a) {
                var val = 'webapp_basic|' + a.id;
                html += '<option value="' + esc(val) + '"' + (val === sel ? ' selected' : '') + '>' + esc('Web App → ' + a.name + ' (HTTP Basic)') + '</option>';
            });
            html += '</optgroup>';
        }
        return html;
    }

    function openEditor(secret, prefill) {
        if (typeof window.setModalContent !== 'function' || typeof window.showModal !== 'function') return;
        var d = state.data || { nodes: [], apps: [], users: [], groups: [] };
        var editing = secret != null;
        prefill = prefill || {};
        var binding = (editing && secret.bindings && secret.bindings.length) ? secret.bindings[0] : (prefill.binding || null);
        var ps = editing ? perSecret(d, secret.id) : null;
        var ovMax = (ps && ps.rule && ps.rule.override.maxAgeDays != null) ? ps.rule.override.maxAgeDays : '';
        var ovAfter = (ps && ps.rule && ps.rule.override.rotateAfterUse != null) ? (ps.rule.override.rotateAfterUse ? 'on' : 'off') : '';
        var html = '<div class="nt-vault-editor">';
        html += '<p class="nt-ssh-intro">' + (editing ? 'Update this credential. Leave the secret field blank to keep the current password or key.' : 'Store a new credential in the encrypted vault and optionally bind it to a device slot or a web application.') + '</p>';
        html += '<div class="nt-vault-editor-grid">' +
            '<label class="nt-ssh-field">Name<input id="ntVaultEditName" class="form-control" maxlength="128" autocomplete="off" value="' + esc(editing ? secret.name : (prefill.name || '')) + '"></label>' +
            '<label class="nt-ssh-field">Type<select id="ntVaultEditType" class="form-select"><option value="password"' + (!editing || secret.type !== 'ssh_key' ? ' selected' : '') + '>Password / Token</option><option value="ssh_key"' + (editing && secret.type === 'ssh_key' ? ' selected' : '') + '>SSH Private Key</option></select></label>' +
            '<label class="nt-ssh-field">Username<input id="ntVaultEditUser" class="form-control" maxlength="256" autocomplete="off" value="' + esc(editing ? secret.username : (prefill.username || '')) + '"></label>' +
            '<label class="nt-ssh-field">Domain (optional, RDP)<input id="ntVaultEditDomain" class="form-control" maxlength="128" autocomplete="off" value="' + esc(editing ? secret.domain : '') + '"></label>' +
            '</div>';
        html += '<div id="ntVaultPasswordRow"><label class="nt-ssh-field">Password<input id="ntVaultEditPassword" type="password" class="form-control" maxlength="1024" autocomplete="new-password" placeholder="' + (editing ? 'Leave blank to keep current password' : '') + '"></label></div>';
        html += '<div id="ntVaultKeyRow" style="display:none">' +
            '<label class="nt-ssh-field">Private key (PEM / OpenSSH)<textarea id="ntVaultEditKey" class="form-control" rows="5" autocomplete="off" spellcheck="false" placeholder="' + (editing ? 'Leave blank to keep current key' : '-----BEGIN OPENSSH PRIVATE KEY-----') + '"></textarea></label>' +
            '<label class="nt-ssh-field">Key passphrase (optional)<input id="ntVaultEditKeyPass" type="password" class="form-control" maxlength="1024" autocomplete="new-password" placeholder="' + (editing ? 'Leave blank to keep current passphrase' : '') + '"></label>' +
            '</div>';
        html += '<label class="nt-ssh-field">Bound target<select id="ntVaultEditBinding" class="form-select">' + bindingSelect(d, binding ? binding.kind : '', binding ? binding.ref : '') + '</select></label>';
        html += '<div class="nt-vault-editor-note">Binding attaches this credential to a device slot or web application so the server injects it automatically. Binding to a target replaces any existing credential on that slot.</div>';
        html += '<div class="nt-vault-editor-rule"><div class="nt-vault-editor-label">Rotation policy overrides</div><div class="nt-vault-editor-grid">' +
            '<label class="nt-ssh-field">Scheduled rotation (days)<input id="ntVaultEditMaxAge" type="number" min="0" max="3650" class="form-control" value="' + esc(ovMax) + '" placeholder="inherit (global)"></label>' +
            '<label class="nt-ssh-field">Rotate after session use<select id="ntVaultEditAfterUse" class="form-select"><option value=""' + (ovAfter === '' ? ' selected' : '') + '>Inherit global setting</option><option value="on"' + (ovAfter === 'on' ? ' selected' : '') + '>On</option><option value="off"' + (ovAfter === 'off' ? ' selected' : '') + '>Off</option></select></label>' +
            '</div><div class="nt-vault-editor-note">Leave blank to inherit the global policy. Scheduled days: 0 disables scheduled rotation for this credential; a number overrides the global interval.</div></div>';
        html += '<div class="nt-vault-editor-grants"><div class="nt-vault-editor-label">Use grants (optional)</div>' +
            '<div class="nt-vault-editor-note">No grants selected = any operator with access to the bound device/app may use it (they never see the password). Selecting users or groups restricts use to them (and full administrators).</div>' +
            '<div class="nt-vault-grant-grid">' + grantCheckboxes(d, editing ? secret.grants : []) + '</div></div>';
        html += '<div id="ntVaultEditStatus" class="nt-vault-editor-status"></div>';
        html += '</div>';

        window.setModalContent('xxAddAgent', editing ? 'Edit Credential' : 'Add Credential', html);
        var typeSel = document.getElementById('ntVaultEditType');
        function syncType() {
            var isKey = typeSel && (typeSel.value === 'ssh_key');
            var pr = document.getElementById('ntVaultPasswordRow'); if (pr) pr.style.display = isKey ? 'none' : '';
            var kr = document.getElementById('ntVaultKeyRow'); if (kr) kr.style.display = isKey ? '' : 'none';
        }
        if (typeSel) { typeSel.addEventListener('change', syncType); syncType(); }

        window.showModal('xxAddAgentModal', 'idx_dlgOkButton', function () {
            var statusEl = document.getElementById('ntVaultEditStatus');
            function fail(msg) { if (statusEl) { statusEl.textContent = msg; statusEl.className = 'nt-vault-editor-status is-error'; } return false; }
            var name = (document.getElementById('ntVaultEditName') || {}).value || '';
            var type = (typeSel || {}).value || 'password';
            var username = (document.getElementById('ntVaultEditUser') || {}).value || '';
            var domain = (document.getElementById('ntVaultEditDomain') || {}).value || '';
            var password = (document.getElementById('ntVaultEditPassword') || {}).value || '';
            var key = (document.getElementById('ntVaultEditKey') || {}).value || '';
            var keyPass = (document.getElementById('ntVaultEditKeyPass') || {}).value || '';
            var bindVal = (document.getElementById('ntVaultEditBinding') || {}).value || '';
            var maxAgeRaw = String((document.getElementById('ntVaultEditMaxAge') || {}).value || '').trim();
            var afterRaw = (document.getElementById('ntVaultEditAfterUse') || {}).value || '';
            if (name.trim() === '') return fail('Name is required.');
            if (!editing) {
                if (type === 'ssh_key') { if (key.trim() === '') return fail('Private key is required.'); }
                else if (password === '') return fail('Password is required.');
            }
            if ((maxAgeRaw !== '') && (isNaN(parseInt(maxAgeRaw, 10)) || parseInt(maxAgeRaw, 10) < 0 || parseInt(maxAgeRaw, 10) > 3650)) return fail('Rotation interval must be a number of days between 0 and 3650 (or blank to inherit).');
            var secretPayload = { name: name.trim(), type: type, username: username, domain: domain };
            if (type === 'ssh_key') {
                if (key.trim() !== '') secretPayload.privateKey = key;
                if (keyPass !== '') secretPayload.privateKeyPass = keyPass;
            } else if (password !== '') {
                secretPayload.password = password;
            }
            var bindingObj = null;
            if (bindVal !== '') {
                var parts = bindVal.split('|');
                if (parts.length === 2) bindingObj = { kind: parts[0], ref: parts[1] };
            }
            var rule = { maxAgeDays: (maxAgeRaw === '') ? null : parseInt(maxAgeRaw, 10), rotateAfterUse: (afterRaw === '') ? null : (afterRaw === 'on') };
            var grants = [];
            Array.prototype.forEach.call(document.querySelectorAll('input[name="ntVaultGrant"]:checked'), function (cb) { grants.push({ principal: cb.value, canReveal: false }); });
            if (statusEl) { statusEl.textContent = 'Saving...'; statusEl.className = 'nt-vault-editor-status'; }
            var payload = editing
                ? { action: 'update', id: secret.id, secret: secretPayload, binding: bindingObj, grants: grants, rule: rule }
                : { action: 'create', secret: secretPayload, binding: bindingObj, grants: grants, rule: rule };
            api('POST', payload, function (err) {
                if (err) { if (statusEl) { statusEl.textContent = 'Save failed: ' + err; statusEl.className = 'nt-vault-editor-status is-error'; } return; }
                closeAddModal();
                setNotice(editing ? 'Credential updated.' : 'Credential saved to the vault.', 'is-ok');
                load(true);
            });
            return false; // keep modal open until the save finishes
        });
    }

    function openPolicyDialog() {
        if (typeof window.setModalContent !== 'function' || typeof window.showModal !== 'function') return;
        var g = (rotationsData(state.data || {}).global) || { enabled: true, maxAgeDays: 90, rotateAfterUse: false, discoveryIntervalHours: 24 };
        var html = '<div class="nt-vault-editor"><p class="nt-ssh-intro">Global rotation and discovery policy for the NTCD Credential Vault. Per-credential overrides are set in the credential editor.</p>' +
            '<div class="nt-vault-editor-grid">' +
            '<label class="nt-ssh-field">Scheduled rotation (max age in days)<input id="ntVaultPolMaxAge" type="number" min="0" max="3650" class="form-control" value="' + esc(g.maxAgeDays) + '"></label>' +
            '<label class="nt-ssh-field">Scheduled discovery interval (hours, 0 = manual only)<input id="ntVaultPolDiscovery" type="number" min="0" max="720" class="form-control" value="' + esc(g.discoveryIntervalHours) + '"></label>' +
            '</div>' +
            '<label class="nt-vault-grant"><input type="checkbox" id="ntVaultPolEnabled"' + (g.enabled ? ' checked' : '') + '> <span><b>Scheduler enabled</b> (runs due rotations and scheduled discovery)</span></label>' +
            '<label class="nt-vault-grant"><input type="checkbox" id="ntVaultPolAfterUse"' + (g.rotateAfterUse ? ' checked' : '') + '> <span><b>Rotate after session use</b> (rotate the credential when the session using it ends)</span></label>' +
            '<div class="nt-vault-editor-note">Global max age 0 disables scheduled rotation for all credentials that do not override it. Manual-only credentials (web apps) are never auto-rotated; they show a manual reminder.</div>' +
            '<div id="ntVaultPolStatus" class="nt-vault-editor-status"></div></div>';
        window.setModalContent('xxAddAgent', 'Rotation & Discovery Policy', html);
        window.showModal('xxAddAgentModal', 'idx_dlgOkButton', function () {
            var statusEl = document.getElementById('ntVaultPolStatus');
            var maxAge = parseInt((document.getElementById('ntVaultPolMaxAge') || {}).value, 10);
            var discH = parseInt((document.getElementById('ntVaultPolDiscovery') || {}).value, 10);
            if (isNaN(maxAge) || maxAge < 0 || maxAge > 3650) { if (statusEl) { statusEl.textContent = 'Max age must be 0-3650 days.'; statusEl.className = 'nt-vault-editor-status is-error'; } return false; }
            if (isNaN(discH) || discH < 0 || discH > 720) { if (statusEl) { statusEl.textContent = 'Discovery interval must be 0-720 hours.'; statusEl.className = 'nt-vault-editor-status is-error'; } return false; }
            var rule = {
                enabled: !!(document.getElementById('ntVaultPolEnabled') || {}).checked,
                maxAgeDays: maxAge, rotateAfterUse: !!(document.getElementById('ntVaultPolAfterUse') || {}).checked,
                discoveryIntervalHours: discH
            };
            if (statusEl) { statusEl.textContent = 'Saving...'; statusEl.className = 'nt-vault-editor-status'; }
            api('POST', { action: 'set-global-rule', rule: rule }, function (err) {
                if (err) { if (statusEl) { statusEl.textContent = 'Save failed: ' + err; statusEl.className = 'nt-vault-editor-status is-error'; } return; }
                closeAddModal();
                setNotice('Rotation policy updated.', 'is-ok');
                load(true);
            });
            return false;
        });
    }

    function showReveal(secret) {
        if (typeof window.setModalContent !== 'function' || typeof window.showModal !== 'function') return;
        api('POST', { action: 'reveal', id: secret.id }, function (err, res) {
            if (err || !res || !res.secret) { window.alert('Reveal failed: ' + (err || 'unknown error')); return; }
            var s = res.secret;
            var html = '<p class="nt-ssh-intro">This reveal was recorded in the vault audit trail. Close this dialog when you are done.</p><div class="nt-vault-reveal-grid">';
            html += '<label class="nt-ssh-field">Credential<input class="form-control" readonly value="' + esc(s.name || '') + '"></label>';
            html += '<label class="nt-ssh-field">Username<input class="form-control" readonly value="' + esc(s.username || '') + '"></label>';
            if (s.domain) html += '<label class="nt-ssh-field">Domain<input class="form-control" readonly value="' + esc(s.domain) + '"></label>';
            if (s.password) html += '<label class="nt-ssh-field">Password<input id="ntVaultRevealSecret" class="form-control" readonly value="' + esc(s.password) + '"></label>';
            if (s.privateKey) html += '<label class="nt-ssh-field">Private key<textarea id="ntVaultRevealSecret" class="form-control" rows="6" readonly>' + esc(s.privateKey) + '</textarea></label>';
            if (s.privateKeyPass) html += '<label class="nt-ssh-field">Key passphrase<input class="form-control" readonly value="' + esc(s.privateKeyPass) + '"></label>';
            html += '</div><button type="button" class="btn btn-secondary btn-sm" id="ntVaultRevealCopy"><i class="fa-regular fa-copy me-1"></i>Copy secret</button>';
            window.setModalContent('xxAddAgent', esc('Reveal — ' + (s.name || '')), html);
            window.showModal('xxAddAgentModal', 'idx_dlgOkButton', null);
            var copyBtn = document.getElementById('ntVaultRevealCopy');
            if (copyBtn) {
                copyBtn.addEventListener('click', function () {
                    var el = document.getElementById('ntVaultRevealSecret'); if (!el) return;
                    try { el.select(); document.execCommand('copy'); } catch (e) { }
                    try { if (navigator.clipboard) navigator.clipboard.writeText(el.value); } catch (e) { }
                    copyBtn.textContent = 'Copied';
                });
            }
        });
    }

    function startDiscovery() {
        api('POST', { action: 'discovery-run' }, function (err, res) {
            if (err) { setNotice('Discovery failed to start: ' + err, 'is-error'); render(); return; }
            if (res.running && !res.started) { setNotice('Discovery is already running.', ''); }
            else setNotice('Account discovery started — scanning devices in the background…', '');
            state.tab = 'discovery';
            render();
            pollDiscovery();
        });
    }
    function pollDiscovery() {
        if (state.poll) { clearInterval(state.poll); state.poll = null; }
        state.poll = window.setInterval(function () {
            if (!state.open) { clearInterval(state.poll); state.poll = null; return; }
            api('GET', null, function (err, data) {
                if (err) return;
                state.data = data;
                var disc = rotationsData(data).discovery || {};
                if (!disc.running) {
                    clearInterval(state.poll); state.poll = null;
                    var s = (disc.scan || {});
                    setNotice('Discovery ' + (s.status || 'done') + ': ' + (s.devicesOk || 0) + ' device(s) ok, ' + (s.devicesFailed || 0) + ' failed, ' + (s.findingsTotal || 0) + ' finding(s).', 'is-ok');
                }
                render();
            });
        }, 2000);
    }

    function onPanelClick(event) {
        var el = event.target;
        while (el && el !== event.currentTarget) {
            if (el.getAttribute && el.getAttribute('data-nt-vault')) break;
            el = el.parentNode;
        }
        if (!el || el === event.currentTarget) return;
        var action = el.getAttribute('data-nt-vault');
        var id = el.getAttribute('data-id');
        if (action === 'refresh') { setNotice('', ''); load(true); return; }
        if (action === 'tab') { state.tab = el.getAttribute('data-tab') || 'credentials'; render(); return; }
        if (action === 'add') { openEditor(null); return; }
        if (action === 'policy') { openPolicyDialog(); return; }
        if (action === 'run-discovery') { startDiscovery(); return; }
        if (action === 'close') { hidePanel(true); return; }
        var d = state.data || { secrets: [] };
        if (action === 'vault-account') {
            var acct = null;
            var list = (rotationsData(d).discovery || {}).accounts || [];
            for (var ai = 0; ai < list.length; ai++) { if (String(list[ai].id) === String(id)) { acct = list[ai]; break; } }
            if (acct == null) return;
            var node = null;
            for (var ni = 0; ni < (d.nodes || []).length; ni++) { if (d.nodes[ni].id === acct.nodeId) { node = d.nodes[ni]; break; } }
            openEditor(null, {
                name: acct.nodeName + ' — ' + acct.account,
                username: acct.account,
                binding: { kind: acct.bindingKind || ((acct.os === 'windows') ? 'node_rdp' : 'node_ssh'), ref: acct.nodeId }
            });
            return;
        }
        var secret = null;
        for (var i = 0; i < (d.secrets || []).length; i++) { if (d.secrets[i].id === id) { secret = d.secrets[i]; break; } }
        if (action === 'rotate-now') {
            if (state.busy[id]) return;
            if (!window.confirm('Rotate "' + (secret ? secret.name : id) + '" now?\n\nThe new password is generated, set on the target, verified, then stored in the vault. If verification fails, the old password is restored.')) return;
            state.busy[id] = true;
            setNotice('Rotating ' + (secret ? secret.name : '') + '…', '');
            render();
            api('POST', { action: 'rotate', id: id }, function (err, res) {
                state.busy[id] = false;
                if (err) { setNotice('Rotation failed: ' + err, 'is-error'); load(true); return; }
                var r = (res && res.result) || {};
                var ok = (r.status === 'success');
                var icon = ok ? '✓' : '⚠';
                setNotice(icon + ' ' + (r.secretName || '') + ': ' + (r.status || 'unknown') + (r.message ? (' — ' + r.message) : ''), ok ? 'is-ok' : ((r.status === 'manual' || r.status === 'dry-run') ? '' : 'is-error'));
                load(true);
            });
            return;
        }
        if (action === 'mark-rotated') {
            if (!secret) return;
            if (!window.confirm('Confirm that you have manually updated the credential "' + secret.name + '" on the target system?')) return;
            api('POST', { action: 'mark-rotated', id: id }, function (err) {
                if (err) { setNotice('Mark rotated failed: ' + err, 'is-error'); render(); return; }
                setNotice('Marked "' + secret.name + '" as rotated.', 'is-ok');
                load(true);
            });
            return;
        }
        if (!secret) return;
        if (action === 'edit') { openEditor(secret); return; }
        if (action === 'reveal') {
            if (!window.confirm('Reveal the secret for "' + secret.name + '"? This is recorded in the vault audit trail.')) return;
            showReveal(secret);
            return;
        }
        if (action === 'delete') {
            if (!window.confirm('Delete the credential "' + secret.name + '" from the vault? Any bound device or web app will lose its stored credential.')) return;
            api('POST', { action: 'delete', id: secret.id }, function (err) {
                if (err) { window.alert('Delete failed: ' + err); return; }
                setNotice('Credential deleted.', 'is-ok');
                load(true);
            });
        }
    }

    function ensurePanel() {
        var panel = document.getElementById(PANEL_ID);
        if (!panel) {
            panel = document.createElement('section');
            panel.id = PANEL_ID;
            panel.style.display = 'none';
            panel.innerHTML =
                '<header class="nt-vault-head">' +
                    '<div class="nt-vault-head-text"><span class="nt-vault-eyebrow">PRIVILEGED ACCESS</span><h2>Credential Vault</h2>' +
                    '<p>Encrypted device and web-application credentials. Operators use them without seeing them; every use, reveal, rotation and change is audited.</p>' +
                    '<div id="ntVaultKeyInfo" class="nt-vault-keyinfo"></div></div>' +
                    '<div class="nt-vault-head-right">' +
                        '<div id="ntVaultStats" class="nt-vault-stats"></div>' +
                        '<div class="nt-vault-head-actions">' +
                            '<button type="button" class="nt-vault-btn" data-nt-vault="refresh"><i class="fa-solid fa-rotate"></i> Refresh</button>' +
                            '<button type="button" class="nt-vault-btn" data-nt-vault="policy"><i class="fa-solid fa-sliders"></i> Rotation Policy</button>' +
                            '<button type="button" class="nt-vault-btn" data-nt-vault="run-discovery"><i class="fa-solid fa-magnifying-glass"></i> Run Discovery</button>' +
                            '<button type="button" class="nt-vault-btn is-primary" data-nt-vault="add"><i class="fa-solid fa-plus"></i> Add Credential</button>' +
                            '<button type="button" class="nt-vault-btn nt-vault-close" data-nt-vault="close" title="Close">×</button>' +
                        '</div>' +
                    '</div>' +
                '</header>' +
                '<div id="ntVaultBody" class="nt-vault-body"></div>';
            panel.addEventListener('click', onPanelClick);
            document.body.appendChild(panel);
        }
        try { if (typeof window.ntShieldKeyboardEvents === 'function') window.ntShieldKeyboardEvents(panel); } catch (eShield) { }
        return panel;
    }

    function showPanel() {
        state.open = true;
        try { if (typeof window.ntAccessHidePanel === 'function') window.ntAccessHidePanel(false); } catch (e) { }
        var pol = document.getElementById('ntSessionPolicyPanel'); if (pol) pol.style.display = 'none';
        try { if (typeof window.ntHideLiveSessions === 'function') window.ntHideLiveSessions(); } catch (e) { }
        try { if (typeof window.ntSettingsHidePanel === 'function') window.ntSettingsHidePanel(false); } catch (e) { }
        var navs = ['LeftMenuMyDevices', 'LeftMenuMyAccount', 'LeftMenuMyEvents', 'LeftMenuMyFiles', 'LeftMenuMyUsers', 'LeftMenuMyServer', 'LeftMenuRecordedEvents', 'LeftMenuSessionPolicy', 'LeftMenuLiveSessions', 'LeftMenuAccess', 'LeftMenuSettings'];
        navs.forEach(function (id) { var n = document.getElementById(id); if (n) { n.classList.remove('nt-active', 'is-active', 'lbbuttonsel', 'lbbuttonsel2'); } });
        var nav = document.getElementById(NAV_ID);
        if (nav) { nav.classList.add('nt-active', 'is-active'); }
        var panel = ensurePanel();
        var rail = document.getElementById('page_leftbar');
        var left = 78;
        if (rail) { var rr = rail.getBoundingClientRect(); if (rr && (rr.width > 40)) left = Math.round(rr.right); }
        panel.style.left = left + 'px';
        panel.style.display = 'flex';
        load(false);
        var disc = rotationsData(state.data || {}).discovery;
        if (disc && disc.running) pollDiscovery();
    }

    function hidePanel(clearNav) {
        state.open = false;
        if (state.poll) { clearInterval(state.poll); state.poll = null; }
        var panel = document.getElementById(PANEL_ID);
        if (panel) panel.style.display = 'none';
        var nav = document.getElementById(NAV_ID);
        if (nav) nav.classList.remove('nt-active', 'is-active', 'lbbuttonsel', 'lbbuttonsel2');
        if (clearNav === true) {
            try { if (typeof window.ntClearActiveNav === 'function') window.ntClearActiveNav(); } catch (e) { }
            try { if (typeof window.ntSyncActiveNav === 'function') window.ntSyncActiveNav('LeftMenuMyDevices'); } catch (e) { }
        }
    }

    function hookGo() {
        if ((window.__ntVaultGoHooked === true) || (typeof window.go !== 'function')) return;
        window.__ntVaultGoHooked = true;
        var prev = window.go;
        window.go = function (panel, event) {
            try { hidePanel(false); } catch (e) { }
            return prev.apply(this, arguments);
        };
    }

    function bindCloseOn(id) {
        var el = document.getElementById(id);
        if (el && el.getAttribute('data-nt-vault-close-bound') !== '1') {
            el.setAttribute('data-nt-vault-close-bound', '1');
            el.addEventListener('click', function () { hidePanel(false); }, false);
        }
    }

    function install() {
        if (!document.body || document.body.classList.contains('login')) return;
        if (!isFullAdmin()) return;
        hookGo();
        var nav = document.getElementById(NAV_ID);
        if (!nav) {
            var ref = document.getElementById('LeftMenuLiveSessions') || document.getElementById('LeftMenuSessionPolicy') || document.getElementById('LeftMenuRecordedEvents');
            if (!ref || !ref.parentNode) return;
            nav = document.createElement('a');
            nav.id = NAV_ID;
            nav.className = 'nav-link text-center text-white';
            nav.href = '#';
            nav.title = 'Credential Vault';
            nav.setAttribute('aria-label', 'Credential Vault');
            nav.innerHTML = '<i class="fa-solid fa-key me-2"></i>';
            ref.parentNode.insertBefore(nav, ref.nextSibling);
        }
        if (nav.getAttribute('data-nt-vault-bound') !== '1') {
            nav.setAttribute('data-nt-vault-bound', '1');
            nav.addEventListener('click', function (event) { event.preventDefault(); showPanel(); });
            nav.addEventListener('keydown', function (event) { if ((event.key === 'Enter') || (event.key === ' ')) { event.preventDefault(); showPanel(); } });
        }
        ['LeftMenuMyDevices', 'LeftMenuMyAccount', 'LeftMenuMyEvents', 'LeftMenuMyFiles', 'LeftMenuMyUsers', 'LeftMenuMyServer', 'LeftMenuRecordedEvents', 'LeftMenuSessionPolicy', 'LeftMenuLiveSessions', 'LeftMenuAccess', 'LeftMenuSettings'].forEach(bindCloseOn);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
    else install();
    window.setInterval(install, 1000);
}());

/* ============================================================
   NTCD Phase 3: Just-in-Time Access UI.
   - connect gate used by connectToNode / openWebApp (window.ntAccessGate)
   - request / break-glass modal
   - Access side panel (nav LeftMenuAccess): My Access, Approvals,
     Active Grants, Break-glass Reviews, Policies.
   ============================================================ */
(function () {
    'use strict';
    var PANEL_ID = 'ntAccessPanel';
    var NAV_ID = 'LeftMenuAccess';
    var state = { open: false, data: null, error: '', tab: 'mine', notice: '', noticeType: '', loading: false, pending: false, poll: null, busy: {} };

    function isFullAdmin() {
        return (window.userinfo != null) && (window.userinfo.siteadmin != null) && (Number(window.userinfo.siteadmin) === 0xFFFFFFFF);
    }
    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function apiUrl() { return (window.domainurl || '/') + 'ntaccess.ashx'; }
    function fmtTime(ms) { if (!ms) return '—'; try { return new Date(Number(ms)).toLocaleString(); } catch (e) { return String(ms); } }
    function fmtShort(ms) { if (!ms) return '—'; try { var d = new Date(Number(ms)); return d.toLocaleDateString() + ' ' + d.toLocaleTimeString(); } catch (e) { return String(ms); } }
    function ageLabel(ms) {
        if (!ms) return 'never';
        var s = Math.max(0, Math.floor((Date.now() - Number(ms)) / 1000));
        if (s < 60) return 'just now';
        var m = Math.floor(s / 60); if (m < 60) return m + 'm ago';
        var h = Math.floor(m / 60); if (h < 24) return h + 'h ago';
        return Math.floor(h / 24) + 'd ago';
    }
    function leftLabel(ms) {
        var left = Number(ms) - Date.now();
        if (left <= 0) return 'expired';
        var m = Math.floor(left / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
        if (d > 0) return d + 'd ' + (h % 24) + 'h';
        if (h > 0) return h + 'h ' + (m % 60) + 'm';
        return Math.max(1, m) + 'm';
    }
    function durLabel(min) {
        min = Number(min) || 0;
        if (min < 60) return min + 'm';
        if (min % 1440 === 0) return (min / 1440) + 'd';
        if (min % 60 === 0) return (min / 60) + 'h';
        return Math.floor(min / 60) + 'h ' + (min % 60) + 'm';
    }
    function kindLabel(k) { return (k === 'webapp') ? 'Web App' : 'Device'; }
    function grantTypeLabel(t) { return ({ 'approval': 'Approved', 'break-glass': 'Break-glass', 'auto': 'Auto-approved' })[t] || t || 'Grant'; }
    function reqStatusLabel(s) { return ({ pending: 'Pending', approved: 'Approved', denied: 'Denied', cancelled: 'Cancelled', expired: 'Expired', revoked: 'Revoked' })[s] || s || '—'; }
    function setNotice(text, type) { state.notice = text || ''; state.noticeType = type || ''; }
    function closeAddModal() {
        try {
            var el = document.getElementById('xxAddAgentModal');
            if (window.bootstrap && window.bootstrap.Modal && el) { var m = window.bootstrap.Modal.getInstance(el); if (m) m.hide(); }
        } catch (e) { }
    }
    function api(method, query, body, cb) {
        var xhr = new XMLHttpRequest();
        xhr.open(method, apiUrl() + (query || ''), true);
        xhr.timeout = 60000;
        if (body) xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.onload = function () {
            var obj = null; try { obj = JSON.parse(xhr.responseText); } catch (e) { obj = null; }
            if ((xhr.status >= 200) && (xhr.status < 300) && obj) cb(null, obj);
            else cb((obj && obj.error) || ('Request failed (' + xhr.status + ')'));
        };
        xhr.onerror = function () { cb('Server unreachable'); };
        xhr.ontimeout = function () { cb('Request timed out'); };
        xhr.send(body ? JSON.stringify(body) : null);
    }
    function load(silent) {
        if (state.pending) return;
        state.pending = true;
        if (!silent) { state.loading = true; render(); }
        api('GET', '', null, function (err, data) {
            state.pending = false; state.loading = false;
            if (err) state.error = err; else { state.error = ''; state.data = data; }
            render();
        });
    }
    function reloadSoon() { setNotice('', ''); load(true); }

    // =====================================================================
    // Connect gate: called from connectToNode / openWebApp before connecting
    // =====================================================================
    function checkAccess(kind, ref, callback) {
        api('GET', '?check=1&kind=' + encodeURIComponent(kind) + '&ref=' + encodeURIComponent(ref), null, callback);
    }
    function gateConnect(kind, ref, name, onAllowed, onChecked) {
        checkAccess(kind, ref, function (err, res) {
            if (typeof onChecked === 'function') onChecked();
            if (err || !res) { window.alert('Access check failed: ' + (err || 'unknown error')); return; }
            if (res.allowed === true) { onAllowed(); return; }
            if (!res.gated) { window.alert(res.message || 'You do not have access to this target.'); return; }
            openRequestModal(res, onAllowed);
        });
    }

    function policySummary(p) {
        if (!p) return '';
        var parts = ['Approval: ' + (p.approvalMode === 'dual' ? 'two administrators' : 'one administrator')];
        parts.push('Max ' + durLabel(p.maxDurationMinutes));
        if (p.autoApprove) parts.push('Auto-approve ≤ ' + durLabel(p.autoApproveMaxMinutes));
        if (p.breakGlass) parts.push('Break-glass: admins');
        return parts.join(' · ');
    }

    function openRequestModal(res, onAllowed) {
        if (typeof window.setModalContent !== 'function' || typeof window.showModal !== 'function') return;
        var t = res.target || {}, p = res.policy || {};
        var html = '<div class="nt-access-editor">';
        html += '<div class="nt-access-target"><span class="nt-access-badge">' + esc(kindLabel(t.kind)) + '</span> <b>' + esc(t.name || t.ref) + '</b></div>';
        if (res.pending) {
            var pe = res.pending;
            html += '<p class="nt-ssh-intro">Your access request <b>#' + esc(pe.id) + '</b> is <b>pending approval</b> (submitted ' + esc(ageLabel(pe.createdAt)) + ', duration ' + esc(durLabel(pe.durationMinutes)) + ').</p>';
            if (pe.reason) html += '<div class="nt-access-reason">Reason: ' + esc(pe.reason) + '</div>';
            html += '<div class="nt-access-note">An NTCD administrator must approve this request. You cannot approve your own request. Once approved, click Connect again (or the connection will proceed automatically after an auto-approval).</div>';
            html += '<button type="button" class="nt-vault-btn is-danger" id="ntAccCancelPending" data-req-id="' + esc(pe.id) + '"><i class="fa-solid fa-ban"></i> Cancel request #' + esc(pe.id) + '</button>';
            html += '<div id="ntAccReqStatus" class="nt-vault-editor-status" role="status" aria-live="polite"></div></div>';
            window.setModalContent('xxAddAgent', esc('Access required — ' + (t.name || '')), html);
            window.showModal('xxAddAgentModal', 'idx_dlgOkButton', null);
            var cb = document.getElementById('ntAccCancelPending');
            if (cb) cb.addEventListener('click', function () {
                var st = document.getElementById('ntAccReqStatus'); if (st) { st.textContent = 'Cancelling...'; }
                api('POST', '', { action: 'cancel', id: pe.id }, function (e2) {
                    if (e2) { if (st) { st.textContent = e2; st.className = 'nt-vault-editor-status is-error'; } return; }
                    closeAddModal(); setNotice('Access request #' + pe.id + ' cancelled.', 'is-ok'); load(true);
                });
            });
            return;
        }
        html += '<p class="nt-ssh-intro">This target requires an approved, time-bound access grant. Requests are reviewed by NTCD administrators.</p>';
        html += '<div class="nt-access-note">' + esc(policySummary(p)) + '</div>';
        html += '<div class="nt-access-form-grid">';
        html += '<label class="nt-ssh-field">Duration<select id="ntAccReqDuration" class="form-select">';
        (p.durations || [15, 60, 240, 480, 1440]).forEach(function (m) { html += '<option value="' + m + '">' + esc(durLabel(m)) + '</option>'; });
        html += '</select></label>';
        html += '<label class="nt-ssh-field">Ticket Reference' + (p.ticketRequired ? ' (Required)' : ' (Optional)') + '<input id="ntAccReqTicket" class="form-control" maxlength="128" autocomplete="off"' + (p.ticketRequired ? ' aria-required="true"' : '') + '></label>';
        html += '</div>';
        html += '<label class="nt-ssh-field">Reason (Required)<textarea id="ntAccReqReason" class="form-control" aria-required="true" rows="3" maxlength="500" placeholder="Why do you need access?"></textarea></label>';
        html += '<div id="ntAccReqStatus" class="nt-vault-editor-status" role="status" aria-live="polite"></div>';
        if (isFullAdmin() && p.breakGlass) {
            html += '<div class="nt-access-breakglass"><div class="nt-access-breakglass-title"><i class="fa-solid fa-triangle-exclamation"></i> Emergency break-glass (administrators only)</div>' +
                '<div class="nt-access-note">Bypass the approval wait for an emergency. Break-glass access is logged, time-limited (30 min) and requires a post-hoc review by another administrator.</div>' +
                '<button type="button" class="nt-vault-btn is-danger" id="ntAccBreakGlass"><i class="fa-solid fa-bolt"></i> Break-glass access</button></div>';
        }
        html += '</div>';
        window.setModalContent('xxAddAgent', esc('Request Access — ' + (t.name || '')), html);
        window.showModal('xxAddAgentModal', 'idx_dlgOkButton', function () {
            var statusEl = document.getElementById('ntAccReqStatus');
            function fail(msg) { if (statusEl) { statusEl.textContent = msg; statusEl.className = 'nt-vault-editor-status is-error'; } return false; }
            var dur = parseInt((document.getElementById('ntAccReqDuration') || {}).value, 10);
            var reason = String((document.getElementById('ntAccReqReason') || {}).value || '').trim();
            var ticket = String((document.getElementById('ntAccReqTicket') || {}).value || '').trim();
            if (isNaN(dur) || dur <= 0) return fail('Choose a duration.');
            if (reason === '') return fail('A reason is required.');
            if (p.ticketRequired && ticket === '') return fail('A ticket reference is required.');
            if (statusEl) { statusEl.textContent = 'Submitting...'; statusEl.className = 'nt-vault-editor-status'; }
            api('POST', '', { action: 'request', targetKind: t.kind, targetRef: t.ref, durationMinutes: dur, reason: reason, ticket: ticket }, function (err, out) {
                if (err) { fail('Request failed: ' + err); return; }
                closeAddModal();
                if (out && out.autoApproved && out.grant) {
                    setNotice('Access auto-approved until ' + fmtShort(out.grant.expiresAt) + '.', 'is-ok');
                    if (typeof onAllowed === 'function') onAllowed();
                } else {
                    var rid = (out && out.request) ? out.request.id : '?';
                    setNotice('Access request #' + rid + ' submitted — awaiting administrator approval.', '');
                    window.alert('Access request #' + rid + ' submitted.\n\nAn NTCD administrator must approve it. Once approved, click Connect again.');
                }
                load(true);
            });
            return false;
        });
        var bgBtn = document.getElementById('ntAccBreakGlass');
        if (bgBtn) bgBtn.addEventListener('click', function () {
            var statusEl = document.getElementById('ntAccReqStatus');
            var reason = String((document.getElementById('ntAccReqReason') || {}).value || '').trim();
            if (reason.length < 5) { if (statusEl) { statusEl.textContent = 'Enter an emergency reason (at least 5 characters) before using break-glass.'; statusEl.className = 'nt-vault-editor-status is-error'; } return; }
            if (!window.confirm('Use emergency break-glass access on "' + (t.name || '') + '"?\n\nThis grants immediate 30-minute access, is recorded in the audit trail, and requires post-hoc review by another administrator.')) return;
            if (statusEl) { statusEl.textContent = 'Creating break-glass grant...'; statusEl.className = 'nt-vault-editor-status'; }
            api('POST', '', { action: 'break-glass', targetKind: t.kind, targetRef: t.ref, durationMinutes: 30, reason: reason }, function (err, out) {
                if (err) { if (statusEl) { statusEl.textContent = 'Break-glass failed: ' + err; statusEl.className = 'nt-vault-editor-status is-error'; } return; }
                closeAddModal();
                setNotice('Break-glass grant #' + (out.grant ? out.grant.id : '?') + ' active until ' + fmtShort(out.grant && out.grant.expiresAt) + '.', 'is-warn');
                if (typeof onAllowed === 'function') onAllowed();
                load(true);
            });
        });
    }
    window.ntAccessGate = { gateConnect: gateConnect, checkAccess: checkAccess };

    // =====================================================================
    // Rendering
    // =====================================================================
    function tabBtn(id, label, badge) {
        return '<button type="button" class="nt-vault-tab' + (state.tab === id ? ' is-active' : '') + '" data-nt-access="tab" data-tab="' + id + '">' + label +
            (badge ? (' <span class="nt-vault-tab-badge">' + badge + '</span>') : '') + '</button>';
    }
    function rowStatusBadge(s) {
        var cls = 'is-unbound';
        if (s === 'pending') cls = 'is-warn';
        else if (s === 'approved') cls = 'is-ok';
        else if (s === 'denied' || s === 'revoked' || s === 'expired') cls = 'is-danger';
        return '<span class="nt-vault-badge ' + cls + '">' + esc(reqStatusLabel(s)) + '</span>';
    }
    function render() {
        var panel = document.getElementById(PANEL_ID);
        if (!panel) return;
        var body = document.getElementById('ntAccBody');
        if (!body) return;
        if (state.error) { body.innerHTML = '<div class="nt-vault-empty nt-vault-error"><i class="fa-solid fa-triangle-exclamation"></i> ' + esc(state.error) + '</div>'; return; }
        if (!state.data) { body.innerHTML = '<div class="nt-vault-empty"><i class="fa-solid fa-spinner fa-spin"></i> Loading access control...</div>'; return; }
        var d = state.data, admin = d.me && d.me.isAdmin;
        if (!admin && state.tab !== 'mine') state.tab = 'mine';
        var pendingCount = (d.pending || []).length, activeGrants = (d.grants || []).filter(function (g) { return g.active; }).length;
        var unreviewed = (d.reviews || []).length;
        var myActive = (d.myGrants || []).filter(function (g) { return g.active; }).length;

        var statsEl = document.getElementById('ntAccStats');
        if (statsEl) {
            statsEl.innerHTML = '<span><b>' + myActive + '</b> my active grants</span>' +
                (admin ? ('<span><b>' + pendingCount + '</b> pending approvals</span><span><b>' + activeGrants + '</b> active grants</span><span><b>' + unreviewed + '</b> break-glass to review</span>') : '');
        }
        var policyCount = 0;
        if (d.policies) {
            if (d.policies.global && d.policies.global.enabled) policyCount++;
            policyCount += (d.policies.rows || []).filter(function (p) { return p.enabled; }).length;
        }
        var tabs = tabBtn('mine', 'My Access', myActive);
        if (admin) {
            tabs += tabBtn('approvals', 'Approvals', pendingCount) + tabBtn('grants', 'Active Grants', activeGrants) + tabBtn('reviews', 'Break-glass Reviews', unreviewed) + tabBtn('policies', 'JIT Policies', policyCount);
        }
        var html = '<div class="nt-vault-tabs">' + tabs + (state.notice ? ('<span class="nt-vault-notice ' + esc(state.noticeType) + '">' + esc(state.notice) + '</span>') : '') + '</div>';
        if (state.tab === 'mine') html += renderMine(d);
        else if (state.tab === 'approvals') html += renderApprovals(d);
        else if (state.tab === 'grants') html += renderGrants(d);
        else if (state.tab === 'reviews') html += renderReviews(d);
        else if (state.tab === 'policies') html += renderPolicies(d);
        body.innerHTML = html;
    }

    function renderMine(d) {
        var grants = (d.myGrants || []);
        var reqs = (d.myRequests || []);
        var gHtml = '';
        if (!grants.length) gHtml = '<tr><td colspan="6" class="nt-vault-empty-cell">No access grants yet. When a device or web application requires approval, click Connect and submit a request.</td></tr>';
        grants.slice(0, 50).forEach(function (g) {
            var active = g.active === true;
            gHtml += '<tr>' +
                '<td><span class="nt-vault-badge">' + esc(kindLabel(g.targetKind)) + '</span> ' + esc(g.targetName || g.targetRef) + '</td>' +
                '<td>' + esc(grantTypeLabel(g.grantType)) + '</td>' +
                '<td>' + (active ? ('<span class="nt-vault-badge is-ok">' + esc(leftLabel(g.expiresAt)) + ' left</span>') : '<span class="nt-vault-badge is-unbound">ended</span>') + '</td>' +
                '<td title="' + esc(fmtTime(g.expiresAt)) + '">' + esc(fmtShort(g.expiresAt)) + '</td>' +
                '<td>' + esc(g.grantedByName || g.grantedBy || '—') + '</td>' +
                '<td class="nt-vault-audit-detail">' + esc(g.reason || '') + '</td></tr>';
        });
        var rHtml = '';
        if (!reqs.length) rHtml = '<tr><td colspan="6" class="nt-vault-empty-cell">No access requests yet.</td></tr>';
        reqs.slice(0, 50).forEach(function (r) {
            var canCancel = (r.status === 'pending');
            rHtml += '<tr>' +
                '<td>#' + esc(r.id) + '</td>' +
                '<td><span class="nt-vault-badge">' + esc(kindLabel(r.targetKind)) + '</span> ' + esc(r.targetName || r.targetRef) + '</td>' +
                '<td>' + esc(durLabel(r.durationMinutes)) + '</td>' +
                '<td>' + rowStatusBadge(r.status) + '</td>' +
                '<td title="' + esc(fmtTime(r.createdAt)) + '">' + esc(ageLabel(r.createdAt)) + '</td>' +
                '<td class="nt-vault-audit-detail">' + esc(r.reason || '') + ((r.decisionComment) ? (' — ' + esc(r.decisionComment)) : '') +
                (canCancel ? (' <button type="button" class="nt-vault-btn is-danger" data-nt-access="cancel-req" data-id="' + esc(r.id) + '">Cancel</button>') : '') + '</td></tr>';
        });
        return '<div class="nt-vault-table-wrap nt-access-block"><div class="nt-vault-section-head"><b>My access grants</b><span>' + grants.filter(function (g) { return g.active; }).length + ' active</span></div>' +
            '<table class="nt-vault-table"><thead><tr><th>Target</th><th>Granted by</th><th>Status</th><th>Expires</th><th>Approver</th><th>Reason</th></tr></thead><tbody>' + gHtml + '</tbody></table></div>' +
            '<div class="nt-vault-table-wrap nt-access-block"><div class="nt-vault-section-head"><b>My requests</b><span>' + reqs.length + ' total</span></div>' +
            '<table class="nt-vault-table"><thead><tr><th>#</th><th>Target</th><th>Duration</th><th>Status</th><th>When</th><th>Reason / decision</th></tr></thead><tbody>' + rHtml + '</tbody></table></div>';
    }

    function needsMore(approvals, mode) {
        var n = (approvals || []).length, need = (mode === 'dual') ? 2 : 1;
        return n < need;
    }
    function renderApprovals(d) {
        var list = d.pending || [];
        var me = (d.me || {}).id;
        var rows = '';
        if (!list.length) rows = '<tr><td colspan="7" class="nt-vault-empty-cell">No pending access requests.</td></tr>';
        list.forEach(function (r) {
            var mine = (r.userId === me);
            var already = (r.approvals || []).some(function (a) { return a.actor === me; });
            var need = (r.approvalMode === 'dual') ? 2 : 1;
            var actions;
            if (mine) actions = '<span class="nt-access-hint">own request — another admin must decide</span>';
            else if (already && needsMore(r.approvals, r.approvalMode)) actions = '<span class="nt-access-hint">approved by you — awaiting another admin</span>';
            else actions = '<button type="button" class="nt-vault-btn is-primary" data-nt-access="approve" data-id="' + esc(r.id) + '"><i class="fa-solid fa-check"></i> Approve</button> <button type="button" class="nt-vault-btn is-danger" data-nt-access="deny" data-id="' + esc(r.id) + '"><i class="fa-solid fa-xmark"></i> Deny</button>';
            rows += '<tr>' +
                '<td>#' + esc(r.id) + '</td>' +
                '<td><b>' + esc(r.userName || r.userId) + '</b></td>' +
                '<td><span class="nt-vault-badge">' + esc(kindLabel(r.targetKind)) + '</span> ' + esc(r.targetName || r.targetRef) + '</td>' +
                '<td>' + esc(durLabel(r.durationMinutes)) + '</td>' +
                '<td>' + esc(ageLabel(r.createdAt)) + '</td>' +
                '<td class="nt-vault-audit-detail">' + esc(r.reason || '') + (r.ticket ? (' · <b>' + esc(r.ticket) + '</b>') : '') + '</td>' +
                '<td><span class="nt-vault-badge' + (r.approvalMode === 'dual' ? ' is-manual' : ' is-bind') + '">' + (r.approvals || []).length + '/' + need + ' · ' + esc(r.approvalMode) + '</span><div class="nt-access-actions">' + actions + '</div></td></tr>';
        });
        return '<div class="nt-vault-table-wrap"><div class="nt-vault-section-head"><b>Pending access requests</b><span>' + list.length + ' pending · approvers: NTCD administrators (requester cannot self-approve)</span></div>' +
            '<table class="nt-vault-table"><thead><tr><th>#</th><th>Requester</th><th>Target</th><th>Duration</th><th>Submitted</th><th>Reason / ticket</th><th>Approvals</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    }

    function renderGrants(d) {
        var list = d.grants || [];
        var rows = '';
        if (!list.length) rows = '<tr><td colspan="7" class="nt-vault-empty-cell">No grants recorded yet.</td></tr>';
        list.forEach(function (g) {
            var active = g.active === true;
            var why = '';
            if (!active) { why = g.revokedAt ? ('Ended ' + ageLabel(g.revokedAt) + (g.revokedBy ? (' by ' + g.revokedBy) : '')) : 'Ended'; }
            rows += '<tr>' +
                '<td>#' + esc(g.id) + '</td>' +
                '<td><b>' + esc(g.userName || g.userId) + '</b></td>' +
                '<td><span class="nt-vault-badge">' + esc(kindLabel(g.targetKind)) + '</span> ' + esc(g.targetName || g.targetRef) + '</td>' +
                '<td><span class="nt-vault-badge ' + (g.grantType === 'break-glass' ? 'is-danger' : (g.grantType === 'auto' ? 'is-manual' : 'is-ok')) + '">' + esc(grantTypeLabel(g.grantType)) + '</span></td>' +
                '<td>' + (active ? ('<span class="nt-vault-badge is-ok">' + esc(leftLabel(g.expiresAt)) + ' left</span>') : '<span class="nt-vault-badge is-unbound">inactive</span>') + '<div class="nt-access-hint">' + esc(why) + '</div></td>' +
                '<td class="nt-vault-audit-detail">' + esc(g.reason || '') + ' <span class="nt-access-hint">by ' + esc(g.grantedByName || g.grantedBy || '—') + '</span></td>' +
                '<td>' + (active ? ('<button type="button" class="nt-vault-btn is-danger" data-nt-access="revoke" data-id="' + esc(g.id) + '"><i class="fa-solid fa-ban"></i> Revoke</button>') : '') + '</td></tr>';
        });
        return '<div class="nt-vault-table-wrap"><div class="nt-vault-section-head"><b>Access grants</b><span>' + list.filter(function (g) { return g.active; }).length + ' active · ' + list.length + ' recent</span></div>' +
            '<table class="nt-vault-table"><thead><tr><th>#</th><th>User</th><th>Target</th><th>Type</th><th>Expiry</th><th>Reason</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    }

    function renderReviews(d) {
        var list = d.reviews || [];
        var me = (d.me || {}).id, adminCount = Number(d.adminCount) || 0;
        var rows = '';
        if (!list.length) rows = '<tr><td colspan="7" class="nt-vault-empty-cell">No break-glass grants awaiting review.</td></tr>';
        list.forEach(function (g) {
            var selfRestricted = (g.userId === me) && (adminCount > 1);
            var actions = selfRestricted ? '<span class="nt-access-hint">used by you — another admin must review</span>' : ('<button type="button" class="nt-vault-btn is-primary" data-nt-access="review" data-id="' + esc(g.id) + '"><i class="fa-solid fa-clipboard-check"></i> Review</button>');
            var overdue = (g.reviewDueAt != null) && (Date.now() > g.reviewDueAt);
            rows += '<tr>' +
                '<td>#' + esc(g.id) + '</td>' +
                '<td><b>' + esc(g.userName || g.userId) + '</b></td>' +
                '<td><span class="nt-vault-badge">' + esc(kindLabel(g.targetKind)) + '</span> ' + esc(g.targetName || g.targetRef) + '</td>' +
                '<td>' + esc(durLabel(Math.round((g.expiresAt - g.createdAt) / 60000))) + ' at ' + esc(fmtShort(g.createdAt)) + '</td>' +
                '<td class="nt-vault-audit-detail">' + esc(g.reason || '') + '</td>' +
                '<td>' + (g.reviewDueAt ? ('<span class="nt-vault-badge ' + (overdue ? 'is-danger' : 'is-warn') + '">' + (overdue ? 'overdue ' : 'due in ') + esc(leftLabel(g.reviewDueAt)) + '</span>') : '—') + '</td>' +
                '<td>' + actions + '</td></tr>';
        });
        return '<div class="nt-vault-table-wrap"><div class="nt-vault-section-head"><b>Break-glass post-hoc reviews</b><span>' + list.length + ' awaiting review</span></div>' +
            '<table class="nt-vault-table"><thead><tr><th>#</th><th>Admin</th><th>Target</th><th>Access</th><th>Emergency reason</th><th>Review due</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    }

    function defaultPolicyObj() {
        return { enabled: false, approvalMode: 'single', maxDurationMinutes: 1440, durations: [15, 60, 240, 480, 1440], autoApprove: false, autoApproveMaxMinutes: 60, breakGlass: true, reviewHours: 24, ticketRequired: false };
    }
    function renderPolicies(d) {
        var pol = d.policies || {};
        var rows = (pol.rows || []);
        var dir = d.directory || { groups: [], nodes: [], apps: [] };
        var gName = {}, nName = {}, aName = {};
        (dir.groups || []).forEach(function (g) { gName[g.id] = g.name; });
        (dir.nodes || []).forEach(function (n) { nName[n.id] = n.name; });
        (dir.apps || []).forEach(function (a) { aName[a.id] = a.name; });
        function rowFor(scope, ref) {
            for (var i = 0; i < rows.length; i++) if (rows[i].scope === scope && rows[i].ref === ref) return rows[i];
            return null;
        }
        function policyCells(p) {
            if (!p) return '<span class="nt-vault-badge is-unbound">not configured</span><span class="nt-access-hint"> off (current behaviour: access via Access Group only)</span>';
            if (!p.enabled) return '<span class="nt-vault-badge is-unbound">disabled</span><span class="nt-access-hint"> access via Access Group only</span>';
            return '<span class="nt-vault-badge is-ok">JIT enabled</span> <span class="nt-vault-badge">' + (p.approvalMode === 'dual' ? '2 approvers' : '1 approver') + '</span>' +
                '<div class="nt-access-hint">max ' + esc(durLabel(p.maxDurationMinutes)) + ' · options ' + esc((p.durations || []).map(durLabel).join(', ')) + (p.autoApprove ? (' · auto ≤ ' + esc(durLabel(p.autoApproveMaxMinutes))) : '') + (p.breakGlass ? (' · break-glass (' + esc(String(p.reviewHours)) + 'h review)') : ' · break-glass off') + '</div>';
        }
        var html = '<div class="nt-vault-table-wrap nt-access-block"><div class="nt-vault-section-head"><b>Global default policy</b><span>applies only when no group/device/app policy gates a target</span></div>' +
            '<table class="nt-vault-table"><thead><tr><th>Scope</th><th>Policy</th><th></th></tr></thead><tbody><tr><td><b>Global</b></td><td>' + policyCells(pol.global) + '</td><td><button type="button" class="nt-vault-btn" data-nt-access="edit-policy" data-scope="global" data-ref="">Edit</button>' +
            (pol.global ? ' <button type="button" class="nt-vault-btn is-danger" data-nt-access="delete-policy" data-scope="global" data-ref="" data-name="Global">Remove</button>' : '') +
            '</td></tr></tbody></table></div>';
        html += '<div class="nt-vault-table-wrap nt-access-block"><div class="nt-vault-section-head"><b>Access Group policies</b><span>' + (dir.groups || []).length + ' groups · opt-in per group</span><button type="button" class="nt-vault-btn" data-nt-access="add-override"><i class="fa-solid fa-plus"></i> Add device / web app override</button></div>' +
            '<table class="nt-vault-table"><thead><tr><th>Access Group</th><th>Policy</th><th></th></tr></thead><tbody>';
        (dir.groups || []).forEach(function (g) {
            var p = rowFor('group', g.id);
            html += '<tr><td><b>' + esc(g.name) + '</b></td><td>' + policyCells(p && p.enabled ? p : (p || null)) + (p && !p.enabled ? ' <span class="nt-access-hint">(explicitly disabled)</span>' : '') + '</td><td><button type="button" class="nt-vault-btn" data-nt-access="edit-policy" data-scope="group" data-ref="' + esc(g.id) + '">' + (p ? 'Edit' : 'Enable JIT…') + '</button>' +
                (p ? ' <button type="button" class="nt-vault-btn is-danger" data-nt-access="delete-policy" data-scope="group" data-ref="' + esc(g.id) + '" data-name="' + esc(g.name) + '">Remove</button>' : '') +
                '</td></tr>';
        });
        html += '</tbody></table></div>';
        var overrides = rows.filter(function (r) { return (r.scope === 'device') || (r.scope === 'webapp'); });
        if (overrides.length) {
            html += '<div class="nt-vault-table-wrap nt-access-block"><div class="nt-vault-section-head"><b>Device / web app overrides</b><span>override group policy for one target</span></div>' +
                '<table class="nt-vault-table"><thead><tr><th>Target</th><th>Policy</th><th></th></tr></thead><tbody>';
            overrides.forEach(function (o) {
                var name = (o.scope === 'device') ? (nName[o.ref] || o.ref) : (aName[o.ref] || o.ref);
                html += '<tr><td><span class="nt-vault-badge">' + (o.scope === 'device' ? 'Device' : 'Web App') + '</span> ' + esc(name) + '</td><td>' + policyCells(o) + '</td><td><button type="button" class="nt-vault-btn" data-nt-access="edit-policy" data-scope="' + esc(o.scope) + '" data-ref="' + esc(o.ref) + '">Edit</button>' +
                    ' <button type="button" class="nt-vault-btn is-danger" data-nt-access="delete-policy" data-scope="' + esc(o.scope) + '" data-ref="' + esc(o.ref) + '" data-name="' + esc(name) + '">Remove</button></td></tr>';
            });
            html += '</tbody></table></div>';
        }
        return html;
    }

    function removePolicy(scope, ref, label) {
        var scopeLabel = (scope === 'group') ? 'Access Group' : (scope === 'device' ? 'device' : (scope === 'webapp' ? 'web app' : 'global'));
        if (!window.confirm('Remove the JIT policy for this ' + scopeLabel + ': "' + (label || ref) + '"?\n\nThe target will return to normal Access Group behaviour.')) return;
        api('POST', '', { action: 'delete-policy', scope: scope, ref: ref }, function (err) {
            if (err) { window.alert('Remove policy failed: ' + err); return; }
            closeAddModal();
            setNotice('JIT policy removed for ' + (label || ref) + '.', 'is-ok');
            load(true);
        });
    }

    function openPolicyEditor(scope, ref) {
        if (typeof window.setModalContent !== 'function' || typeof window.showModal !== 'function') return;
        var d = state.data || {};
        var existing = null;
        if (scope === 'global') existing = (d.policies && d.policies.global) || null;
        else { var rows = (d.policies && d.policies.rows) || []; for (var i = 0; i < rows.length; i++) if (rows[i].scope === scope && rows[i].ref === ref) existing = rows[i]; }
        var p = existing ? Object.assign(defaultPolicyObj(), existing) : Object.assign(defaultPolicyObj(), { enabled: (scope !== 'global') });
        var dir = d.directory || { groups: [], nodes: [], apps: [] };
        var scopeLabel = (scope === 'global') ? 'Global' : (scope === 'group' ? 'Access Group' : (scope === 'device' ? 'Device' : 'Web App'));
        var targetName = 'Global';
        if (scope === 'group') {
            targetName = ((dir.groups || []).filter(function (g) { return g.id === ref; })[0] || {}).name || 'Access Group';
        } else if (scope === 'device') {
            targetName = ((dir.nodes || []).filter(function (n) { return n.id === ref; })[0] || {}).name || String(ref || '').split('/').pop() || 'Device';
        } else if (scope === 'webapp') {
            targetName = ((dir.apps || []).filter(function (a) { return a.id === ref; })[0] || {}).name || ref || 'Web App';
        }
        var html = '<div class="nt-vault-editor nt-access-policy-editor">';
        html += '<div class="nt-access-target nt-access-policy-target"><span class="nt-access-badge">' + esc(scopeLabel) + '</span> <b>' + esc(targetName) + '</b></div>';
        html += '<p class="nt-ssh-intro">' + (scope === 'global' ? 'Global default JIT policy.' : ('JIT access policy for this ' + (scope === 'group' ? 'Access Group' : (scope === 'device' ? 'device' : 'web application')) + '.')) + ' When enabled, users (including administrators) must hold an approved, time-bound grant to connect to matching targets.</p>';
        html += '<label class="nt-vault-grant"><input type="checkbox" id="ntAccPolEnabled"' + (p.enabled ? ' checked' : '') + '> <span><b>Require approved access (deny-by-default / JIT)</b></span></label>';
        html += '<div class="nt-vault-editor-grid">' +
            '<label class="nt-ssh-field">Approval mode<select id="ntAccPolMode" class="form-select"><option value="single"' + (p.approvalMode === 'single' ? ' selected' : '') + '>Single administrator approval</option><option value="dual"' + (p.approvalMode === 'dual' ? ' selected' : '') + '>Dual approval (two different administrators)</option></select></label>' +
            '<label class="nt-ssh-field">Maximum duration (minutes)<input id="ntAccPolMax" type="number" min="5" max="10080" class="form-control" value="' + esc(p.maxDurationMinutes) + '"></label>' +
            '<label class="nt-ssh-field">Duration options (minutes, comma separated)<input id="ntAccPolDurations" class="form-control" value="' + esc((p.durations || []).join(',')) + '"></label>' +
            '<label class="nt-ssh-field">Break-glass review deadline (hours)<input id="ntAccPolReview" type="number" min="1" max="720" class="form-control" value="' + esc(p.reviewHours) + '"></label>' +
            '</div>';
        html += '<label class="nt-vault-grant"><input type="checkbox" id="ntAccPolAuto"' + (p.autoApprove ? ' checked' : '') + '> <span>Auto-approve short requests up to <input id="ntAccPolAutoMax" type="number" min="1" max="10080" class="form-control nt-access-inline-num" value="' + esc(p.autoApproveMaxMinutes) + '"> minutes</span></label>';
        html += '<label class="nt-vault-grant"><input type="checkbox" id="ntAccPolBreakGlass"' + (p.breakGlass ? ' checked' : '') + '> <span>Allow administrator break-glass (emergency access, post-hoc review required)</span></label>';
        html += '<label class="nt-vault-grant"><input type="checkbox" id="ntAccPolTicket"' + (p.ticketRequired ? ' checked' : '') + '> <span>Require a ticket reference on every request</span></label>';
        if (existing) {
            html += '<div class="nt-access-policy-danger"><button type="button" class="nt-vault-btn is-danger" id="ntAccPolDelete"><i class="fa-solid fa-trash"></i> Remove JIT Policy</button></div>';
        }
        html += '<div id="ntAccPolStatus" class="nt-vault-editor-status"></div></div>';
        window.setModalContent('xxAddAgent', esc('Access Policy — ' + targetName), html);
        var delBtn = document.getElementById('ntAccPolDelete');
        if (delBtn) delBtn.addEventListener('click', function () { removePolicy(scope, ref, targetName); });
        window.showModal('xxAddAgentModal', 'idx_dlgOkButton', function () {
            var statusEl = document.getElementById('ntAccPolStatus');
            function fail(m) { if (statusEl) { statusEl.textContent = m; statusEl.className = 'nt-vault-editor-status is-error'; } return false; }
            var rule = {
                enabled: !!(document.getElementById('ntAccPolEnabled') || {}).checked,
                approvalMode: (document.getElementById('ntAccPolMode') || {}).value || 'single',
                maxDurationMinutes: parseInt((document.getElementById('ntAccPolMax') || {}).value, 10),
                durations: String((document.getElementById('ntAccPolDurations') || {}).value || ''),
                autoApprove: !!(document.getElementById('ntAccPolAuto') || {}).checked,
                autoApproveMaxMinutes: parseInt((document.getElementById('ntAccPolAutoMax') || {}).value, 10),
                breakGlass: !!(document.getElementById('ntAccPolBreakGlass') || {}).checked,
                reviewHours: parseInt((document.getElementById('ntAccPolReview') || {}).value, 10),
                ticketRequired: !!(document.getElementById('ntAccPolTicket') || {}).checked
            };
            if (isNaN(rule.maxDurationMinutes)) return fail('Maximum duration must be a number.');
            if (isNaN(rule.autoApproveMaxMinutes)) return fail('Auto-approve minutes must be a number.');
            if (isNaN(rule.reviewHours)) return fail('Review hours must be a number.');
            if (statusEl) { statusEl.textContent = 'Saving...'; statusEl.className = 'nt-vault-editor-status'; }
            api('POST', '', { action: 'set-policy', scope: scope, ref: ref, rule: rule }, function (err) {
                if (err) { fail('Save failed: ' + err); return; }
                closeAddModal(); setNotice('Access policy saved.', 'is-ok'); load(true);
            });
            return false;
        });
    }

    function openOverrideChooser() {
        if (typeof window.setModalContent !== 'function' || typeof window.showModal !== 'function') return;
        var dir = (state.data && state.data.directory) || { nodes: [], apps: [] };
        var html = '<div class="nt-vault-editor"><p class="nt-ssh-intro">Choose a device or web application to give its own JIT policy override (takes precedence over Access Group policies).</p>' +
            '<label class="nt-ssh-field">Target<select id="ntAccOvTarget" class="form-select"><optgroup label="Devices">';
        (dir.nodes || []).forEach(function (n) { html += '<option value="device|' + esc(n.id) + '">Device — ' + esc(n.name) + (n.nttype ? (' (' + esc(n.nttype) + ')') : '') + '</option>'; });
        html += '</optgroup><optgroup label="Web Applications">';
        (dir.apps || []).forEach(function (a) { html += '<option value="webapp|' + esc(a.id) + '">Web App — ' + esc(a.name) + '</option>'; });
        html += '</optgroup></select></label></div>';
        window.setModalContent('xxAddAgent', 'Add target policy override', html);
        window.showModal('xxAddAgentModal', 'idx_dlgOkButton', function () {
            var v = String((document.getElementById('ntAccOvTarget') || {}).value || '');
            var sep = v.indexOf('|');
            if (sep <= 0) return false;
            var scope = v.substring(0, sep);
            var ref = v.substring(sep + 1);
            // Open the policy editor only after the chooser modal has fully closed.
            var modalEl = document.getElementById('xxAddAgentModal');
            var opened = false;
            function openSelected() {
                if (opened) return;
                opened = true;
                window.setTimeout(function () { openPolicyEditor(scope, ref); }, 60);
            }
            if (modalEl) modalEl.addEventListener('hidden.bs.modal', openSelected, { once: true });
            window.setTimeout(openSelected, 800); // fallback if hidden event does not fire
            closeAddModal();
            return true;
        });
    }

    // =====================================================================
    // Panel actions
    // =====================================================================
    function onPanelClick(event) {
        var el = event.target;
        while (el && el !== event.currentTarget) { if (el.getAttribute && el.getAttribute('data-nt-access')) break; el = el.parentNode; }
        if (!el || el === event.currentTarget) return;
        var action = el.getAttribute('data-nt-access'), id = el.getAttribute('data-id');
        if (action === 'refresh') { reloadSoon(); return; }
        if (action === 'tab') { state.tab = el.getAttribute('data-tab') || 'mine'; render(); return; }
        if (action === 'close') { hidePanel(true); return; }
        if (action === 'edit-policy') { openPolicyEditor(el.getAttribute('data-scope'), el.getAttribute('data-ref') || ''); return; }
        if (action === 'delete-policy') { removePolicy(el.getAttribute('data-scope'), el.getAttribute('data-ref') || '', el.getAttribute('data-name') || ''); return; }
        if (action === 'add-override') { openOverrideChooser(); return; }
        if (action === 'cancel-req') {
            if (!window.confirm('Cancel access request #' + id + '?')) return;
            api('POST', '', { action: 'cancel', id: Number(id) }, function (err) {
                if (err) { window.alert('Cancel failed: ' + err); return; }
                setNotice('Request #' + id + ' cancelled.', 'is-ok'); load(true);
            });
            return;
        }
        if (action === 'approve' || action === 'deny') {
            var verb = (action === 'approve') ? 'Approve' : 'Deny';
            var comment = window.prompt(verb + ' access request #' + id + (action === 'deny' ? ' — reason (optional):' : ' — comment (optional):'), '');
            if (comment === null) return;
            state.busy['req' + id] = true;
            api('POST', '', { action: action, id: Number(id), comment: comment }, function (err, out) {
                delete state.busy['req' + id];
                if (err) { setNotice(verb + ' failed: ' + err, 'is-error'); render(); return; }
                if (action === 'approve' && out && out.status === 'pending') setNotice('Approval recorded for request #' + id + ' — awaiting a second administrator.', '');
                else setNotice((action === 'approve' ? 'Approved' : 'Denied') + ' request #' + id + '.', 'is-ok');
                load(true);
            });
            return;
        }
        if (action === 'revoke') {
            var rs = window.prompt('Revoke grant #' + id + ' — reason (optional):', '');
            if (rs === null) return;
            api('POST', '', { action: 'revoke', grantId: Number(id), reason: rs }, function (err, out) {
                if (err) { window.alert('Revoke failed: ' + err); return; }
                setNotice('Grant #' + id + ' revoked' + (out && out.kicked ? (' — ' + out.kicked + ' live session(s) disconnected') : '') + '.', 'is-ok');
                load(true);
            });
            return;
        }
        if (action === 'review') {
            var note = window.prompt('Post-hoc review of break-glass grant #' + id + ' — note (required):', '');
            if (note === null) return;
            if (String(note).trim() === '') { window.alert('A review note is required.'); return; }
            api('POST', '', { action: 'review', grantId: Number(id), note: note }, function (err) {
                if (err) { window.alert('Review failed: ' + err); return; }
                setNotice('Break-glass grant #' + id + ' reviewed.', 'is-ok'); load(true);
            });
            return;
        }
    }

    function ensurePanel() {
        var panel = document.getElementById(PANEL_ID);
        if (!panel) {
            panel = document.createElement('section');
            panel.id = PANEL_ID;
            panel.style.display = 'none';
            panel.innerHTML =
                '<header class="nt-vault-head">' +
                    '<div class="nt-vault-head-text"><span class="nt-vault-eyebrow">ACCESS CONTROL</span><h2>Just-in-Time Access</h2>' +
                    '<p>Gated devices and web applications require an approved, time-bound access grant. Requests are approved by NTCD administrators only.</p>' +
                    '<div id="ntAccStats" class="nt-vault-keyinfo"></div></div>' +
                    '<div class="nt-vault-head-right"><div class="nt-vault-head-actions">' +
                        '<button type="button" class="nt-vault-btn" data-nt-access="refresh"><i class="fa-solid fa-rotate"></i> Refresh</button>' +
                    '</div></div>' +
                '</header>' +
                '<div id="ntAccBody" class="nt-vault-body"></div>';
            panel.addEventListener('click', onPanelClick);
            document.body.appendChild(panel);
        }
        try { if (typeof window.ntShieldKeyboardEvents === 'function') window.ntShieldKeyboardEvents(panel); } catch (eShield) { }
        return panel;
    }

    function showPanel(tab) {
        state.open = true;
        if (tab) state.tab = tab;
        try { if (tab === 'approvals' || tab === 'reviews') { state.tab = tab; } } catch (e) { }
        var vp = document.getElementById('ntVaultPanel'); if (vp) vp.style.display = 'none';
        var pp = document.getElementById('ntSessionPolicyPanel'); if (pp) pp.style.display = 'none';
        try { if (typeof window.ntHideLiveSessions === 'function') window.ntHideLiveSessions(); } catch (e) { }
        try { if (typeof window.ntSettingsHidePanel === 'function') window.ntSettingsHidePanel(false); } catch (e) { }
        var navs = ['LeftMenuMyDevices', 'LeftMenuMyAccount', 'LeftMenuMyEvents', 'LeftMenuMyFiles', 'LeftMenuMyUsers', 'LeftMenuMyServer', 'LeftMenuRecordedEvents', 'LeftMenuSessionPolicy', 'LeftMenuLiveSessions', 'LeftMenuVault', 'LeftMenuSettings'];
        navs.forEach(function (id) { var n = document.getElementById(id); if (n) n.classList.remove('nt-active', 'is-active', 'lbbuttonsel', 'lbbuttonsel2'); });
        var nav = document.getElementById(NAV_ID); if (nav) { nav.classList.add('nt-active', 'is-active'); }
        var panel = ensurePanel();
        var rail = document.getElementById('page_leftbar');
        var left = 78;
        if (rail) { var rr = rail.getBoundingClientRect(); if (rr && (rr.width > 40)) left = Math.round(rr.right); }
        panel.style.left = left + 'px';
        panel.style.display = 'flex';
        load(false);
        if (state.poll) clearInterval(state.poll);
        state.poll = window.setInterval(function () {
            if (!state.open) { clearInterval(state.poll); state.poll = null; return; }
            api('GET', '', null, function (err, data) { if (!err && data) { state.data = data; render(); } });
        }, 5000);
    }
    function hidePanel(clearNav) {
        state.open = false;
        if (state.poll) { clearInterval(state.poll); state.poll = null; }
        var panel = document.getElementById(PANEL_ID); if (panel) panel.style.display = 'none';
        var nav = document.getElementById(NAV_ID); if (nav) nav.classList.remove('nt-active', 'is-active', 'lbbuttonsel', 'lbbuttonsel2');
        if (clearNav === true) { try { if (typeof window.ntClearActiveNav === 'function') window.ntClearActiveNav(); } catch (e) { } }
    }
    window.ntAccessShowPanel = showPanel;
    window.ntAccessHidePanel = hidePanel;
    window.ntAccessOpenApprovals = function () { showPanel('approvals'); };

    function hookGo() {
        if ((window.__ntAccessGoHooked === true) || (typeof window.go !== 'function')) return;
        window.__ntAccessGoHooked = true;
        var prev = window.go;
        window.go = function (panel, event) { try { hidePanel(false); } catch (e) { } return prev.apply(this, arguments); };
    }
    function bindCloseOn(id) {
        var el = document.getElementById(id);
        if (el && el.getAttribute('data-nt-access-close-bound') !== '1') {
            el.setAttribute('data-nt-access-close-bound', '1');
            el.addEventListener('click', function () { hidePanel(false); }, false);
        }
    }
    function install() {
        if (!document.body || document.body.classList.contains('login')) return;
        if (!isFullAdmin() && false) return;
        hookGo();
        var nav = document.getElementById(NAV_ID);
        if (!nav) {
            var ref = document.getElementById('LeftMenuVault') || document.getElementById('LeftMenuLiveSessions') || document.getElementById('LeftMenuSessionPolicy') || document.getElementById('LeftMenuRecordedEvents');
            if (!ref || !ref.parentNode) return;
            nav = document.createElement('a');
            nav.id = NAV_ID;
            nav.className = 'nav-link text-center text-white';
            nav.href = '#';
            nav.title = 'Access Control (Just-in-Time)';
            nav.setAttribute('aria-label', 'Access Control');
            nav.innerHTML = '<i class="fa-solid fa-user-lock me-2"></i>';
            ref.parentNode.insertBefore(nav, ref.nextSibling);
        }
        if (nav.getAttribute('data-nt-access-bound') !== '1') {
            nav.setAttribute('data-nt-access-bound', '1');
            nav.addEventListener('click', function (event) { event.preventDefault(); showPanel(); });
            nav.addEventListener('keydown', function (event) { if ((event.key === 'Enter') || (event.key === ' ')) { event.preventDefault(); showPanel(); } });
        }
        ['LeftMenuMyDevices', 'LeftMenuMyAccount', 'LeftMenuMyEvents', 'LeftMenuMyFiles', 'LeftMenuMyUsers', 'LeftMenuMyServer', 'LeftMenuRecordedEvents', 'LeftMenuSessionPolicy', 'LeftMenuLiveSessions', 'LeftMenuVault', 'LeftMenuSettings'].forEach(bindCloseOn);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
    else install();
    window.setInterval(install, 1500);
}());

/* ============================================================
   NTCD Users Account refinements.
   - My Users list: Name | Group | Last Access | Permission
     ("Group" lists Access Group / device group names, not a count).
   - User detail (General): only User, Email, Role, Creation,
     Last Login, Device Group. Removes Previous Logins link and the
     User Group Memberships table.
   ============================================================ */
(function () {
    'use strict';
    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function normId(id) { return String(id == null ? '' : id).replace(/%25/g, '%').replace(/%2E/g, '.').replace(/%24/g, '$').replace(/%2C/g, ','); }
    function lookupGroup(kind, id) {
        var map = (kind === 'ugrp') ? window.usergroups : window.meshes;
        if (!map) return null;
        if (map[id] != null) return map[id];
        var n = normId(id);
        if (map[n] != null) return map[n];
        for (var k in map) { if (normId(k) === n) return map[k]; }
        return null;
    }
    function userGroupNames(user) {
        var out = [], seen = {};
        if (!user || !user.links) return out;
        function add(kind, id) {
            var g = lookupGroup(kind, id);
            var name = (g != null && g.name) ? String(g.name) : '';
            if (name && !seen[name]) { seen[name] = 1; out.push(name); }
        }
        Object.keys(user.links).forEach(function (k) { if (k.indexOf('ugrp/') === 0) add('ugrp', k); });
        return out;
    }
    function roleLabel(user) {
        if (!user) return 'User';
        var sa = (user.siteadmin == null) ? 0 : Number(user.siteadmin);
        if (sa === 0xFFFFFFFF) return 'Administrator';
        if (sa === 2560) return 'Auditor';
        return 'User';
    }
    function roleKey(siteadmin) {
        var sa = (siteadmin == null) ? 0 : Number(siteadmin);
        if (sa === 0xFFFFFFFF) return 'administrator';
        if (sa === 2560) return 'auditor';
        return 'user';
    }
    function roleValue(key) {
        if (key === 'administrator') return 0xFFFFFFFF;
        if (key === 'auditor') return 2560;
        return 0;
    }
    function canEditUserRoles() {
        return (window.userinfo != null) && (window.userinfo.siteadmin != null) && (Number(window.userinfo.siteadmin) === 0xFFFFFFFF);
    }
    function fmtDate(sec) {
        if (!sec) return 'Never';
        try { return new Date(Number(sec) * 1000).toLocaleString(); } catch (e) { return String(sec); }
    }
    function makeRow(label, valueHtml) {
        var row = document.createElement('div');
        row.className = 'row mb-1';
        row.innerHTML = '<div class="col col-md-2 col-lg-2"><b> ' + esc(label) + ' </b></div><div class="col col-md-10 col-lg-10"> ' + valueHtml + ' </div>';
        return row;
    }
    function setRowLabel(row, label) {
        var first = row && row.children && row.children[0];
        var b = first ? first.querySelector('b') : null;
        if (b) { if (b.textContent.replace(/\s+/g, ' ').trim() !== label) b.textContent = ' ' + label + ' '; }
        else if (first && first.textContent.replace(/\s+/g, ' ').trim() !== label) first.textContent = ' ' + label + ' ';
    }

    function processUsersList() {
        var root = document.getElementById('p3users');
        if (!root) return;
        var table = root.querySelector('table');
        if (!table) return;
        // Column headers
        var ths = root.querySelectorAll('th');
        if (ths.length >= 4) {
            var labels = ['Name', 'Group', 'Last Access', 'Permission'];
            for (var i = 0; i < 4; i++) {
                if (ths[i].textContent.trim() !== labels[i]) ths[i].textContent = labels[i];
            }
        }
        // Group column: replace numeric count with actual group names
        var rows = root.querySelectorAll('tr');
        for (var r = 0; r < rows.length; r++) {
            var cb = rows[r].querySelector('input.UserCheckbox');
            if (!cb) continue;
            var cells = rows[r].querySelectorAll('td');
            if (cells.length < 2) continue;
            var uid = '';
            try { uid = decodeURIComponent(cb.value); } catch (e) { uid = cb.value; }
            var user = (window.users || {})[uid] || null;
            var names = userGroupNames(user);
            var gText = names.length ? names.join(', ') : '-';
            if (cells[1].getAttribute('data-nt-group') !== gText) {
                cells[1].setAttribute('data-nt-group', gText);
                cells[1].textContent = gText;
                if (names.length > 0) cells[1].title = names.join(', ');
            }
            if (cells.length >= 4) {
                var wantRole = roleLabel(user);
                var plink = cells[3].querySelector('a');
                var pspan = cells[3].querySelector('span');
                if (plink) {
                    if (plink.textContent.trim() !== wantRole) plink.textContent = wantRole;
                } else if (pspan) {
                    if (pspan.textContent.trim() !== wantRole) pspan.textContent = wantRole;
                } else if (cells[3].textContent.trim() !== wantRole) {
                    cells[3].textContent = wantRole;
                }
            }
        }
    }

    function processUserDetail() {
        var p30 = document.getElementById('p30');
        if (!p30) return;
        // Do not skip while p30 is hidden: gotoUser() renders p30html/p30html2/p30html3
        // before go(30) reveals the panel, so the QH hook must clean them synchronously
        // while hidden to avoid a flash of the native details when the panel appears.
        var user = window.currentUser;
        if (!user) return;
        var box = document.getElementById('p30html');
        if (box) {
            var rows = Array.prototype.slice.call(box.querySelectorAll('.row.mb-1'));
            var byLabel = {};
            rows.forEach(function (row) {
                var first = row.children && row.children[0];
                if (!first) return;
                var t = first.textContent.replace(/\s+/g, ' ').trim();
                if (t && !byLabel[t]) byLabel[t] = row;
            });
            // hide every info row + other action buttons (Notes/SMS/Message/Email/Notify/Chat)
            rows.forEach(function (row) { if (row.style.display !== 'none') row.style.display = 'none'; });
            Array.prototype.forEach.call(box.querySelectorAll('input[type=button], input[type=submit], button'), function (b) { if (b.style.display !== 'none') b.style.display = 'none'; });

            var container = rows.length ? rows[0].parentNode : null;
            var userRow = byLabel['User'] || null;
            if (!userRow && container) { userRow = makeRow('User', esc(user.name || '')); }
            var emailRow = byLabel['Email'] || null;
            var roleRow = byLabel['Server Rights'] || byLabel['Role'] || null;
            if (!roleRow && container) { roleRow = makeRow('Role', esc(roleLabel(user))); }
            var creationRow = byLabel['Creation'] || null;
            if (!creationRow && container) { creationRow = makeRow('Creation', esc(fmtDate(user.creation))); }
            var lastRow = byLabel['Last Login'] || byLabel['Last login'] || null;
            if (!lastRow && container) { lastRow = makeRow('Last Login', esc(fmtDate(user.login))); }
            var groupRow = byLabel['Device Groups'] || byLabel['Device Group'] || null;
            if (!groupRow && container) { groupRow = makeRow('Device Group', '-'); }

            var groups = userGroupNames(user);
            var groupText = groups.length ? groups.join(', ') : '-';
            if (groupRow) {
                setRowLabel(groupRow, 'Device Group');
                var gv = groupRow.children && groupRow.children[1];
                if (gv && gv.textContent.trim() !== groupText) gv.textContent = groupText;
            }
            if (userRow) {
                setRowLabel(userRow, 'User');
                var uv = userRow.children && userRow.children[1];
                if (uv && uv.textContent.trim() !== String(user.name || '')) uv.textContent = user.name || '';
            }
            if (roleRow) {
                setRowLabel(roleRow, 'Role');
                var rv = roleRow.children && roleRow.children[1];
                if (rv) {
                    var wantRole = roleLabel(user);
                    if (!canEditUserRoles()) {
                        // Non-admins see a plain role label, never the native permissions dialog.
                        if ((rv.getAttribute('data-nt-role-plain') !== wantRole) || rv.querySelector('span[onclick],select')) {
                            rv.innerHTML = '';
                            rv.textContent = wantRole;
                            rv.setAttribute('data-nt-role-plain', wantRole);
                        }
                    } else {
                        var uid = String(user._id || '');
                        var roleSelect = rv.querySelector('select.nt-role-select');
                        if (!roleSelect || (roleSelect.getAttribute('data-nt-uid') !== uid)) {
                            rv.innerHTML = '';
                            roleSelect = document.createElement('select');
                            roleSelect.className = 'form-select nt-role-select';
                            roleSelect.setAttribute('aria-label', 'User role');
                            roleSelect.setAttribute('data-nt-uid', uid);
                            [['administrator', 'Administrator'], ['user', 'User'], ['auditor', 'Auditor']].forEach(function (pair) {
                                var opt = document.createElement('option');
                                opt.value = pair[0];
                                opt.textContent = pair[1];
                                roleSelect.appendChild(opt);
                            });
                            roleSelect.addEventListener('change', function () {
                                var key = roleSelect.value;
                                if ((typeof window.meshserver === 'undefined') || (window.meshserver == null) || (typeof window.meshserver.send !== 'function')) return;
                                var newValue = roleValue(key);
                                var targetUid = String(user._id || '');
                                roleSelect.setAttribute('data-nt-pending', key);
                                roleSelect.disabled = true;
                                var st = rv.querySelector('.nt-role-status');
                                if (st) st.textContent = 'Saving…';
                                // MeshCentral's accountchange event refreshes users[] but not the
                                // currentUser object reference, so keep the detail view in sync.
                                if (window.currentUser && (String(window.currentUser._id || '') === targetUid)) window.currentUser.siteadmin = newValue;
                                if (window.users && window.users[user._id]) window.users[user._id].siteadmin = newValue;
                                if (user && (typeof user === 'object')) user.siteadmin = newValue;
                                window.meshserver.send({ action: 'edituser', id: user._id, siteadmin: newValue });
                                // If the server rejects the change, restore the current role instead of leaving the UI stuck.
                                window.setTimeout(function () {
                                    if (!roleSelect.parentNode || (roleSelect.getAttribute('data-nt-pending') !== key)) return;
                                    var cur = roleKey((window.currentUser && String(window.currentUser._id) === uid) ? window.currentUser.siteadmin : user.siteadmin);
                                    if (cur === key) return;
                                    roleSelect.removeAttribute('data-nt-pending');
                                    roleSelect.value = cur;
                                    var selfEdit = uid === String((window.userinfo && window.userinfo._id) || '');
                                    roleSelect.disabled = selfEdit;
                                    var st2 = rv.querySelector('.nt-role-status');
                                    if (st2) st2.textContent = 'Not saved';
                                }, 3500);
                            });
                            rv.appendChild(roleSelect);
                            var roleStatus = document.createElement('span');
                            roleStatus.className = 'nt-role-status';
                            roleStatus.setAttribute('aria-live', 'polite');
                            rv.appendChild(roleStatus);
                        }
                        var selfEdit = uid === String((window.userinfo && window.userinfo._id) || '');
                        var currentKey = roleKey(user.siteadmin);
                        var pending = roleSelect.getAttribute('data-nt-pending');
                        var roleStatusEl = rv.querySelector('.nt-role-status');
                        if (pending) {
                            if (currentKey === pending) {
                                roleSelect.removeAttribute('data-nt-pending');
                                roleSelect.value = currentKey;
                                roleSelect.disabled = selfEdit;
                                if (roleStatusEl) {
                                    roleStatusEl.textContent = 'Saved';
                                    window.setTimeout(function () { if (roleStatusEl.textContent === 'Saved') roleStatusEl.textContent = ''; }, 2000);
                                }
                            } else {
                                roleSelect.disabled = true;
                            }
                        } else {
                            roleSelect.disabled = selfEdit;
                            if (document.activeElement !== roleSelect && (roleSelect.value !== currentKey)) roleSelect.value = currentKey;
                        }
                        roleSelect.title = selfEdit ? 'You cannot change your own role' : ('Change role for ' + (user.name || user.email || 'this user'));
                    }
                }
            }
            if (creationRow) setRowLabel(creationRow, 'Creation');
            if (lastRow) setRowLabel(lastRow, 'Last Login');
            var ordered = [userRow, emailRow, roleRow, creationRow, lastRow, groupRow].filter(Boolean);
            if (container) ordered.forEach(function (row) { if (row.parentNode !== container) container.appendChild(row); row.style.display = ''; });
        }
        // Remove the "User Group Memberships" table (and its Add User Group button) from p30html2.
        var perms = document.getElementById('p30html2');
        if (perms) {
            Array.prototype.slice.call(perms.querySelectorAll('table')).forEach(function (tbl) {
                var head = tbl.querySelector('th');
                if (head && /User Group Memberships/i.test(head.textContent)) {
                    var prev = tbl.previousElementSibling;
                    if (prev && /p30showAddUserGroupDialog/.test(prev.getAttribute('onclick') || '')) prev.remove();
                    tbl.remove();
                }
            });
            Array.prototype.slice.call(perms.querySelectorAll('button')).forEach(function (b) {
                if (/p30showAddUserGroupDialog/.test(b.getAttribute('onclick') || '')) b.remove();
            });
            Array.prototype.slice.call(perms.querySelectorAll('a')).forEach(function (a) {
                if (/p30showAddUserGroupDialog/.test(a.getAttribute('onclick') || '')) a.remove();
            });
        }
        // Remove "Previous Logins" link from p30html3.
        var actions = document.getElementById('p30html3');
        if (actions) {
            Array.prototype.slice.call(actions.querySelectorAll('a')).forEach(function (a) {
                if (/p30viewPreviousLogins/.test(a.getAttribute('onclick') || '')) a.remove();
            });
        }
    }

    function installQHHook() {
        if (window.__ntUsersQHHooked || typeof window.QH !== 'function') return;
        window.__ntUsersQHHooked = true;
        var origQH = window.QH;
        window.QH = function (id, html) {
            var res = origQH.apply(this, arguments);
            try {
                if (id === 'p30html' || id === 'p30html2' || id === 'p30html3') processUserDetail();
                else if (id === 'p3users') processUsersList();
            } catch (e) { }
            return res;
        };
    }
    function tick() {
        if (!document.body || document.body.classList.contains('login')) return;
        installQHHook();
        try { processUsersList(); } catch (e) { }
        try { processUserDetail(); } catch (e) { }
    }
    installQHHook();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', tick);
    else tick();
    window.setInterval(tick, 400);
}());

/* ============================================================
   Mandatory MFA gate for accounts that have not enrolled yet.
   Immediately opens the native authenticator-app setup dialog,
   hides My Account / navigation until setup completes, and logs
   the user out after the activation success popup is confirmed.
   ============================================================ */
(function () {
    'use strict';

    function hasMfa() {
        var u = window.userinfo;
        if (!u) return false;
        if (u.otpsecret) return true;
        if (u.otphkeys && u.otphkeys > 0) return true;
        if (u.otpkeys && u.otpkeys > 0) return true;
        if (u.otpduo) return true;
        if (u.otpdev) return true;
        if ((Number(window.features || 0) & 0x00800000) && u.otpekey) return true;
        return false;
    }

    function dialogText() {
        var body = document.getElementById('xxAddAgentBody');
        return body ? String(body.textContent || '') : '';
    }

    function modalIsOpen() {
        var modal = document.getElementById('xxAddAgentModal');
        if (!modal) return false;
        if (modal.classList.contains('show')) return true;
        var style = window.getComputedStyle ? window.getComputedStyle(modal) : null;
        return !!(style && style.display !== 'none');
    }

    function logoutUrl() {
        var base = (typeof window.domainurl === 'string' && window.domainurl) ? window.domainurl : '/';
        if (base.charAt(base.length - 1) !== '/') base += '/';
        return base + 'logout';
    }

    function wireLogoutOnSuccess() {
        var okBtn = document.getElementById('idx_dlgOkButton');
        if (!okBtn || okBtn.getAttribute('data-nt-mfa-logout') === '1') return;
        okBtn.setAttribute('data-nt-mfa-logout', '1');
        okBtn.addEventListener('click', function (ev) {
            if (!/Authenticator app activation successful/i.test(dialogText())) return;
            window.__ntMfaSetupSuccess = true;
            if (ev) { ev.preventDefault(); ev.stopImmediatePropagation(); }
            window.location.href = logoutUrl();
        }, true);
    }

    function check() {
        if (!document.body || document.body.classList.contains('login') || !window.userinfo) return;
        var forced = (Number(window.features || 0) & 0x00040000) !== 0;
        var text = dialogText();
        var successDialog = /Authenticator app activation successful/i.test(text);

        if (successDialog) {
            window.__ntMfaSetupSuccess = true;
            document.body.classList.add('nt-mfa-required');
            wireLogoutOnSuccess();
            return;
        }

        if (hasMfa()) {
            if (window.__ntMfaSetupSuccess) {
                // Keep the page hidden behind the success popup until OK logs out.
                document.body.classList.add('nt-mfa-required');
                if (!modalIsOpen()) { window.location.href = logoutUrl(); return; }
                wireLogoutOnSuccess();
            } else {
                document.body.classList.remove('nt-mfa-required');
            }
            return;
        }

        if (!forced) {
            document.body.classList.remove('nt-mfa-required');
            return;
        }

        document.body.classList.add('nt-mfa-required');
        if (Number(window.xxcurrentView) !== 2 && typeof window.go === 'function') {
            try { window.go(2); } catch (e) { }
            return; // wait until My Account view is set, then open the popup
        }
        if (!modalIsOpen() && typeof window.account_addOtp === 'function') {
            try { window.account_addOtp(); } catch (e2) { }
        } else if (modalIsOpen()) {
            wireLogoutOnSuccess();
        }
    }

    document.addEventListener('hide.bs.modal', function (ev) {
        if (!ev || !ev.target || ev.target.id !== 'xxAddAgentModal') return;
        if (!document.body || !document.body.classList.contains('nt-mfa-required')) return;
        if (/Authenticator app activation successful/i.test(dialogText())) {
            ev.preventDefault();
            window.__ntMfaSetupSuccess = true;
            window.location.href = logoutUrl();
        }
    }, true);

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', check);
    else check();
    window.setInterval(check, 180);
}());

/* ============================================================
   Native My Account -> Manage authenticator app dialog:
   replace MeshCentral's cramped table layout with a clean
   larger QR + token form so the QR is scannable and the
   OK button remains visible.
   ============================================================ */
(function () {
    'use strict';

    function upgradeNativeMfaDialog() {
        if (!document.body || document.body.classList.contains('login')) return;
        var box = document.getElementById('d2optinfo');
        if (!box) return;
        if (box.querySelector('.nt-mfa-native')) return;
        var qrOld = document.getElementById('qrcode');
        var secretEl = document.getElementById('d2optsecret');
        var inputOld = document.getElementById('d2otpauthinput');
        if (!qrOld || !secretEl || !inputOld) return;
        var url = qrOld.getAttribute('title') || '';
        if (!url) {
            var link = box.querySelector('a[href^="otpauth://"]');
            if (link) url = link.getAttribute('href') || '';
        }
        if (!url) return;
        var secret = secretEl.getAttribute('secret') || '';
        var secretHtml = secretEl.innerHTML || secret;
        var safeSecret = secret.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
        box.innerHTML = '<div class="nt-mfa-native">' +
            '<div class="nt-mfa-native-info">' +
                '<div class="nt-mfa-native-lead">Scan the QR code with Microsoft Authenticator, Google Authenticator or another authenticator app. Then enter the current 6-digit code to activate 2-Step login.</div>' +
                '<div class="nt-mfa-native-secret">Secret <img src="images/link4.png" height="10" width="10" title="Copy Secret to clipboard" style="cursor:pointer" onclick="d2CopySecretToClip()">' +
                '<br><code id="d2optsecret" secret="' + safeSecret + '">' + secretHtml + '</code></div>' +
                '<div class="nt-mfa-native-token-label">Enter the 6-digit code from your authenticator app:</div>' +
                '<input id="d2otpauthinput" class="form-control nt-mfa-native-token" type="text" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]*" maxlength="6" onkeypress="return (event.keyCode == 8) || (event.charCode >= 48 && event.charCode <= 57)" onkeyup="account_addOtpCheck(event)" onkeydown="account_addOtpCheck()">' +
            '</div>' +
            '<div class="nt-mfa-native-qr"><div id="qrcode"></div></div>' +
        '</div>';
        var host = document.getElementById('qrcode');
        try {
            new window.QRCode(host, { text: url, width: 200, height: 200, colorDark: '#000000', colorLight: '#ffffff', correctLevel: window.QRCode.CorrectLevel.M });
        } catch (e) { }
        var img = host ? host.querySelector('img') : null;
        var canvas = host ? host.querySelector('canvas') : null;
        if (img && img.getAttribute('src')) {
            if (canvas) canvas.style.display = 'none';
            img.style.display = 'block';
        } else if (canvas) {
            if (img) img.style.display = 'none';
            canvas.style.display = 'block';
            canvas.style.width = '200px';
            canvas.style.height = '200px';
        }
        try { var okBtn = document.getElementById('idx_dlgOkButton'); if (okBtn) { okBtn.disabled = true; } } catch (e2) { }
        try { var inp = document.getElementById('d2otpauthinput'); if (inp) inp.focus(); } catch (e3) { }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', upgradeNativeMfaDialog);
    else upgradeNativeMfaDialog();
    window.setInterval(upgradeNativeMfaDialog, 200);
}());

/* ============================================================
   NTCD Settings side panel (nav LeftMenuSettings).
   Full administrators only (UI hidden by CSS/install guard and API
   enforced server-side). Tabs: Network, Retention, Syslog.
   ============================================================ */
(function () {
    'use strict';
    var PANEL_ID = 'ntSettingsPanel';
    var NAV_ID = 'LeftMenuSettings';
    var API_PATH = 'ntsettings.ashx';
    var state = {
        open: false, tab: 'network', data: null, notice: '', noticeType: '',
        loading: false, busy: false, preview: null, pendingTicker: null, retentionForm: null,
        syslogForm: { id: null, name: '', host: '', port: 514, transport: 'udp', enabled: true, categories: ['system', 'device', 'vault', 'jit'] }
    };

    function isFullAdmin() {
        return (window.userinfo != null) && (window.userinfo.siteadmin != null) && (Number(window.userinfo.siteadmin) === 0xFFFFFFFF);
    }
    function esc(v) {
        return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function apiUrl() { return (window.domainurl || '/') + API_PATH; }
    function fmtTime(ms) {
        if (!ms) return 'never';
        try { return new Date(Number(ms)).toLocaleString(); } catch (e) { return String(ms); }
    }
    function fmtBytes(n) {
        n = Number(n) || 0;
        if (n < 1024) return n + ' B';
        var units = ['KB', 'MB', 'GB', 'TB'];
        var i = -1;
        do { n = n / 1024; i++; } while (n >= 1024 && i < units.length - 1);
        return n.toFixed(n >= 100 ? 0 : 1) + ' ' + units[i];
    }
    function setNotice(text, type) { state.notice = text || ''; state.noticeType = type || ''; }
    function showNoticeOnly(text, type) {
        setNotice(text, type);
        var panel = document.getElementById(PANEL_ID);
        if (!panel) return;
        var row = panel.querySelector('.nt-settings-tabs-row');
        if (!row) return;
        var el = row.querySelector('.nt-vault-notice');
        if (!el) { el = document.createElement('div'); row.appendChild(el); }
        el.className = 'nt-vault-notice' + (type === 'ok' ? ' is-ok' : (type === 'error' ? ' is-error' : ''));
        el.textContent = text || '';
    }
    function closeAddModal() {
        try {
            var el = document.getElementById('xxAddAgentModal');
            if (window.bootstrap && window.bootstrap.Modal && el) { var m = window.bootstrap.Modal.getInstance(el); if (m) m.hide(); }
        } catch (e) { }
    }
    function api(method, body, cb) {
        var xhr = new XMLHttpRequest();
        xhr.open(method, apiUrl(), true);
        xhr.timeout = 50000;
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.onreadystatechange = function () {
            if (xhr.readyState !== 4) return;
            var data = null;
            try { data = JSON.parse(xhr.responseText || 'null'); } catch (e) { data = null; }
            if (xhr.status >= 200 && xhr.status < 300) { cb(null, data || {}); return; }
            var msg = (data && (data.error || data.message)) || ('Request failed (HTTP ' + xhr.status + ')');
            cb(msg);
        };
        xhr.ontimeout = function () { cb('Request timed out'); };
        xhr.onerror = function () { cb('Network error or connection interrupted'); };
        try { xhr.send(body == null ? null : JSON.stringify(body)); } catch (e) { cb(String(e && e.message || e)); }
    }
    function listFromText(v) {
        var out = [], seen = {};
        String(v || '').split(/[\s,;]+/).forEach(function (p) {
            p = String(p || '').trim();
            if (p && !seen[p]) { seen[p] = true; out.push(p); }
        });
        return out;
    }
    function currentPendingUntil() {
        var n = state.data && state.data.network;
        return (n && n.pending && n.pending.until) ? Number(n.pending.until) : 0;
    }
    function stopPendingTicker() {
        if (state.pendingTicker) { clearInterval(state.pendingTicker); state.pendingTicker = null; }
    }
    function updatePendingCountdown() {
        var until = currentPendingUntil();
        if (!until) return;
        var left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
        Array.prototype.forEach.call(document.querySelectorAll('[data-nt-settings-pending-countdown]'), function (el) { el.textContent = left + 's'; });
        if (left <= 0) {
            stopPendingTicker();
            if (state.open) window.setTimeout(function () { load(false); }, 1500);
        }
    }
    function startPendingTicker() {
        stopPendingTicker();
        if (!currentPendingUntil()) return;
        updatePendingCountdown();
        state.pendingTicker = window.setInterval(updatePendingCountdown, 1000);
    }

    function defaultSyslogForm() {
        return { id: null, name: '', host: '', port: 514, transport: 'udp', enabled: true, categories: ['system', 'device', 'vault', 'jit'] };
    }
    function readSyslogForm() {
        var nameEl = document.getElementById('ntSyslogName');
        var hostEl = document.getElementById('ntSyslogHost');
        var portEl = document.getElementById('ntSyslogPort');
        var transportEl = document.getElementById('ntSyslogTransport');
        var enabledEl = document.getElementById('ntSyslogEnabled');
        var cats = [];
        Array.prototype.forEach.call(document.querySelectorAll('input[data-nt-settings-syslog-cat]:checked'), function (cb) { cats.push(cb.value); });
        state.syslogForm = {
            id: state.syslogForm.id || null,
            name: nameEl ? nameEl.value.trim() : state.syslogForm.name,
            host: hostEl ? hostEl.value.trim() : state.syslogForm.host,
            port: portEl ? Number(portEl.value) : state.syslogForm.port,
            transport: transportEl ? transportEl.value : state.syslogForm.transport,
            enabled: enabledEl ? !!enabledEl.checked : state.syslogForm.enabled,
            categories: cats
        };
        return state.syslogForm;
    }
    function readRetentionForm() {
        var enabled = document.getElementById('ntRetEnabled');
        var rec = document.getElementById('ntRetRecordings');
        var ses = document.getElementById('ntRetSessionAudit');
        var vau = document.getElementById('ntRetVaultAudit');
        state.retentionForm = {
            enabled: enabled ? !!enabled.checked : false,
            recordingsDays: rec ? Number(rec.value) : 0,
            sessionAuditDays: ses ? Number(ses.value) : 0,
            vaultAuditDays: vau ? Number(vau.value) : 0
        };
        return state.retentionForm;
    }

    function ensurePanel() {
        var panel = document.getElementById(PANEL_ID);
        if (!panel) {
            panel = document.createElement('section');
            panel.id = PANEL_ID;
            panel.style.display = 'none';
            panel.innerHTML =
                '<header class="nt-vault-head">' +
                    '<div class="nt-vault-head-text"><span class="nt-vault-eyebrow">ADMINISTRATION</span><h2>Settings</h2>' +
                    '<p>Host network and time synchronization, storage retention and syslog forwarding. All changes require a full administrator account.</p></div>' +
                    '<div class="nt-vault-head-right"><div class="nt-vault-head-actions">' +
                        '<button type="button" class="nt-vault-btn" data-nt-settings="refresh"><i class="fa-solid fa-rotate"></i> Refresh</button>' +
                        '<button type="button" class="nt-vault-btn nt-vault-close" data-nt-settings="close" title="Close">×</button>' +
                    '</div></div>' +
                '</header>' +
                '<div id="ntSettingsBody" class="nt-vault-body"></div>';
            panel.addEventListener('click', onPanelClick);
            panel.addEventListener('submit', function (e) { e.preventDefault(); });
            document.body.appendChild(panel);
        }
        try { if (typeof window.ntShieldKeyboardEvents === 'function') window.ntShieldKeyboardEvents(panel); } catch (eShield) { }
        return panel;
    }

    function showPanel(tab) {
        if (!isFullAdmin()) return;
        state.open = true;
        if (tab) state.tab = tab;
        try { if (typeof window.ntHideLiveSessions === 'function') window.ntHideLiveSessions(); } catch (e) { }
        try { if (typeof window.ntAccessHidePanel === 'function') window.ntAccessHidePanel(false); } catch (e) { }
        try { if (typeof window.ntHideSessionPolicy === 'function') window.ntHideSessionPolicy(); } catch (e) { }
        var vp = document.getElementById('ntVaultPanel'); if (vp) vp.style.display = 'none';
        try { if (typeof window.ntSyncActiveNav === 'function') window.ntSyncActiveNav(NAV_ID); } catch (e) { }
        var nav = document.getElementById(NAV_ID); if (nav) nav.classList.add('nt-active', 'is-active');
        var panel = ensurePanel();
        var rail = document.getElementById('page_leftbar');
        var left = 78;
        if (rail) { var rr = rail.getBoundingClientRect(); if (rr && rr.width > 40) left = Math.round(rr.right); }
        panel.style.left = left + 'px';
        panel.style.display = 'flex';
        load(true);
    }
    function hidePanel(clearNav) {
        state.open = false;
        stopPendingTicker();
        var panel = document.getElementById(PANEL_ID);
        if (panel) panel.style.display = 'none';
        var nav = document.getElementById(NAV_ID);
        if (nav) nav.classList.remove('nt-active', 'is-active', 'lbbuttonsel', 'lbbuttonsel2');
        if (clearNav === true) { try { if (typeof window.ntClearActiveNav === 'function') window.ntClearActiveNav(); } catch (e) { } }
    }
    window.ntSettingsShowPanel = showPanel;
    window.ntSettingsHidePanel = hidePanel;

    function load(showLoading) {
        if (showLoading) { state.loading = true; render(); }
        api('GET', null, function (err, data) {
            state.loading = false;
            if (err) { setNotice('Unable to load settings: ' + err, 'error'); render(); return; }
            state.data = data || {};
            state.retentionForm = null;
            startPendingTicker();
            render();
        });
    }

    function render() {
        var panel = document.getElementById(PANEL_ID);
        if (!panel) return;
        var body = document.getElementById('ntSettingsBody');
        if (!body) return;
        if (state.loading && !state.data) { body.innerHTML = '<div class="nt-vault-empty"><i class="fa-solid fa-spinner fa-spin"></i> Loading settings…</div>'; return; }
        var data = state.data || {};
        var tabs = [['network', 'Network', 'fa-network-wired'], ['retention', 'Retention', 'fa-hard-drive'], ['syslog', 'Syslog', 'fa-satellite-dish']];
        var html = '<div class="nt-settings-tabs-row"><div class="nt-vault-tabs">';
        tabs.forEach(function (t) {
            html += '<button type="button" class="nt-vault-tab' + (state.tab === t[0] ? ' is-active' : '') + '" data-nt-settings="tab" data-tab="' + t[0] + '"><i class="fa-solid ' + t[2] + '"></i> ' + t[1] + '</button>';
        });
        html += '</div>';
        if (state.notice) html += '<div class="nt-vault-notice ' + (state.noticeType === 'ok' ? 'is-ok' : (state.noticeType === 'error' ? 'is-error' : '')) + '">' + esc(state.notice) + '</div>';
        html += '</div><div class="nt-settings-scroll">';
        if (state.tab === 'retention') html += renderRetention(data);
        else if (state.tab === 'syslog') html += renderSyslog(data);
        else html += renderNetwork(data);
        html += '</div>';
        body.innerHTML = html;
        updatePendingCountdown();
        if (state.tab === 'syslog') {
            var active = document.activeElement;
            if (active && active.id && body.contains(active)) { /* keep focus on rerender if any */ }
        }
    }

    function networkErrorBox(data) {
        var msg = data.networkError || (data.network && data.network.error) || '';
        if (!msg) return '';
        return '<div class="nt-settings-error-banner"><i class="fa-solid fa-triangle-exclamation"></i> Host network status unavailable: ' + esc(msg) + '</div>';
    }
    function renderDnsRow(value) {
        return '<div class="nt-settings-dns-row"><input type="text" class="nt-settings-dns-input" autocomplete="off" spellcheck="false" placeholder="10.20.30.1" value="' + esc(value || '') + '"><button type="button" class="nt-settings-icon-btn" data-nt-settings="dns-remove" title="Remove DNS server"><i class="fa-solid fa-xmark"></i></button></div>';
    }
    function renderNetwork(data) {
        var n = data.network || {};
        var h = networkErrorBox(data);
        if (n.pending) {
            h += '<div class="nt-settings-banner is-warn"><i class="fa-solid fa-clock"></i> <span>Network changes are pending confirmation. Previous network settings will be restored automatically in <b data-nt-settings-pending-countdown>' + esc(Math.max(0, Math.ceil((Number(n.pending.until || 0) - Date.now()) / 1000))) + 's</b>.</span>' +
                '<span class="nt-settings-banner-actions"><button type="button" class="nt-vault-btn is-primary" data-nt-settings="network-confirm"><i class="fa-solid fa-check"></i> Keep changes</button>' +
                '<button type="button" class="nt-vault-btn is-danger" data-nt-settings="network-revert"><i class="fa-solid fa-rotate-left"></i> Revert now</button></span></div>';
        }
        h += '<div class="nt-settings-grid">';
        h += '<section class="nt-settings-card"><div class="nt-settings-card-head"><div><span class="nt-settings-eyebrow">HOST NETWORK</span><h3>Network</h3>' +
            '<p>Changes apply to the primary network interface on this NTCD host. Use the pencil icon to edit hostname or address; all changes apply together and may briefly interrupt network access.</p></div></div>';
        if (n.error) {
            h += '<div class="nt-settings-error-banner">' + esc(n.error) + '</div>';
        } else {
            var dns = (n.dns && n.dns.length) ? n.dns : [''];
            var dnsRows = '';
            dns.forEach(function (v) { dnsRows += renderDnsRow(v); });
            h += '<div class="nt-settings-kv">' +
                '<div class="nt-settings-kv-item" id="ntNetHostnameItem"><span>Hostname</span><div class="nt-settings-kv-edit"><b id="ntNetHostnameDisplay">' + esc(n.hostname || '—') + '</b><input id="ntNetHostnameInput" class="nt-settings-inline-input" type="text" autocomplete="off" spellcheck="false" value="' + esc(n.hostname || '') + '" placeholder="nt-meshcentral"><button type="button" class="nt-settings-icon-btn" data-nt-settings="edit-hostname" title="Edit hostname"><i class="fa-solid fa-pen"></i></button></div></div>' +
                '<div class="nt-settings-kv-item" id="ntNetAddressItem"><span>Address</span><div class="nt-settings-kv-edit"><b id="ntNetAddressDisplay">' + esc((n.addresses && n.addresses.join(', ')) || '—') + '</b><input id="ntNetAddressInput" class="nt-settings-inline-input" type="text" autocomplete="off" spellcheck="false" value="' + esc((n.addresses && n.addresses[0]) || '') + '" placeholder="192.0.2.10/24"><button type="button" class="nt-settings-icon-btn" data-nt-settings="edit-address" title="Edit address"><i class="fa-solid fa-pen"></i></button></div></div>' +
                '</div>';
            h += '<label class="nt-settings-field">Gateway<input id="ntSettingsGateway" type="text" autocomplete="off" spellcheck="false" value="' + esc(n.gateway || '') + '" placeholder="10.20.30.1"></label>' +
                '<div class="nt-settings-field"><div class="nt-settings-field-head"><span>DNS servers</span><button type="button" class="nt-settings-icon-btn" data-nt-settings="dns-add" title="Add DNS server"><i class="fa-solid fa-plus"></i></button></div><div id="ntSettingsDnsList" class="nt-settings-dns-list">' + dnsRows + '</div></div>' +
                '<p class="nt-settings-hint">Use + to add another DNS server box below (maximum 8). Enter a valid hostname, IPv4/CIDR address, gateway and DNS servers.</p>' +
                '<div class="nt-settings-actions"><button type="button" class="nt-vault-btn is-primary" data-nt-settings="network-apply"><i class="fa-solid fa-floppy-disk"></i> Apply</button>' +
                '<span class="nt-settings-hint">Previous network settings are restored automatically after ' + esc(Number(n.rollbackSeconds || data.rollbackSeconds || 180)) + ' seconds unless confirmed.</span></div>';
        }
        h += '</section>';

        h += '<section class="nt-settings-card"><div class="nt-settings-card-head"><div><span class="nt-settings-eyebrow">TIME SYNCHRONIZATION</span><h3>NTP servers</h3>' +
            '<p>Controls the host systemd-timesyncd configuration. Time synchronization does not interrupt remote access.</p></div></div>';
        if (n.error) {
            h += '<div class="nt-settings-error-banner">' + esc(n.error) + '</div>';
        } else {
            h += '<div class="nt-settings-kv"><div><span>NTP service</span><b>' + (n.ntpEnabled ? '<span class="nt-vault-badge is-ok">Enabled</span>' : '<span class="nt-vault-badge is-unbound">Disabled</span>') + '</b></div>' +
                '<div><span>Synchronized</span><b>' + (n.ntpSynchronized ? '<span class="nt-vault-badge is-ok">Yes</span>' : '<span class="nt-vault-badge is-stale">No</span>') + '</b></div></div>';
            h += '<label class="nt-settings-field">NTP servers<textarea id="ntSettingsNtp" rows="3" autocomplete="off" spellcheck="false" placeholder="One host name or IP address per line">' + esc((n.ntpServers || []).join('\n')) + '</textarea></label>' +
                '<p class="nt-settings-hint">Separate multiple servers with new lines or commas (maximum 8). Host names and IP addresses are accepted.</p>' +
                '<div class="nt-settings-actions"><button type="button" class="nt-vault-btn is-primary" data-nt-settings="ntp-apply"><i class="fa-solid fa-clock"></i> Save NTP servers</button></div>';
        }
        h += '</section></div>';
        return h;
    }

    function renderRetention(data) {
        var r = data.retention || {};
        var cfg = state.retentionForm || r.config || { enabled: false, recordingsDays: 90, sessionAuditDays: 90, vaultAuditDays: 180 };
        var last = r.lastRun || null;
        var h = '<div class="nt-settings-grid is-single">';
        h += '<section class="nt-settings-card"><div class="nt-settings-card-head"><div><span class="nt-settings-eyebrow">STORAGE LIFECYCLE</span><h3>Automatic storage retention</h3>' +
            '<p>Old recordings and audit history are removed by a daily worker during the 03:00 server-time hour. Disabled by default. Vault credentials and access policies are never deleted.</p></div>' +
            '<label class="nt-settings-switch"><input id="ntRetEnabled" type="checkbox"' + (cfg.enabled ? ' checked' : '') + '><span>Enable automatic retention</span></label></div>';
        if (r.error) h += '<div class="nt-settings-error-banner">' + esc(r.error) + '</div>';
        h += '<div class="nt-settings-retention-grid">' +
            '<label class="nt-settings-field"><span>Session recordings</span><input id="ntRetRecordings" type="number" min="0" max="3650" step="1" value="' + esc(cfg.recordingsDays) + '"><small>Days to keep <code>.mcrec</code> session recordings. 0 = keep forever.</small></label>' +
            '<label class="nt-settings-field"><span>Session &amp; access audit logs</span><input id="ntRetSessionAudit" type="number" min="0" max="3650" step="1" value="' + esc(cfg.sessionAuditDays) + '"><small>Days to keep MeshCentral event logs and live-session access history. 0 = keep forever.</small></label>' +
            '<label class="nt-settings-field"><span>Vault &amp; JIT audit logs</span><input id="ntRetVaultAudit" type="number" min="0" max="3650" step="1" value="' + esc(cfg.vaultAuditDays) + '"><small>Days to keep vault and JIT audit rows. Credentials, policies and grants are untouched. 0 = keep forever.</small></label>' +
            '</div>';
        h += '<div class="nt-settings-info"><i class="fa-solid fa-shield-halved"></i><span>Only expired files and audit rows are deleted. Secret material, bindings, web apps and JIT policies/grants are never removed by retention.</span></div>';
        h += '<div class="nt-settings-actions">' +
            '<button type="button" class="nt-vault-btn is-primary" data-nt-settings="retention-save"><i class="fa-solid fa-floppy-disk"></i> Save retention settings</button>' +
            '<button type="button" class="nt-vault-btn" data-nt-settings="retention-preview"><i class="fa-solid fa-magnifying-glass"></i> Preview cleanup</button>' +
            '<button type="button" class="nt-vault-btn is-danger" data-nt-settings="retention-run"><i class="fa-solid fa-broom"></i> Run cleanup now</button></div>';
        if (last) {
            var sum = last.summary || {};
            h += '<div class="nt-settings-lastrun"><div><span>Last cleanup</span><b>' + esc(fmtTime(last.at)) + '</b></div>' +
                '<div><span>Triggered by</span><b>' + esc(last.actorName || last.actor || '—') + '</b></div>' +
                '<div><span>Items removed</span><b>' + esc(sum.totalItems != null ? sum.totalItems : 0) + '</b></div>' +
                '<div><span>Bytes freed</span><b>' + esc(fmtBytes(sum.totalBytes || 0)) + '</b></div>' +
                '<div><span>Credentials deleted</span><b>0</b></div></div>';
        }
        if (state.preview) {
            var p = state.preview;
            h += '<div class="nt-settings-preview"><div class="nt-settings-preview-head"><strong>Cleanup preview</strong><span>Generated ' + esc(fmtTime(p.generatedAt)) + '</span></div>' +
                '<div class="nt-settings-preview-grid">' +
                    '<div><span>Session recordings</span><b>' + esc(p.recordings ? p.recordings.count : 0) + '</b><small>' + esc(fmtBytes(p.recordings ? p.recordings.bytes : 0)) + ' · older than ' + esc(p.recordings ? p.recordings.days : 0) + 'd</small></div>' +
                    '<div><span>Session &amp; access audit</span><b>' + esc(p.sessionAudit ? p.sessionAudit.total : 0) + '</b><small>Live ' + esc(p.sessionAudit ? p.sessionAudit.liveEvents : 0) + ' + events ' + esc(p.sessionAudit ? p.sessionAudit.meshEvents : 0) + ' · older than ' + esc(p.sessionAudit ? p.sessionAudit.days : 0) + 'd</small></div>' +
                    '<div><span>Vault &amp; JIT audit</span><b>' + esc(p.vaultAudit ? p.vaultAudit.count : 0) + '</b><small>older than ' + esc(p.vaultAudit ? p.vaultAudit.days : 0) + 'd</small></div>' +
                    '<div class="is-total"><span>Total to remove</span><b>' + esc(p.totalItems || 0) + '</b><small>' + esc(fmtBytes(p.totalBytes || 0)) + ' estimated freed</small></div>' +
                '</div></div>';
        }
        if (data.paths) {
            h += '<div class="nt-settings-paths"><div><span>Recordings directory</span><code>' + esc(data.paths.recordings || '') + '</code></div>' +
                '<div><span>Live session audit</span><code>' + esc(data.paths.liveAudit || '') + '</code></div>' +
                '<div><span>Vault database</span><code>' + esc(data.paths.vaultDb || '') + '</code></div>' +
                '<div><span>MeshCentral events</span><code>' + esc(data.paths.eventsDb || '') + '</code></div></div>';
        }
        h += '</section></div>';
        return h;
    }

    function renderSyslog(data) {
        var s = data.syslog || {};
        var dests = s.destinations || [];
        var catsMeta = s.categories || [];
        if (catsMeta.length === 0) {
            catsMeta = [
                { id: 'system', label: 'System & Security', hint: 'Sign-ins, account changes, server and settings events' },
                { id: 'device', label: 'Device & Session', hint: 'Device changes, connections and recordings' },
                { id: 'vault', label: 'Vault', hint: 'Credential changes, reveals, uses and rotations' },
                { id: 'jit', label: 'JIT', hint: 'Access policies, requests, approvals and reviews' }
            ];
        }
        var f = state.syslogForm || defaultSyslogForm();
        var h = '';
        if (s.error) h += '<div class="nt-settings-error-banner">' + esc(s.error) + '</div>';
        h += '<div class="nt-settings-grid">';
        h += '<section class="nt-settings-card"><div class="nt-settings-card-head"><div><span class="nt-settings-eyebrow">EVENT FORWARDING</span><h3>Syslog destinations</h3>' +
            '<p>Send selected event categories to remote syslog collectors over UDP or TCP (RFC 5424 style with a JSON payload).</p></div>' +
            '<button type="button" class="nt-vault-btn is-primary" data-nt-settings="syslog-new"><i class="fa-solid fa-plus"></i> New destination</button></div>';
        if (dests.length === 0) {
            h += '<div class="nt-settings-empty"><i class="fa-solid fa-satellite-dish"></i><strong>No syslog destinations configured</strong><p>Add a collector on the right to start forwarding selected event categories.</p></div>';
        } else {
            h += '<div class="nt-settings-table-wrap"><table class="nt-vault-table nt-settings-syslog-table"><thead><tr><th>Name</th><th>Destination</th><th>Transport</th><th>Events</th><th>Status</th><th></th></tr></thead><tbody>';
            dests.forEach(function (d) {
                var catLabels = (d.categories || []).map(function (id) {
                    for (var i = 0; i < catsMeta.length; i++) { if (catsMeta[i].id === id) return catsMeta[i].label; }
                    return id;
                }).join(', ');
                h += '<tr><td><strong>' + esc(d.name) + '</strong></td><td><code>' + esc(d.host) + ':' + esc(d.port) + '</code></td><td>' + esc(String(d.transport || 'udp').toUpperCase()) + '</td><td class="nt-settings-cats">' + esc(catLabels || '—') + '</td>' +
                    '<td>' + (d.enabled ? '<span class="nt-vault-badge is-ok">Enabled</span>' : '<span class="nt-vault-badge is-unbound">Disabled</span>') + '</td>' +
                    '<td class="nt-settings-row-actions">' +
                        '<button type="button" class="nt-vault-btn" data-nt-settings="syslog-edit" data-id="' + esc(d.id) + '">Edit</button> ' +
                        '<button type="button" class="nt-vault-btn" data-nt-settings="syslog-test" data-id="' + esc(d.id) + '">Test</button> ' +
                        '<button type="button" class="nt-vault-btn is-danger" data-nt-settings="syslog-delete" data-id="' + esc(d.id) + '">Delete</button>' +
                    '</td></tr>';
            });
            h += '</tbody></table></div>';
        }
        h += '</section>';

        h += '<section class="nt-settings-card"><div class="nt-settings-card-head"><div><span class="nt-settings-eyebrow">' + (f.id ? 'EDIT DESTINATION' : 'NEW DESTINATION') + '</span><h3>' + (f.id ? 'Edit syslog destination' : 'Add syslog destination') + '</h3>' +
            '<p>Choose which event categories are forwarded to this destination. A destination can be saved disabled and enabled later.</p></div></div>';
        h += '<div class="nt-settings-form-grid">' +
            '<label class="nt-settings-field"><span>Name</span><input id="ntSyslogName" type="text" maxlength="80" autocomplete="off" value="' + esc(f.name || '') + '" placeholder="For example: Main SIEM"></label>' +
            '<label class="nt-settings-field"><span>Host / IP address</span><input id="ntSyslogHost" type="text" maxlength="253" autocomplete="off" spellcheck="false" value="' + esc(f.host || '') + '" placeholder="10.20.30.50 or siem.example.local"></label>' +
            '<label class="nt-settings-field"><span>Port</span><input id="ntSyslogPort" type="number" min="1" max="65535" step="1" value="' + esc(f.port || 514) + '"></label>' +
            '<label class="nt-settings-field"><span>Transport</span><select id="ntSyslogTransport"><option value="udp"' + (String(f.transport || 'udp') === 'udp' ? ' selected' : '') + '>UDP</option><option value="tcp"' + (String(f.transport || 'udp') === 'tcp' ? ' selected' : '') + '>TCP</option></select></label>' +
            '</div>';
        h += '<label class="nt-settings-switch"><input id="ntSyslogEnabled" type="checkbox"' + (f.enabled ? ' checked' : '') + '><span>Destination enabled</span></label>';
        h += '<div class="nt-settings-cats-block"><div class="nt-settings-cats-title">Event categories</div>';
        catsMeta.forEach(function (c) {
            var checked = (f.categories || []).indexOf(c.id) >= 0 ? ' checked' : '';
            h += '<label class="nt-settings-cat-row"><input type="checkbox" data-nt-settings-syslog-cat value="' + esc(c.id) + '"' + checked + '><span><strong>' + esc(c.label) + '</strong><small>' + esc(c.hint || '') + '</small></span></label>';
        });
        h += '</div>';
        h += '<div class="nt-settings-actions">' +
            '<button type="button" class="nt-vault-btn is-primary" data-nt-settings="syslog-save"><i class="fa-solid fa-floppy-disk"></i> ' + (f.id ? 'Update destination' : 'Add destination') + '</button>' +
            (f.id ? '<button type="button" class="nt-vault-btn" data-nt-settings="syslog-cancel-edit">Cancel edit</button>' : '') +
            '</div>';
        h += '<div class="nt-settings-info"><i class="fa-solid fa-circle-info"></i><span>Syslog messages use facility local0 and include the host name, category, action, actor and JSON details. Use <b>Test</b> on a saved destination to verify connectivity.</span></div>';
        h += '</section></div>';
        return h;
    }

    function onPanelClick(event) {
        var el = event.target;
        while (el && el !== event.currentTarget) {
            if (el.getAttribute && el.getAttribute('data-nt-settings')) break;
            el = el.parentNode;
        }
        if (!el || el === event.currentTarget) return;
        var action = el.getAttribute('data-nt-settings');
        if (action === 'close') { hidePanel(true); return; }
        if (action === 'refresh') { setNotice('Refreshing…', ''); load(true); return; }
        if (action === 'tab') {
            state.tab = el.getAttribute('data-tab') || 'network';
            setNotice('');
            render();
            return;
        }
        if (action === 'edit-hostname' || action === 'edit-address') {
            var item = document.getElementById(action === 'edit-hostname' ? 'ntNetHostnameItem' : 'ntNetAddressItem');
            if (!item) return;
            var editing = item.classList.toggle('is-editing');
            el.classList.toggle('is-active', editing);
            if (editing) {
                var input = item.querySelector('.nt-settings-inline-input');
                if (input) { input.focus(); try { input.select(); } catch (eSelect) { } }
            }
            return;
        }
        if (action === 'dns-add') {
            var dnsList = document.getElementById('ntSettingsDnsList');
            if (!dnsList) return;
            if (dnsList.querySelectorAll('.nt-settings-dns-row').length >= 8) { showNoticeOnly('Maximum 8 DNS servers.', 'error'); return; }
            var row = document.createElement('div');
            row.className = 'nt-settings-dns-row';
            row.innerHTML = '<input type="text" class="nt-settings-dns-input" autocomplete="off" spellcheck="false" placeholder="10.20.30.1"><button type="button" class="nt-settings-icon-btn" data-nt-settings="dns-remove" title="Remove DNS server"><i class="fa-solid fa-xmark"></i></button>';
            dnsList.appendChild(row);
            var newInput = row.querySelector('input');
            if (newInput) newInput.focus();
            return;
        }
        if (action === 'dns-remove') {
            var dnsRow = el;
            while (dnsRow && dnsRow !== event.currentTarget && (!dnsRow.classList || !dnsRow.classList.contains('nt-settings-dns-row'))) dnsRow = dnsRow.parentNode;
            if (!dnsRow || dnsRow === event.currentTarget) return;
            var dnsParent = dnsRow.parentNode;
            if (!dnsParent) return;
            if (dnsParent.querySelectorAll('.nt-settings-dns-row').length <= 1) {
                var onlyInput = dnsRow.querySelector('input');
                if (onlyInput) { onlyInput.value = ''; onlyInput.focus(); }
                return;
            }
            dnsParent.removeChild(dnsRow);
            return;
        }
        if (state.busy) return;
        if (action === 'network-apply') {
            var gwEl = document.getElementById('ntSettingsGateway');
            var gw = String(gwEl ? gwEl.value : '').trim();
            var dns = [];
            Array.prototype.forEach.call(document.querySelectorAll('#ntSettingsDnsList .nt-settings-dns-input'), function (inp) {
                var v = String(inp.value || '').trim();
                if (v) dns.push(v);
            });
            var host = String((document.getElementById('ntNetHostnameInput') || {}).value || '').trim();
            var address = String((document.getElementById('ntNetAddressInput') || {}).value || '').trim();
            if (!host) { showNoticeOnly('Hostname is required.', 'error'); return; }
            if (!address) { showNoticeOnly('Address is required.', 'error'); return; }
            if (!gw) { showNoticeOnly('Gateway is required.', 'error'); return; }
            if (dns.length === 0) { showNoticeOnly('Add at least one DNS server.', 'error'); return; }
            var rbSec = Number((state.data && state.data.network && state.data.network.rollbackSeconds) || 180);
            if (!window.confirm('Apply hostname ' + host + ', address ' + address + ', gateway ' + gw + ' and ' + dns.length + ' DNS server(s) to this host? Network access may briefly interrupt; if you lose connectivity, previous settings will be restored automatically in ' + rbSec + ' seconds.')) return;
            state.busy = true; showNoticeOnly('Applying network settings…', '');
            api('POST', { action: 'network-apply', gateway: gw, dns: dns, hostname: host, address: address }, function (err, res) {
                state.busy = false;
                if (err) {
                    showNoticeOnly('Network apply failed or connection was interrupted: ' + err + '. Automatic rollback will restore previous settings if you cannot confirm.', 'error');
                    if (state.open && /timed out|interrupted|network error/i.test(String(err))) window.setTimeout(function () { load(false); }, 4000);
                    return;
                }
                state.data = res.state || state.data;
                setNotice('Network settings applied. Click Keep changes before the rollback timer expires.', 'ok');
                startPendingTicker();
                render();
            });
            return;
        }
        if (action === 'network-confirm') {
            state.busy = true; setNotice('Confirming network changes…', '');
            api('POST', { action: 'network-confirm' }, function (err, res) {
                state.busy = false;
                if (err) { setNotice('Confirm failed: ' + err, 'error'); render(); return; }
                state.data = res.state || state.data;
                stopPendingTicker();
                setNotice('Network changes confirmed and kept.', 'ok');
                render();
            });
            return;
        }
        if (action === 'network-revert') {
            if (!window.confirm('Restore the previous network settings now?')) return;
            state.busy = true; setNotice('Restoring previous network settings…', '');
            api('POST', { action: 'network-revert' }, function (err, res) {
                state.busy = false;
                if (err) { setNotice('Revert failed: ' + err, 'error'); render(); return; }
                state.data = res.state || state.data;
                stopPendingTicker();
                setNotice('Previous network settings restored.', 'ok');
                render();
            });
            return;
        }
        if (action === 'ntp-apply') {
            var servers = listFromText((document.getElementById('ntSettingsNtp') || {}).value || '');
            if (servers.length === 0) { setNotice('Add at least one NTP server.', 'error'); render(); return; }
            state.busy = true; setNotice('Saving NTP servers…', '');
            api('POST', { action: 'ntp-apply', servers: servers }, function (err, res) {
                state.busy = false;
                if (err) { setNotice('NTP save failed: ' + err, 'error'); render(); return; }
                state.data = res.state || state.data;
                setNotice('NTP servers saved.', 'ok');
                render();
            });
            return;
        }
        if (action === 'retention-save') {
            var cfg = readRetentionForm();
            for (var k in cfg) { if (k !== 'enabled' && (!Number.isInteger(cfg[k]) || cfg[k] < 0 || cfg[k] > 3650)) { setNotice('Retention days must be whole numbers from 0 to 3650.', 'error'); render(); return; } }
            state.busy = true; setNotice('Saving retention settings…', '');
            api('POST', { action: 'retention-save', config: cfg }, function (err, res) {
                state.busy = false;
                if (err) { setNotice('Retention save failed: ' + err, 'error'); render(); return; }
                state.data = res.state || state.data;
                state.retentionForm = cfg;
                setNotice('Retention settings saved.', 'ok');
                render();
            });
            return;
        }
        if (action === 'retention-preview') {
            var pcfg = readRetentionForm();
            state.busy = true; setNotice('Calculating cleanup preview…', '');
            api('POST', { action: 'retention-preview', config: pcfg }, function (err, res) {
                state.busy = false;
                if (err) { setNotice('Preview failed: ' + err, 'error'); render(); return; }
                state.preview = res.preview || null;
                state.retentionForm = pcfg;
                setNotice('Preview generated for the current form values.', 'ok');
                render();
            });
            return;
        }
        if (action === 'retention-run') {
            if (!window.confirm('Run retention cleanup now? This permanently deletes recordings and audit rows older than the saved retention periods. Vault credentials are never deleted.')) return;
            state.busy = true; setNotice('Running retention cleanup…', '');
            api('POST', { action: 'retention-run' }, function (err, res) {
                state.busy = false;
                if (err) { setNotice('Cleanup failed: ' + err, 'error'); render(); return; }
                state.data = res.state || state.data;
                state.preview = null;
                state.retentionForm = null;
                var sum = (res.result || {});
                setNotice('Cleanup complete: removed ' + (sum.totalItems || 0) + ' item(s), freeing ' + fmtBytes(sum.totalBytes || 0) + '.', 'ok');
                render();
            });
            return;
        }
        if (action === 'syslog-new') {
            state.syslogForm = defaultSyslogForm();
            render();
            return;
        }
        if (action === 'syslog-cancel-edit') {
            state.syslogForm = defaultSyslogForm();
            render();
            return;
        }
        if (action === 'syslog-edit') {
            var editId = Number(el.getAttribute('data-id'));
            var list = (state.data && state.data.syslog && state.data.syslog.destinations) || [];
            var dest = null;
            for (var i = 0; i < list.length; i++) { if (Number(list[i].id) === editId) { dest = list[i]; break; } }
            if (!dest) return;
            state.syslogForm = { id: dest.id, name: dest.name || '', host: dest.host || '', port: dest.port || 514, transport: dest.transport || 'udp', enabled: dest.enabled !== false, categories: (dest.categories || []).slice() };
            render();
            return;
        }
        if (action === 'syslog-save') {
            var form = readSyslogForm();
            if (!form.name) { setNotice('Destination name is required.', 'error'); render(); return; }
            if (!form.host) { setNotice('Syslog host or IP address is required.', 'error'); render(); return; }
            if (!Number.isInteger(form.port) || form.port < 1 || form.port > 65535) { setNotice('Port must be a whole number from 1 to 65535.', 'error'); render(); return; }
            if (!form.categories || form.categories.length === 0) { setNotice('Select at least one event category.', 'error'); render(); return; }
            var payload = { name: form.name, host: form.host, port: form.port, transport: form.transport, enabled: form.enabled, categories: form.categories };
            if (form.id) payload.id = form.id;
            state.busy = true; setNotice('Saving syslog destination…', '');
            api('POST', { action: 'syslog-save', destination: payload }, function (err, res) {
                state.busy = false;
                if (err) { setNotice('Syslog save failed: ' + err, 'error'); render(); return; }
                state.data.syslog.destinations = res.destinations || ((state.data.syslog || {}).destinations || []);
                state.syslogForm = defaultSyslogForm();
                setNotice('Syslog destination saved.', 'ok');
                render();
            });
            return;
        }
        if (action === 'syslog-delete') {
            var delId = Number(el.getAttribute('data-id'));
            var dlist = (state.data && state.data.syslog && state.data.syslog.destinations) || [];
            var ddest = null;
            for (var j = 0; j < dlist.length; j++) { if (Number(dlist[j].id) === delId) { ddest = dlist[j]; break; } }
            if (!ddest) return;
            if (!window.confirm('Delete syslog destination "' + ddest.name + '"? Event forwarding to it stops immediately.')) return;
            state.busy = true; setNotice('Deleting syslog destination…', '');
            api('POST', { action: 'syslog-delete', id: delId }, function (err, res) {
                state.busy = false;
                if (err) { setNotice('Delete failed: ' + err, 'error'); render(); return; }
                state.data.syslog.destinations = res.destinations || [];
                if (state.syslogForm && Number(state.syslogForm.id) === delId) state.syslogForm = defaultSyslogForm();
                setNotice('Syslog destination deleted.', 'ok');
                render();
            });
            return;
        }
        if (action === 'syslog-test') {
            var testId = Number(el.getAttribute('data-id'));
            state.busy = true; setNotice('Sending test syslog event…', '');
            api('POST', { action: 'syslog-test', id: testId }, function (err) {
                state.busy = false;
                if (err) { setNotice(err, 'error'); render(); return; }
                setNotice('Test syslog event sent.', 'ok');
                render();
            });
            return;
        }
    }

    function hookGo() {
        if ((window.__ntSettingsGoHooked === true) || (typeof window.go !== 'function')) return;
        window.__ntSettingsGoHooked = true;
        var prev = window.go;
        window.go = function () {
            try { hidePanel(false); } catch (e) { }
            return prev.apply(this, arguments);
        };
    }
    function bindCloseOn(id) {
        var el = document.getElementById(id);
        if (el && el.getAttribute('data-nt-settings-close-bound') !== '1') {
            el.setAttribute('data-nt-settings-close-bound', '1');
            el.addEventListener('click', function () { hidePanel(false); }, false);
        }
    }
    function install() {
        if (!document.body || document.body.classList.contains('login')) return;
        if (!isFullAdmin()) return;
        hookGo();
        var nav = document.getElementById(NAV_ID);
        if (!nav) {
            var ref = document.getElementById('LeftMenuAccess') || document.getElementById('LeftMenuVault') || document.getElementById('LeftMenuLiveSessions');
            if (!ref || !ref.parentNode) return;
            nav = document.createElement('a');
            nav.id = NAV_ID;
            nav.className = 'nav-link text-center text-white';
            nav.href = '#';
            nav.title = 'Settings';
            nav.setAttribute('aria-label', 'Settings');
            nav.innerHTML = '<i class="fa-solid fa-gear me-2"></i>';
            ref.parentNode.insertBefore(nav, ref.nextSibling);
        }
        if (nav.getAttribute('data-nt-settings-bound') !== '1') {
            nav.setAttribute('data-nt-settings-bound', '1');
            nav.addEventListener('click', function (event) { event.preventDefault(); showPanel(); });
            nav.addEventListener('keydown', function (event) { if ((event.key === 'Enter') || (event.key === ' ')) { event.preventDefault(); showPanel(); } });
        }
        ['LeftMenuMyDevices', 'LeftMenuMyAccount', 'LeftMenuMyEvents', 'LeftMenuMyFiles', 'LeftMenuMyUsers', 'LeftMenuMyServer', 'LeftMenuRecordedEvents', 'LeftMenuSessionPolicy', 'LeftMenuLiveSessions', 'LeftMenuVault', 'LeftMenuAccess'].forEach(bindCloseOn);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
    else install();
    window.setInterval(install, 250);
}());

/* Connect appearance: shared preference; operator theme is rolled out first. */
(function installConnectAppearance() {
    'use strict';
    var key = 'connect-ui-appearance';
    var dark = false;
    try { dark = localStorage.getItem(key) === 'dark'; } catch (ignore) { }
    function apply() {
        document.body.classList.toggle('nt-connect-dark', dark);
        var button = document.getElementById('ntConnectAppearance');
        if (!button) return;
        button.textContent = dark ? 'Light' : 'Dark';
        button.setAttribute('aria-label', dark ? 'Switch to light appearance' : 'Switch to dark appearance');
        button.setAttribute('aria-pressed', dark ? 'true' : 'false');
    }
    function mount() {
        var header = document.querySelector('#masthead .masthead-right');
        if (!header || document.getElementById('ntConnectAppearance')) return;
        var button = document.createElement('button');
        button.id = 'ntConnectAppearance';
        button.type = 'button';
        button.addEventListener('click', function () {
            dark = !dark;
            try { localStorage.setItem(key, dark ? 'dark' : 'light'); } catch (ignore) { }
            apply();
        });
        header.insertBefore(button, header.firstChild);
        apply();
    }
    function start() {
        if (!document.body || document.body.classList.contains('login')) return;
        apply();
        mount();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
}());

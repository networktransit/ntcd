'use strict';
// Creates the first full administrator in the MeshCentral NDJSON database.
// Run as the ntadmin service user while MeshCentral is stopped.
// The account is deliberately created without otpsecret so that the first
// interactive login is forced through the MFA enrollment flow.
const path = require('path');

const dbPath = process.env.NTCD_DB_PATH || '/opt/meshcentral/meshcentral-data/meshcentral.db';
const meshRoot = process.env.NTCD_MESHCENTRAL_DIR || '/opt/meshcentral/node_modules/meshcentral';
const email = String(process.env.NTCD_ADMIN_EMAIL || '').trim().toLowerCase();
const password = String(process.env.NTCD_ADMIN_PASSWORD || '');
const realname = String(process.env.NTCD_ADMIN_NAME || 'Administrator').trim();

if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    console.error('NTCD_ADMIN_EMAIL must be a valid email address.');
    process.exit(1);
}
if (password.length <= 12 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    console.error('NTCD_ADMIN_PASSWORD does not meet the strong password policy.');
    process.exit(1);
}

let Datastore, passLib;
try {
    const resolvePaths = [meshRoot, '/opt/meshcentral'];
    Datastore = require(require.resolve('@seald-io/nedb', { paths: resolvePaths }));
    passLib = require(path.join(meshRoot, 'pass'));
} catch (e) {
    console.error('Unable to load MeshCentral modules: ' + (e && e.message ? e.message : e));
    process.exit(1);
}

const userId = 'user//' + email;
const db = new Datastore({ filename: dbPath, autoload: true });

db.findOne({ _id: userId }, function (err, existing) {
    if (err) {
        console.error('Database error: ' + err.message);
        process.exit(1);
    }
    if (existing) {
        console.error('An account already exists for ' + email + '. Refusing to overwrite it.');
        process.exit(1);
    }
    passLib.hash(password, function (hashErr, salt, hash) {
        if (hashErr) {
            console.error('Unable to hash password: ' + (hashErr.message || hashErr));
            process.exit(1);
        }
        const now = Math.floor(Date.now() / 1000);
        const user = {
            _id: userId,
            type: 'user',
            name: email,
            email: email,
            emailVerified: true,
            domain: '',
            realname: realname || 'Administrator',
            creation: now,
            salt: salt,
            hash: hash,
            siteadmin: 4294967295,
            links: {}
        };
        db.insert(user, function (insertErr) {
            if (insertErr) {
                console.error('Unable to create administrator: ' + (insertErr.message || insertErr));
                process.exit(1);
            }
            console.log('Created first full administrator: ' + email + ' (MFA enrollment required at first login)');
            process.exit(0);
        });
    }, 0);
});

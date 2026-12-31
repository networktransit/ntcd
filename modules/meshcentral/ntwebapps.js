// NTCD web application catalog: name + upstream URL entries used by the
// authenticated reverse proxy. Stored as JSON next to the NTCD policy data.
'use strict';

const fs = require('fs');
const path = require('path');

function file(datapath) { return path.join(datapath, 'ntwebapps.json'); }

function load(datapath) {
    try {
        const data = JSON.parse(fs.readFileSync(file(datapath), 'utf8'));
        if (data && Array.isArray(data.apps)) return data;
    } catch (e) { }
    return { apps: [] };
}

function save(datapath, data) {
    const target = file(datapath);
    const tmp = target + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, target);
}

module.exports = { load: load, save: save };

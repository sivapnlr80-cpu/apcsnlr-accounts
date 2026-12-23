const COLS = ['id', 'd', 's', 'h', 'p', 'c', 'b', 'k', 'x', 'm', 'enc', 'by', 'at'];
const DATA = COLS.indexOf('by');

function setup() {
  const ss = SpreadsheetApp.getActive();
  const make = (name, head) => {
    if (!ss.getSheetByName(name)) ss.insertSheet(name).appendRow(head).setFrozenRows(1);
  };
  make('Entries', COLS);
  make('Diary', ['id', 'data', 'by', 'at']);
  make('Users', ['email', 'role (admin / editor / viewer)']);
  make('Config', ['key', 'value']);
  make('Audit', ['time', 'email', 'action', 'details']);
  const users = ss.getSheetByName('Users');
  if (users.getLastRow() < 2) users.appendRow([Session.getEffectiveUser().getEmail(), 'admin']);
}

function doPost(ev) {
  try {
    const req = JSON.parse(ev.postData.contents);
    const email = verify(req.token);
    const role = email && roleOf(email);
    if (!email) return reply({ error: 'auth' });
    if (!role) return reply({ error: 'No access for ' + email });
    if (req.action === 'load') {
      return reply({ email: email, role: role, config: getConfig(), entries: readEntries(), diary: readDiary() });
    }
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      if (req.action === 'save' && role !== 'viewer') saveEntries(req.entries, email);
      else if (req.action === 'diary' && role !== 'viewer') saveDiary(req.rows, email);
      else if (req.action === 'config' && role === 'admin') saveConfig(req.config, email);
      else return reply({ error: 'Not allowed' });
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }
    return reply({ ok: true });
  } catch (e) {
    return reply({ error: e.message });
  }
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function verify(token) {
  if (!token) return null;
  const cache = CacheService.getScriptCache();
  const hash = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  const hit = cache.get(hash);
  if (hit) return hit;
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return null;
  const t = JSON.parse(res.getContentText());
  const clientId = typeof CLIENT_ID !== 'undefined' ? CLIENT_ID : PropertiesService.getScriptProperties().getProperty('CLIENT_ID');
  const left = Number(t.exp) - Math.floor(Date.now() / 1000);
  if (!clientId || t.aud !== clientId || String(t.email_verified) !== 'true' || left <= 0) return null;
  const email = t.email.toLowerCase();
  cache.put(hash, email, Math.min(left, 300));
  return email;
}

const sheet = (name) => SpreadsheetApp.getActive().getSheetByName(name);
const safe = (v) => (typeof v === 'string' && v !== '' ? "'" + v : v);

function roleOf(email) {
  const row = sheet('Users').getDataRange().getValues().slice(1)
    .find((r) => String(r[0]).trim().toLowerCase() === email);
  const role = row && String(row[1]).trim().toLowerCase();
  return ['admin', 'editor', 'viewer'].indexOf(role) >= 0 ? role : null;
}

function getConfig() {
  const out = {};
  sheet('Config').getDataRange().getValues().slice(1).forEach((r) => (out[r[0]] = JSON.parse(r[1])));
  return out;
}

function saveConfig(patch, email) {
  const sh = sheet('Config');
  const keys = sh.getDataRange().getValues().map((r) => r[0]);
  Object.keys(patch).forEach((k) => {
    if (['open', 'heads', 'lock', 'enc', 'diary'].indexOf(k) < 0) return;
    if (k === 'enc' && (keys.indexOf('enc') >= 0 || sheet('Entries').getLastRow() > 1 || sheet('Diary').getLastRow() > 1)) throw new Error('Encryption cannot be changed');
    const i = keys.indexOf(k);
    const row = [k, safe(JSON.stringify(patch[k]))];
    if (i < 0) sh.appendRow(row);
    else sh.getRange(i + 1, 1, 1, 2).setValues([row]);
    audit(email, 'config', k + ' ' + JSON.stringify(patch[k]));
  });
}

function readEntries() {
  return sheet('Entries').getDataRange().getValues().slice(1).map((r) => {
    const o = {};
    COLS.slice(0, DATA).forEach((c, i) => (o[c] = r[i]));
    return o;
  });
}

function saveEntries(list, email) {
  const sh = sheet('Entries');
  const data = sh.getDataRange().getValues();
  const index = {};
  data.forEach((r, i) => (index[r[0]] = i));
  const config = getConfig();
  const lockDate = config.lock || '';
  const logs = [];
  list.forEach((e) => {
    if (!/^[\w-]{1,40}$/.test(e.id) || !/^\d{4}-\d{2}-\d{2}$/.test(e.d)) throw new Error('Bad entry');
    if (config.enc ? !e.enc : !(['R', 'P'].indexOf(e.s) >= 0 && Number(e.c) >= 0 && Number(e.b) >= 0)) throw new Error('Bad entry');
    const i = index[e.id];
    const old = i === undefined ? null : data[i];
    const row = COLS.map((c) => safe(e[c] === undefined ? '' : e[c]));
    row[DATA] = email;
    row[DATA + 1] = new Date();
    const same = old && COLS.slice(0, DATA).every((c, j) => String(old[j]) === String(e[c] === undefined ? '' : e[c]));
    if (same) return;
    if (lockDate && (e.d <= lockDate || (old && old[1] <= lockDate))) throw new Error('Books are locked up to ' + lockDate);
    if (old) data[i] = row.map((v) => (typeof v === 'string' && v[0] === "'" ? v.slice(1) : v));
    else {
      index[e.id] = data.length;
      data.push(row.map((v) => (typeof v === 'string' && v[0] === "'" ? v.slice(1) : v)));
    }
    const details = old ? JSON.stringify(old.slice(0, DATA)) : e.id;
    logs.push([new Date(), safe(email), old ? (e.x ? 'delete' : 'update') : 'add', safe(details.slice(0, 2000))]);
  });
  if (data.length > 1) {
    const body = data.slice(1).map((r) => r.map(safe));
    if (data.length > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), data.length - sh.getMaxRows());
    sh.getRange(2, 1, body.length, COLS.length).setValues(body);
  }
  appendAudit(logs);
}

function readDiary() {
  return sheet('Diary').getDataRange().getValues().slice(1).map((r) => ({ id: r[0], data: r[1] }));
}

function saveDiary(list, email) {
  const sh = sheet('Diary');
  const data = sh.getDataRange().getValues();
  const index = {};
  data.forEach((r, i) => (index[r[0]] = i));
  const encrypted = !!getConfig().enc;
  const logs = [];
  list.forEach((r) => {
    if (!/^[\w-]{1,40}$/.test(r.id) || typeof r.data !== 'string' || r.data.length > 5000 || (r.data[0] === '{') === encrypted) throw new Error('Bad diary row');
    const i = index[r.id] === undefined ? (index[r.id] = data.length) : index[r.id];
    logs.push([new Date(), safe(email), 'diary', safe(data[i] ? r.id + ' was ' + data[i][1] : r.id)]);
    data[i] = [r.id, r.data, email, new Date()];
  });
  if (data.length > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), data.length - sh.getMaxRows());
  if (data.length > 1) sh.getRange(2, 1, data.length - 1, 4).setValues(data.slice(1).map((r) => r.map(safe)));
  appendAudit(logs);
}

function appendAudit(logs) {
  if (!logs.length) return;
  const sh = sheet('Audit');
  const last = sh.getLastRow();
  const short = last + logs.length - sh.getMaxRows();
  if (short > 0) sh.insertRowsAfter(sh.getMaxRows(), short);
  sh.getRange(last + 1, 1, logs.length, 4).setValues(logs);
}

function audit(email, action, details) {
  sheet('Audit').appendRow([new Date(), safe(email), action, safe(details.slice(0, 2000))]);
}

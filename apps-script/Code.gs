const COLS = ['id', 'd', 's', 'h', 'p', 'c', 'b', 'k', 'x', 'm', 'enc', 'by', 'at'];
const DATA = COLS.indexOf('by');
// x of an entry: 0 in the accounts, 1 deleted, 2 made by a Maker and waiting for an admin to pass it.
const X = COLS.indexOf('x');
const WAITING = 2;
const ROLES = ['admin', 'editor', 'maker', 'viewer', 'reader', 'employee'];
// Built-in heads for the employees' summary (types as in docs/app.js).
const INCOME = ['diary', 'diary_old', 'sale', 'sale_diary', 'rent_room', 'rent_apgb', 'interest', 'other_income'];
const EXPENSE = ['contingent', 'meeting', 'transport', 'felicitation', 'diary_dues', 'bags', 'rent_share', 'electricity', 'property_tax', 'prof_tax', 'maintenance'];
const NOT_YEARLY = ['ncub', 'apgb', 'fd', 'debtors', 'creditors'];

function setup() {
  const ss = SpreadsheetApp.getActive();
  const make = (name, head) => {
    if (!ss.getSheetByName(name)) ss.insertSheet(name).appendRow(head).setFrozenRows(1);
  };
  make('Entries', COLS);
  make('Diary', ['id', 'data', 'by', 'at']);
  make('Users', ['email', 'role (admin / editor / maker / viewer = EC member / reader = Viewer / employee = Member)']);
  make('Config', ['key', 'value']);
  make('Audit', ['time', 'email', 'action', 'details']);
  const users = ss.getSheetByName('Users');
  if (users.getLastRow() < 2) users.appendRow([Session.getEffectiveUser().getEmail(), 'admin']);
}

function doPost(ev) {
  try {
    const req = JSON.parse(ev.postData.contents);
    if (req.action === 'logout') {
      withLock(() => endLogin(req.sid));
      return reply({ ok: true });
    }
    // Public: the home page shows these to visitors who are not signed in.
    if (req.action === 'events') return reply({ events: getConfig().events || [] });
    if (req.action === 'image') return reply({ data: readMedia(req.id) });
    if (req.action === 'desk') return reply(desk(req));
    const email = req.device ? deviceEmail(req.device) : verify(req.token);
    const role = email && (roleOf(email) || 'guest');
    if (!email) return reply({ error: 'auth' });
    if (req.action === 'login') return reply({ sid: withLock(() => startLogin(email, role)) });
    if (req.action === 'load') return reply(loadFor(email, role));
    if (role === 'guest') {
      if (req.action !== 'request') return reply({ error: 'Not allowed' });
      withLock(() => saveRequest(req, email));
      return reply({ ok: true });
    }
    if (role === 'employee' && ['enroll', 'unenroll'].indexOf(req.action) < 0) return reply({ error: 'Not allowed' });
    const canWrite = role === 'admin' || role === 'editor';
    // A Maker adds entries and heads only, and may correct what that Maker entered.
    const maker = role === 'maker';
    // Everything that changes the books, or who may change them, needs the passphrase. News and events do not.
    const guarded = ['save', 'pass', 'head', 'diary', 'user', 'decrypt', 'clearlog'].indexOf(req.action) >= 0 || (req.action === 'passkey' && req.op === 'add') || (req.action === 'config' && Object.keys(req.config || {}).some((k) => k !== 'events'));
    if (guarded && !pinOk(req.pass, email)) return reply({ error: 'Wrong passphrase' });
    if (req.action === 'pin' && !pinOk(req.old)) return reply({ error: 'Wrong previous passphrase' });
    if (req.action === 'enroll' && req.device) return reply({ error: 'Not allowed' });
    if (req.action === 'aiuse') return reply(role === 'admin' ? aiUse() : { error: 'Not allowed' });
    if (req.action === 'telegram') return reply(role === 'admin' ? telegram(req, email) : { error: 'Not allowed' });
    if (req.action === 'passkey' && !(canWrite || maker)) return reply({ error: 'Not allowed' });
    if (req.action === 'passkey' && req.op === 'challenge') return reply({ challenge: newChallenge(email) });
    // One passkey check covers the next few minutes, as typing the passphrase does on the page.
    const grant = guarded && req.pass && typeof req.pass === 'object' ? newGrant(email) : undefined;
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    let device, id;
    try {
      if (req.action === 'enroll') device = enroll(email);
      else if (req.action === 'unenroll') dropDevices((r) => r[0] === sha(String(req.device)));
      else if (req.action === 'save' && (canWrite || maker)) saveEntries(req.entries, email, maker);
      else if (req.action === 'passkey') savePasskey(req, email, role);
      else if (req.action === 'pass' && role === 'admin') passEntries(req, email);
      else if (req.action === 'head' && (role === 'admin' || maker)) saveHead(req.head, email, maker);
      else if (req.action === 'diary' && canWrite) saveDiary(req.rows, email);
      else if (req.action === 'config' && role === 'admin') saveConfig(req.config, email);
      else if (req.action === 'user' && role === 'admin') saveUser(req, email);
      else if (req.action === 'meeting' && role === 'admin') saveMeeting(req, email);
      else if (req.action === 'decline' && role === 'admin') declineRequest(req, email);
      else if (req.action === 'pin' && role === 'admin') savePin(req.pin, email);
      else if (req.action === 'decrypt' && role === 'admin') decrypt(req, email);
      else if (req.action === 'clearlog' && role === 'admin') clearLogins(email);
      else if (req.action === 'media' && role === 'admin') id = saveMedia(req.data);
      else return reply({ error: 'Not allowed' });
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }
    return reply({ ok: true, device: device, id: id, grant: grant });
  } catch (e) {
    return reply({ error: e.message });
  }
}

// Each role is sent only what it may see; the page cannot be trusted to hide the rest.
function loadFor(email, role) {
  const config = getConfig();
  if (role === 'guest' || role === 'employee') {
    const out = { email: email, role: role, config: { events: config.events || [] }, entries: [], diary: [] };
    if (role === 'guest') out.request = requests().some((r) => r.email === email);
    else out.summary = yearSummary(config);
    return out;
  }
  const admin = role === 'admin';
  const entries = readEntries();
  // Admins also get the employees' summary, to see the page as an employee does.
  return { email: email, role: role, summary: admin ? yearSummary(config, entries) : undefined, config: config, entries: entries, diary: readDiary(), meetings: role === 'reader' || role === 'maker' ? [] : readMeetings(), passkeys: admin || role === 'editor' || role === 'maker' ? passkeysOf(email) : [], challenge: admin || role === 'editor' || role === 'maker' ? newChallenge(email) : '', waiting: admin ? waitingEntries() : undefined, mine: role === 'maker' ? entriesBy(email) : undefined, makerLog: admin ? readMakerLog() : role === 'maker' ? readMakerLog(email) : [], users: admin ? readUsers() : [], logins: admin ? readLogins() : [], requests: admin ? requests() : [], changes: admin ? readChanges() : [], telegram: admin ? telegramView(telegramState()) : undefined };
}

// Yearly totals by head. Heads added by the association are grouped, as their names may be private.
function yearSummary(config, entries) {
  if (config.enc) return null;
  const custom = config.heads || {};
  const years = {};
  (entries || readEntries()).forEach((e) => {
    if (e.x || NOT_YEARLY.indexOf(e.h) >= 0) return;
    const type = custom[e.h] ? custom[e.h].t : INCOME.indexOf(e.h) >= 0 ? 'income' : 'expense';
    if (type !== 'income' && type !== 'expense') return;
    const known = !custom[e.h] && (type === 'income' ? INCOME : EXPENSE).indexOf(e.h) >= 0;
    const d = String(e.d);
    const y = Number(d.slice(0, 4)) - (Number(d.slice(5, 7)) < 4 ? 1 : 0);
    const side = (years[y] = years[y] || { income: {}, expense: {} })[type];
    const h = known ? e.h : 'other';
    const v = (Number(e.c) || 0) + (Number(e.b) || 0);
    side[h] = Math.round(((side[h] || 0) + ((e.s === 'R') === (type === 'income') ? v : -v)) * 100) / 100;
  });
  return years;
}

// ---------- Coop Audit Desk (docs/audit): each approved person's own audits, one document a row.
const DESK_CELLS = 6;
const DESK_CELL = 45000;
const DESK_ROWS = 3000; // documents one person may keep
const DESK_AI_EACH = 20; // AI requests a day for one person; admins have no such limit
const DESK_AI_ALL = 600; // for everyone together; a cost guard for a paid key, the free credits end long before

function desk(req) {
  const cache = CacheService.getScriptCache();
  const slot = req.session ? 'dk_' + sha(String(req.session)) : '';
  if (req.op === 'close') {
    if (slot) cache.remove(slot);
    return { ok: true };
  }
  const email = slot ? cache.get(slot) : req.device ? deviceEmail(req.device) : verify(req.token);
  if (!email) return { error: 'auth' };
  const role = roleOf(email);
  if (!role) return req.op === 'open' ? { email: email, role: 'guest', asked: requests().some((r) => r.email === email) } : { error: 'Not allowed' };
  // A Google sign-in lasts an hour; this session lasts six hours from the last use.
  if (slot) cache.put(slot, email, 21600);
  if (req.op === 'open') {
    let session = req.session;
    if (!session) {
      session = Utilities.getUuid() + Utilities.getUuid();
      cache.put('dk_' + sha(session), email, 21600);
    }
    return { email: email, role: role, session: session, docs: deskList(email, 'audits') };
  }
  if (req.op === 'list') return { docs: deskList(email, deskPath(req.path)) };
  if (req.op === 'write') return withLock(() => deskWrite(email, req.ops));
  if (req.op === 'ai') return withLock(() => deskCount(email, role));
  if (req.op === 'used') return withLock(() => deskUsed(email, req));
  return { error: 'Not allowed' };
}

function deskPath(path) {
  if (!/^(audits|[pt]_[\w-]{1,60})$/.test(String(path))) throw new Error('Bad path');
  return path;
}

function deskSheet() {
  const ss = SpreadsheetApp.getActive();
  return ss.getSheetByName('Desk') || ss.insertSheet('Desk').appendRow(['key', 'at', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6']);
}

function deskKeys(sh) {
  const n = sh.getLastRow() - 1;
  return n < 1 ? [] : sh.getRange(2, 1, n, 1).getValues().map((r) => String(r[0]));
}

function deskList(email, path) {
  const sh = deskSheet();
  const start = email + '|' + path + '|';
  const keys = deskKeys(sh);
  const out = [];
  // Only this person's rows are read, in runs of neighbouring rows.
  for (let i = 0; i < keys.length; i++) {
    if (keys[i].indexOf(start) !== 0) continue;
    let n = 1;
    while (i + n < keys.length && keys[i + n].indexOf(start) === 0) n++;
    sh.getRange(i + 2, 3, n, DESK_CELLS).getValues().forEach((r, j) => out.push({ id: keys[i + j].slice(start.length), data: r.join('') }));
    i += n - 1;
  }
  return out;
}

function deskWrite(email, ops) {
  if (!Array.isArray(ops) || ops.length > 500) throw new Error('Bad request');
  ops.forEach((o) => {
    deskPath(o.path);
    if (!/^[\w.-]{1,120}$/.test(String(o.id))) throw new Error('Bad id');
    if (o.data !== null && (typeof o.data !== 'string' || o.data.length > DESK_CELLS * DESK_CELL)) throw new Error('This audit is too large to save');
  });
  const sh = deskSheet();
  const keys = deskKeys(sh);
  const at = {};
  let mine = 0;
  keys.forEach((k, i) => {
    at[k] = i;
    if (k.indexOf(email + '|') === 0) mine++;
  });
  const fresh = [];
  const drop = [];
  ops.forEach((o) => {
    const key = email + '|' + o.path + '|' + o.id;
    const i = at[key];
    if (o.data === null) {
      if (i !== undefined) drop.push(i);
      return;
    }
    const row = [safe(key), Date.now()];
    for (let c = 0; c < DESK_CELLS; c++) row.push(safe(o.data.slice(c * DESK_CELL, (c + 1) * DESK_CELL)));
    if (i === undefined) fresh.push(row);
    else sh.getRange(i + 2, 1, 1, row.length).setValues([row]);
  });
  if (mine + fresh.length - drop.length > DESK_ROWS) throw new Error('Storage is full. Delete an old audit first');
  if (fresh.length) {
    const last = sh.getLastRow();
    const short = last + fresh.length - sh.getMaxRows();
    if (short > 0) sh.insertRowsAfter(sh.getMaxRows(), short);
    sh.getRange(last + 1, 1, fresh.length, fresh[0].length).setValues(fresh);
  }
  drop.sort((a, b) => b - a).forEach((i) => sh.deleteRow(i + 2));
  return { ok: true };
}

// Today's AI use. The day is Cloudflare's: its free credits start again at 00:00 UTC, 5:30 am in India.
const DESK_FREE = 10000; // free credits (neurons) a day
function deskUse() {
  const props = PropertiesService.getScriptProperties();
  const day = Utilities.formatDate(new Date(), 'Etc/UTC', 'yyyy-MM-dd');
  const use = JSON.parse(props.getProperty('DESK_AI') || '{}');
  if (use.day === day) return use;
  // The finished day goes to the history, 30 days at most.
  if (use.day && use.all) {
    const log = JSON.parse(props.getProperty('DESK_AI_LOG') || '[]').filter((r) => r[0] !== use.day);
    log.push([use.day, use.all, use.n || 0, use.done || 0]);
    props.setProperty('DESK_AI_LOG', JSON.stringify(log.slice(-30)));
  }
  return { day: day, all: 0, by: {} };
}

// Each person's requests and credits for each day: a row is day, email, requests, credits.
// The day is written as text, or the sheet would turn it into a date.
function aiSheet(use) {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName('AIUse');
  if (!sh) {
    sh = ss.insertSheet('AIUse');
    sh.appendRow(['day', 'email', 'requests', 'credits']);
    Object.keys(use.by).forEach((e) => sh.appendRow(["'" + use.day, safe(e), use.by[e], (use.nby || {})[e] || 0]));
  }
  return sh;
}

function deskDays(use) {
  return aiSheet(use).getDataRange().getValues().slice(1).map((r) => [String(r[0]), String(r[1]), Number(r[2]) || 0, Number(r[3]) || 0]);
}

function deskAdd(use, email, requests, credits) {
  const rows = deskDays(use);
  const i = rows.findIndex((r) => r[0] === use.day && r[1] === email);
  if (i < 0) aiSheet(use).appendRow(["'" + use.day, safe(email), requests, credits]);
  else aiSheet(use).getRange(i + 2, 3, 1, 2).setValues([[rows[i][2] + requests, rows[i][3] + credits]]);
}

// Asked by the AI worker (worker/index.js) before each request.
function deskCount(email, role) {
  const use = deskUse();
  if ((role !== 'admin' && (use.by[email] || 0) >= DESK_AI_EACH) || use.all >= DESK_AI_ALL) return { error: 'limit' };
  deskAdd(use, email, 1, 0); // before today's count changes, which the first total is made from
  use.by[email] = (use.by[email] || 0) + 1;
  use.all++;
  PropertiesService.getScriptProperties().setProperty('DESK_AI', JSON.stringify(use));
  return { ok: true };
}

// Told by the worker after each request: the credits it used, or that Cloudflare's free credits are finished.
function deskUsed(email, req) {
  if (req.gem) return geminiUsed(req);
  const use = deskUse();
  if (req.full) use.full = Date.now();
  else {
    const n = Math.round(Number(req.n) || 0);
    if (n <= 0 || n > DESK_FREE || (use.done || 0) >= use.all) return { ok: true };
    deskAdd(use, email, 0, n);
    use.n = (use.n || 0) + n;
    use.done = (use.done || 0) + 1;
    if (req.est) use.est = (use.est || 0) + 1;
    use.nby = use.nby || {};
    use.nby[email] = (use.nby[email] || 0) + n;
  }
  PropertiesService.getScriptProperties().setProperty('DESK_AI', JSON.stringify(use));
  return { ok: true };
}

// The Gemini backup, for each model. Google's day starts at midnight in California.
// lim = the daily limit of a model, known once Google has refused a request because of it.
function geminiUse() {
  const day = Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd');
  const use = JSON.parse(PropertiesService.getScriptProperties().getProperty('DESK_GEM') || '{}');
  return use.day === day ? use : { day: day, m: {}, lim: use.lim || {} };
}

function geminiUsed(req) {
  const model = String(req.gem);
  if (!/^[a-z0-9.-]{1,60}$/.test(model)) return { error: 'Bad request' };
  const use = geminiUse();
  if (!use.m[model] && Object.keys(use.m).length >= 6) return { ok: true };
  const m = use.m[model] = use.m[model] || { n: 0, tok: 0 };
  if (req.full) {
    m.full = Date.now();
    const lim = Math.round(Number(req.limit) || 0);
    if (lim > 0 && lim < 1e6) use.lim[model] = lim;
  } else {
    m.n++;
    m.tok += Math.min(2e6, Math.max(0, Math.round(Number(req.tok) || 0)));
  }
  PropertiesService.getScriptProperties().setProperty('DESK_GEM', JSON.stringify(use));
  return { ok: true };
}

function aiUse() {
  const use = withLock(deskUse);
  return { ai: { gem: geminiUse(), free: DESK_FREE, each: DESK_AI_EACH, max: DESK_AI_ALL, today: use, days: withLock(() => deskDays(use)), log: JSON.parse(PropertiesService.getScriptProperties().getProperty('DESK_AI_LOG') || '[]') } };
}

// The bot's token stays in Script Properties and is never sent to the page.
function telegramState() {
  return JSON.parse(PropertiesService.getScriptProperties().getProperty('TELEGRAM') || '{"bot":"","chats":[]}');
}

function telegramView(s) {
  return { on: !!s.bot, chats: s.chats, alert: s.alert || '' };
}

function telegramCall(bot, method, body) {
  let out;
  try {
    out = JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + bot + '/' + method, { method: 'post', contentType: 'application/json', payload: JSON.stringify(body || {}), muteHttpExceptions: true }).getContentText());
  } catch (e) {
    // The original message can contain the address, and so the token.
    throw new Error('Telegram did not answer, try again');
  }
  if (!out.ok) throw new Error('Telegram: ' + out.description);
  return out.result;
}

function telegram(req, email) {
  const s = telegramState();
  let sent = 0;
  const failed = [];
  if (req.op === 'bot') {
    const bot = String(req.bot || '').trim();
    if (bot) {
      if (!/^\d+:[\w-]{30,}$/.test(bot)) throw new Error('That is not a bot token');
      telegramCall(bot, 'getMe');
    }
    audit(email, 'config', bot ? 'telegram bot set' : 'telegram bot removed');
    s.bot = bot;
    s.chats = [];
    delete s.alert;
  } else if (!s.bot) {
    throw new Error('Set up the Telegram bot first');
  } else if (req.op === 'find') {
    // Groups the bot was added to, and people who pressed Start, in the last day.
    telegramCall(s.bot, 'getUpdates').forEach((u) => {
      const c = (u.message || u.my_chat_member || u.channel_post || {}).chat;
      if (!c) return;
      const chat = { id: String(c.id), name: c.title || [c.first_name, c.last_name].filter(String).join(' ').trim() || String(c.id), group: c.type !== 'private' };
      s.chats = s.chats.filter((x) => x.id !== chat.id).concat(chat).slice(-200);
    });
  } else if (req.op === 'alert') {
    const id = String(req.id || '');
    if (id && !s.chats.some((c) => c.id === id && !c.group)) throw new Error('Choose a private chat');
    audit(email, 'config', id ? 'alert chat changed' : 'alert chat removed');
    s.alert = id;
  } else if (req.op === 'send') {
    const item = (getConfig().events || []).find((x) => x.id === req.id);
    if (!item) throw new Error('This item is no longer there');
    const text = [item.k === 'news' ? 'News' : 'Event', item.t, item.d ? item.d.split('-').reverse().join('-') : '', item.n, 'https://connectcoops.sivapnlr80.workers.dev'].filter(Boolean).join('\n');
    s.chats.filter((c) => (req.to || []).indexOf(c.id) >= 0).forEach((c) => {
      try {
        telegramCall(s.bot, 'sendMessage', { chat_id: c.id, text: text });
        sent++;
      } catch (e) {
        failed.push(c.name);
      }
    });
    audit(email, 'telegram', item.id + ' sent ' + sent);
  } else {
    throw new Error('Not allowed');
  }
  PropertiesService.getScriptProperties().setProperty('TELEGRAM', JSON.stringify(s));
  return { telegram: telegramView(s), sent: sent, failed: failed };
}

// Kept out of Config, which also reaches employees and the public in part.
function readMeetings() {
  const sh = sheet('Meetings');
  return sh ? sh.getDataRange().getValues().slice(1).map((r) => JSON.parse(r[1])) : [];
}

function saveMeeting(req, email) {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName('Meetings') || ss.insertSheet('Meetings').appendRow(['id', 'data', 'by', 'at']);
  const m = req.meeting || {};
  const id = String(req.remove || m.id || '');
  if (!/^[\w-]{1,40}$/.test(id)) throw new Error('Bad meeting');
  const i = sh.getDataRange().getValues().map((r) => String(r[0])).indexOf(id);
  if (req.remove) {
    if (i > 0) sh.deleteRow(i + 1);
    audit(email, 'meeting', 'deleted ' + id);
    return;
  }
  const items = (Array.isArray(m.items) ? m.items : []).slice(0, 100)
    .map((x) => ({ s: String(x.s || '').trim().slice(0, 300), r: String(x.r || '').trim().slice(0, 2000) }))
    .filter((x) => x.s);
  const data = { id: id, d: String(m.d || ''), t: String(m.t || '').trim().slice(0, 120), items: items };
  if (JSON.stringify(data).length > 45000) throw new Error('This meeting is too long to save');
  if (!/^\d{4}-\d\d-\d\d$/.test(data.d) || !data.t || !items.length) throw new Error('Enter the date, name and a subject');
  const row = [safe(id), JSON.stringify(data), safe(email), new Date()];
  if (i < 0) sh.appendRow(row);
  else sh.getRange(i + 1, 1, 1, 4).setValues([row]);
  audit(email, 'meeting', 'saved ' + id);
}

function requestSheet() {
  const ss = SpreadsheetApp.getActive();
  return ss.getSheetByName('Requests') || ss.insertSheet('Requests').appendRow(['email', 'name', 'cadre', 'office', 'time']);
}

function requests() {
  if (!sheet('Requests')) return [];
  return requestSheet().getDataRange().getValues().slice(1)
    .map((r) => ({ email: String(r[0]), name: String(r[1]), cadre: String(r[2]), office: String(r[3]), at: Number(r[4]) }));
}

function saveRequest(req, email) {
  const [name, cadre, office] = ['name', 'cadre', 'office'].map((k) => String(req[k] || '').trim().slice(0, 80));
  if (!name || !cadre || !office) throw new Error('Fill all the boxes');
  const list = requests();
  if (list.some((r) => r.email === email)) throw new Error('Your request is already with the association');
  if (list.length >= 300) throw new Error('Too many requests are waiting, try again later');
  requestSheet().appendRow([safe(email), safe(name), safe(cadre), safe(office), Date.now()]);
}

function dropRequest(user) {
  const sh = requestSheet();
  const data = sh.getDataRange().getValues();
  for (let i = data.length - 1; i > 0; i--) if (String(data[i][0]) === user) sh.deleteRow(i + 1);
}

function declineRequest(req, email) {
  const user = String(req.email || '').trim().toLowerCase();
  dropRequest(user);
  audit(email, 'request', user + ' declined');
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const out = fn();
    SpreadsheetApp.flush();
    return out;
  } finally {
    lock.releaseLock();
  }
}

function logins() {
  const ss = SpreadsheetApp.getActive();
  return ss.getSheetByName('Logins') || ss.insertSheet('Logins').appendRow(['session', 'email', 'login', 'logout']);
}

function startLogin(email, role) {
  if (role === 'guest') {
    const cache = CacheService.getScriptCache();
    if (cache.get('in_' + email)) return '';
    cache.put('in_' + email, '1', 60);
  }
  const sid = Utilities.getUuid();
  logins().appendRow([safe(sha(sid)), safe(email), Date.now(), '']);
  return sid;
}

function endLogin(sid) {
  if (!sid) return;
  const hash = sha(String(sid));
  const sh = logins();
  const data = sh.getDataRange().getValues();
  for (let i = data.length - 1; i > 0; i--) {
    if (data[i][0] !== hash || data[i][3]) continue;
    sh.getRange(i + 1, 4, 1, 1).setValues([[Date.now()]]);
    return;
  }
}

function clearLogins(email) {
  const sh = logins();
  const n = sh.getLastRow() - 1;
  if (n < 1) return;
  sh.getRange(2, 1, n, 4).clearContent();
  audit(email, 'clearlog', 'login log cleared (' + n + ' rows)');
}

function readLogins() {
  return logins().getDataRange().getValues().slice(1).slice(-200).reverse()
    .map((r) => ({ email: r[1], in: r[2], out: r[3] }));
}

const DEVICE_DAYS = 30;
const sha = (s) => Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s));

function devices() {
  const ss = SpreadsheetApp.getActive();
  return ss.getSheetByName('Devices') || ss.insertSheet('Devices').appendRow(['hash', 'email', 'expires']);
}

function deviceEmail(device) {
  const hash = sha(String(device));
  const sh = devices();
  const data = sh.getDataRange().getValues();
  const i = data.findIndex((r, n) => n && r[0] === hash && Number(r[2]) > Date.now());
  if (i < 0) return null;
  // A device in use stays saved; one not used for DEVICE_DAYS is forgotten. Written once a day at most.
  if (Number(data[i][2]) - Date.now() < (DEVICE_DAYS - 1) * 864e5) sh.getRange(i + 1, 3).setValue(Date.now() + DEVICE_DAYS * 864e5);
  return String(data[i][1]);
}

function enroll(email) {
  const device = Utilities.getUuid() + Utilities.getUuid();
  dropDevices((r) => !(Number(r[2]) > Date.now()));
  devices().appendRow([safe(sha(device)), safe(email), Date.now() + DEVICE_DAYS * 864e5]);
  audit(email, 'device', 'fingerprint login on');
  return device;
}

function dropDevices(match) {
  const sh = devices();
  const data = sh.getDataRange().getValues();
  for (let i = data.length - 1; i > 0; i--) if (match(data[i])) sh.deleteRow(i + 1);
}

function verify(token) {
  if (!token) return null;
  const cache = CacheService.getScriptCache();
  const hash = sha(token);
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
  return ROLES.indexOf(role) >= 0 ? role : null;
}

function readUsers() {
  return sheet('Users').getDataRange().getValues().slice(1)
    .map((r) => ({ email: String(r[0]).trim().toLowerCase(), role: String(r[1]).trim().toLowerCase() }))
    .filter((u) => u.email);
}

function saveUser(req, email) {
  const user = String(req.email || '').trim().toLowerCase();
  const role = req.role;
  if (!/^[^\s@=+]+@[^\s@]+\.[^\s@]+$/.test(user) || (role !== '' && ROLES.indexOf(role) < 0)) throw new Error('Bad user');
  if (user === email) throw new Error('You cannot change your own access');
  const sh = sheet('Users');
  const data = sh.getDataRange().getValues();
  for (let i = data.length - 1; i > 0; i--) if (String(data[i][0]).trim().toLowerCase() === user) sh.deleteRow(i + 1);
  if (role) {
    sh.appendRow([safe(user), role]);
    dropRequest(user);
  }
  else {
    dropDevices((r) => r[1] === user);
    dropPasskeys((r) => String(r[1]) === user);
  }
  audit(email, 'user', user + ' ' + (role || 'removed'));
}

function decrypt(req, email) {
  // It rewrites every entry with what the page sends, so it must do nothing unless the books are encrypted.
  if (!getConfig().enc) throw new Error('Encryption is off');
  const rewrite = (name, list, build) => {
    const sh = sheet(name);
    const byId = new Map(list.map((o) => [String(o.id), o]));
    const body = sh.getDataRange().getValues().slice(1).map((r) => {
      const o = byId.get(String(r[0]));
      if (!o) throw new Error('Data changed, try again');
      return build(o, r);
    });
    return () => body.length && sh.getRange(2, 1, body.length, body[0].length).setValues(body);
  };
  const entries = rewrite('Entries', req.entries, (o, r) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(o.d) || ['R', 'P'].indexOf(o.s) < 0 || !(Number(o.c) >= 0 && Number(o.b) >= 0)) throw new Error('Bad entry');
    return COLS.map((c, i) => safe(i >= DATA ? r[i] : c === 'enc' || o[c] === undefined ? '' : o[c]));
  });
  const diary = rewrite('Diary', req.diary, (o, r) => {
    if (typeof o.data !== 'string' || o.data[0] !== '{') throw new Error('Bad diary row');
    return [r[0], o.data, r[2], r[3]].map(safe);
  });
  entries();
  diary();
  const sh = sheet('Config');
  const i = sh.getDataRange().getValues().map((r) => r[0]).indexOf('enc');
  if (i >= 0) sh.deleteRow(i + 1);
  audit(email, 'config', 'encryption off');
}

// News and events are shown publicly, so only these fields are kept, at limited length.
function cleanEvents(list) {
  if (!Array.isArray(list) || list.length > 50) throw new Error('Keep 50 news and events or fewer');
  const text = (v, n) => String(v || '').slice(0, n);
  return liveItems(list.map((x) => ({
    id: text(x.id, 40), k: x.k === 'news' ? 'news' : 'event', d: /^\d{4}-\d\d-\d\d$/.test(x.d) ? x.d : '',
    t: text(x.t, 120), n: text(x.n, 300), img: text(x.img, 40), w: Number(x.w) || 0, h: Number(x.h) || 0,
  })));
}

// An event is gone the day after its date; news stays until deleted.
function liveItems(list) {
  const today = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
  return list.filter((x) => x.k === 'news' || !x.d || x.d >= today);
}

// Pictures live in their own tab, split over cells (a cell holds 50,000 characters).
function media() {
  const ss = SpreadsheetApp.getActive();
  return ss.getSheetByName('Media') || ss.insertSheet('Media').appendRow(['id', 'data', 'data2', 'data3', 'data4']);
}

function saveMedia(data) {
  if (typeof data !== 'string' || data.length > 180000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+\/]+=*$/.test(data)) throw new Error('Bad picture');
  const id = Utilities.getUuid();
  const parts = data.match(/.{1,45000}/g);
  media().appendRow([id].concat([0, 1, 2, 3].map((i) => safe(parts[i] || ''))));
  return id;
}

// Only a picture that a current news item uses is given out.
function readMedia(id) {
  if (!(getConfig().events || []).some((x) => x.img && x.img === id)) return '';
  const row = media().getDataRange().getValues().find((r) => r[0] === id);
  return row ? row.slice(1).join('') : '';
}

function pruneMedia(items) {
  const sh = media();
  const used = items.map((x) => x.img);
  const data = sh.getDataRange().getValues();
  for (let i = data.length - 1; i > 0; i--) if (used.indexOf(data[i][0]) < 0) sh.deleteRow(i + 1);
}

function getConfig() {
  const out = {};
  sheet('Config').getDataRange().getValues().slice(1).forEach((r) => (out[r[0]] = JSON.parse(r[1])));
  out.pinset = !!out.pin;
  delete out.pin;
  if (out.events) out.events = liveItems(out.events);
  return out;
}

function pinRow() {
  return sheet('Config').getDataRange().getValues().map((r) => r[0]).indexOf('pin');
}

// Second check before changing books; only a salted hash is stored.
function pinOk(pass, email) {
  const i = pinRow();
  if (i < 0) return true;
  if (pass && typeof pass === 'object') return !!email && passkeyOk(pass, email);
  if (String(pass || '').indexOf('grant:') === 0) return !!email && CacheService.getScriptCache().get('pg_' + sha(pass)) === email;
  const pin = JSON.parse(sheet('Config').getDataRange().getValues()[i][1]);
  return sha(pin.salt + String(pass || '')) === pin.hash;
}

// ---------- Passkeys: a fingerprint, face, screen lock or Google Password Manager in place of the passphrase.
const SITE = 'https://sivapnlr80-cpu.github.io';

function passkeySheet() {
  const ss = SpreadsheetApp.getActive();
  return ss.getSheetByName('Passkeys') || ss.insertSheet('Passkeys').appendRow(['id', 'email', 'public key', 'device', 'added']);
}

const passkeysOf = (email) => !sheet('Passkeys') ? [] : passkeySheet().getDataRange().getValues().slice(1)
  .filter((r) => String(r[1]) === email).map((r) => ({ id: String(r[0]), n: String(r[3]), at: Number(r[4]) }));

function dropPasskeys(match) {
  if (!sheet('Passkeys')) return;
  const sh = passkeySheet();
  const data = sh.getDataRange().getValues();
  for (let i = data.length - 1; i > 0; i--) if (match(data[i])) sh.deleteRow(i + 1);
}

function savePasskey(req, email, role) {
  const id = String(req.id || '');
  if (!/^[A-Za-z0-9+\/=]{16,700}$/.test(id)) throw new Error('Bad passkey');
  if (req.op === 'remove') {
    dropPasskeys((r) => String(r[0]) === id && String(r[1]) === email);
    return audit(email, 'passkey', 'removed');
  }
  if (req.op !== 'add') throw new Error('Not allowed');
  keyPoint(req.key);
  const all = passkeySheet().getDataRange().getValues().slice(1);
  if (all.some((r) => String(r[0]) === id)) throw new Error('This passkey is already there');
  if (all.filter((r) => String(r[1]) === email).length >= 10) throw new Error('Remove an old passkey first');
  passkeySheet().appendRow([safe(id), safe(email), safe(String(req.key)), safe(String(req.name || 'Device').slice(0, 40)), Date.now()]);
  audit(email, 'passkey', 'added');
}

function newChallenge(email) {
  const c = sha(Utilities.getUuid() + Utilities.getUuid());
  CacheService.getScriptCache().put('pc_' + c, email, 600);
  return c;
}

function newGrant(email) {
  const g = 'grant:' + Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put('pg_' + sha(g), email, 600);
  return g;
}

const signedBytes = (list) => Array.from(list, (b) => (b > 127 ? b - 256 : b));
const plainBytes = (list) => Array.from(list, (b) => (b < 0 ? b + 256 : b));
const hexOf = (list) => plainBytes(list).map((b) => ('0' + b.toString(16)).slice(-2)).join('');

// The answer must be for a challenge given to this person, used once, from this site, with the person verified.
function passkeyOk(p, email) {
  try {
    const row = sheet('Passkeys') && passkeySheet().getDataRange().getValues().slice(1).find((r) => String(r[0]) === String(p.id) && String(r[1]) === email);
    const client = JSON.parse(String(p.client));
    const cache = CacheService.getScriptCache();
    const c = String(client.challenge).replace(/-/g, '+').replace(/_/g, '/') + '=';
    if (!row || cache.get('pc_' + c) !== email) return false;
    cache.remove('pc_' + c);
    const alg = Utilities.DigestAlgorithm.SHA_256;
    const data = plainBytes(Utilities.base64Decode(String(p.data)));
    const site = hexOf(Utilities.computeDigest(alg, SITE.replace('https://', '')));
    if (client.type !== 'webauthn.get' || client.origin !== SITE || client.crossOrigin === true) return false;
    // Flags: 1 the person was present, 4 the person was verified.
    if (data.length < 37 || hexOf(data.slice(0, 32)) !== site || (data[32] & 5) !== 5) return false;
    const hash = plainBytes(Utilities.computeDigest(alg, String(p.client), Utilities.Charset.UTF_8));
    return ecVerify(keyPoint(row[2]), Utilities.computeDigest(alg, signedBytes(data.concat(hash))), plainBytes(Utilities.base64Decode(String(p.sig))));
  } catch (e) {
    console.warn('passkey: ' + e.message);
    return false;
  }
}

// ES256 (ECDSA on P-256), which Apps Script has no function for.
const big = (hex) => BigInt('0x' + hex);
const EC = {
  p: big('ffffffff00000001000000000000000000000000ffffffffffffffffffffffff'),
  n: big('ffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
  b: big('5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b'),
  g: [big('6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), big('4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')],
};
const [ZERO, ONE, TWO, THREE, FOUR, EIGHT] = [0, 1, 2, 3, 4, 8].map((x) => BigInt(x));
const mod = (a, m) => { const r = a % m; return r < ZERO ? r + m : r; };

function inverse(a, m) {
  let [r0, r1, s0, s1] = [m, mod(a, m), ZERO, ONE];
  while (r1 !== ZERO) {
    const q = r0 / r1;
    [r0, r1, s0, s1] = [r1, r0 - q * r1, s1, s0 - q * s1];
  }
  return mod(s0, m);
}

function keyPoint(text) {
  const hex = hexOf(Utilities.base64Decode(String(text)));
  const head = '3059301306072a8648ce3d020106082a8648ce3d03010703420004';
  if (hex.length !== head.length + 128 || hex.indexOf(head) !== 0) throw new Error('Bad passkey');
  const x = big(hex.slice(head.length, head.length + 64));
  const y = big(hex.slice(head.length + 64));
  if (x >= EC.p || y >= EC.p || mod(y * y - (x * x * x - THREE * x + EC.b), EC.p) !== ZERO) throw new Error('Bad passkey');
  return [x, y];
}

// Points as [X, Y, Z], where x = X / Z^2 and y = Y / Z^3; null is the point at infinity.
function ecDouble(a) {
  if (!a || a[1] === ZERO) return null;
  const p = EC.p;
  const [x, y, z] = a;
  const zz = mod(z * z, p);
  const yy = mod(y * y, p);
  const s = mod(FOUR * x * yy, p);
  const m = mod(THREE * (x - zz) * (x + zz), p);
  const x3 = mod(m * m - TWO * s, p);
  return [x3, mod(m * (s - x3) - EIGHT * yy * yy, p), mod(TWO * y * z, p)];
}

function ecAdd(a, b) {
  if (!a) return b;
  if (!b) return a;
  const p = EC.p;
  const za = mod(a[2] * a[2], p);
  const zb = mod(b[2] * b[2], p);
  const u = mod(a[0] * zb, p);
  const s = mod(a[1] * zb * b[2], p);
  const h = mod(b[0] * za - u, p);
  const r = mod(b[1] * za * a[2] - s, p);
  if (h === ZERO) return r === ZERO ? ecDouble(a) : null;
  const hh = mod(h * h, p);
  const hhh = mod(h * hh, p);
  const x = mod(r * r - hhh - TWO * u * hh, p);
  return [x, mod(r * (u * hh - x) - s * hhh, p), mod(h * a[2] * b[2], p)];
}

function ecVerify(key, hash, sig) {
  // DER: 30 len 02 len r 02 len s
  const part = (at) => {
    if (sig[at] !== 2 || !sig[at + 1] || at + 2 + sig[at + 1] > sig.length) throw new Error('Bad signature');
    return [big(hexOf(sig.slice(at + 2, at + 2 + sig[at + 1]))), at + 2 + sig[at + 1]];
  };
  if (sig[0] !== 48 || sig[1] !== sig.length - 2) return false;
  const [r, next] = part(2);
  const [s, end] = part(next);
  if (end !== sig.length || r <= ZERO || r >= EC.n || s <= ZERO || s >= EC.n) return false;
  const w = inverse(s, EC.n);
  const bits = (v) => ('0'.repeat(256) + v.toString(2)).slice(-256);
  const u1 = bits(mod(big(hexOf(hash)) * w, EC.n));
  const u2 = bits(mod(r * w, EC.n));
  const g = [EC.g[0], EC.g[1], ONE];
  const q = [key[0], key[1], ONE];
  const both = ecAdd(g, q);
  let sum = null;
  for (let i = 0; i < 256; i++) {
    sum = ecDouble(sum);
    const add = u1[i] === '1' ? (u2[i] === '1' ? both : g) : u2[i] === '1' ? q : null;
    sum = ecAdd(sum, add);
  }
  if (!sum) return false;
  const z = inverse(sum[2], EC.p);
  return mod(mod(sum[0] * z * z, EC.p), EC.n) === r;
}

function savePin(pass, email) {
  if (typeof pass !== 'string' || pass.length < 8) throw new Error('Use 8 or more characters');
  const sh = sheet('Config');
  const i = pinRow();
  const salt = Utilities.getUuid();
  const row = ['pin', JSON.stringify({ salt: salt, hash: sha(salt + pass) })];
  if (i < 0) sh.appendRow(row);
  else sh.getRange(i + 1, 1, 1, 2).setValues([row]);
  audit(email, 'config', 'edit passphrase set');
}

function saveConfig(patch, email) {
  const sh = sheet('Config');
  const keys = sh.getDataRange().getValues().map((r) => r[0]);
  Object.keys(patch).forEach((k) => {
    if (['open', 'heads', 'lock', 'enc', 'diary', 'events'].indexOf(k) < 0) return;
    if (k === 'events') patch[k] = cleanEvents(patch[k]);
    if (k === 'enc' && (keys.indexOf('enc') >= 0 || sheet('Entries').getLastRow() > 1 || sheet('Diary').getLastRow() > 1)) throw new Error('Encryption cannot be changed');
    const i = keys.indexOf(k);
    const row = [k, safe(JSON.stringify(patch[k]))];
    if (i < 0) sh.appendRow(row);
    else sh.getRange(i + 1, 1, 1, 2).setValues([row]);
    audit(email, 'config', k + ' ' + JSON.stringify(patch[k]));
    if (k === 'events') pruneMedia(patch[k]);
  });
}

function readEntries() {
  return sheet('Entries').getDataRange().getValues().slice(1).map((r) => {
    const o = {};
    COLS.slice(0, DATA).forEach((c, i) => (o[c] = r[i]));
    return o;
  });
}

const entriesBy = (email) => sheet('Entries').getDataRange().getValues().slice(1).filter((r) => String(r[DATA]) === email).map((r) => r[0]);

// What Makers do is also kept in a tab of its own.
function makerSheet() {
  const ss = SpreadsheetApp.getActive();
  return ss.getSheetByName('MakerLog') || ss.insertSheet('MakerLog').appendRow(['time', 'email', 'action', 'id', 'date', 'side', 'head', 'particulars', 'amount', 'passed or rejected by']);
}

function readMakerLog(email) {
  if (!sheet('MakerLog')) return [];
  return makerSheet().getDataRange().getValues().slice(1).filter((r) => !email || String(r[1]) === email).slice(-500).reverse()
    .map((r) => ({ at: new Date(r[0]).getTime(), by: String(r[1]), action: r[2], id: String(r[3]), d: String(r[4]), s: r[5], h: String(r[6]), p: String(r[7]), a: Number(r[8]) || 0, o: String(r[9] || '') }));
}

// Adds one new head; an existing head cannot be changed here.
function saveHead(head, email, maker) {
  const h = head || {};
  const id = String(h.id || '');
  const n = String(h.n || '').trim();
  const heads = getConfig().heads || {};
  const groups = { creditors: 'liability', debtors: 'asset' };
  const g = h.g ? String(h.g) : '';
  const t = g ? groups[g] : h.t;
  if (!/^u[a-z0-9]{6,39}$/.test(id) || heads[id] || !n || n.length > 120 || ['income', 'expense', 'bank', 'asset', 'liability'].indexOf(t) < 0) throw new Error('Bad head');
  if (Object.keys(heads).some((k) => (heads[k].g || '') === g && heads[k].n.toLowerCase() === n.toLowerCase())) throw new Error('This head is already there');
  heads[id] = g ? { n: n, t: t, g: g } : { n: n, t: t };
  saveConfig({ heads: heads }, email);
  if (maker) makerSheet().appendRow([new Date(), safe(email), 'head', safe(id), '', '', safe(id), safe(n), '']);
}

// Who made each waiting entry, and when it was last changed.
function waitingEntries() {
  const out = {};
  sheet('Entries').getDataRange().getValues().slice(1).forEach((r) => {
    if (Number(r[X]) === WAITING) out[r[0]] = { by: String(r[DATA]), at: new Date(r[DATA + 1]).getTime() };
  });
  return out;
}

// An admin passes waiting entries into the accounts, or rejects them. The page sends the time of each
// entry as it was shown, so one that the Maker changed meanwhile is not passed unseen.
function passEntries(req, email) {
  const sh = sheet('Entries');
  const data = sh.getDataRange().getValues();
  const config = getConfig();
  const seen = new Map((req.items || []).map((o) => [String(o.id), Number(o.at)]));
  const rows = data.filter((r, i) => i && seen.has(String(r[0])));
  if (!rows.length || rows.length !== seen.size || rows.some((r) => Number(r[X]) !== WAITING || new Date(r[DATA + 1]).getTime() !== seen.get(String(r[0])))) throw new Error('These entries have changed, look at them again');
  // Both sides of a bank or transfer entry go together.
  const pairs = rows.map((r) => r[COLS.indexOf('k')]).filter(Boolean);
  if (data.some((r, i) => i && Number(r[X]) === WAITING && pairs.indexOf(r[COLS.indexOf('k')]) >= 0 && !seen.has(String(r[0])))) throw new Error('These entries have changed, look at them again');
  if (!req.reject && config.lock && rows.some((r) => r[1] <= config.lock)) throw new Error('Books are locked up to ' + config.lock);
  const logs = [];
  const made = rows.map((r) => {
    logs.push([new Date(), safe(email), req.reject ? 'delete' : 'pass', safe(req.reject ? JSON.stringify(r.slice(0, DATA)).slice(0, 2000) : r[0])]);
    r[X] = req.reject ? 1 : 0;
    return makerLine(String(r[DATA]), req.reject ? 'reject' : 'pass', Object.fromEntries(COLS.map((c, j) => [c, r[j]])), config.enc, email);
  });
  writeEntries(sh, data);
  appendAudit(logs);
  appendRows(makerSheet(), made);
}

const makerLine = (maker, action, e, enc, by) => [new Date(), maker, action, e.id, e.d]
  .concat(enc ? ['', '', '', ''] : [e.s, e.h, String(e.p || ''), (Number(e.c) || 0) + (Number(e.b) || 0)], by || '').map(safe);

function writeEntries(sh, data) {
  if (data.length < 2) return;
  const body = data.slice(1).map((r) => r.map(safe));
  if (data.length > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), data.length - sh.getMaxRows());
  sh.getRange(2, 1, body.length, COLS.length).setValues(body);
}

function saveEntries(list, email, maker) {
  const sh = sheet('Entries');
  const data = sh.getDataRange().getValues();
  const index = {};
  data.forEach((r, i) => (index[r[0]] = i));
  const config = getConfig();
  const lockDate = config.lock || '';
  const logs = [];
  const made = [];
  list.forEach((e) => {
    if (!/^[\w-]{1,40}$/.test(e.id) || !/^\d{4}-\d{2}-\d{2}$/.test(e.d)) throw new Error('Bad entry');
    if (config.enc ? !e.enc : !(['R', 'P'].indexOf(e.s) >= 0 && Number(e.c) >= 0 && Number(e.b) >= 0)) throw new Error('Bad entry');
    const i = index[e.id];
    const old = i === undefined ? null : data[i];
    e.x = Number(e.x) === 1 ? 1 : maker ? WAITING : 0;
    const row = COLS.map((c) => safe(e[c] === undefined ? '' : e[c]));
    row[DATA] = email;
    row[DATA + 1] = new Date();
    const same = old && COLS.slice(0, DATA).every((c, j) => String(old[j]) === String(e[c] === undefined ? '' : e[c]));
    if (same) return;
    const waits = !!old && Number(old[X]) === WAITING;
    if (maker && old && !(waits && String(old[DATA]) === email)) throw new Error('A Maker can change only the entries that Maker made, until they are passed');
    if (!maker && waits) throw new Error('This entry is waiting to be passed');
    if (lockDate && (e.d <= lockDate || (old && old[1] <= lockDate))) throw new Error('Books are locked up to ' + lockDate);
    if (maker) made.push(makerLine(email, old ? (e.x === 1 ? 'delete' : 'update') : 'add', e, config.enc));
    if (old) data[i] = row.map((v) => (typeof v === 'string' && v[0] === "'" ? v.slice(1) : v));
    else {
      index[e.id] = data.length;
      data.push(row.map((v) => (typeof v === 'string' && v[0] === "'" ? v.slice(1) : v)));
    }
    const details = old ? JSON.stringify(old.slice(0, DATA)) : e.id;
    logs.push([new Date(), safe(email), old ? (e.x ? 'delete' : 'update') : 'add', safe(details.slice(0, 2000))]);
  });
  writeEntries(sh, data);
  appendAudit(logs);
  if (made.length) appendRows(makerSheet(), made);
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

// The last entries added or deleted, so that an admin can reverse them.
function readChanges() {
  const sh = sheet('Audit');
  const last = sh.getLastRow();
  if (last < 2) return [];
  const from = Math.max(2, last - 999);
  return sh.getRange(from, 1, last - from + 1, 4).getValues()
    .filter((r) => r[2] === 'add' || r[2] === 'delete')
    .slice(-100).reverse()
    .map((r) => ({ at: new Date(r[0]).getTime(), by: r[1], action: r[2], id: r[2] === 'add' ? String(r[3]) : (String(r[3]).match(/^\["([\w-]+)"/) || [])[1] }));
}

function appendAudit(logs) {
  if (logs.length) appendRows(sheet('Audit'), logs);
}

function appendRows(sh, rows) {
  const last = sh.getLastRow();
  const short = last + rows.length - sh.getMaxRows();
  if (short > 0) sh.insertRowsAfter(sh.getMaxRows(), short);
  sh.getRange(last + 1, 1, rows.length, rows[0].length).setValues(rows);
}

// Changes to who can get in or what is protected are also sent to one private Telegram chat.
function alert_(text) {
  try {
    const s = telegramState();
    if (s.bot && s.alert) telegramCall(s.bot, 'sendMessage', { chat_id: s.alert, text: text });
  } catch (e) {
    console.warn('alert not sent: ' + e.message);
  }
}

// Add a weekly time trigger for this in the Apps Script editor. It copies the whole sheet, privately, to the owner's Drive.
function weeklyBackup() {
  const ss = SpreadsheetApp.getActive();
  const name = ss.getName() + ' backup ' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd');
  ss.copy(name);
  audit('weekly trigger', 'backup', name);
  alert_('Accounts: ' + name + ' saved in Google Drive');
}

function audit(email, action, details) {
  // Only the name of a setting is sent, never its value: balances stay out of Telegram.
  const what = action === 'config' ? (details.match(/^(open|lock|enc|encryption off|edit passphrase set|telegram bot \w+|alert chat \w+)/) || [])[0]
    : action === 'user' ? details : action === 'clearlog' ? details : '';
  if (what) alert_('Accounts: ' + what + '\nby ' + email);
  sheet('Audit').appendRow([new Date(), safe(email), action, safe(details.slice(0, 2000))]);
}

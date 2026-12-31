// Runs the backend and two client functions against in-memory stand-ins. No network, no real data.
const test = require('node:test'), eq = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), crypto = require('node:crypto'), path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r/g, '');

function backend() {
  const sheets = {}, cache = new Map();
  const strip = (v) => (typeof v === 'string' && v[0] === "'" ? v.slice(1) : v);
  const make = (d = []) => {
    const sh = {
      d,
      appendRow: (r) => (d.push(r.map(strip)), sh), setFrozenRows: () => sh, getLastRow: () => d.length, getMaxRows: () => 1000, insertRowsAfter() {}, deleteRow: (i) => d.splice(i - 1, 1),
      getDataRange: () => ({ getValues: () => d.map((r) => r.slice()) }),
      getRange: (r, c, n = 1, m = 1) => ({
        getValues: () => Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => d[r - 1 + i]?.[c - 1 + j] ?? '')),
        setValues: (v) => v.forEach((row, i) => { d[r - 1 + i] ||= []; row.forEach((x, j) => { d[r - 1 + i][c - 1 + j] = strip(x); }); }),
        setValue: (x) => { d[r - 1][c - 1] = x; }, clearContent() {},
      }),
    };
    return sh;
  };
  const ss = { getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = make()) };
  const ctx = {
    SpreadsheetApp: { getActive: () => ss, flush() {} },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v), remove: (k) => cache.delete(k) }) },
    ContentService: { MimeType: {}, createTextOutput: (s) => ({ s, setMimeType() { return this; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) },
    Utilities: { DigestAlgorithm: {}, computeDigest: (a, s) => crypto.createHash('sha256').update(s).digest(), base64Encode: (b) => Buffer.from(b).toString('base64'), getUuid: () => crypto.randomUUID(), formatDate: () => '2026-12-31' },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'admin@example.test' }) },
  };
  vm.createContext(ctx);
  vm.runInContext(read('apps-script/Code.gs') + ';this.doPost = doPost; this.setup = setup;', ctx);
  ctx.setup();
  ctx.verify = (t) => (t === 'admin' ? 'admin@example.test' : null);
  const call = (b) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ token: 'admin', ...b }) } }).s);
  return { sheets, call };
}

const entry = { id: 'e1', d: '2026-04-10', s: 'R', h: 'diary', p: 'x', c: 500, b: 0 };
const PASS = 'long-test-passphrase';
function locked() {
  const b = backend();
  b.call({ action: 'save', entries: [entry] });
  b.call({ action: 'pin', pin: PASS });
  b.call({ action: 'config', pass: PASS, config: { lock: '2026-06-30' } });
  return b;
}

test('decrypt cannot rewrite the books while encryption is off', () => {
  const { call, sheets } = locked();
  eq.equal(call({ action: 'decrypt', pass: PASS, entries: [{ ...entry, c: 1 }], diary: [] }).error, 'Encryption is off');
  eq.equal(sheets.Entries.d[1][5], 500);
});

test('decrypt still works, with the passphrase, when encryption is on', () => {
  const { call, sheets } = backend();
  call({ action: 'config', config: { enc: { salt: 's', check: 'c' } } });
  call({ action: 'save', entries: [{ id: 'e1', d: '2026-04-10', x: 0, enc: 'sealed' }] });
  call({ action: 'pin', pin: PASS });
  eq.equal(call({ action: 'decrypt', entries: [entry], diary: [] }).error, 'Wrong passphrase');
  eq.equal(call({ action: 'decrypt', pass: PASS, entries: [entry], diary: [] }).ok, true);
  eq.equal(sheets.Entries.d[1][5], 500);
});

test('lock, opening balances, heads, users and the login log need the passphrase', () => {
  const { call } = locked();
  for (const req of [
    { action: 'config', config: { lock: '' } },
    { action: 'config', config: { open: { cash: 9 } } },
    { action: 'config', config: { heads: {} } },
    { action: 'config', config: { events: [], lock: '' } },
    { action: 'user', email: 'new@example.test', role: 'admin' },
    { action: 'clearlog' },
  ]) {
    eq.equal(call(req).error, 'Wrong passphrase', JSON.stringify(req));
    eq.equal(call({ ...req, pass: PASS }).ok, true, JSON.stringify(req));
  }
});

test('news and events need no passphrase, and nothing does before one is set', () => {
  eq.equal(locked().call({ action: 'config', config: { events: [] } }).ok, true);
  eq.equal(backend().call({ action: 'user', email: 'new@example.test', role: 'editor' }).ok, true);
});

// ---------- client
const app = () => read('docs/app.js');
const fn = (start) => { const s = app(), i = s.indexOf(start); return s.slice(i, s.indexOf('\n}', i) + 2); };

test('the page sends the passphrase with every guarded action', async () => {
  const sent = [];
  const ctx = {
    cfg: { pinset: true }, stale: false, editPass: '', saving: 0, device: '', token: 't', toast() {}, $: () => ({ style: {} }),
    askPass: async () => 'PW', post: async (a, p) => (sent.push(p), {}),
  };
  vm.createContext(ctx);
  vm.runInContext(fn('async function api(') + ';this.api = api;', ctx);
  for (const [a, body] of [['save'], ['diary'], ['user'], ['decrypt'], ['clearlog'], ['config', { config: { lock: '' } }], ['config', { config: { open: {} } }]]) {
    await ctx.api(a, body);
    eq.equal(sent.pop().pass, 'PW', a);
  }
  for (const [a, body] of [['load'], ['config', { config: { events: [] } }], ['meeting']]) {
    await ctx.api(a, body);
    eq.equal(sent.pop().pass, undefined, a);
  }
});

test('sign out closes the Audit Desk session; an expired sign-in keeps it', () => {
  const run = (expired) => {
    const sent = [], store = new Map([['desk', 'desk-session']]);
    const ctx = {
      CONFIG: { API_URL: 'x' }, SAVED: 'last2', HOME: '/', token: 't', key: null, rows: {}, ready: true, device: '', window: {},
      sessionStorage: { getItem: (k) => store.get(k) ?? null, removeItem: (k) => store.delete(k) }, localStorage: { removeItem() {} },
      fetch: (u, o) => (sent.push(JSON.parse(o.body)), Promise.resolve()), bioSaved: () => null, location: { reload() {}, replace() {} },
    };
    vm.createContext(ctx);
    vm.runInContext(fn('function logout(') + ';this.logout = logout;', ctx);
    ctx.logout(expired);
    return { sent, store };
  };
  const out = run();
  eq.deepEqual(out.sent, [{ action: 'desk', op: 'close', session: 'desk-session' }]);
  eq.ok(!out.store.has('desk'));
  const expired = run(true);
  eq.deepEqual(expired.sent, []);
  eq.ok(expired.store.has('desk'));
});

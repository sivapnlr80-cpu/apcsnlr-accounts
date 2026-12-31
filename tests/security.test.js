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
  ctx.verify = (t) => (t ? t + '@example.test' : null);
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

const makers = () => {
  const b = backend();
  for (const [u, role] of [['mk', 'maker'], ['mk2', 'maker'], ['ed', 'editor']]) eq.equal(b.call({ action: 'user', email: u + '@example.test', role }).ok, true);
  b.call({ action: 'save', entries: [entry] });
  return b;
};
test('a Maker adds entries and heads, and changes only own entries', () => {
  const { call, sheets } = makers(), mk = { token: 'mk' }, own = { ...entry, id: 'e2' };
  eq.equal(call({ ...mk, action: 'save', entries: [own] }).ok, true);
  eq.equal(call({ ...mk, action: 'save', entries: [{ ...own, c: 700 }] }).ok, true);
  eq.match(call({ ...mk, action: 'save', entries: [{ ...entry, c: 1 }] }).error, /only the entries/);
  eq.match(call({ ...mk, token: 'mk2', action: 'save', entries: [{ ...own, x: 1 }] }).error, /only the entries/);
  eq.deepEqual(sheets.Entries.d.slice(1).map((r) => r[5]), [500, 700]);
  eq.equal(call({ ...mk, action: 'head', head: { id: 'uabcdef1', n: 'Raju', g: 'creditors' } }).ok, true);
  eq.match(call({ ...mk, action: 'head', head: { id: 'uabcdef2', n: 'raju', g: 'creditors' } }).error, /already/);
  eq.equal(call({ ...mk, action: 'head', head: { id: 'uabcdef1', n: 'Other', t: 'income' } }).error, 'Bad head');
  eq.equal(call({ ...mk, action: 'head', head: { id: 'cash', n: 'Other', t: 'income' } }).error, 'Bad head');
  for (const r of [{ action: 'config', config: { heads: {} } }, { action: 'diary', rows: [] }, { action: 'user', email: 'mk2@example.test', role: 'admin' }, { action: 'clearlog' }, { action: 'pin', pin: PASS }]) eq.equal(call({ ...mk, ...r }).error, 'Not allowed', r.action);
  eq.equal(call({ token: 'ed', action: 'head', head: { id: 'uabcdef3', n: 'X', t: 'income' } }).error, 'Not allowed');
});

test('the Maker log has only what Makers did, and a Maker is sent only own lines', () => {
  const { call } = makers();
  call({ token: 'mk', action: 'save', entries: [{ ...entry, id: 'e2' }] });
  call({ token: 'mk2', action: 'head', head: { id: 'uabcdef1', n: 'Raju', g: 'debtors' } });
  call({ token: 'ed', action: 'save', entries: [{ ...entry, id: 'e3' }] });
  const pick = (t) => call({ token: t, action: 'load' });
  eq.deepEqual(pick('admin').makerLog.map((l) => [l.by, l.action, l.id, l.a]), [['mk2@example.test', 'head', 'uabcdef1', 0], ['mk@example.test', 'add', 'e2', 500]]);
  const m = pick('mk');
  eq.deepEqual([m.makerLog.length, m.mine, m.users, m.changes, m.meetings], [1, ['e2'], [], [], []]);
  eq.deepEqual(pick('ed').makerLog, []);
});

test('a Maker needs the passphrase and cannot pass the lock date', () => {
  const { call } = makers(), mk = { token: 'mk', action: 'save', entries: [{ ...entry, id: 'e2' }] };
  call({ action: 'pin', pin: PASS });
  eq.equal(call(mk).error, 'Wrong passphrase');
  eq.equal(call({ token: 'mk', action: 'head', head: { id: 'uabcdef1', n: 'Raju', t: 'asset' } }).error, 'Wrong passphrase');
  call({ action: 'config', pass: PASS, config: { lock: '2026-06-30' } });
  eq.match(call({ ...mk, pass: PASS }).error, /locked/);
});

test('a Maker entry counts only after an admin passes it with the passphrase', () => {
  const { call, sheets } = makers(), mk = (e) => call({ token: 'mk', action: 'save', pass: PASS, entries: [].concat(e) });
  call({ action: 'pin', pin: PASS });
  const a = { ...entry, id: 'a', c: 0, b: 40, k: 'z', x: 2 }, b2 = { ...a, id: 'b', s: 'P', h: 'creditors' };
  eq.equal(mk([a, b2]).ok, true);
  const x = () => Object.fromEntries(sheets.Entries.d.slice(1).map((r) => [r[0], Number(r[8])]));
  const load = () => call({ action: 'load' }), item = (id) => ({ id, at: load().waiting[id].at });
  eq.deepEqual(x(), { e1: 0, a: 2, b: 2 });
  eq.equal(load().summary[2026].income.diary, 500);
  eq.equal(load().waiting.a.by, 'mk@example.test');
  const items = [item('a'), item('b')];
  eq.equal(call({ action: 'pass', items }).error, 'Wrong passphrase');
  for (const t of ['mk', 'ed']) eq.equal(call({ token: t, action: 'pass', pass: PASS, items }).error, 'Not allowed');
  eq.match(call({ token: 'ed', action: 'save', pass: PASS, entries: [a] }).error, /waiting to be passed/);
  eq.match(call({ action: 'pass', pass: PASS, items: [items[0]] }).error, /changed/);
  eq.match(call({ action: 'pass', pass: PASS, items: [{ id: 'a', at: 1 }, items[1]] }).error, /changed/);
  eq.deepEqual(x(), { e1: 0, a: 2, b: 2 });
  eq.equal(call({ action: 'pass', pass: PASS, items }).ok, true);
  eq.deepEqual(x(), { e1: 0, a: 0, b: 0 });
  eq.equal(load().summary[2026].income.diary, 540);
  eq.match(mk({ ...a, b: 90 }).error, /until they are passed/);
  eq.match(call({ action: 'pass', pass: PASS, items }).error, /changed/);
  mk({ ...entry, id: 'c' });
  eq.equal(call({ action: 'pass', reject: true, pass: PASS, items: [item('c')] }).ok, true);
  eq.equal(x().c, 1);
  eq.match(mk({ ...entry, id: 'c' }).error, /until they are passed/);
  eq.deepEqual(load().makerLog.map((l) => [l.action, l.id, l.o]).slice(0, 4), [['reject', 'c', 'admin@example.test'], ['add', 'c', ''], ['pass', 'b', 'admin@example.test'], ['pass', 'a', 'admin@example.test']]);
  mk({ ...entry, id: 'd' });
  const d = [item('d')];
  call({ action: 'config', pass: PASS, config: { lock: '2026-06-30' } });
  eq.match(call({ action: 'pass', pass: PASS, items: d }).error, /locked/);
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
  for (const [a, body] of [['save'], ['pass'], ['head'], ['diary'], ['user'], ['decrypt'], ['clearlog'], ['config', { config: { lock: '' } }], ['config', { config: { open: {} } }]]) {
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

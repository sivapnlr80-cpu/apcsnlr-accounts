// Security alerts go to one private Telegram chat; the weekly backup copies the sheet.
const test = require('node:test'), eq = require('node:assert/strict'), vm = require('node:vm'), fs = require('node:fs'), path = require('node:path');

function backend() {
  const sent = [], rows = [], copies = [];
  let state = JSON.stringify({ bot: 'B', chats: [{ id: '1', name: 'me' }, { id: '-2', name: 'group', group: true }] });
  const ctx = vm.createContext({
    console,
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => state, setProperty: (k, v) => { state = v; } }) },
    UrlFetchApp: { fetch: (url, o) => { sent.push(JSON.parse(o.payload)); return { getContentText: () => '{"ok":true,"result":{}}' }; } },
    SpreadsheetApp: { getActive: () => ({ getName: () => 'Books', copy: (n) => copies.push(n), getSheetByName: () => ({ appendRow: (r) => rows.push(r) }) }) },
    Utilities: { formatDate: () => '2026-12-31' },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'apps-script/Code.gs'), 'utf8'), ctx);
  return { ctx, sent, rows, copies };
}

test('alerts need a private chat, and name the setting without its value', () => {
  const b = backend();
  b.ctx.audit('a@x.test', 'user', 'new@x.test admin');
  eq.equal(b.sent.length, 0, 'off until a chat is chosen');
  eq.throws(() => b.ctx.telegram({ op: 'alert', id: '-2' }, 'a@x.test'), /private/);
  b.ctx.telegram({ op: 'alert', id: '1' }, 'a@x.test');
  b.ctx.audit('a@x.test', 'user', 'new@x.test admin');
  b.ctx.audit('a@x.test', 'config', 'open {"cash":98765}');
  b.ctx.audit('a@x.test', 'config', 'events []');
  eq.equal(b.sent.length, 2);
  eq.match(b.sent[0].text, /new@x\.test admin/);
  eq.doesNotMatch(b.sent[1].text, /98765/);
});

test('turning alerts off or removing the bot is itself reported first', () => {
  for (const req of [{ op: 'alert', id: '' }, { op: 'bot', bot: '' }]) {
    const b = backend();
    b.ctx.telegram({ op: 'alert', id: '1' }, 'a@x.test');
    b.ctx.telegram(req, 'a@x.test');
    eq.equal(b.sent.length, 1);
    eq.equal(b.sent[0].chat_id, '1');
  }
});

test('weekly backup copies the sheet and records it', () => {
  const b = backend();
  b.ctx.weeklyBackup();
  eq.deepEqual(b.copies, ['Books backup 2026-12-31']);
  eq.equal(b.rows[0][2], 'backup');
});

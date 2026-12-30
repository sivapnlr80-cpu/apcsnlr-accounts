const test = require('node:test'), eq = require('node:assert/strict'), E = require('../docs/audit/engine.js'), D = require('../docs/audit/desk.js');
const st = () => ({ audit: { name: 'Demo', year: '2025-26', from: '2025-04-01', to: '2026-03-31', heads: [], banks: [], adj: [], answers: {}, prev: { bs: [{ side: 'A', name: 'Cash', amount: 500, kind: 'cash' }, { side: 'L', name: 'Members deposit', amount: 300, kind: 'other' }, { side: 'L', name: 'Sundry Creditors', amount: 90, kind: 'other' }, { side: 'L', name: 'Surplus', amount: 110, kind: 'surplus' }], ie: [{ side: 'I', name: 'Rent', amount: 10 }, { side: 'E', name: 'Salaries', amount: 5 }], sched: [{ side: 'L', name: 'Raju', amount: 90 }] } }, pages: [] });
test('typed totals of the year make the statements', () => {
  const s = st(); eq.equal(D.openCash(s), 500); s.audit.openCash = 500; const go = o => { D.add(s, o); D.chain(s); };
  go({ side: 'R', head: 'Rent', type: 'income', amount: 200 }); go({ side: 'P', head: 'Salaries', type: 'expense', amount: 120 }); go({ side: 'P', head: 'Raju', type: 'creditor', amount: 40 });
  eq.equal(s.pages.length, 1); eq.equal(s.pages[0].closing, 540); const b = E.balanceSheet(s); eq.equal(b.diff, 0); eq.equal(b.creditors.close, 50); eq.equal(E.incomeExpenditure(s).surplus, 80);
  eq.deepEqual(E.points(s).filter(p => p.group === 1), []); eq.throws(() => D.add(s, { side: 'R', head: 'Rent', amount: 0 }), /amount/);
  D.edit(s, s.pages[0].id, 0, { side: 'R', head: 'Rent', amount: 210 }); D.chain(s); eq.equal(s.pages[0].closing, 550); D.drop(s, s.pages[0].id, 2); D.chain(s); eq.equal(s.pages[0].closing, 590);
});
test('typed days follow each other, whatever order they are typed in', () => {
  const s = st(); s.audit.openCash = 500; D.add(s, { side: 'P', head: 'Salaries', amount: 100, date: '2025-06-01' }); D.chain(s); D.add(s, { side: 'R', head: 'Rent', type: 'income', amount: 50, date: '2025-05-01' }); D.chain(s);
  eq.deepEqual(E.real(s.pages).map(p => [p.opening, p.closing]), [[500, 550], [550, 450]]); eq.throws(() => D.add(s, { side: 'R', head: 'Rent', amount: 5, date: '2024-05-01' }), /not in/);
  D.drop(s, s.pages[1].id, 0); D.chain(s); eq.deepEqual(E.real(s.pages).map(p => [p.opening, p.closing]), [[500, 400]]);
});
test('heads offered on each side', () => { const s = st(), n = k => D.suggest(s, k).map(h => h.name); eq.equal(n('R')[0], 'Rent'); eq.equal(n('P')[0], 'Salaries'); eq.ok(n('P').includes('Raju') && !n('P').includes('Sundry Creditors')); });
test("a head of the user's own, a sub-head, and removing one that is not used", () => {
  const s = st(); D.newHead(s, { name: 'Fish lease', type: 'income' }); eq.equal(E.typeOf(s.audit, 'Fish lease'), 'income'); eq.ok(D.suggest(s, 'R').some(h => h.name === 'Fish lease')); eq.throws(() => D.newHead(s, { name: 'fish lease', type: 'income' }), /already/); eq.throws(() => D.newHead(s, { name: 'Other', type: '' }), /type/);
  D.newHead(s, { name: 'Night watch', parent: 'Salaries' }); eq.equal(E.typeOf(s.audit, 'Night watch'), 'expense'); eq.ok(!D.unused(s, 'Salaries')); D.add(s, { side: 'P', head: 'Night watch', type: 'expense', amount: 40 }); D.chain(s);
  eq.deepEqual(E.receiptsPayments(s).P.find(r => r.name === 'Salaries').subs, [{ name: 'Night watch', amount: 40 }]); eq.throws(() => D.dropHead(s, 'Night watch'), /in use/); D.dropHead(s, 'Fish lease'); eq.ok(!E.headOf(s.audit, 'Fish lease'));
});
test('whole-year totals are not matched with single bank entries', () => { const s = st(); D.add(s, { side: 'R', head: 'Rent', type: 'income', amount: 5 }); D.chain(s); s.audit.banks = [{ name: 'B', last4: '', opening: 0, closing: 10, lines: [{ date: '2025-05-01', part: 'x', dr: 0, cr: 10 }] }]; eq.ok(!E.points(s).some(p => p.id.startsWith('nobook'))); });
test("last year's report in sections, with figures that fit", () => {
  const u = (id, at, text) => ({ id, at, text }), doc = { kind: 'xlsx', units: [u(0, 'DATA!A1', 'Name'), u(1, 'BS!B4', 'Liabilities'), u(2, 'BS!C4', 'As on 31-03-2026'), u(3, 'BS!D4', 'As on 31-03-2025'), u(4, 'BS!B5', 'Members deposit'), u(5, 'BS!C5', '300'), u(6, 'BS!D5', '280')] };
  const secs = D.sections(doc); eq.deepEqual(secs.map(s => s.title), ['DATA', 'BS']); const w = D.place(secs[1].units, doc.units[6]); eq.equal(w.row, 'Members deposit'); eq.equal(w.head, 'As on 31-03-2025');
  eq.equal(D.place([doc.units[4], doc.units[6]], doc.units[6], [{ at: 'BS!D4', v: 'As on 31-03-2025' }, { at: 'BS!D9', v: 'later' }]).head, 'As on 31-03-2025');
  const F = { l_m: { name: 'Balance Sheet liability this year: Members deposit', v: '350.00' }, lo_m: { name: 'Balance Sheet liability last year: Members deposit', v: '300.00' } };
  eq.equal(D.fits(F, { row: 'Members deposit', head: 'As on 31-03-2026' }, '2025-26')[0].key, 'l_m'); eq.equal(D.fits(F, { row: 'Members deposit', head: 'As on 31-03-2025' }, '2025-26')[0].key, 'lo_m');
});

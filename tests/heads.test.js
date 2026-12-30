const test = require('node:test'), eq = require('node:assert').strict, E = require('../docs/audit/engine.js');
const st = () => ({ audit: { heads: [{ name: 'Printing', type: 'expense' }, { name: 'Office expenses', type: 'expense' }, { name: 'Fees', type: 'income' }], adj: [{ id: 'j', dr: 'Printing', cr: 'Fees', amount: 5 }], banks: [], prev: { bs: [{ side: 'A', name: 'Office expenses', amount: 0, kind: 'other' }], ie: [] } }, pages: [{ id: 'p1', page: '1', date: '2025-04-01', opening: 500, closing: 420, entries: [{ side: 'P', head: 'Printing', part: 'x', cash: 60, bank: 0 }, { side: 'P', head: 'Office expenses', part: 'y', cash: 40, bank: 0 }, { side: 'R', head: 'Fees', part: 'z', cash: 20, bank: 0 }] }] });

test('a sub-head is counted in its head and shown below it', () => {
  const s = st(); E.apply(s, { op: 'head.new', name: 'Tea', parent: 'Office expenses' }); E.apply(s, { op: 'entry.set', page: 'p1', i: 0, field: 'head', value: 'Tea' });
  const rp = E.receiptsPayments(s), x = rp.P.find(r => r.name === 'Office expenses'); eq.equal(x.amount, 100); eq.deepEqual(x.subs, [{ name: 'Tea', amount: 60 }]); eq.equal(rp.totR, rp.totP); eq.ok(!rp.P.some(r => r.name === 'Tea'));
  eq.equal(E.typeOf(s.audit, 'Tea'), 'expense'); eq.deepEqual(E.incomeExpenditure(s).X.find(r => r.name === 'Office expenses').subs, [{ name: 'Tea', amount: 60 }]); eq.equal(E.points(s).some(p => p.id === 'head:tea'), false);
  E.apply(s, { op: 'head.rename', from: 'Office expenses', to: 'Contingencies' }); eq.equal(E.receiptsPayments(s).P.find(r => r.name === 'Contingencies').amount, 100);
});
test('the Balance Sheet does not change its balance when heads move', () => { const s = st(), before = E.balanceSheet(s).diff, sur = E.incomeExpenditure(s).surplus; E.apply(s, { op: 'head.rename', from: 'Printing', to: 'Office expenses' }); eq.equal(E.balanceSheet(s).diff, before); eq.equal(E.incomeExpenditure(s).surplus, sur); eq.equal(s.audit.adj[0].dr, 'Office expenses'); eq.equal(s.audit.heads.length, 2); });
test('changes that cannot be made say why', () => {
  const s = st(), no = (o, m) => eq.throws(() => E.apply(s, o), m); no({ op: 'head.new', name: 'fees', type: 'income' }, /already/); no({ op: 'head.new', name: 'New' }, /type/); E.apply(s, { op: 'head.new', name: 'Tea', parent: 'Printing' });
  no({ op: 'head.new', name: 'Milk', parent: 'Tea' }, /sub-head/); no({ op: 'head.rename', from: 'Printing', to: 'Tea' }, /own sub-head/);
});
test('without sub-heads the statements are as before', () => { const s = st(); eq.deepEqual(E.receiptsPayments(s).P.map(r => [r.name, r.amount, r.subs]), [['Printing', 60, undefined], ['Office expenses', 40, undefined], ['Closing cash balance', 420, undefined]]); });

const withPrev = () => { const s = st(); s.audit.heads.push({ name: 'Raju', type: 'creditor' }, { name: 'M.C.', type: 'debtor' }, { name: 'Reserve Fund', type: 'asset' });
  s.audit.prev = { bs: [{ side: 'L', name: 'Reserve Fund', amount: 100, kind: 'other' }, { side: 'L', name: 'Adjusting Head "Due by"', amount: 300, kind: 'other' }, { side: 'A', name: 'Adj. Head "Due to"', amount: 80, kind: 'other' }, { side: 'A', name: 'Reserve Fund', amount: 20, kind: 'other' }, { side: 'A', name: 'Cash', amount: 500, kind: 'cash' }, { side: 'L', name: 'Surplus', amount: 200, kind: 'surplus' }], ie: [], sched: [{ side: 'L', name: 'M.C.', amount: 225 }, { side: 'L', name: 'Tax', amount: 50 }, { side: 'A', name: 'M.C.', amount: 80 }] };
  s.audit.adj = []; s.pages[0].entries.push({ side: 'R', head: 'Raju', cash: 70, bank: 0 }, { side: 'P', head: 'M.C.', cash: 30, bank: 0 }, { side: 'P', head: 'Reserve Fund', cash: 10, bank: 0 }); return s; };
test('creditors and debtors: last year, this year and the persons', () => {
  const o = E.balanceSheet(withPrev()); eq.equal(o.openL, o.openA); eq.equal(o.diff, 0);
  eq.deepEqual(o.creditors, { rows: [{ name: 'M.C.', open: 225, close: 225 }, { name: 'Tax', open: 50, close: 50 }, { name: 'Raju', open: 0, close: 70 }, { name: 'Others, not in the list', open: 25, close: 25 }], open: 300, close: 370 });
  eq.deepEqual(o.debtors, { rows: [{ name: 'M.C.', open: 80, close: 110 }], open: 80, close: 110 });
  eq.equal(o.rows.find(r => r.side === 'A' && r.name === 'Reserve Fund').close, 30); eq.equal(o.rows.find(r => r.side === 'L' && r.name === 'Reserve Fund').close, 100);
});
test('creditors without a last year report', () => { const s = withPrev(); s.audit.prev = { bs: [], ie: [] }; const o = E.balanceSheet(s); eq.deepEqual(o.creditors.rows, [{ name: 'Raju', open: 0, close: 70 }]); eq.equal(o.debtors.close, 30); eq.equal(o.diff, -500); });

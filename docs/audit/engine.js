// Accounting engine: pure functions, no DOM. State = {audit, pages}.
const Engine = (() => {
  const norm = s => String(s ?? '').toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
  const num = v => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[,\s]|rs\.?/gi, '')); return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0; };
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const fmt = n => { n = r2(num(n)); const s = Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); return n < 0 ? '(' + s + ')' : s; };
  const dmy = d => /^\d{4}-\d\d-\d\d/.test(d || '') ? d.slice(0, 10).split('-').reverse().join('-') : (d || '');
  const days = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
  const clone = x => JSON.parse(JSON.stringify(x));
  const TYPES = { income: 'Income', expense: 'Expense', liability: 'Liability', asset: 'Asset', creditor: 'Sundry Creditor', debtor: 'Sundry Debtor', bank: 'Bank account' };
  // The Balance Sheet side of a type, and the lines of a report that stand for all creditors or all debtors.
  const SIDE = { liability: 'L', creditor: 'L', asset: 'A', debtor: 'A' }, PARTY = { L: /\bcreditors?\b|\bdue by\b/, A: /\bdebtors?\b|\bdue to\b/ };
  const amt = e => r2(num(e.cash) + num(e.bank));

  function guess(h) {
    const t = norm(h);
    if (/bank/.test(t) && !/(charge|interest|income|commission|loan)/.test(t)) return 'bank';
    if (/(interest|income|dividend|rent) (received|credited|from|on deposit)|misc.* income|^income/.test(t)) return 'income';
    if (/creditor|payable|advance from|director advance/.test(t)) return 'creditor';
    if (/debtor|receivable/.test(t)) return 'debtor';
    if (/share capital|deposit from/.test(t)) return 'liability';
    if (/furniture|building|machinery|vehicle purchase|investment/.test(t)) return 'asset';
    if (/loan/.test(t)) return 'liability';
    if (/salar|wage|charge|station|printing|audit fee|travel|postage|telephone|electric|repair|maintenance|expense|allowance/.test(t)) return 'expense';
    return '';
  }
  const headOf = (a, name) => (a.heads || []).find(h => norm(h.name) === norm(name));
  // A sub-head has `parent`, the name of its head. It takes the type of that head and is counted in it.
  const rootOf = (a, name) => { const h = headOf(a, name); return h?.parent ? headOf(a, h.parent) || h : h; };
  // A head without a type takes it from last year's Income and Expenditure, when it was there under the same name.
  const typeOf = (a, name) => { const h = rootOf(a, name), t = h?.type; if (t) return t; const n = norm(h?.name || name), q = (a.prev?.ie || []).find(p => norm(p.name) === n && !carried(p.name)); return q ? (q.side === 'I' ? 'income' : 'expense') : ''; };
  // A profit or loss brought forward, or the balancing figure: not an income or expense of the year.
  const carried = n => /^(to |by )?((previous|last|prior|earlier) years? s? ?|accumulated |net )(net )?(profit|loss|surplus|deficit)\b|^(to |by )?(profit|loss|surplus|deficit)( (for|of|during) the year)?$/.test(norm(n));
  const sorted = pages => [...pages].sort((x, y) => (x.date || '9').localeCompare(y.date || '9') || (x.n ?? 0) - (y.n ?? 0));
  const real = pages => sorted(pages).filter(p => !p.adj);

  function sums(p) {
    const o = { rc: 0, rb: 0, pc: 0, pb: 0 };
    for (const e of p.entries || []) { const k = e.side === 'R' ? 'r' : 'p'; o[k + 'c'] += num(e.cash); o[k + 'b'] += num(e.bank); }
    for (const k in o) o[k] = r2(o[k]);
    return o;
  }
  function books(st) {
    const heads = new Map();
    for (const p of sorted(st.pages)) for (const e of p.entries || []) {
      const own = headOf(st.audit, e.head), name = rootOf(st.audit, e.head)?.name || e.head, k = norm(name), f = e.side === 'R' ? 'r' : 'p'; if (!heads.has(k)) heads.set(k, { name, r: 0, p: 0 });
      const h = heads.get(k); h[f] = r2(h[f] + amt(e));
      if (own && norm(own.name) !== k) { h.subs = h.subs || new Map(); const q = h.subs.get(own.name) || { r: 0, p: 0 }; q[f] = r2(q[f] + amt(e)); h.subs.set(own.name, q); }
    }
    const rp = real(st.pages), open = rp.length ? num(rp[0].opening) : 0;
    let cash = open; for (const p of st.pages) { const s = sums(p); cash = r2(cash + s.rc - s.pc); }
    return { heads: [...heads.values()], open, close: cash };
  }
  // The sub-heads inside a line of a statement: { subs: [{ name, amount }] }, or nothing.
  const part = (m, f) => { const l = m ? [...m].map(([name, q]) => ({ name, amount: r2(f(q)) })).filter(x => x.amount) : []; return l.length ? { subs: l } : {}; };
  function receiptsPayments(st) {
    const b = books(st), R = [{ name: 'Opening cash balance', amount: b.open }], P = [];
    for (const h of b.heads) {
      const bank = typeOf(st.audit, h.name) === 'bank';
      if (h.r) R.push({ name: h.name + (bank ? ' (withdrawal)' : ''), amount: h.r, ...part(h.subs, q => q.r) });
      if (h.p) P.push({ name: h.name + (bank ? ' (remittance)' : ''), amount: h.p, ...part(h.subs, q => q.p) });
    }
    P.push({ name: 'Closing cash balance', amount: b.close });
    const t = l => r2(l.reduce((s, x) => s + x.amount, 0));
    return { R, P, totR: t(R), totP: t(P) };
  }
  // movement per head, natural sign: credit positive (receipts and journal credits)
  function movements(st) {
    const m = new Map(), add = (n, c) => { const own = headOf(st.audit, n), name = rootOf(st.audit, n)?.name || n, k = norm(name); if (!m.has(k)) m.set(k, { name, cr: 0 }); const x = m.get(k); x.cr = r2(x.cr + c); if (own && norm(own.name) !== k) sub(x, own.name, c); };
    const sub = (x, n, c) => { x.subs = x.subs || new Map(); x.subs.set(n, { cr: r2((x.subs.get(n)?.cr || 0) + c) }); };
    for (const h of books(st).heads) { add(h.name, h.r - h.p); if (h.subs) for (const [n, q] of h.subs) sub(m.get(norm(h.name)), n, q.r - q.p); }
    for (const j of st.audit.adj || []) { add(j.dr, -num(j.amount)); add(j.cr, num(j.amount)); }
    return [...m.values()];
  }
  function incomeExpenditure(st) {
    const I = [], X = [], prev = st.audit.prev?.ie || [], seen = new Set();
    const pv = (n, side) => { const q = prev.find(p => p.side === side && norm(p.name) === norm(n)); if (q) seen.add(q); return q ? num(q.amount) : null; };
    for (const m of movements(st)) {
      const t = typeOf(st.audit, m.name);
      if (t === 'income' && m.cr) I.push({ name: m.name, amount: m.cr, prev: pv(m.name, 'I'), ...part(m.subs, q => q.cr) });
      if (t === 'expense' && m.cr) X.push({ name: m.name, amount: r2(-m.cr), prev: pv(m.name, 'E'), ...part(m.subs, q => -q.cr) });
    }
    for (const p of prev) if (!seen.has(p) && !carried(p.name)) (p.side === 'I' ? I : X).push({ name: p.name, amount: 0, prev: num(p.amount) });
    const t = l => r2(l.reduce((s, x) => s + x.amount, 0));
    const totI = t(I), totX = t(X);
    return { I, X, totI, totX, surplus: r2(totI - totX), hasPrev: prev.length > 0 };
  }
  function balanceSheet(st) {
    const a = st.audit, prev = a.prev?.bs || [], rows = [], used = new Set(), mv = movements(st), ie = incomeExpenditure(st), b = books(st);
    const push = (side, group, name, open, close, kind) => rows.push({ side, group, name, open, close: r2(close), kind });
    // Last year's items, each with this year's movement. `parts` are the persons inside one line for all creditors or debtors.
    const items = prev.filter(p => (p.kind || 'other') === 'other').map(p => ({ p, move: 0, parts: [] }));
    const all = Object.fromEntries(['L', 'A'].map(s => [s, items.find(x => x.p.side === s && PARTY[s].test(norm(x.p.name)))]));
    for (const x of a.prev?.sched || []) all[x.side]?.parts.push({ name: x.name, open: num(x.amount), close: num(x.amount) });
    for (const m of mv) {
      const h = headOf(a, m.name), t = typeOf(a, m.name), s = SIDE[t], k = norm(h?.bs || m.name); if (t && !s) continue;
      const same = items.filter(x => norm(x.p.name) === k); let it = same.find(x => x.p.side === s) || same[0], part = it && it === all[it.p.side] && norm(m.name) !== norm(it.p.name);
      if (!it && s && all[s] && h.bs !== '-' && (t === 'creditor' || t === 'debtor' || all[s].parts.some(q => norm(q.name) === norm(m.name)))) { it = all[s]; part = true; }
      if (!it) continue;
      const c = it.p.side === 'L' ? m.cr : -m.cr; used.add(m); it.move = r2(it.move + c);
      if (part) { const q = it.parts.find(q => norm(q.name) === norm(m.name)); q ? q.close = r2(q.close + c) : it.parts.push({ name: m.name, open: 0, close: r2(c) }); }
    }
    for (const { p, move, parts } of items) {
      const open = num(p.amount), close = r2(open + move); push(p.side, p.group || (p.side === 'L' ? 'Liabilities' : 'Assets'), p.name, open, close, 'other'); const row = rows.at(-1);
      row.party = PARTY[p.side].test(norm(p.name)) || PARTY[p.side].test(norm(p.group));
      if (parts.length) { const l = f => r2(parts.reduce((s, q) => s + q[f], 0)), o = r2(open - l('open')), c = r2(close - l('close')); if (o || c) parts.push({ name: (a.prev.sched || []).some(x => x.side === p.side) ? 'Others, not in the list' : p.name, open: o, close: c }); row.parts = parts; }
    }
    for (const m of mv) {
      if (used.has(m) || !m.cr) continue;
      const t = typeOf(a, m.name);
      if (SIDE[t]) { push(SIDE[t], 'Current year movement', m.name, 0, SIDE[t] === 'L' ? m.cr : -m.cr, 'new'); rows.at(-1).party = t === 'creditor' || t === 'debtor'; }
      else if (!t) push('L', 'Suspense (head not classified)', m.name, 0, m.cr, 'suspense');
    }
    const sur = prev.filter(p => p.kind === 'surplus').reduce((s, p) => s + (p.side === 'L' ? 1 : -1) * num(p.amount), 0);
    const total = r2(sur + ie.surplus);
    if (total >= 0) push('L', 'Reserves and surplus', 'Accumulated surplus', sur, total, 'surplus'); else push('A', 'Accumulated loss', 'Accumulated deficit', -sur, -total, 'surplus');
    const pc = prev.find(p => p.kind === 'cash');
    push('A', 'Cash and bank', 'Cash on hand', pc ? num(pc.amount) : b.open, b.close, 'cash');
    const banks = a.banks || [];
    if (banks.length) for (const k of banks) push('A', 'Cash and bank', bankName(k), num(k.opening), num(k.closing), 'bank');
    else {
      const o = prev.filter(p => p.kind === 'bank').reduce((s, p) => s + num(p.amount), 0);
      const c = mv.filter(m => typeOf(a, m.name) === 'bank').reduce((s, m) => s - m.cr, 0);
      if (o || c) push('A', 'Cash and bank', 'Cash at banks', o, o + c, 'bank');
    }
    const t = (s, f) => r2(rows.filter(r => r.side === s).reduce((n, r) => n + num(r[f]), 0));
    const o = { rows, totL: t('L', 'close'), totA: t('A', 'close'), openL: t('L', 'open'), openA: t('A', 'open'), partial: !prev.length };
    const party = s => { const l = rows.filter(r => r.side === s && r.party).flatMap(r => r.parts || [r]).map(({ name, open, close }) => ({ name, open, close })), f = k => r2(l.reduce((n, r) => n + r[k], 0)); return { rows: l, open: f('open'), close: f('close') }; };
    o.creditors = party('L'); o.debtors = party('A');
    o.diff = r2(o.totL - o.totA); return o;
  }
  const bankName = k => k.name + (k.last4 ? ' (..' + k.last4 + ')' : '');

  // Match statement lines with book amounts. One book amount per page is used once.
  function reconcile(st) {
    const pool = [];
    for (const p of st.pages) {
      const c = new Map();
      for (const e of p.entries || []) { const a = amt(e); if (!a) continue; const k = a + ''; const o = c.get(k) || { R: [], P: [] }; o[e.side === 'R' ? 'R' : 'P'].push(e); c.set(k, o); }
      for (const [a, o] of c) for (let i = 0; i < Math.max(o.R.length, o.P.length); i++) pool.push({ page: p, amount: +a, r: o.R[i], p: o.P[i], used: false });
    }
    const out = [];
    for (const k of st.audit.banks || []) for (const l of k.lines || []) {
      const a = num(l.dr) || num(l.cr);
      const c = pool.filter(x => !x.used && x.amount === a && (!l.date || !x.page.date || Math.abs(days(l.date, x.page.date)) <= 120))
        .sort((x, y) => Math.abs(days(l.date, x.page.date)) - Math.abs(days(l.date, y.page.date)))[0];
      if (c) c.used = true;
      out.push({ bank: k, line: l, amount: a, dr: !!num(l.dr), hit: c || null, gap: c && l.date && c.page.date ? days(l.date, c.page.date) : null });
    }
    return { lines: out, pool };
  }

  function points(st) {
    const a = st.audit, L = [], add = (id, sev, page, q, defect, extra) => L.push({ id, sev, page, q, defect, ...extra });
    const rp = real(st.pages);
    rp.forEach((p, i) => {
      const s = sums(p), calc = r2(num(p.opening) + s.rc - s.pc), pg = p.typed ? p.page : 'p.' + p.page;
      // An amount of exactly the difference between the two Bank columns stands in the Cash column: it was read in the wrong column.
      const gapB = r2(s.rb - s.pb), low = gapB > 0 ? 'P' : 'R', at = gapB ? (p.entries || []).findIndex(e => e.side === low && !num(e.bank) && num(e.cash) === Math.abs(gapB)) : -1, hit = p.entries?.[at];
      const good = hit && p.closing != null && r2(calc + (low === 'P' ? 1 : -1) * num(hit.cash)) === num(p.closing);
      const col = good ? { quick: [{ label: `Move ${fmt(hit.cash)} (${hit.part || hit.head}) to the Bank column`, ops: [{ op: 'entry.set', page: p.page, i: at, field: 'bank', value: num(hit.cash) }, { op: 'entry.set', page: p.page, i: at, field: 'cash', value: 0 }] }] } : undefined;
      if (p.closing != null && calc !== num(p.closing)) add('cash:' + p.id, 3, p.page, `Cash does not tally on ${pg}. The entries give a closing balance of ${fmt(calc)}, but the book shows ${fmt(p.closing)}. Which entry is wrong?`, `Cash closing balance on ${pg} is written as Rs. ${fmt(p.closing)}, but works out to Rs. ${fmt(calc)}. Difference Rs. ${fmt(num(p.closing) - calc)}.`, col);
      if (i && num(rp[i - 1].closing) !== num(p.opening)) add('open:' + p.id, 3, p.page, `${pg} opens with ${fmt(p.opening)}, but the page before it (p.${rp[i - 1].page}) closes with ${fmt(rp[i - 1].closing)}. Is a page missing in between?`, `Opening cash on ${pg} (Rs. ${fmt(p.opening)}) does not agree with the closing cash on p.${rp[i - 1].page} (Rs. ${fmt(rp[i - 1].closing)}).`);
      if (s.rb !== s.pb) add('bank:' + p.id, 3, p.page, `The Bank/Adj. columns on ${pg} do not agree: receipts ${fmt(s.rb)}, payments ${fmt(s.pb)}. What is the correct amount?`, `Bank/Adjustment columns on ${pg} do not agree: receipts Rs. ${fmt(s.rb)}, payments Rs. ${fmt(s.pb)}.`, col);
      if (p.totals) for (const [k, side, v] of [['r', 'receipts', num(p.opening) + s.rc + s.rb], ['p', 'payments', calc + s.pc + s.pb]]) {
        const w = p.totals[k]; if (w != null && w !== '' && num(w) !== r2(v)) add('tot:' + k + p.id, 2, p.page, `The ${side} total on ${pg} is written as ${fmt(w)}, but it works out to ${fmt(v)}. Has the book been corrected?`, `The ${side} total on ${pg} is written as Rs. ${fmt(w)}. It should be Rs. ${fmt(v)}.`);
      }
      (p.entries || []).forEach((e, j) => {
        if (e.unsure) add(`read:${p.id}:${j}`, 2, p.page, `"${e.part || e.head}" ${fmt(amt(e))} on ${pg} needs checking${e.te ? ` (in the book: ${e.te})` : ''}. Are the head, name and amount correct?`, `Entry "${e.part || e.head}" on ${pg} is not legible.`, { unsure: j });
        if (e.side === 'P' && typeOf(a, e.head) === 'income') add(`side:${p.id}:${j}`, 2, p.page, `"${e.head}" ${fmt(amt(e))} is on the payments side of ${pg}, but it is income. Should it move to the receipts side?`, `Income "${e.head}" of Rs. ${fmt(amt(e))} on ${pg} is entered on the payments side.`, { quick: [{ label: 'Move to receipts side', ops: flip(p, amt(e)) }] });
      });
    });
    for (const p of st.pages) (p.issues || []).forEach((x, i) => add(`ai:${p.id}:${i}`, x.sev || 2, p.page, x.q, x.defect));
    for (const h of books(st).heads) if (!typeOf(a, h.name)) add('head:' + norm(h.name), 3, '', `What type of head is "${h.name}" (receipts ${fmt(h.r)}, payments ${fmt(h.p)})? This decides whether it goes to Income & Expenditure or the Balance Sheet.`, `Head "${h.name}" is not classified.`, { head: h.name });

    // Totals of the whole year cannot be matched with single bank entries.
    const rec = st.pages.some(p => p.whole) ? { lines: [], pool: [] } : reconcile(st);
    const lineText = x => `${bankName(x.bank)}, ${dmy(x.line.date)}, ${x.line.part || ''}, Rs. ${fmt(x.amount)} ${x.dr ? 'debit' : 'credit'}`;
    rec.lines.forEach((x, i) => {
      const id = `${norm(x.bank.name)}${x.bank.last4 || ''}:${x.line.date}:${x.amount}:${x.dr ? 'd' : 'c'}`;
      if (!x.hit) return add('nobook:' + id, 3, 'Bank', `This is in the bank statement but not in the cash book: ${lineText(x)}. What is it for, and which head should it go under?`, `${lineText(x)} appears in the bank statement but not in the cash book.`);
      if (Math.abs(x.gap) > 3) {
        const p = x.hit.page, s = sums(p), e = x.hit.r, cash = e && num(e.cash), avail = r2(num(p.opening) + s.rc - (cash || 0));
        const short = x.gap > 0 && cash && avail < s.pc;
        add('gap:' + id, short ? 3 : 2, p.page, `Rs. ${fmt(x.amount)} is dated ${dmy(p.date)} in the cash book, but ${dmy(x.line.date)} in the bank. ${short ? `Cash in hand that day was only ${fmt(avail)}, yet payments of ${fmt(s.pc)} are entered. How were they paid?` : 'What is the reason for the gap?'}`,
          `Rs. ${fmt(x.amount)} is entered in the cash book on ${dmy(p.date)} (p.${p.page}), but the bank date is ${dmy(x.line.date)}.${short ? ` Cash in hand without this drawal was Rs. ${fmt(avail)}, against cash payments of Rs. ${fmt(s.pc)} entered that day.` : ''}`);
      }
    });
    const hitPages = new Set(rec.lines.filter(x => x.hit).map(x => x.hit.page.id));
    if ((a.banks || []).length) for (const x of rec.pool) { const e = x.r && typeOf(a, x.r.head) === 'bank' ? x.r : x.p && typeOf(a, x.p.head) === 'bank' ? x.p : null; if (e && !x.used && !hitPages.has(x.page.id)) add(`nobank:${x.page.id}:${x.amount}`, 3, x.page.page, `${e.head} Rs. ${fmt(x.amount)} is on p.${x.page.page} of the cash book, but not in the bank statements. Is the cheque still pending?`, `${e.head} entry of Rs. ${fmt(x.amount)} on p.${x.page.page} is not found in the bank statements.`); }
    for (const k of a.banks || []) {
      const c = r2(num(k.opening) + (k.lines || []).reduce((s, l) => s + num(l.cr) - num(l.dr), 0)), id = norm(bankName(k));
      if (c !== num(k.closing)) add('bcl:' + id, 3, 'Bank', `The ${bankName(k)} statement closes with ${fmt(k.closing)}, but its entries give ${fmt(c)}. Is a statement page missing?`, `${bankName(k)}: closing balance Rs. ${fmt(k.closing)} does not agree with the calculated Rs. ${fmt(c)}.`);
      if (!(k.lines || []).length) add('idle:' + id, 2, 'Bank', `${bankName(k)} holds Rs. ${fmt(k.closing)} and had no transactions all year. Is this account in the society's books, and what is its status?`, `${bankName(k)} had no transactions during the year. Balance Rs. ${fmt(k.closing)}. Its status and entry in the general ledger need confirmation.`);
    }
    const chq = new Map();
    for (const p of st.pages) for (const e of p.entries || []) for (const m of String(e.part || '').matchAll(/(?:cheque|chq|ch\.? ?no|c\.? ?no)[^\d]{0,8}(\d{4,9})/gi)) chq.set(+m[1].slice(-5), { p: p.page, len: m[1].length });
    const ns = [...chq.keys()].sort((x, y) => x - y);
    ns.forEach((n, i) => { const g = n - ns[i - 1]; if (i && g > 1 && g <= 5) for (let m = ns[i - 1] + 1; m < n; m++) add('chq:' + m, 2, chq.get(n).p, `The cheque ending ${String(m).padStart(5, '0')} is not in the cash book (${String(ns[i - 1]).padStart(5, '0')} is followed by ${String(n).padStart(5, '0')}). Was it cancelled or left unused?`, `Cheque number ending ${String(m).padStart(5, '0')} is not accounted for in the cash book.`); });
    if (a.prev?.bs?.length) {
      const pb = a.prev.bs, pc = pb.find(p => p.kind === 'cash'), b = books(st);
      if (pc && num(pc.amount) !== b.open) add('pcash', 3, '', `Last year's Balance Sheet shows cash of ${fmt(pc.amount)}, but the cash book opens with ${fmt(b.open)}. Why is there a difference?`, `Opening cash Rs. ${fmt(b.open)} does not agree with last year's Balance Sheet (Rs. ${fmt(pc.amount)}).`);
      const bk = pb.filter(p => p.kind === 'bank'), o = r2(bk.reduce((s, p) => s + num(p.amount), 0)), n = r2((a.banks || []).reduce((s, k) => s + num(k.opening), 0));
      if (bk.length && (a.banks || []).length && o !== n) add('pbank', 3, '', `Last year's Balance Sheet shows bank balances of ${fmt(o)}, but the statements open with ${fmt(n)}. What explains the difference of ${fmt(n - o)}?`, `Opening bank balances per statements (Rs. ${fmt(n)}) do not agree with last year's Balance Sheet (Rs. ${fmt(o)}).`);
      const t = s => r2(pb.filter(p => p.side === s).reduce((x, p) => x + num(p.amount), 0));
      if (t('L') !== t('A')) add('ptally', 3, '', `Last year's Balance Sheet does not tally as read: liabilities ${fmt(t('L'))}, assets ${fmt(t('A'))}. Was an item missed in the upload?`, `Last year's Balance Sheet does not agree: liabilities Rs. ${fmt(t('L'))}, assets Rs. ${fmt(t('A'))}.`);
      for (const r of balanceSheet(st).rows) if (r.close < 0 && r.kind !== 'surplus') add('neg:' + norm(r.name), 2, '', `"${r.name}" comes to a negative balance of ${fmt(r.close)} in the Balance Sheet. Last year it was ${fmt(r.open)}. Is there interest, a waiver or another head to add?`, `"${r.name}" shows a negative balance of Rs. ${fmt(-r.close)}.`);
      if (pb.some(p => p.side === 'A' && /fixed|furniture|building|machin|vehicle|computer/i.test(p.group + ' ' + p.name)) && !(a.adj || []).some(j => /deprec/i.test(j.dr + j.note))) add('dep', 1, '', 'There are fixed assets but no depreciation entry. What rates should be used?', 'Depreciation on fixed assets has not been provided.');
    }
    if (rp.length) add('yearend', 1, '', 'Were any expenses unpaid at the year end (salary, audit fee), or any income still to be received? If so, give the names and amounts.', 'Outstanding expenses and accrued income at the year end have not been confirmed.');
    // Order of work: 1 = report totals depend on it, 2 = needs an explanation, 3 = year-end entries.
    const first = ['ptally', 'open', 'cash', 'bank', 'bcl', 'pcash', 'pbank', 'read', 'side', 'nobook', 'nobank', 'head'];
    for (const p of L) { const k = p.id.split(':')[0]; p.group = k === 'yearend' || k === 'dep' ? 3 : first.includes(k) ? 1 : 2; p.rank = p.group * 100 + (p.group === 1 ? first.indexOf(k) : 10 - p.sev); }
    return L.sort((x, y) => x.rank - y.rank);
  }
  const flip = (p, a) => (p.entries || []).map((e, i) => amt(e) === a ? { op: 'entry.set', page: p.page, i, field: 'side', value: e.side === 'R' ? 'P' : 'R' } : null).filter(Boolean);
  // The working order, start to finish. Exactly one step is "now".
  function steps(st) {
    const a = st.audit, sk = a.skip || {}, n = real(st.pages).length, all = n ? points(st) : [], open = all.filter(p => isOpen(a, p)), g = i => open.filter(p => p.group === i).length;
    const s = [
      { k: 'cash', title: a.typing ? 'Finish the receipts and payments' : 'Enter the cash book', what: a.typing ? 'What you typed so far is kept. Go on from there.' : 'Scan the pages, or type the receipts and payments here.', next: 'Receipts & Payments, Income & Expenditure and the Balance Sheet are made from it.', done: n > 0 && !a.typing, info: real(st.pages).some(p => p.typed) ? 'Typed here' : n ? n + ' pages read' : '' },
      { k: 'bank', title: 'Upload the bank statements', what: 'Upload a statement for every account the society holds, for the full year.', next: 'Each bank entry is matched with the cash book. Anything that does not match becomes a point.', done: (a.banks || []).length > 0, skip: true, info: (a.banks || []).length ? a.banks.length + ' accounts read' : '' },
      { k: 'prev', title: "Upload last year's audit report", what: 'Upload every page of the full report: scanned PDF, photos, Word or Excel.', next: 'Its closing balances become this year\'s opening balances, and its layout becomes the format of this year\'s report.', done: (a.prev?.bs || []).length > 0, skip: true, info: (a.prev?.bs || []).length ? a.prev.bs.length + ' items read' : '' },
      { k: 'must', group: 1, title: 'Answer the points that change the totals', what: 'Tally errors, missing entries and unclassified heads, one at a time.', next: 'Each reply corrects the books, and the reports update at once.', done: n > 0 && !g(1), left: g(1) },
      { k: 'explain', group: 2, title: 'Answer the points that need an explanation', what: 'Date gaps, cheque gaps, headings and similar remarks.', next: 'Points you cannot clear go to the defect sheet with your reply.', done: n > 0 && !g(2), left: g(2) },
      { k: 'year', group: 3, title: 'Add the year-end entries', what: 'Outstanding expenses, income due and depreciation.', next: 'Income & Expenditure and the Balance Sheet become final.', done: n > 0 && !g(3), left: g(3) },
      { k: 'format', title: "Prepare the report in last year's format", what: 'The app changes the years and puts in this year\'s figures. You fill in what it cannot find.', next: 'Anything still from last year is marked in yellow until you confirm it.', done: !!a.fmt?.ready && !a.fmt.left, skip: true, left: a.fmt?.ready ? a.fmt.left : 0, info: 'Ready' },
      { k: 'report', title: 'Check and download the reports', what: 'The full report, the statements in Excel and the defect sheet.', next: 'Compare them with the books, then sign and submit.', done: false }];
    for (const x of s) if (x.skip && !x.done && sk[x.k]) { x.done = true; x.skipped = true; x.info = 'Left for later'; }
    const now = s.find(x => !x.done); s.forEach((x, i) => { x.no = i + 1; x.now = x === now; });
    return s;
  }
  const isOpen = (a, p) => { const x = (a.answers || {})[p.id]; return !x || (x.status === 'fixed' && !p.id.startsWith('ai:') && p.id !== 'yearend'); };

  const need = (c, m) => { if (!c) throw new Error(m); };
  const FIELDS = ['side', 'head', 'part', 'cash', 'bank'];
  function cleanEntry(e) { need(e && (e.side === 'R' || e.side === 'P'), 'side must be R or P'); need(String(e.head || '').trim(), 'head missing'); return { side: e.side, head: String(e.head).trim().slice(0, 120), part: String(e.part || '').slice(0, 240), cash: num(e.cash), bank: num(e.bank), ...(e.te ? { te: String(e.te).slice(0, 300) } : {}), ...(e.unsure || /[\u0c00-\u0c7f]/.test(e.head) ? { unsure: true } : {}) }; }
  function setHead(a, name, type, bs) { let h = headOf(a, name); if (!h) { h = { name: String(name).trim(), type: '' }; a.heads = a.heads || []; a.heads.push(h); } if (type && TYPES[type]) h.type = type; if (bs !== undefined) h.bs = String(bs || ''); return h; }
  // Mutates st. Returns ids of changed pages.
  function apply(st, o) {
    const a = st.audit, touched = [], pg = l => { const p = st.pages.find(p => p.id === l) || st.pages.find(p => norm(p.page) === norm(String(l).replace(/^p\.?\s*/i, ''))); need(p, 'page not found: ' + l); touched.push(p.id); return p; };
    const ent = () => { const p = pg(o.page), e = p.entries[o.i]; need(e, 'entry not found'); return [p, e]; };
    switch (o.op) {
      case 'entry.set': { const [, e] = ent(); need(FIELDS.includes(o.field), 'bad field'); if (o.field === 'side') need(/^[RP]$/.test(o.value), 'bad side'); e[o.field] = o.field === 'cash' || o.field === 'bank' ? num(o.value) : String(o.value); delete e.unsure; if (o.field === 'head' && !headOf(a, e.head)) setHead(a, e.head, guess(e.head)); break; }
      case 'entry.add': { const p = pg(o.page), e = cleanEntry(o.entry); p.entries.push(e); if (!headOf(a, e.head)) setHead(a, e.head, o.entry.type || guess(e.head)); break; }
      case 'entry.del': { const [p] = ent(); p.entries.splice(o.i, 1); break; }
      case 'page.set': { const p = pg(o.page); need(['opening', 'closing', 'date', 'page'].includes(o.field), 'bad field'); if (o.field === 'date') need(/^\d{4}-\d\d-\d\d$/.test(o.value), 'date must be YYYY-MM-DD'); p[o.field] = o.field === 'opening' || o.field === 'closing' ? num(o.value) : String(o.value); break; }
      case 'page.adj': { need((o.entries || []).length && /^\d{4}-\d\d-\d\d$/.test(o.date || ''), 'date and entries needed'); const p = { id: 'adj' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), page: String(o.page || 'Not in book ' + dmy(o.date)), date: o.date, adj: true, n: 999, entries: o.entries.map(cleanEntry), issues: [] }; st.pages.push(p); touched.push(p.id); o.entries.forEach(e => { if (!headOf(a, e.head)) setHead(a, e.head, e.type || guess(e.head)); }); break; }
      case 'head.type': need(TYPES[o.type], 'bad type'); setHead(a, rootOf(a, o.head)?.name || o.head, o.type, o.bs); break;
      case 'head.new': { const n = String(o.name || '').trim().slice(0, 120); need(n, 'Write the name of the new head'); need(!headOf(a, n), `"${n}" is already in the list of heads`); if (o.parent) { const q = headOf(a, o.parent); need(q, 'The main head was not found'); need(!q.parent, 'A sub-head cannot have its own sub-heads'); setHead(a, n).parent = q.name; } else { need(TYPES[o.type], 'Choose the type of the new head'); setHead(a, n, o.type); } break; }
      case 'head.rename': { need(o.from && String(o.to || '').trim(), 'names needed'); const f = headOf(a, o.from), t = headOf(a, o.to), to = String(o.to).trim(); need(!(f && t?.parent && norm(t.parent) === norm(f.name)), 'A head cannot be moved into its own sub-head'); if (f && t && t !== f && t.parent) need(!a.heads.some(h => h.parent && norm(h.parent) === norm(f.name)), 'This head has sub-heads. Move it to a main head'); for (const h of a.heads || []) if (h.parent && norm(h.parent) === norm(o.from)) h.parent = t?.name || to; for (const j of a.adj || []) for (const k of ['dr', 'cr']) if (norm(j[k]) === norm(o.from)) j[k] = to; for (const p of st.pages) for (const e of p.entries || []) if (norm(e.head) === norm(o.from)) { e.head = String(o.to).trim(); touched.push(p.id); } if (f && !t) f.name = String(o.to).trim(); else if (f && f !== t) a.heads = a.heads.filter(h => h !== f); break; }
      case 'bank.set': { const k = (a.banks || []).find(k => norm(bankName(k)) === norm(o.bank) || (o.bank && String(k.last4) === String(o.bank))); need(k && ['name', 'opening', 'closing'].includes(o.field), 'bank not found'); k[o.field] = o.field === 'name' ? String(o.value) : num(o.value); break; }
      case 'adj.add': { need(o.dr && o.cr && num(o.amount) > 0, 'dr, cr and amount needed'); const known = n => headOf(a, n) || (a.prev?.bs || []).some(p => norm(p.name) === norm(n)); if (!known(o.dr)) setHead(a, o.dr, o.drType || guess(o.dr)); else if (o.drType && !typeOf(a, o.dr)) setHead(a, o.dr, o.drType); if (!known(o.cr)) setHead(a, o.cr, o.crType || guess(o.cr)); else if (o.crType && !typeOf(a, o.cr)) setHead(a, o.cr, o.crType); a.adj = a.adj || []; a.adj.push({ id: 'j' + Math.random().toString(36).slice(2, 8), dr: String(o.dr), cr: String(o.cr), amount: num(o.amount), note: String(o.note || '') }); break; }
      case 'adj.del': a.adj = (a.adj || []).filter(j => j.id !== o.id); break;
      case 'prev.set': { a.prev = a.prev || { bs: [], ie: [] }; const p = (a.prev.bs || []).find(p => norm(p.name) === norm(o.name)); need(p, 'item not found: ' + o.name); p.amount = num(o.amount); break; }
      case 'prev.add': { a.prev = a.prev || { bs: [], ie: [] }; need(/^[LA]$/.test(o.side) && o.name, 'side and name needed'); a.prev.bs.push({ side: o.side, group: String(o.group || ''), name: String(o.name), amount: num(o.amount), kind: ['cash', 'bank', 'surplus'].includes(o.kind) ? o.kind : 'other' }); break; }
      default: need(false, 'unknown change: ' + o.op);
    }
    return touched;
  }
  function describe(st, o) {
    const p = o.page && (st.pages.find(p => p.id === o.page) || st.pages.find(p => norm(p.page) === norm(String(o.page).replace(/^p\.?\s*/i, '')))), e = p?.entries?.[o.i];
    const v = x => typeof x === 'number' ? fmt(x) : x === 'R' ? 'Receipts' : x === 'P' ? 'Payments' : String(x ?? '');
    const en = e => `${e.side === 'R' ? 'Receipt' : 'Payment'}: ${e.head} ${fmt(num(e.cash) + num(e.bank))}`;
    switch (o.op) {
      case 'entry.set': return `p.${p?.page}, ${e ? e.part || e.head : '?'}: ${o.field} ${v(e?.[o.field])} → ${v(['cash', 'bank'].includes(o.field) ? num(o.value) : o.value)}`;
      case 'entry.add': return `p.${p?.page}: new entry, ${en(o.entry || {})}`;
      case 'entry.del': return `p.${p?.page}: delete, ${e ? en(e) : '?'}`;
      case 'page.set': return `p.${p?.page}: ${o.field} ${v(p?.[o.field])} → ${v(o.value)}`;
      case 'page.adj': return `New entry ${dmy(o.date)}: ` + (o.entries || []).map(en).join('; ');
      case 'head.type': return `"${o.head}" → ${TYPES[o.type] || o.type}${o.bs ? ', Balance Sheet item: ' + o.bs : ''}`;
      case 'head.new': return o.parent ? `New sub-head "${o.name}" under "${o.parent}"` : `New head "${o.name}", ${TYPES[o.type] || o.type}`;
      case 'head.rename': return `Head name: "${o.from}" → "${o.to}"`;
      case 'bank.set': return `${o.bank}: ${o.field} → ${v(o.value)}`;
      case 'adj.add': return `Journal: Dr ${o.dr}, Cr ${o.cr}, ${fmt(o.amount)}`;
      case 'adj.del': return 'Journal entry delete';
      case 'prev.set': return `Last year "${o.name}" → ${fmt(o.amount)}`;
      case 'prev.add': return `Last year item: ${o.name} ${fmt(o.amount)}`;
      default: return String(o.op);
    }
  }
  return { norm, num, r2, fmt, dmy, days, clone, TYPES, SIDE, amt, guess, headOf, rootOf, typeOf, carried, sorted, real, sums, books, receiptsPayments, movements, incomeExpenditure, balanceSheet, bankName, reconcile, points, steps, isOpen, apply, describe, setHead, cleanEntry };
})();
if (typeof module !== 'undefined') module.exports = Engine;

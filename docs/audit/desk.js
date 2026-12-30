// Guided screens of Cash Book FAR: one section at a time.
// Desk = the figures behind them (also used by the tests); DeskUI = the screens. app.js opens them with `x`.
const Desk = (() => {
  const E = typeof Engine !== 'undefined' ? Engine : require('./engine.js');
  // The likely type of a head on the receipts (R) or payments (P) side; '' when it is not clear.
  function guess(name, side) {
    const t = E.norm(name), k = E.guess(name); if (k || !t) return k;
    if (/thrift|members? deposit|loan (from|taken)|borrow|\bfund\b/.test(t)) return 'liability';
    if (/advance|adjust|e ?m ?d\b|suspense|recoverable|\bdue\b/.test(t)) return side === 'R' ? 'creditor' : 'debtor';
    if (/computer|invest|shares|fixed deposit|\bf ?d\b/.test(t)) return 'asset';
    if (/honorarium|\bt a\b|maint|expen|meeting|refresh|conting/.test(t)) return 'expense';
    if (/interest|rent|fee|fine|penalt|commission|income|donation|dividend|sale|lease|contribution|subscription/.test(t)) return side === 'R' ? 'income' : 'expense';
    return '';
  }
  const PARTY = /\bcreditors?\b|\bdebtors?\b|\bdue (by|to)\b|\btotal\b/;
  const START = { R: ['Admission fees', 'Share capital', 'Members deposits', 'Interest received', 'Rent received'], P: ['Salaries', 'Printing and stationery', 'T.A. charges', 'Audit fee', 'Bank charges', 'Postage'] };
  // Typed pages have no closing balance of their own: each opens with the balance before it. Returns the pages that changed.
  function chain(st) {
    const l = E.real(st.pages), ids = [];
    l.forEach((p, i) => {
      if (!p.typed) return; const s = E.sums(p), open = i ? E.num(l[i - 1].closing) : E.num(st.audit.openCash ?? p.opening), close = E.r2(open + s.rc - s.pc);
      if (p.opening !== open || p.closing !== close) { p.opening = open; p.closing = close; ids.push(p.id); }
    }); return ids;
  }
  const openCash = st => { const f = E.real(st.pages)[0]; return f && !f.typed ? E.num(f.opening) : E.num(st.audit.openCash ?? f?.opening ?? (st.audit.prev?.bs || []).find(p => p.kind === 'cash')?.amount); };
  const uid = () => 'pt' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  // date '' = totals of the whole year, kept on one page dated the last day of the year.
  function pageFor(st, date) {
    let p = st.pages.find(p => p.typed && (date ? !p.whole && p.date === date : p.whole)); if (p) return p;
    p = { id: uid(), page: date ? 'Typed ' + E.dmy(date) : 'Typed, whole year', date: date || st.audit.to, typed: true, ...(date ? {} : { whole: true }), n: Math.max(0, ...E.real(st.pages).map(q => q.n ?? 0)) + 1, opening: 0, closing: 0, entries: [], issues: [] };
    st.pages.push(p); return p;
  }
  function entry(st, o) {
    if (!(E.num(o.amount) > 0)) throw new Error('Write the amount');
    const e = E.cleanEntry({ side: o.side, head: o.head, part: o.part, cash: o.bank ? 0 : o.amount, bank: o.bank ? o.amount : 0 }), h = E.rootOf(st.audit, e.head);
    if (!h) E.setHead(st.audit, e.head, o.type || guess(e.head, o.side)); else if (o.type) h.type = o.type;
    e.head = E.headOf(st.audit, e.head).name; return e;
  }
  function add(st, o) {
    const a = st.audit; if (o.date && (o.date < a.from || o.date > a.to)) throw new Error('This date is not in ' + a.year);
    const e = entry(st, o), p = pageFor(st, o.date); p.entries.push(e); return [p.id];
  }
  function edit(st, id, i, o) { const p = st.pages.find(p => p.id === id); p.entries[i] = entry(st, o); return [id]; }
  function drop(st, id, i) { const p = st.pages.find(p => p.id === id); p.entries.splice(i, 1); if (!p.entries.length && !p.whole) st.pages = st.pages.filter(q => q !== p); return [id]; }
  // A head of the user's own. With `parent` it is a sub-head, counted in that head.
  function newHead(st, o) {
    const a = st.audit, q = o.parent && !E.headOf(a, o.parent) && [...suggest(st, 'R'), ...suggest(st, 'P')].find(h => E.norm(h.name) === E.norm(o.parent));
    if (q) E.setHead(a, q.name, q.type); E.apply(st, { op: 'head.new', name: o.name, type: o.type, parent: o.parent }); return [];
  }
  const unused = (st, name) => { const n = E.norm(name), a = st.audit; return !!E.headOf(a, name) && !st.pages.some(p => (p.entries || []).some(e => E.norm(e.head) === n)) && !(a.adj || []).some(j => [j.dr, j.cr].some(x => E.norm(x) === n)) && !a.heads.some(h => h.parent && E.norm(h.parent) === n); };
  function dropHead(st, name) { if (!unused(st, name)) throw new Error('This head is in use'); st.audit.heads = st.audit.heads.filter(h => E.norm(h.name) !== E.norm(name)); return []; }
  const entries = st => E.sorted(st.pages).filter(p => p.typed).flatMap(p => p.entries.map((e, i) => ({ ...e, id: p.id, i, date: p.whole ? '' : p.date })));
  // Heads to offer on one side: those in use, then last year's, then the common ones.
  function suggest(st, side) {
    const a = st.audit, prev = a.prev || {}, out = [], other = side === 'R' ? 'expense' : 'income';
    const put = (name, type, parent) => { const n = E.norm(name); if (n && !out.some(x => E.norm(x.name) === n)) out.push({ name, type, parent }); };
    for (const h of a.heads || []) put(h.name, E.typeOf(a, h.name), h.parent);
    for (const x of prev.ie || []) if (x.side === (side === 'R' ? 'I' : 'E') && !PARTY.test(E.norm(x.name))) put(x.name, side === 'R' ? 'income' : 'expense');
    for (const x of prev.sched || []) if (!/^no details$/.test(E.norm(x.name))) put(x.name, x.side === 'L' ? 'creditor' : 'debtor');
    for (const x of prev.bs || []) if ((x.kind || 'other') === 'other' && !PARTY.test(E.norm(x.name))) put(x.name, x.side === 'L' ? 'liability' : 'asset');
    if (out.length < 6) for (const n of START[side]) put(n, guess(n, side));
    const rank = { [side === 'R' ? 'income' : 'expense']: 0, [other]: 9 };
    return out.map((x, i) => ({ ...x, i })).sort((x, y) => (rank[x.type] ?? 1) - (rank[y.type] ?? 1) || x.i - y.i);
  }
  const total = (st, side) => E.r2(entries(st).filter(e => e.side === side).reduce((s, e) => s + E.num(e.cash), 0));

  // ---------- last year's report, page by page
  const rowKey = u => u.at.includes('!') ? u.at.replace(/![A-Z]+/, '!') : (u.at.match(/^T\d+ r\d+/) || [''])[0];
  const colKey = u => u.at.includes('!') ? u.at.replace(/\d+$/, '') : (u.at.match(/^(T\d+) r\d+ (c\d+)/) || []).slice(1).join(' ');
  function sections(doc) {
    const out = [], start = (title, key) => out.push({ title, key, units: [] });
    for (const u of doc.units) {
      const now = out.at(-1), row = now && now.units.length && rowKey(now.units.at(-1)) === rowKey(u) && rowKey(u);
      if (doc.kind === 'xlsx') { const s = u.at.split('!')[0]; if (!now || now.key !== s || (now.units.length >= 150 && !row)) start(s + (now?.key === s ? ', continued' : ''), s); }
      else if (doc.kind === 'scan') { if (!now || now.key !== u.pg) start('Page ' + (out.length + 1), u.pg); }
      else if (!now || (now.units.length >= 35 && !u.at) || (now.units.length >= 120 && !row)) start('Part ' + (out.length + 1), out.length);
      out.at(-1).units.push(u);
    } return out;
  }
  const isNum = t => /^\(?-?[\d,.\s]*\d[\d,.\s]*\)?$/.test(String(t).trim());
  // What a figure stands for: the words of its row and the heading of its column.
  function place(units, u, calc = []) {
    const line = x => +(x.at.match(/![A-Z]+(\d+)$/) || [])[1] || 0, made = calc.filter(q => colKey(q) === colKey(u) && line(q) < line(u) && typeof q.v === 'string' && !isNum(q.v)).map(q => ({ at: q.at, text: q.v }));
    const k = rowKey(u), c = colKey(u), at = units.indexOf(u), words = l => l.filter(x => rowKey(x) === k && !isNum(x.text)).map(x => x.text.trim()).filter(t => /[^\W\d_]{2}|[\u0c00-\u0c7f]/.test(t)), left = k ? words(units.slice(0, at)) : [], row = left.length || !k ? left : words(units.slice(at + 1)).slice(0, 1);
    const head = c ? [...units.slice(0, at).filter(x => colKey(x) === c && rowKey(x) !== k && !isNum(x.text)), ...made].sort((p, q) => line(p) - line(q)).at(-1)?.text.replace(/\s+/g, ' ').trim() || '' : '', top = units.slice(0, 14).map(x => x.text).join(' ');
    return { row: [...new Set(row)].join(', ').slice(0, 160), head: /\b(19|20)\d\d\b|amount|\brs\b|o\.b|receipt|payment|balance|total/i.test(head) ? head.slice(0, 80) : '', about: [['Balance Sheet', /balance sheet/i], ['Receipt', /receipts?/i], ['Payment', /payments?/i], ['Income', /income|profit/i], ['Expenditure', /expenditure|loss/i]].filter(q => q[1].test(top)).map(q => q[0]) };
  }
  // This year's figures that fit that place, best first. `facts` comes from Format.facts.
  function fits(facts, where, year) {
    const n = E.norm(where.row), y = parseInt(year) || 0, last = y && where.head.includes(String(y)) && !where.head.includes(String(y + 1)); if (!n) return [];
    const L = [];
    for (const [key, f] of Object.entries(facts)) {
      const [kind, ...rest] = f.name.split(': '), name = E.norm(rest.join(': ')); let s = 0;
      if (name && name === n) s = 4; else if (name.length > 3 && (` ${n} `.includes(` ${name} `) || (n.length > 3 && ` ${name} `.includes(` ${n} `)))) s = 2;
      if (/^creditors_/.test(key) && /\bcreditors?\b|\bdue by\b/.test(n)) s = 4; if (/^debtors_/.test(key) && /\bdebtors?\b|\bdue to\b/.test(n)) s = 4;
      if (s) L.push({ key, name: f.name, v: f.v, s: s + (/last year/.test(kind) === !!last ? 1 : 0) + ((where.about || []).some(t => kind.startsWith(t)) ? .5 : 0) - (/balance/i.test(where.head) || where.about?.[0] !== 'Balance Sheet' || kind.startsWith('Balance') ? 0 : 1) });
    }
    return L.sort((a, b) => b.s - a.s).slice(0, 3);
  }
  const path = (list, at, attr) => `<div class="path" role="group" aria-label="Sections">${list.map((s, i) => `<button ${attr}="${i}" ${i === at ? 'aria-current="step"' : ''} class="${s.done ? 'd' : ''}"><i>${s.done ? '&#10003;' : i + 1}</i><span>${s.t}</span></button>`).join('')}</div>`;
  return { guess, chain, openCash, pageFor, add, edit, drop, newHead, unused, dropHead, entries, suggest, total, rowKey, sections, place, fits, isNum, path };
})();

const DeskUI = x => {
  const { main, say, esc, change } = x, E = Engine, D = Desk, $ = id => document.getElementById(id), fine = matchMedia('(pointer:fine)').matches;
  const rs = v => 'Rs. ' + E.fmt(v), focus = id => { if (fine) $(id)?.focus({ preventScroll: true }); };
  let S = { id: null }, R = { id: null };

  // ---------- receipts and payments typed here
  const NAMES = ['Opening cash', 'Receipts', 'Payments', 'Check'];
  function type() {
    const st = x.st(), a = st.audit; if (S.id !== x.cur()) S = { id: x.cur(), step: a.typeBy ? 1 : 0, find: '', date: a.from };
    const typed = D.entries(st), scanned = E.real(st.pages).filter(p => !p.typed).length, open = D.openCash(st), r = D.total(st, 'R'), p = D.total(st, 'P'), b = E.books(st), close = st.pages.length ? b.close : open;
    const step = S.step, side = step === 2 ? 'P' : 'R', body = [opening, heads, heads, check][step];
    const last = typed.filter(e => e.side === side), show = step % 3 === 0 ? [] : last.slice(-5).reverse();
    main.innerHTML = `${D.path(NAMES.map((t, i) => ({ t, done: i < step && !!a.typeBy })), step, 'data-st')}<div class="guide"><section class="box pop" id="ask"></section>
    <aside class="till" aria-label="Cash so far"><h3>Cash box</h3><dl><dt>Opening</dt><dd>${E.fmt(open)}</dd><dt>Received</dt><dd class="in">+ ${E.fmt(r)}</dd><dt>Paid</dt><dd class="out">&minus; ${E.fmt(p)}</dd></dl><div class="big">${E.fmt(close)}<span>Cash in hand${scanned ? ', with the scanned pages' : ''}</span></div>${show.length ? `<h4>${step === 2 ? 'Last payments' : 'Last receipts'}</h4><ul>${show.map(e => `<li><button data-ed="${e.id}|${e.i}"><span>${esc(e.head)}</span><b>${E.fmt(E.amt(e))}</b></button></li>`).join('')}</ul>` : ''}</aside></div>`;
    main.querySelectorAll('[data-st]').forEach(q => q.onclick = () => { if (!a.typeBy) return say('Choose how you will type it first'); move(+q.dataset.st); });
    body({ st, a, typed, scanned, open, close, side }); edits();
  }
  const move = n => { S.step = n; S.pick = null; S.find = ''; S.all = false; type(); scrollTo(0, 0); };
  const edits = () => main.querySelectorAll('[data-ed]').forEach(q => q.onclick = () => { const [id, i] = q.dataset.ed.split('|'), e = x.st().pages.find(p => p.id === id).entries[+i], pg = x.st().pages.find(p => p.id === id); S.step = e.side === 'R' ? 1 : 2; S.pick = { name: e.head, type: E.typeOf(x.st().audit, e.head), id, i: +i, e, date: pg.whole ? '' : pg.date }; type(); scrollTo(0, 0); });
  function opening({ st, a, scanned, open }) {
    const first = E.real(st.pages)[0], fixed = first && !first.typed, pc = (a.prev?.bs || []).find(p => p.kind === 'cash');
    $('ask').innerHTML = `<h2>How much cash was in hand on ${esc(E.dmy(a.from))}?</h2>${scanned ? `<p class="note">${scanned} scanned ${scanned === 1 ? 'page is' : 'pages are'} already here. Type only what is not on them.</p>` : ''}<label class="bigin">Opening cash, Rs.<input id="oc" inputmode="decimal" value="${esc(open)}" ${fixed ? 'disabled' : ''}></label><p class="small mut">${fixed ? 'This comes from the first scanned page.' : pc ? `Last year's report closed with ${rs(pc.amount)}.` : ''}</p><h3 class="q2">How will you type the receipts and payments?</h3><div class="opts"><button data-by="year"><b>Totals of the year</b><span>One amount for each head. The quickest way.</span></button><button data-by="day"><b>Day by day</b><span>Each entry with its date, as in the cash book.</span></button></div>`;
    main.querySelectorAll('[data-by]').forEach(b => b.onclick = () => { const v = E.num($('oc').value), by = b.dataset.by; S.step = 1; change(s => { if (!fixed) s.audit.openCash = v; s.audit.typeBy = by; s.audit.typing = true; return by === 'year' ? [D.pageFor(s, '').id] : []; }); });
    $('oc').onchange = () => { if (a.typeBy && !fixed) change(s => { s.audit.openCash = E.num($('oc').value); }); };
    $('oc').onfocus = e => e.target.select();
  }
  function heads(c) {
    if (S.pick) return S.pick.fresh ? headNew(c) : amount(c);
    const { st, a, typed, side } = c, w = side === 'R' ? 'received' : 'paid', all = D.suggest(st, side), sum = {}; for (const e of typed) if (e.side === side) sum[E.norm(e.head)] = E.r2((sum[E.norm(e.head)] || 0) + E.amt(e));
    const n = Object.keys(sum).length;
    $('ask').innerHTML = `<h2>What was ${w}?</h2><p class="mut">Choose a head, then write the amount. If it is not in the list, add your own.</p><form id="ff" class="find"><label>Find a head<input id="fh" maxlength="120" autocomplete="off" value="${esc(S.find)}"></label></form><div class="chips" id="hc"></div><div class="row foot"><button id="bk">Back</button><button class="go" id="nx">${n ? (side === 'R' ? 'Go to payments' : 'Check the totals') : side === 'R' ? 'Nothing was received, go on' : 'Nothing was paid, go on'}</button></div>`;
    const chips = () => {
      const q = E.norm(S.find), hit = q ? all.filter(h => E.norm(h.name).includes(q)) : all, few = S.all || q ? hit : hit.slice(0, 11), exact = hit.some(h => E.norm(h.name) === q);
      $('hc').innerHTML = `${q && exact ? '' : `<button class="new" id="hn"><b>+ ${q ? `Add "${esc(S.find.trim())}"` : 'Add a new head'}</b><span>${q ? 'As a new head' : 'With a name of your own'}</span></button>`}${few.map(h => { const v = sum[E.norm(h.name)]; return `<button class="${v ? 'has' : ''}" data-hd="${esc(h.name)}"><b>${esc(h.name)}</b><span>${v ? rs(v) : esc(h.parent ? 'Under ' + h.parent : E.TYPES[h.type] || 'Type not chosen')}</span></button>`; }).join('')}${few.length < hit.length ? `<button class="new" id="hm"><b>Show ${hit.length - few.length} more</b><span>Heads of last year</span></button>` : ''}`;
      main.querySelectorAll('[data-hd]').forEach(b => b.onclick = () => { S.pick = all.find(h => h.name === b.dataset.hd); type(); });
      if ($('hn')) $('hn').onclick = fresh; if ($('hm')) $('hm').onclick = () => { S.all = true; chips(); };
    };
    const fresh = () => { const name = S.find.trim(); S.pick = { name, type: D.guess(name, side), fresh: true }; type(); };
    $('fh').oninput = e => { S.find = e.target.value; chips(); }; $('ff').onsubmit = e => { e.preventDefault(); const q = E.norm(S.find); if (!q) return; const h = all.find(h => E.norm(h.name) === q); if (h) { S.pick = h; type(); } else fresh(); };
    $('bk').onclick = () => move(S.step - 1); $('nx').onclick = () => move(S.step + 1); chips(); focus('fh');
  }
  function headNew({ st, side }) {
    const mains = [...new Map([...D.suggest(st, side), ...D.suggest(st, side === 'R' ? 'P' : 'R')].filter(h => !h.parent && h.type).map(h => [E.norm(h.name), h.name])).values()];
    $('ask').innerHTML = `<form id="nf"><h2>Add a new head</h2><label class="bigin">Name of the head<input id="nm" required maxlength="120" autocomplete="off" value="${esc(S.pick.name)}"></label><label>Is it part of another head?<select id="np"><option value="">No, it is a head of its own</option>${mains.map(n => `<option value="${esc(n)}">Under ${esc(n)}</option>`).join('')}</select></label><label id="nl">Type of head<select id="nt" required><option value="">Choose</option>${Object.entries(E.TYPES).map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label><p class="small mut">Income and Expense go to the Income and Expenditure account. The other types go to the Balance Sheet.</p><div class="row foot"><button type="button" id="bk">Back</button><button id="ns" value="1">Save the head only</button><button class="go">Save and write the amount</button></div></form>`;
    let own = false; const hint = () => { if (!own) $('nt').value = D.guess($('nm').value, side); };
    $('nm').oninput = hint; hint(); $('nt').onchange = () => { own = !!$('nt').value; };
    $('np').onchange = () => { const sub = !!$('np').value; $('nl').hidden = sub; $('nt').required = !sub; };
    $('bk').onclick = () => { S.pick = null; type(); };
    $('nf').onsubmit = q => {
      q.preventDefault(); const name = $('nm').value.trim().replace(/\s+/g, ' '), parent = $('np').value, was = S.pick, find = S.find, kind = $('nt').value;
      const got = [...D.suggest(st, 'R'), ...D.suggest(st, 'P')].find(h => E.norm(h.name) === E.norm(name)); if (got && E.headOf(st.audit, name)) return say(`"${got.name}" is already in the list`);
      S.pick = q.submitter?.id === 'ns' ? null : { name, type: kind }; S.find = '';
      if (!change(s => { const ids = D.newHead(s, { name, type: kind, parent }); if (S.pick) S.pick.type = E.typeOf(s.audit, name); return ids; }, `${name} added to the heads`)) { S.pick = was; S.find = find; }
    };
    focus('nm');
  }
  function amount({ st, a, side }) {
    const k = S.pick, e = k.e, day = e ? !!k.date : a.typeBy === 'day', bank = e ? !e.cash && !!e.bank : false;
    $('ask').innerHTML = `<form id="af"><div class="small mut">${side === 'R' ? 'Received under' : 'Paid under'}</div><h2>${esc(k.name)}</h2><label class="bigin">Amount, Rs.<input id="am" inputmode="decimal" required autocomplete="off" value="${e ? esc(E.amt(e)) : ''}"></label>${day ? `<label>Date<input type="date" id="ad" required min="${esc(a.from)}" max="${esc(a.to)}" value="${esc(k.date || S.date)}" ${e ? 'disabled' : ''}></label>` : ''}<label>Particulars, if any<input id="ap" maxlength="240" autocomplete="off" value="${esc(e?.part || '')}"></label><div class="two2"><label>Column of the cash book<select id="ab"><option value="">Cash</option><option value="1" ${bank ? 'selected' : ''}>Bank or adjustment</option></select></label><label>Type of head<select id="at" required><option value="">Choose</option>${Object.entries(E.TYPES).map(([v, t]) => `<option value="${v}" ${v === k.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div><div class="row foot"><button type="button" id="bk">Back</button>${e ? '<button type="button" id="dl">Delete</button>' : D.unused(st, k.name) ? '<button type="button" id="dh">Remove this head</button>' : ''}<button class="go">${e ? 'Save' : side === 'R' ? 'Add receipt' : 'Add payment'}</button></div></form>`;
    const shut = () => { S.pick = null; S.find = ''; };
    $('bk').onclick = () => { S.pick = null; type(); };
    if ($('dh')) $('dh').onclick = () => { shut(); change(s => D.dropHead(s, k.name), `${k.name} removed`); };
    if ($('dl')) $('dl').onclick = () => { shut(); change(s => D.drop(s, k.id, k.i), 'Entry deleted'); };
    $('af').onsubmit = q => {
      q.preventDefault(); const o = { side, head: k.name, type: $('at').value, part: $('ap').value.trim(), amount: $('am').value, bank: !!$('ab').value, date: day ? $('ad').value : '' }, was = S.pick, find = S.find;
      if (day && !e) S.date = o.date; shut(); if (!change(s => { if (!e) s.audit.typing = true; return e ? D.edit(s, k.id, k.i, o) : D.add(s, o); }, `${k.name}, ${rs(E.num(o.amount))} ${e ? 'saved' : 'added'}`)) { S.pick = was; S.find = find; }
    };
    focus('am');
  }
  function check({ st, typed, close }) {
    const bad = E.real(st.pages).filter(p => p.typed).map(p => ({ p, s: E.sums(p) })).filter(q => q.s.rb !== q.s.pb), ie = E.incomeExpenditure(st), row = l => l.map(e => `<li><button data-ed="${e.id}|${e.i}"><span>${esc(e.head)}<small>${esc([e.date && E.dmy(e.date), e.part, e.bank ? 'Bank or adjustment' : ''].filter(Boolean).join(', '))}</small></span><b>${E.fmt(E.amt(e))}</b></button></li>`).join('') || '<li class="mut">Nothing typed</li>';
    $('ask').innerHTML = `<h2>${close < 0 ? 'More was paid than there was' : `Does the cash book close with ${rs(close)}?`}</h2><p class="mut">${close < 0 ? 'Cash in hand cannot be below zero. A receipt is missing, or a payment is too high.' : `${ie.surplus < 0 ? 'Deficit' : 'Surplus'} of the year so far: ${rs(Math.abs(ie.surplus))}.`}</p>${bad.map(q => `<p class="note">${esc(q.p.page)}: the Bank or adjustment column has ${rs(q.s.rb)} received and ${rs(q.s.pb)} paid. The two must be equal.</p>`).join('')}
    <div class="opts">${close < 0 ? '' : '<button class="yes" id="ok"><b>Yes, it agrees</b><span>Finish, and go to the next step.</span></button>'}<button id="nogo"><b>${close < 0 ? 'Find the mistake' : 'No, it is different'}</b><span>Write the balance in the book to see the difference.</span></button></div><form id="cf" hidden><label class="bigin">Closing cash in the book, Rs.<input id="cb" inputmode="decimal" autocomplete="off"></label><p id="cd" aria-live="polite"></p></form>
    <div class="lists"><div><h3>Receipts</h3><ul class="ents">${row(typed.filter(e => e.side === 'R'))}</ul></div><div><h3>Payments</h3><ul class="ents">${row(typed.filter(e => e.side === 'P'))}</ul></div></div>`;
    if ($('ok')) $('ok').onclick = () => { S.id = null; change(s => { delete s.audit.typing; return s.pages.length ? [] : [D.pageFor(s, '').id]; }); x.go('steps'); say('The cash book is complete'); };
    $('nogo').onclick = () => { $('cf').hidden = false; $('cb').focus(); }; $('cf').onsubmit = e => e.preventDefault();
    $('cb').oninput = () => { const d = E.r2(E.num($('cb').value) - close), same = typed.filter(e => Math.abs(d) && (E.amt(e) === Math.abs(d) || E.r2(E.amt(e) * 2) === Math.abs(d))); $('cd').innerHTML = !$('cb').value ? '' : d ? `<b>Difference ${rs(Math.abs(d))}.</b> ${d > 0 ? 'A receipt is missing, or a payment is too high.' : 'A payment is missing, or a receipt is too high.'}${same.length ? ` Look at ${same.slice(0, 3).map(e => `"${esc(e.head)}" ${E.fmt(E.amt(e))}`).join(', ')}.` : ''}` : '<b>Now it agrees.</b>'; };
  }

  // ---------- this year's report from last year's, page by page. T = the open file with the texts typed so far.
  function pageHtml(T, sec, cell) {
    if (T.doc.kind === 'scan') return T.doc.html(cell, sec.key);
    if (T.doc.kind === 'xlsx') {
      const has = new Map(), pos = at => { const m = at.split('!').pop().match(/([A-Z]+)(\d+)/); return [+m[2], [...m[1]].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0)]; };
      for (const u of sec.units) has.set(pos(u.at).join(), cell(u)); const lo = pos(sec.units[0].at)[0], hi = pos(sec.units.at(-1).at)[0];
      for (const c of T.doc.calc) { const [r, k] = pos(c.at); if (c.at.split('!')[0] === sec.key && r >= lo && r <= hi) has.set(r + ',' + k, `<span class="xl" title="Excel works this out">${typeof c.v === 'number' || /^\d{4}-\d\d-\d\d$/.test(c.v) ? 'Auto' : esc(x.shift(c.v))}</span>`); }
      const rows = {}; for (const [k, h] of has) { const [r, c] = k.split(',').map(Number); (rows[r] = rows[r] || {})[c] = h; } const cols = [...new Set([...has.keys()].map(k => +k.split(',')[1]))].sort((p, q) => p - q);
      return `<table class="xs">${Object.entries(rows).map(([, l]) => { const f = cols.map((c, i) => l[c] ? i : -1).filter(i => i >= 0); return `<tr>${f[0] ? `<td colspan="${f[0]}"></td>` : ''}${f.map((i, n) => `<td colspan="${(f[n + 1] ?? cols.length) - i}">${l[cols[i]]}</td>`).join('')}</tr>`; }).join('')}</table>`;
    }
    let h = '', tb = '', rk = ''; const end = () => { if (tb) h += '</tr></table></div>'; tb = rk = ''; };
    for (const u of sec.units) { const t = (u.at.match(/^T\d+/) || [''])[0], k = D.rowKey(u); if (!t) { end(); h += `<p>${cell(u)}</p>`; continue; } if (t !== tb) { end(); h += '<div class="scroll"><table><tr>'; tb = t; rk = k; } else if (k !== rk) { h += '</tr><tr>'; rk = k; } h += `<td class="${D.isNum(u.text) ? 'n' : ''}">${cell(u)}</td>`; } end(); return h;
  }
  function report(el) {
    const st = x.st(), T = x.T(), ready = !!st.audit.fmt?.ready; if (R.id !== x.cur() || R.doc !== T.meta) R = { id: x.cur(), doc: T.meta, at: 0, skip: new Set() };
    if (!ready && !R.started) {
      el.innerHTML = `<h2>Make ${esc(st.audit.year)} from last year's report</h2><p class="mut">${esc(T.meta.name)} is open. The years are already moved forward. How do you want to go on?</p><div class="opts"><button id="hand"><b>Go page by page</b><span>Start at the first page. Change what is different, keep the rest.</span></button><button id="auto" ${x.canAI() ? '' : 'disabled'}><b>Let the app fill it first</b><span>${x.canAI() ? "It puts in this year's figures. Then you check each page." : 'Automatic reading is not switched on here.'}</span></button></div>`;
      $('hand').onclick = () => { R.started = true; report(el); }; $('auto').onclick = x.prepare; return;
    }
    const get = x.resolver(), secs = D.sections(T.doc), left = secs.map(s => s.units.filter(u => get(u).flag)); R.at = Math.min(R.at, secs.length - 1);
    const sec = secs[R.at], todo = left[R.at].filter(u => !R.skip.has(u.id)), u = sec.units.find(q => q.id === R.unit) || todo.find(q => q.id > (R.last ?? -1)) || todo[0], g = u && get(u), all = left.reduce((n, l) => n + l.length, 0), end = R.at === secs.length - 1;
    const cell = q => { const r = get(q); return `<button class="pu${r.flag ? ' f' : ''}${q === u ? ' on' : ''}" data-pu="${q.id}">${esc(r.text).replace(/\n/g, '<br>') || '&nbsp;'}</button>`; };
    let h; const miss = x.missing(), was = u && x.shift(u.text);
    if (u) {
      const w = D.place(sec.units, u, T.doc.calc), facts = x.facts(), sug = D.fits(facts, { ...w, head: x.shift(w.head) }, st.audit.year), long = u.text.length > 60;
      h = `<div class="small mut">${g.flag ? `${left[R.at].length} left on this page` : 'Change this text'}</div><h3>${esc(w.row || (long || !D.isNum(u.text) ? 'This text' : 'This figure'))}</h3>${w.head ? `<p class="small mut">Column: ${esc(x.shift(w.head))}</p>` : ''}
      <form id="uf"><label>${g.flag ? 'What should it be this year?' : 'New text'}${long ? `<textarea id="ut">${esc(g.text)}</textarea>` : `<input id="ut" autocomplete="off" value="${esc(g.text)}">`}</label><button class="go">Save</button></form>
      <div class="opts one">${g.flag ? `<button id="same"><b>Same as last year</b><span>${esc(was.slice(0, 90))}</span></button>` : ''}${sug.map(s => `<button data-fk="${s.key}"><b>${esc(s.v)}</b><span>${esc(s.name)}</span></button>`).join('')}</div>
      <details class="more"><summary>Choose from all figures of this year</summary><select id="ua" aria-label="Figure of this year"><option value="">Choose</option>${Object.entries(facts).map(([k, f]) => `<option value="${k}">${esc(f.name)}: ${esc(String(f.v).slice(0, 60))}</option>`).join('')}</select></details>
      <div class="row foot">${g.flag ? '<button id="sk">Skip</button>' : '<button id="cl">Close</button>'}${left[R.at].length > 1 && g.flag ? `<button id="rest">All ${left[R.at].length} are the same as last year</button>` : ''}</div>`;
    } else h = `<h3>${left[R.at].length ? `${left[R.at].length} skipped on this page` : 'This page is ready'}</h3><p class="mut">Click any words or figure on the page to change it.</p>${left[R.at].length ? '<button id="again">See the skipped ones</button>' : ''}`;
    el.innerHTML = `<div class="rtop"><div><b>${all ? `${all} left in the whole report` : 'Every page is ready'}</b><div class="meter"><i style="width:${secs.length ? left.filter(l => !l.length).length / secs.length * 100 : 100}%"></i></div></div>${x.canSave() ? `<button id="fd">Download ${T.meta.kind === 'xlsx' ? 'Excel' : 'Word'}</button>` : ''}</div>${D.path(secs.map((s, i) => ({ t: esc(s.title), done: !left[i].length })), R.at, 'data-sec')}
    <div class="guide rep"><section class="ask pop" aria-live="polite">${h}<div class="row foot nav"><button id="pp" ${R.at ? '' : 'disabled'}>Previous page</button><button class="${u && g.flag ? '' : 'go'}" id="np">${end ? 'Finish' : 'Next page'}</button></div></section><div class="leaf" id="leaf">${pageHtml(T, sec, cell)}</div></div>
    ${miss.length ? `<details><summary>${miss.length} items of this year have no line in last year's format</summary><p class="mut">Add a row for each in the downloaded file, or the statements will not total.</p><ul class="ops">${miss.map(q => `<li>${esc(q.name)}: ${esc(q.v)}</li>`).join('')}</ul></details>` : ''}<p class="small mut">Yellow = still last year's figure.${x.canAI() ? ' <button class="plain" id="fp">Fill the figures automatically</button>' : ''}</p>`;
    const again = () => report(el), turn = n => { R.at = n; R.unit = R.last = null; again(); }, done = l => { for (const [id, t] of l) T.typed[id] = t; R.last = l.at(-1)[0]; R.unit = null; x.saveTyped(); again(); };
    el.querySelectorAll('[data-sec]').forEach(b => b.onclick = () => turn(+b.dataset.sec)); el.querySelectorAll('[data-pu]').forEach(b => b.onclick = () => { R.unit = +b.dataset.pu; again(); focus('ut'); });
    $('pp').onclick = () => turn(R.at - 1); $('np').onclick = () => { if (!end) return turn(R.at + 1); const i = left.findIndex(l => l.length); if (i < 0) return x.go('steps'); R.skip.clear(); turn(i); say('This page still has items to check'); };
    if ($('fd')) $('fd').onclick = x.download; if ($('fp')) $('fp').onclick = x.prepare; if ($('again')) $('again').onclick = () => { R.skip.clear(); R.last = null; again(); };
    if (u) {
      $('uf').onsubmit = e => { e.preventDefault(); done([[u.id, $('ut').value]]); }; if ($('same')) $('same').onclick = () => done([[u.id, was]]); if ($('sk')) $('sk').onclick = () => { R.skip.add(u.id); R.last = u.id; R.unit = null; again(); }; if ($('cl')) $('cl').onclick = () => { R.unit = null; again(); };
      if ($('rest')) $('rest').onclick = () => done(left[R.at].map(q => [q.id, x.shift(q.text)])); el.querySelectorAll('[data-fk]').forEach(b => b.onclick = () => done([[u.id, `{{${b.dataset.fk}}}`]])); $('ua').onchange = e => { if (e.target.value) done([[u.id, `{{${e.target.value}}}`]]); };
    }
    // The page moves by itself to the item being asked about.
    const box = $('leaf'), on = box.querySelector('.on'); if (on) { const p = box.getBoundingClientRect(), q = on.getBoundingClientRect(); box.scrollTop += q.top - p.top - p.height / 2.5; box.scrollLeft += Math.max(0, q.right - p.right + 20); }
    const bar = el.querySelector('.path'), now = bar.querySelector('[aria-current]'); bar.scrollLeft = now.offsetLeft - bar.clientWidth / 2 + now.clientWidth / 2;
  }
  return { type, report };
};
if (typeof module !== 'undefined') module.exports = Desk;

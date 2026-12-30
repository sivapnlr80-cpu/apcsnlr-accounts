// Last year's workbook made into this year's: the statements in it are filled from the books of this year.
// Names, columns and totals are found by their words, so the layout of the workbook can differ.
const Sheets = (() => {
  const E = Engine, norm = E.norm, r2 = E.r2, near = (a, b) => typeof a === 'number' && Math.abs(a - b) < .005;
  const TOTAL = /^(grand |sub )?total\b/, OPEN = /^(to |by )?(o ?b\b|opening\b)/, CLOSE = /^(to |by )?(c ?b\b|closing\b)/, LOST = /accumulated|profit and loss|^(net |previous year )?(profit|loss|surplus|deficit)\b/;
  const helper = (wb, ws) => ws.state !== 'visible' || (/^(data|input|working)\b/i.test(ws.name) && wb.worksheets.some(s => s.state === 'visible' && !/^(data|input|working)\b/i.test(s.name)));

  const REF = /"(?:[^"]|"")*"|((?:'(?:[^']|'')+'|[A-Za-z_][\w.]*)!)?(\$?[A-Z]{1,3}\$?)(\d+)(?::(\$?[A-Z]{1,3}\$?)(\d+))?(?![\w(.])/g;
  // Puts n empty rows before row `at`. Every formula, merged cell, print area and page break moves along.
  function insertRows(B, ws, at, n) {
    const { wb } = B, by = r => +r >= at ? +r + n : +r, last = Math.max(ws.rowCount, at), wide = ws.columnCount, name = t => t.slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'");
    const merged = Object.values(ws._merges || {}).map(m => ({ ...m.model })).filter(m => m.bottom >= at); for (const m of merged) ws.unMergeCells(m.top, m.left, m.bottom, m.right);
    for (let r = last; r >= at; r--) { const a = ws.getRow(r), b = ws.getRow(r + n); b.height = a.height; b.hidden = a.hidden; for (let c = 1; c <= wide; c++) { const p = a.getCell(c), q = b.getCell(c); q.value = p.value; q.style = p.style; p.value = null; } }
    for (let r = at; r < at + n; r++) { const a = ws.getRow(at - 1), b = ws.getRow(r); b.height = a.height; b.hidden = false; for (let c = 1; c <= wide; c++) b.getCell(c).style = a.getCell(c).style; }
    for (const m of merged) ws.mergeCellsWithoutStyle(by(m.top), m.left, by(m.bottom), m.right);
    wb.eachSheet(s => s.eachRow(row => row.eachCell(c => { if (!c.formula || (c.isMerged && c.master !== c)) return; const f = c.formula.replace(REF, (t, sh, a, r, b, z) => a == null || (sh ? name(sh) !== ws.name : s !== ws) ? t : (sh || '') + a + by(r) + (b ? ':' + b + by(z) : '')); if (f !== c.formula) c.value = { formula: f, result: c.result }; })));
    if (ws.pageSetup.printArea) ws.pageSetup.printArea = ws.pageSetup.printArea.replace(/(\d+)(?=:|$|,|&)/g, by);
    for (const b of ws.rowBreaks || []) if (b.id >= at) b.id += n; for (const im of ws.getImages?.() || []) for (const k of ['tl', 'br']) if (im.range?.[k]?.nativeRow >= at - 1) im.range[k].nativeRow += n;
    const mk = new Map(); for (const [k, v] of B.marks) { const [s, r, c] = k.split('|'); mk.set(s === String(ws.id) ? [s, by(r), c].join('|') : k, v); } B.marks = mk; (B.moves[ws.id] = B.moves[ws.id] || []).push([at, n]); B.calc.clear();
  }

  // ---------- writing
  const key = (ws, r, c) => ws.id + '|' + r + '|' + c;
  function set(B, ws, r, c, v) { const q = ws.getCell(r, c), k = key(ws, r, c), m = B.marks.get(k) || {}; q.value = v; B.marks.set(k, { ...m, auto: true }); if (m.u != null) B.auto.add(m.u); B.calc.clear(); }
  const money = (B, ws, r, c, v) => { set(B, ws, r, c, v); const q = ws.getCell(r, c); if (v != null && /^(general)?$/i.test(q.numFmt || '')) q.style = { ...q.style, numFmt: '0.00' }; };
  // An amount. A formula that already gives it stays; one that only repeats another sheet's cell is followed to that cell.
  function put(B, ws, r, c, v, deep = 0) {
    if (v == null) return; v = r2(v); const q = ws.getCell(r, c); if (!q.formula) return money(B, ws, r, c, v); if (near(B.calc.value(ws, r, c), v)) return;
    const m = q.formula.match(/^=?(?:'([^']+)'|(\w+))!\$?([A-Z]+)\$?(\d+)$/), s = m && B.wb.getWorksheet(m[1] || m[2]); if (s && deep < 4) return put(B, s, +m[4], Calc.colNo(m[3]), v, deep + 1);
    const x = q.formula.match(/^=?\$?([A-Z]+)\$?(\d+)\*(\d+)$/); if (x && +x[3] && near(v / x[3], Math.round(v / x[3]))) return set(B, ws, +x[2], Calc.colNo(x[1]), Math.round(v / x[3]));
    money(B, ws, r, c, v);
  }
  const words = (B, ws, r, c) => { const v = B.calc.value(ws, r, c); return typeof v === 'string' ? v.trim() : ''; }, amount = (B, ws, r, c) => { const v = B.calc.value(ws, r, c); return typeof v === 'number' ? v : 0; };
  const sumOf = (B, ws, c, a, z) => { let n = 0; for (let r = a; r <= z; r++) n += amount(B, ws, r, c); return r2(n); };
  // A total must count every line above it. Its own formula stays when it does.
  function total(B, ws, r, c, a) { if (r <= a) return; const v = sumOf(B, ws, c, a, r - 1); if (near(B.calc.value(ws, r, c), v)) return; const L = Calc.colName(c); set(B, ws, r, c, { formula: `SUM(${L}${a}:${L}${r - 1})`, result: v }); }
  const label = (B, ws, r, a, z) => { for (let c = a; c <= z; c++) { const t = words(B, ws, r, c); if (t) return { c, t: norm(t) }; } return null; };
  // A name that was found in the books needs no check.
  const known = (B, ws, r, c) => { const k = key(ws, r, c), m = B.marks.get(k); if (m?.u != null) { B.marks.set(k, { ...m, flag: false }); B.auto.add(m.u); } };
  // The lines between a heading and its total: { start, end }, or null without a total.
  function span(B, ws, r, a, z) { let s = r + 1; while (s < r + 3 && !/[a-z]{3}/i.test(label(B, ws, s, a, z)?.t || '') && /\b(rs|ps)\b/i.test(Array.from({ length: ws.columnCount }, (_, i) => words(B, ws, s, i + 1)).join(' '))) s++; for (let q = s; q < s + 200 && q <= ws.rowCount; q++) if (TOTAL.test(label(B, ws, q, a, z)?.t || '')) return { start: s, end: q }; return null; }
  function room(B, ws, sp, name, need, keep = () => false) { const free = () => { const l = []; for (let r = sp().start; r < sp().end; r++) if (!keep(norm(words(B, ws, r, name)), r)) l.push(r); return l; }; let l = free(); if (l.length < need) { const at = l.length ? l.at(-1) + 1 : sp().end; insertRows(B, ws, at, need - l.length); l = free(); } return l; }
  // A long name needs a taller row.
  function fitRow(ws, r, c, t) { const q = ws.getCell(r, c), w = (ws.getColumn(c).width || 9) * 1.02, sz = q.font?.size || 11, n = Math.ceil(String(t).length * (sz / 11) * 1.08 / w), row = ws.getRow(r); if (n > 1) { const h = Math.ceil(n * sz * 1.35 + 3); if ((row.height || 15) < h) row.height = h; q.style = { ...q.style, alignment: { ...(q.alignment || {}), wrapText: true } }; } }
  function line(B, ws, r, sl, name, no, t) { set(B, ws, r, name, t); fitRow(ws, r, name, t); if (sl && sl !== name && !ws.getCell(r, sl).formula) set(B, ws, r, sl, no); }

  // Which money columns are this year's and last year's, by the words of the heading.
  function years(B, ws, r, a, z) {
    const y = B.year, o = {}, cols = []; for (let c = a; c <= z; c++) { const t = [words(B, ws, r, c), words(B, ws, r - 1, c)].find(q => /\d{4}|amount|\brs\b|year/i.test(q)); if (t) cols.push([c, t]); }
    const fy = n => new RegExp(`(?<!\\d)${n}\\s*[-–/]\\s*(${n + 1}|${String(n + 1).slice(2)})(?!\\d)`);
    for (const [c, t] of cols) { const k = fy(y).test(t) || /this year|current year/i.test(t) ? 'now' : fy(y - 1).test(t) || /last year|previous year/i.test(t) ? 'last' : t.includes(String(y + 1)) ? 'now' : t.includes(String(y)) ? 'last' : ''; if (k && !o[k]) o[k] = c; }
    if (!o.now && !o.last && cols.length) o.now = cols.at(-1)[0]; return o;
  }

  // ---------- the statements
  // Two lists side by side: Receipts and Payments, or Loss and Profit.
  function twoSides(B, ws, r, A, P, lists, cash) {
    const all = [A, P].sort((x, y) => x - y), sides = [[A, lists[0], OPEN, cash?.open, 'Opening cash balance'], [P, lists[1], CLOSE, cash?.close, 'Closing cash balance']].map(([c, rows, own, bal, title]) => { const z = c === all[0] ? all[1] - 1 : ws.columnCount, y = years(B, ws, r, c + 1, z), sl = [c - 1, c - 2].find(q => q > 0 && /^(sl|s|sr) ?(no)?$/.test(norm(words(B, ws, r, q)))) || null; return { c, z, y, sl, rows, own, bal, title }; });
    if (sides.some(s => !s.y.now)) return false; const at = s => span(B, ws, r, s.c, s.c); if (sides.some(s => !at(s))) return false;
    for (const s of sides) {
      const sp = at(s), old = new Map(); if (s.y.last) for (let q = sp.start; q < sp.end; q++) { const t = words(B, ws, q, s.c); if (t) old.set(norm(t), { name: t, last: amount(B, ws, q, s.y.now) }); }
      let l = s.rows.map(x => { const o = old.get(norm(x.name)); old.delete(norm(x.name)); return { name: x.name, now: x.amount, last: x.last ?? o?.last ?? 0 }; }); for (const o of old.values()) if (o.last && !OPEN.test(norm(o.name)) && !CLOSE.test(norm(o.name)) && !/^during the year/.test(norm(o.name))) l.push({ ...o, now: 0 });
      s.home = null; if (cash) { for (let q = sp.start; q <= sp.end + 8; q++) if (s.own.test(norm(words(B, ws, q, s.c)))) { s.home = q; break; } if (!s.home) l = s.own === OPEN ? [{ name: s.title, now: s.bal, last: 0 }, ...l] : [...l, { name: s.title, now: s.bal, last: 0 }]; }
      s.l = l.length ? l : [{ name: 'During the year', now: 0, last: 0 }]; s.keep = t => !!cash && s.own.test(t);
    }
    for (const s of [...sides].sort((x, y) => at(x).end - at(y).end)) room(B, ws, () => at(s), s.c, s.l.length, s.keep);
    for (const s of sides) {
      const free = room(B, ws, () => at(s), s.c, s.l.length, s.keep), many = s.l[0].name !== 'During the year';
      free.forEach((q, i) => { const x = s.l[i]; if (x) line(B, ws, q, many && s.c === all[0] ? s.sl : null, s.c, i + 1, x.name); else { set(B, ws, q, s.c, null); if (s.sl && !ws.getCell(q, s.sl).formula) set(B, ws, q, s.sl, null); } money(B, ws, q, s.y.now, x ? x.now : null); if (s.y.last) money(B, ws, q, s.y.last, x ? x.last || null : null); });
      const sp = at(s); if (cash && s.own === OPEN) for (let q = sp.start; q <= sp.end + 8; q++) if (s.own.test(norm(words(B, ws, q, s.c)))) { put(B, ws, q, s.y.now, s.bal); break; }
    }
    // The closing balance is often worked out from the totals, so it is looked at after them.
    const close = s => { for (let q = at(s).start; q <= at(s).end + 8; q++) if (CLOSE.test(norm(words(B, ws, q, s.c)))) return put(B, ws, q, s.y.now, s.bal); };
    for (const s of sides) { const sp = at(s); if (cash && s.home < sp.end && s.own === CLOSE) close(s); total(B, ws, sp.end, s.y.now, sp.start); if (cash && s.own === CLOSE) close(s); if (cash) for (let q = sp.end + 1; q <= sp.end + 8; q++) if (/^(grand )?total/.test(norm(words(B, ws, q, s.c)))) { total(B, ws, q, s.y.now, sp.end); break; } }
    return true;
  }
  // A list with opening balance, two movements and a balance: creditors, debtors, or the funds of the society.
  function schedule(B, ws, r, h) {
    const side = h.party || 'L', plus = side === 'L' ? h.rec : h.pay, minus = side === 'L' ? h.pay : h.rec, end = () => { const s = span(B, ws, r, 1, h.open - 1); if (s) return s; let a = r + 1; while (a < r + 4 && !/[a-z]{3}/.test(label(B, ws, a, 1, h.open - 1)?.t || '')) a++; let z = a; while (/[a-z]{3}/.test(label(B, ws, z, 1, h.open - 1)?.t || '')) z++; return { start: a, end: z, bare: true }; };
    const count = {}; for (let q = end().start; q < end().end; q++) { const l = label(B, ws, q, 1, h.open - 1); if (l && /[a-z]{3}/.test(l.t)) count[l.c] = (count[l.c] || 0) + 1; } const name = +(Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] || h.name || 0); if (!name) return false;
    const src = h.party ? (side === 'L' ? B.bs.creditors : B.bs.debtors).rows : B.bs.rows.filter(x => x.side === 'L' && x.kind !== 'surplus'), used = new Set(), out = [];
    const all = new RegExp(side === 'L' ? '\\bcreditors?\\b|\\bdue by\\b' : '\\bdebtors?\\b|\\bdue to\\b');
    for (let q = end().start; q < end().end; q++) { const t = norm(words(B, ws, q, name)); if (!t) continue; const was = r2(amount(B, ws, q, h.bal)), c = src.filter(x => !used.has(x) && norm(x.name) === t), x = c.find(y => near(y.open, was)) || c[0]; if (x) { used.add(x); known(B, ws, q, name); } out.push(x ? { q, ...B.moves4(x, side) } : { q, open: was, r: 0, p: 0, close: was }); }
    const more = h.party && !end().bare ? src.filter(x => !used.has(x) && (x.open || x.close) && !all.test(norm(x.name)) && !/^others not in the list/.test(norm(x.name))).map(x => ({ name: x.name, ...B.moves4(x, side) })) : [];
    if (more.length) { const free = room(B, ws, end, name, more.length, t => !!t); more.forEach((x, i) => { x.q = free[i]; line(B, ws, x.q, name > 1 ? name - 1 : null, name, out.length + i + 1, x.name); }); }
    const L = Calc.colName;
    for (const x of [...out, ...more]) {
      put(B, ws, x.q, h.open, x.open); put(B, ws, x.q, plus, side === 'L' ? x.r : x.p); put(B, ws, x.q, minus, side === 'L' ? x.p : x.r);
      if (near(B.calc.value(ws, x.q, h.bal), x.close)) continue; const f = ws.getCell(x.q, h.bal).formula;
      if (h.party) set(B, ws, x.q, h.bal, { formula: `${L(h.open)}${x.q}+${L(plus)}${x.q}-${L(minus)}${x.q}`, result: x.close }); else if (!f) put(B, ws, x.q, h.bal, x.close);
    }
    if (!end().bare) for (const c of [h.open, plus, minus, h.bal]) total(B, ws, end().end, c, end().start); return true;
  }
  // Share capital by members joined and removed.
  function shares(B, ws, r, c) {
    const x = B.bs.rows.find(q => q.side === 'L' && /share capital/.test(norm(q.name))); if (!x) return false; const m = B.moves4(x, 'L');
    for (let q = r + 1; q < r + 10; q++) { const t = label(B, ws, q, 1, c - 1)?.t || ''; if (/beginning|opening/.test(t)) put(B, ws, q, c, m.open); else if (/admitted|joined|added/.test(t)) put(B, ws, q, c, m.r); else if (/removed|withdrawn|refund/.test(t)) put(B, ws, q, c, m.p); else if (/at the end|closing/.test(t)) { put(B, ws, q, c, m.close); return true; } } return false;
  }
  function balance(B, ws, r, c, side, z) {
    const y = years(B, ws, r, c + 1, z), at = () => span(B, ws, r, c, c); if (!y.now || !at()) return false; const src = B.bs.rows.filter(x => x.side === side), used = new Set(), sl = c > 1 && /^(sl|s|sr) ?(no)?$/.test(norm(words(B, ws, r, c - 1))) ? c - 1 : null;
    const own = side === 'L' ? /\bcreditors?\b|\bdue by\b/ : /\bdebtors?\b|\bdue to\b/, tot = { L: B.bs.creditors, A: B.bs.debtors }[side], party = x => x.party;
    const take = t => { let l = src.filter(x => !used.has(x) && norm(x.name) === t); if (l[0]) return [l[0]]; if (own.test(t) && tot.rows.length) return src.filter(x => !used.has(x) && party(x)); if (/cash/.test(t) && !/bank/.test(t)) return src.filter(x => x.kind === 'cash'); if (/share capital/.test(t)) return src.filter(x => !used.has(x) && /share capital/.test(norm(x.name))).slice(0, 1); if (/bank/.test(t)) return src.filter(x => !used.has(x) && x.kind === 'bank'); if (LOST.test(t)) return src.filter(x => x.kind === 'surplus'); return []; };
    let n = 0; for (let q = at().start; q < at().end; q++) { const t = norm(words(B, ws, q, c)); if (!t || /^difference/.test(t)) continue; n++; const l = take(t); if (!l.length) { if (y.last) put(B, ws, q, y.last, amount(B, ws, q, y.now)); continue; } l.forEach(x => used.add(x)); put(B, ws, q, y.now, l.reduce((s, x) => s + x.close, 0)); if (y.last) put(B, ws, q, y.last, l.reduce((s, x) => s + x.open, 0)); }
    const more = src.filter(x => !used.has(x) && (x.open || x.close) && (x.kind !== 'surplus' || !B.gap));
    if (more.length) { const free = room(B, ws, at, c, more.length, t => !!t); more.forEach((x, i) => { line(B, ws, free[i], sl, c, n + i + 1, x.name); money(B, ws, free[i], y.now, x.close); if (y.last) money(B, ws, free[i], y.last, x.open); }); }
    for (const k of [y.now, y.last]) if (k) total(B, ws, at().end, k, at().start); return true;
  }

  function fill(B, st) {
    const { wb } = B, has = st.pages.some(p => !p.adj), was = (st.audit.prev?.bs || []).filter(p => p.kind === 'cash').reduce((s, p) => s + E.num(p.amount), 0);
    // Without any page yet, the cash of last year simply stays.
    const S = has ? st : { ...st, pages: [...st.pages, { id: '-', page: '', date: '', opening: was, entries: [] }] }, b = E.books(S), rp = E.receiptsPayments(S), ie = E.incomeExpenditure(S); B.bs = E.balanceSheet(S); B.year = Format.startOf(st.audit.year);
    const lines = l => l.filter(x => x.amount).map(x => ({ name: x.name, amount: x.amount })), named = x => b.heads.filter(h => norm(E.headOf(st.audit, h.name)?.bs || h.name) === norm(x.name));
    // Opening, receipts, payments and closing of one line. What came by a journal entry is counted in as well.
    B.moves4 = (x, side) => { let r = 0, p = 0; for (const h of named(x)) { r += h.r; p += h.p; } const j = r2((x.close - x.open) * (side === 'L' ? 1 : -1) - r + p); if (j > 0) r += j; else p -= j; return { open: x.open, r: r2(r), p: r2(p), close: x.close }; };
    const each = f => { for (const ws of wb.worksheets) for (let r = ws.rowCount; r > 0; r--) { const t = []; for (let c = 1; c <= Math.min(ws.columnCount, 40); c++) { const w = words(B, ws, r, c); if (w) t.push([c, norm(w)]); } if (t.length) f(ws, r, (re, from = 0) => t.find(q => q[0] > from && re.test(q[1]))?.[0]); } };
    each((ws, r, col) => { if (col(/^difference/)) B.gap = true; });
    each((ws, r, col) => {
      const rec = col(/^(receipts?|receipts? rs|credited.*|received.*)$/), pay = col(/^(payments?|payments? rs|spent|paid.*)$/), open = col(/^(o ?b|opening( balance)?|beginning of the year|.*at the beginning.*)$/), bal = open && col(/^(balance|closing( balance)?|c ?b)$/, open);
      if (open && bal && rec && pay) { const near3 = [0, 1, 2, 3].map(i => Array.from({ length: open }, (_, c) => words(B, ws, r - i, c + 1)).join(' ')).join(' '), party = /due to|debtor/i.test(near3) ? 'A' : /due by|creditor/i.test(near3) ? 'L' : ''; schedule(B, ws, r, { open, bal, rec, pay, party }); return; }
      if (rec && pay && !open) { if (twoSides(B, ws, r, rec, pay, [lines(rp.R.slice(1)), lines(rp.P.slice(0, -1))], { open: b.open, close: b.close })) B.found.rp = ws.name; return; }
      const loss = col(/^(loss|expenditure|expenses?)$/), gain = col(/^(profit|incomes?)$/); if (loss && gain) { if (twoSides(B, ws, r, loss, gain, [ie.X, ie.I].map(l => l.filter(x => x.amount).map(x => ({ name: x.name, amount: x.amount, last: x.prev || 0 }))))) B.found.ie = ws.name; return; }
      const sc = col(/share capital/); if (sc && col(/members|shares/)) shares(B, ws, r, sc);
      // The figures the other sheets take from the first one.
      const a = col(/^opening cash balance$/), l = col(/^previous year s? ?loss$/), sur = (st.audit.prev?.bs || []).filter(p => p.kind === 'surplus');
      for (const [c, v] of [[a, b.open], [l, sur.length ? -sur.reduce((s, p) => s + (p.side === 'L' ? 1 : -1) * E.num(p.amount), 0) : null]]) if (c && helper(wb, ws)) for (let q = c + 1; q < c + 4; q++) if (typeof ws.getCell(r, q).value === 'number') { put(B, ws, r, q, v); break; }
    });
    each((ws, r, col) => { const L = col(/^(capital and )?liabilities$/), A = col(/^(assets|propert(y|ies) and assets)$/); for (const [c, s] of [[L, 'L'], [A, 'A']]) if (c) { const o = s === 'L' ? A : L; if (balance(B, ws, r, c, s, o > c ? o - 1 : ws.columnCount)) B.found.bs = ws.name; } });
  }

  // ---------- the workbook of this year
  const LEGAL = { w: 612, h: 1008 }, widthOf = c => (c.hidden ? 0 : (c.width || 9.14) * 5.25);
  // The part of a sheet that is printed: its print area, or all that is filled.
  function area(ws) { const m = String(ws.pageSetup?.printArea || '').replace(/\$|'[^']*'!|[^!,&]*!/g, '').match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)/); if (m) return { c1: Calc.colNo(m[1]), r1: +m[2], c2: Calc.colNo(m[3]), r2: +m[4] }; let r2 = 0, c2 = 0; ws.eachRow((row, r) => row.eachCell((c, k) => { if (c.value != null && c.value !== '') { r2 = r; c2 = Math.max(c2, k); } })); return { r1: 1, c1: 1, r2, c2 }; }
  function legal(ws, grown) {
    const a = area(ws), p = ws.pageSetup, m = p.margins || {}; let w = 0; for (let c = a.c1; c <= a.c2; c++) w += widthOf(ws.getColumn(c));
    p.paperSize = 5; p.orientation = 'portrait'; if (w * (p.fitToPage ? 1 : (p.scale || 100) / 100) > (LEGAL.w - ((m.left ?? .7) + (m.right ?? .7)) * 72) * .995) { p.fitToPage = true; p.fitToWidth = 1; p.fitToHeight = 0; }
    // Rows were added: the sheet stays on one page while it can still be read well.
    if (!grown || ws.rowBreaks?.length) return; let h = 0; for (let r = a.r1; r <= a.r2; r++) h += ws.getRow(r).hidden ? 0 : ws.getRow(r).height || ws.properties?.defaultRowHeight || 15; const f = (LEGAL.h - ((m.top ?? .75) + (m.bottom ?? .75)) * 72) / h; if (f < (p.fitToPage ? 1 : (p.scale || 100) / 100) && f >= .7) { p.fitToPage = true; p.fitToWidth = 1; p.fitToHeight = 1; }
  }
  async function build(buf, units, get, st, skips = [], breaks = {}) {
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf.slice(0)); const B = { wb, marks: new Map(), moves: {}, auto: new Set(), found: {}, calc: Calc.of(wb) };
    for (const [n, l] of Object.entries(breaks)) { const ws = wb.getWorksheet(n); if (ws && !ws.rowBreaks?.length) ws.rowBreaks = l.map(id => ({ id, max: 16383, man: 1 })); }
    // Shared formulas are written out, because rows may move.
    wb.eachSheet(ws => { const l = []; ws.eachRow(row => row.eachCell(c => { if (!(c.isMerged && c.master !== c) && c.formula && (c.sharedFormula || c.value.shareType)) l.push([c, c.formula, c.result]); })); for (const [c, f, v] of l) c.value = { formula: f, result: v }; });
    for (const u of units) {
      const at = u.at.lastIndexOf('!'), ws = wb.getWorksheet(u.at.slice(0, at)), c = ws.getCell(u.at.slice(at + 1)), g = get(u); B.marks.set(key(ws, c.row, c.col), { u: u.id, flag: g.flag });
      if (g.text !== u.text) { const n = g.text.replace(/[,\s]/g, ''), neg = /^\(.*\)$/.test(n), d = g.text.match(/^(\d\d)-(\d\d)-(\d{4})$/); c.value = u.date && d ? new Date(Date.UTC(+d[3], d[2] - 1, +d[1])) : /^\(?-?\d+(\.\d+)?\)?$/.test(n) && !/^20\d\d$/.test(n) ? (neg ? -1 : 1) * parseFloat(n.replace(/[()]/g, '')) : g.text; }
    }
    for (const at of skips) { const i = at.lastIndexOf('!'), ws = wb.getWorksheet(at.slice(0, i)), c = ws.getCell(at.slice(i + 1)); B.marks.set(key(ws, c.row, c.col), { skip: true }); }
    if (st) { fill(B, st); for (const u of units) if (wb.getWorksheet(u.at.slice(0, u.at.lastIndexOf('!'))).state !== 'visible') { B.auto.add(u.id); } }
    for (const [k, m] of B.marks) if (m.flag && !m.auto && !B.auto.has(m.u)) { const [s, r, c] = k.split('|'), q = wb.getWorksheet(+s).getCell(+r, +c); q.style = { ...q.style, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } } }; }
    B.sheets = wb.worksheets.map(ws => ({ ws, name: ws.name, helper: helper(wb, ws) })); B.row = (name, r) => (B.moves[wb.getWorksheet(name).id] || []).reduce((q, [at, n]) => q >= at ? q + n : q, r); return B;
  }
  // The Excel file: the format that was uploaded, every report on a legal page upright, the helping sheets hidden.
  // A plain sum such as 605.700000000001 is rounded, or its odd digits would show inside a sentence.
  async function file(B) {
    const { wb } = B; B.calc.clear(); wb.eachSheet(ws => ws.eachRow(row => row.eachCell(c => { if (!c.formula || (c.isMerged && c.master !== c)) return; const v = B.calc.value(ws, c.row, c.col), dust = typeof v === 'number' && v !== r2(v) && Math.abs(v - r2(v)) < 1e-6 && /^=?[^"(*\/^]*[-+][^"(*\/^]*$/.test(c.formula); c.value = { formula: dust ? `ROUND(${c.formula.replace(/^=/, '')},2)` : c.formula, result: dust ? r2(v) : v instanceof Calc.Err ? { error: v.c } : v }; })));
    for (const s of B.sheets) { if (s.helper) { if (s.ws.state === 'visible') s.ws.state = 'hidden'; } else legal(s.ws, !!B.moves[s.ws.id]); }
    const first = B.sheets.findIndex(s => !s.helper); wb.views = [{ x: 0, y: 0, width: 20000, height: 12000, ...(wb.views?.[0] || {}), firstSheet: 0, activeTab: Math.max(0, first), visibility: 'visible' }]; B.sheets.forEach((s, i) => { s.ws.views = (s.ws.views?.length ? s.ws.views : [{ state: 'normal' }]).map(v => ({ ...v, tabSelected: i === first })); });
    wb.calcProperties = { ...(wb.calcProperties || {}), fullCalcOnLoad: true }; return new Uint8Array(await wb.xlsx.writeBuffer());
  }
  // Words cut off by the filled cell beside them, where only the spaces before them would be seen.
  const veiled = (B, ws, r, c, t) => { const q = ws.findCell(r, c); return /^ {5,}\S/.test(t) && !q.isMerged && !q.alignment?.wrapText && t.match(/^ */)[0].length * (q.font?.size || 11) * .31 >= widthOf(ws.getColumn(c)) && !!B.calc.text(ws, r, c + 1).trim(); };
  // What a page shows: [{ r, c, text, u: number of the text that can be changed, auto: comes from the books }].
  function cells(B, name) {
    const ws = B.wb.getWorksheet(name), out = []; ws.eachRow((row, r) => { if (row.hidden) return; row.eachCell((c, k) => { if ((c.isMerged && c.master !== c) || ws.getColumn(k).hidden) return; const text = B.calc.text(ws, r, k), m = B.marks.get(key(ws, r, k)); if (m?.skip || veiled(B, ws, r, k, text)) return; if (text.trim() || (m?.u != null && !m.auto)) out.push({ r, c: k, text, u: m && !m.auto ? m.u : null, auto: !!m?.auto, calc: !!c.formula }); }); }); return out;
  }
  return { build, file, cells, veiled, area, widthOf, LEGAL, insertRows, helper };
})();
if (typeof module !== 'undefined') module.exports = Sheets;

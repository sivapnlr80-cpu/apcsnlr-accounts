// Last year's report as the format: read its text units, shift the years, put in this year's figures.
const Format = (() => {
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const startOf = y => { const m = String(y || '').match(/20\d\d/); return m ? +m[0] : 0; };
  // Moves only financial-year wording. A date of a transaction or a Government Order stays as it is.
  function shift(text, from, to) {
    const d = to - from; if (!d || !from) return text;
    const ok = y => y === from || y === from - 1;
    return String(text)
      .replace(/(?<!\d)(20\d\d)(\s*[-–\/]\s*)(\d{4}|\d{2})(?!\d)/g, (m, a, s, b) => ok(+a) && +b % 100 === (+a + 1) % 100 ? (+a + d) + s + (b.length === 4 ? +b + d : String((+b + d) % 100).padStart(2, '0')) : m)
      .replace(/(?<!\d)(31\s*(?:st)?[\s.\-\/]*(?:0?3|march|mar)\b[\s.,\-\/]*)(20\d\d)(?!\d)/gi, (m, a, y) => ok(+y - 1) ? a + (+y + d) : m)
      .replace(/(?<!\d)(0?1\s*(?:st)?[\s.\-\/]*(?:0?4|april|apr)\b[\s.,\-\/]*)(20\d\d)(?!\d)/gi, (m, a, y) => ok(+y) ? a + (+y + d) : m);
  }
  // Figures the report may use. Tokens keep them tied to the books.
  function facts(st) {
    const E = Engine, a = st.audit, F = {}, add = (k, name, v) => { F[k] = { name, v: typeof v === 'number' ? E.fmt(v) : String(v ?? '') }; };
    const rp = E.receiptsPayments(st), ie = E.incomeExpenditure(st), bs = E.balanceSheet(st);
    const key = s => E.norm(s).replace(/ /g, '_').replace(/\W/g, '').slice(0, 60) || 'item';
    add('society', 'Society name', a.name); add('year', 'Year of audit', a.year);
    for (const [k, n, v] of [['auditor', 'Name of the auditor this year', a.by?.name], ['auditor_designation', 'Designation of the auditor this year', a.by?.desig], ['auditor_headquarters', 'Headquarters of the auditor this year', a.by?.hq]]) if (v) add(k, n, v);
    const list = (pre, rows, f, label) => { const seen = {}; rows.forEach(r => { let k = pre + key(r.name); if (seen[k]) k += '_' + (++seen[k]); else seen[k] = 1; add(k, label + ': ' + r.name, r[f]); }); };
    list('r_', rp.R, 'amount', 'Receipt this year'); list('p_', rp.P, 'amount', 'Payment this year'); add('r_total', 'Receipts and Payments total', rp.totR);
    list('i_', ie.I, 'amount', 'Income this year'); list('x_', ie.X, 'amount', 'Expenditure this year'); add('i_total', 'Total income', ie.totI); add('x_total', 'Total expenditure', ie.totX);
    add('result', ie.surplus < 0 ? 'Deficit for the year' : 'Surplus for the year', Math.abs(ie.surplus)); add('ie_grand', 'Income and Expenditure account grand total, both sides', Math.max(ie.totI, ie.totX));
    for (const [s, n] of [['L', 'liability'], ['A', 'asset']]) { const rs = bs.rows.filter(r => r.side === s); list(s.toLowerCase() + '_', rs, 'close', `Balance Sheet ${n} this year`); list(s.toLowerCase() + 'o_', rs, 'open', `Balance Sheet ${n} last year`); }
    for (const [k, n, o] of [['creditor', 'Sundry Creditors', bs.creditors], ['debtor', 'Sundry Debtors', bs.debtors]]) { add(k + 's_this', n + ' total this year', o.close); add(k + 's_last', n + ' total last year', o.open); }
    add('l_total', 'Balance Sheet total this year', bs.totL); add('lo_total', 'Balance Sheet total last year', bs.openL);
    const def = Object.values(a.answers || {}).filter(x => x.status === 'defect'); add('defects', 'Number of defects', String(def.length)); def.forEach((x, i) => add('d' + (i + 1), 'Defect', x.defect));
    return F;
  }
  const fill = (t, F) => String(t ?? '').replace(/\{\{\s*([\w]+)\s*\}\}/g, (m, k) => F[k] ? F[k].v : '[?]');
  const figures = t => (String(t).replace(/\{\{.*?\}\}/g, '').match(/\d[\d,]*(?:\.\d+)?/g) || []).map(x => x.replace(/,/g, '')).filter(x => x.replace(/\D/g, '').length >= 3);

  // ---- Word
  const paras = doc => [...doc.getElementsByTagNameNS(W, 'p')].filter(p => own(p).some(t => t.textContent.trim()));
  const own = p => [...p.getElementsByTagNameNS(W, 't')].filter(t => { let x = t.parentNode; while (x && !(x.localName === 'p' && x.namespaceURI === W)) x = x.parentNode; return x === p; });
  const up = (n, name) => { let x = n.parentNode; while (x && x.localName !== name) x = x.parentNode; return x; };
  async function openDocx(buf) {
    const zip = await JSZip.loadAsync(buf), names = Object.keys(zip.files).filter(n => /^word\/(document|header\d*|footer\d*)\.xml$/.test(n)).sort((a, b) => (b.includes('document') - a.includes('document')) || a.localeCompare(b));
    const units = [], docs = {}; let id = 0;
    for (const n of names) {
      const d = docs[n] = new DOMParser().parseFromString(await zip.file(n).async('string'), 'application/xml'), tables = [...d.getElementsByTagNameNS(W, 'tbl')];
      for (const p of paras(d)) { const c = up(p, 'tc'); let at = n.includes('document') ? '' : 'page header/footer'; if (c) { const r = up(c, 'tr'), t = up(r, 'tbl'); at = `T${tables.indexOf(t) + 1} r${[...t.childNodes].filter(x => x.localName === 'tr').indexOf(r) + 1} c${[...r.childNodes].filter(x => x.localName === 'tc').indexOf(c) + 1}`; } units.push({ id: id++, at, text: own(p).map(t => t.textContent).join(''), p }); }
    }
    return { kind: 'docx', units, save: async (get) => {
      for (const u of units) { const g = get(u); if (g.text !== u.text) { const ts = own(u.p), each = g.shiftOnly ? ts.map(t => g.shift(t.textContent)) : null;
        if (each && each.join('') === g.text) ts.forEach((t, i) => { t.textContent = each[i]; });
        else { const L = g.text.split('\n'), d = u.p.ownerDocument, last = ts[0]; last.textContent = L[0]; last.setAttribute('xml:space', 'preserve'); let at = last; for (const l of L.slice(1)) { const b = d.createElementNS(W, 'w:br'), t = d.createElementNS(W, 'w:t'); t.textContent = l; at.after(b); b.after(t); at = t; } ts.slice(1).forEach(t => { t.textContent = ''; }); } }
        if (g.flag) for (const t of own(u.p)) { const r = up(t, 'r'); if (!r) continue; let pr = [...r.childNodes].find(x => x.localName === 'rPr'); if (!pr) { pr = r.ownerDocument.createElementNS(W, 'w:rPr'); r.prepend(pr); } for (const x of [...pr.childNodes]) if (x.localName === 'highlight') x.remove(); const h = r.ownerDocument.createElementNS(W, 'w:highlight'); h.setAttributeNS(W, 'w:val', 'yellow'); const next = [...pr.childNodes].find(x => ['u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign', 'rtl', 'cs', 'em', 'lang', 'eastAsianLayout', 'specVanish', 'oMath'].includes(x.localName)); pr.insertBefore(h, next || null); } }
      for (const n in docs) zip.file(n, new XMLSerializer().serializeToString(docs[n]));
      return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    } };
  }
  // ---- Excel
  // The parts of a workbook that only help to fill it: the lists behind its dropdowns, hidden words, and names of other sheets used as buttons.
  // Returns skip(cell), hidden(cell) and list(cell) = the choices of its dropdown.
  function helpers(wb) {
    const src = new Set(), rows = new Set(), lists = new Map(), nav = new Set(), key = c => c.worksheet.name + '!' + c.address, plain = t => String(t).toLowerCase().replace(/[^a-z0-9]/g, '');
    const text = c => { const v = c.value; return v == null ? '' : v.richText ? v.richText.map(r => r.text).join('') : String(typeof v === 'object' ? c.text : v).trim(); };
    const L = t => [...t].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0), named = (t, l) => t.length > 2 && l.some(n => n.startsWith(t) || (n.length > 2 && t.startsWith(n))), every = wb.worksheets.map(s => plain(s.name)).filter(Boolean);
    // Outside the printed part of a sheet, by its print area. Without one, nothing is outside.
    const outside = c => { const m = String(c.worksheet.pageSetup?.printArea || '').replace(/\$/g, '').match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/); return !!m && (c.col < L(m[1]) || c.col > L(m[3]) || c.row < +m[2] || c.row > +m[4]); };
    wb.eachSheet(ws => { const cols = new Map(), names = wb.worksheets.filter(s => s !== ws).map(s => plain(s.name)).filter(Boolean); ws.eachRow(r => r.eachCell(c => {
      const d = c.dataValidation, f = d?.type === 'list' && String(d.formulae?.[0] ?? '');
      if (f) {
        const m = f.replace(/\$/g, '').match(/^=?(?:'?([^'!]+)'?!)?([A-Z]+)(\d+):([A-Z]+)(\d+)$/), out = [], s = m && (m[1] ? wb.getWorksheet(m[1]) : ws);
        if (s && m[2] === m[4] && m[5] - m[3] < 500) for (let i = +m[3]; i <= +m[5]; i++) { const q = s.getCell(m[2] + i), t = text(q); if (t) { out.push(t); src.add(key(q)); rows.add(s.name + '!' + i); } }
        else if (/^".*"$/.test(f)) out.push(...f.slice(1, -1).split(',').map(t => t.trim()).filter(Boolean));
        if (out.length) lists.set(key(c), [...new Set(out)]);
      }
      const t = plain(text(c)); if (t) { if (!cols.has(c.col)) cols.set(c.col, []); cols.get(c.col).push([key(c), named(t, names)]); if (outside(c) && named(t, every)) nav.add(key(c)); }
    })); for (const l of cols.values()) if (l.length > 1 && l.every(q => q[1])) l.forEach(q => nav.add(q[0])); });
    const hidden = c => !!(c.worksheet.getRow(c.row).hidden || c.worksheet.getColumn(c.col).hidden);
    // A hidden cell with a real figure or a year stays, because the visible pages may be worked out from it.
    const skip = c => src.has(key(c)) || nav.has(key(c)) || (hidden(c) && (rows.has(c.worksheet.name + '!' + c.row) || (typeof c.value !== 'number' && !(c.value instanceof Date) && !/\d{3}/.test(text(c)))));
    return { skip, hidden, list: c => lists.get(key(c)) };
  }
  // The page breaks set by hand: { sheet name: [row, ...] }. ExcelJS does not read them.
  async function pageBreaks(buf) {
    const o = {}; if (typeof JSZip === 'undefined') return o; const z = await JSZip.loadAsync(buf), read = async n => (await z.file(n)?.async('string')) || '', at = (t, k) => (t.match(new RegExp(`(?:^|\\s)${k}="([^"]*)"`)) || [])[1] || '', rel = {};
    for (const [t] of (await read('xl/_rels/workbook.xml.rels')).matchAll(/<Relationship\b[^>]*>/g)) rel[at(t, 'Id')] = at(t, 'Target').replace(/^\/?(xl\/)?/, 'xl/');
    for (const [t] of (await read('xl/workbook.xml')).matchAll(/<sheet\b[^>]*>/g)) { const m = (await read(rel[at(t, 'r:id')] || '-')).match(/<rowBreaks\b[\s\S]*?<\/rowBreaks>/), l = m ? [...m[0].matchAll(/<brk\b[^>]*>/g)].map(b => +at(b[0], 'id')).filter(Boolean) : []; if (l.length) o[at(t, 'name').replace(/&amp;/g, '&').replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')] = l; } return o;
  }
  async function openXlsx(buf) {
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf); const units = [], skips = [], H = helpers(wb), breaks = await pageBreaks(buf).catch(() => ({})); let id = 0;
    wb.eachSheet(ws => ws.eachRow(row => row.eachCell(c => {
      if (c.formula || c.sharedFormula || (c.isMerged && c.master !== c)) return; const v = c.value; if (v == null || v === '') return;
      const text = v instanceof Date ? [String(v.getUTCDate()).padStart(2, '0'), String(v.getUTCMonth() + 1).padStart(2, '0'), v.getUTCFullYear()].join('-') : v.richText ? v.richText.map(r => r.text).join('') : typeof v === 'object' ? c.text : String(v);
      // The number is counted for a skipped cell too: what was typed earlier is kept by these numbers.
      if (text.trim()) { const n = id++; if (H.skip(c)) skips.push(`${ws.name}!${c.address}`); else units.push({ id: n, at: `${ws.name}!${c.address}`, text, c, num: typeof v === 'number', date: v instanceof Date, ...(H.list(c) ? { list: H.list(c) } : {}) }); }
    })));
    // For reading: every cell with what it shows, also the results of formulas.
    const lines = [], calc = []; wb.eachSheet(ws => ws.eachRow(row => row.eachCell(c => { if ((c.isMerged && c.master !== c) || H.skip(c)) return; let v = c.formula || c.sharedFormula ? c.result : c.value; if (v?.richText) v = v.richText.map(r => r.text).join(''); if (v instanceof Date) v = v.toISOString().slice(0, 10); if (typeof v === 'number') v = Math.round(v * 100) / 100; if (v?.text) v = v.text; if (v == null || typeof v === 'object' || !String(v).trim()) return; lines.push(`[${ws.name}!${c.address}] ${v}`); if (c.formula || c.sharedFormula) calc.push({ at: `${ws.name}!${c.address}`, v, hid: H.hidden(c) }); })));
    // build(get, st) is the workbook of this year, for the screen and for both downloads.
    const build = (get, st) => Sheets.build(buf, units, get, st, skips, breaks);
    return { kind: 'xlsx', units, lines, calc, build, save: async (get, st) => Sheets.file(await build(get, st)) };
  }
  // ---- Scanned report: each page's blocks, with their layout, are written out as one page of a Word file.
  // Block: {t:'p', x, al:l|c|r|j, b, i, u, sz, in, gap} or {t:'table', w:[%], al:[], bd:all|none|rows|outer, sz, gap, rows:[[cell]]}.
  // Cell: text, or {x, s:columns, v:rows, b, al}. Cells hidden under a merged one are left out. ('h' is the older form of a heading.)
  const ALIGN = { l: 'left', c: 'center', r: 'right', j: 'both' }, between = (v, a, b, d) => { v = +v; return v >= a && v <= b ? v : v > b ? b : d; };
  const numeric = t => /^\(?-?[\d,.\s]*\d[\d,.\s]*\)?$/.test(t);
  function cleanBlocks(blocks) {
    const al = v => ALIGN[v] ? v : undefined, bit = v => v ? 1 : undefined, drop = o => JSON.parse(JSON.stringify(o));
    return (Array.isArray(blocks) ? blocks : []).slice(0, 200).filter(b => b && (b.x || Array.isArray(b.rows))).map(b => drop(b.t === 'table' || Array.isArray(b.rows)
      ? { t: 'table', w: Array.isArray(b.w) ? b.w.slice(0, 30).map(v => between(v, 1, 100, 1)) : undefined, al: Array.isArray(b.al) ? b.al.slice(0, 30).map(v => al(v) || 'l') : undefined, bd: ['all', 'none', 'rows', 'outer'].includes(b.bd) ? b.bd : undefined, sz: b.sz ? between(b.sz, 6, 20, 10) : undefined, gap: between(b.gap, 0, 12, 0) || undefined,
        rows: b.rows.slice(0, 300).map(r => (Array.isArray(r) ? r : [r]).slice(0, 30).map(c => c && typeof c === 'object' ? { x: String(c.x ?? ''), s: c.s > 1 ? between(c.s, 1, 30, 1) : undefined, v: c.v > 1 ? between(c.v, 1, 300, 1) : undefined, b: bit(c.b), al: al(c.al) } : String(c ?? ''))) }
      : { t: b.t === 'h' ? 'h' : 'p', x: String(b.x), al: al(b.al), b: bit(b.b), i: bit(b.i), u: bit(b.u), sz: b.sz ? between(b.sz, 6, 36, 12) : undefined, in: between(b.in, 0, 70, 0) || undefined, gap: between(b.gap, 0, 12, 0) || undefined }));
  }
  // Places the cells of a table on its column grid.
  function grid(b) {
    const taken = {}, rows = (b.rows || []).map((r, y) => { let c = 0; return (Array.isArray(r) ? r : [r]).map(v => { const o = v && typeof v === 'object' ? { ...v } : { x: String(v ?? '') }; while (taken[y + ',' + c]) c++; o.c = c; o.s = o.s || 1; o.v = Math.min(o.v || 1, b.rows.length - y); for (let k = 1; k < o.v; k++) for (let m = 0; m < o.s; m++) taken[(y + k) + ',' + (c + m)] = m ? 'x' : o; c += o.s; return o; }); });
    const n = Math.max(1, ...rows.flat().map(o => o.c + o.s)), len = Array.from({ length: n }, (_, i) => Math.min(40, Math.max(5, ...rows.flat().filter(o => o.c === i && o.s === 1).map(o => String(o.x).length))));
    const w = b.w?.length === n ? b.w : len, sum = w.reduce((a, v) => a + v, 0); return { rows, n, w: w.map(v => v / sum), taken };
  }
  function openScan(pages, shapes = []) {
    const units = [], out = []; let id = 0, T = 0;
    const unit = (at, text) => { const u = { id: id++, at, text, pg: out.length }; units.push(u); return u; };
    pages.forEach(bl => out.push(bl.flatMap(b => {
      if (b.t === 'table') { T++; const g = grid(b), plain = !b.w && !b.al; g.rows.forEach((r, y) => r.forEach(o => { if (String(o.x).trim()) o.u = unit(`T${T} r${y + 1} c${o.c + 1}`, String(o.x)); if (plain && (!y || /total/i.test(r.map(q => q.x).join(' ')))) o.b = 1; })); return [{ ...b, t: 'table', g }]; }
      const text = String(b.x || ''); if (!text.trim()) return []; const h = b.t === 'h'; return [{ ...b, t: 'p', b: b.b || h, al: b.al || (h ? 'c' : 'j'), sz: b.sz || (h ? 13 : 11.5), u: unit(h || (b.al === 'c' && b.b) ? 'heading' : '', text), line: b.u }];
    })));
    // Paper: A4, or legal for a longer sheet; sideways when the scan is.
    const paper = k => { const q = shapes[k] || 0, land = q > 0 && q < 1, long = (land ? 1 / q : q) > 1.5, a = long ? [12240, 20160] : [11906, 16838]; return { w: land ? a[1] : a[0], h: land ? a[0] : a[1], land }; };
    const M = 1000, tab = b => b.sz || (b.g.n > 6 ? 8.5 : 10.5);
    // A page of the scan stays one page: type is made a little smaller when the text would run over.
    const fit = (o, p, get) => { const W0 = (p.w - 2 * M) / 20, H = (p.h - 2 * M) / 20 - 14, lines = (t, w, sz) => String(t).split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length * sz * .5 / Math.max(10, w))), 0), tall = f => o.reduce((sum, b) => { const g = (b.gap || 0) * 12 * f; if (b.t !== 'table') return sum + g + lines(get(b.u).text, W0 * (1 - (b.in || 0) / 100), b.sz * f) * b.sz * f * 1.17 + 3; const z = tab(b) * f; return sum + g + 6 + b.g.rows.reduce((q, r) => q + 1 + Math.max(1, ...r.filter(c => c.v === 1).map(c => c.u ? lines(get(c.u).text, W0 * b.g.w.slice(c.c, c.c + c.s).reduce((a, v) => a + v, 0) - 8, z) : 1)) * z * 1.17, 0); }, 0); let f = 1; while (f > .7 && tall(f) > H) f -= .04; return f; };
    const x = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const run = (g, o, sz) => { const z = Math.max(12, Math.round(sz * 2)); return `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Nirmala UI"/>${o.b ? '<w:b/><w:bCs/>' : ''}${o.i ? '<w:i/><w:iCs/>' : ''}<w:sz w:val="${z}"/><w:szCs w:val="${z}"/>${g.flag ? '<w:highlight w:val="yellow"/>' : ''}${o.line ? '<w:u w:val="single"/>' : ''}</w:rPr>${g.text.split('\n').map(l => `<w:t xml:space="preserve">${x(l)}</w:t>`).join('<w:br/>')}</w:r>`; };
    const sideOf = (b, o, t) => o.al || (o.s === 1 && b.al?.[o.c]) || (numeric(t) ? 'r' : 'l');
    const edges = bd => ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => { const on = !bd || bd === 'all' || (bd === 'rows' && /top|bottom|insideH/.test(s)) || (bd === 'outer' && !/inside/.test(s)); return `<w:${s} w:val="${on ? 'single' : 'nil'}"${on ? ' w:sz="4" w:space="0" w:color="000000"' : ''}/>`; }).join('');
    const cellXml = (w, inner, extra = '') => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${extra}</w:tcPr>${inner}</w:tc>`;
    const table = (b, W0, f, get) => {
      const w = b.g.w.map(v => Math.round(W0 * v)), wide = (c, s) => w.slice(c, c + s).reduce((a, v) => a + v, 0), sz = tab(b) * f, tiny = '<w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>', empty = `<w:p>${tiny}</w:p>`;
      return `${gap(b, f)}<w:tbl><w:tblPr><w:tblW w:w="${wide(0, w.length)}" w:type="dxa"/><w:tblBorders>${edges(b.bd)}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="70" w:type="dxa"/><w:right w:w="70" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${w.map(v => `<w:gridCol w:w="${v}"/>`).join('')}</w:tblGrid>${b.g.rows.map((r, y) => {
        const at = new Map(r.map(o => [o.c, o])); let cells = '';
        for (let c = 0; c < b.g.n;) { const o = at.get(c), up = b.g.taken[y + ',' + c], s = o ? o.s : up && up !== 'x' ? up.s : 1, span = s > 1 ? `<w:gridSpan w:val="${s}"/>` : ''; if (o) { const g = o.u && get(o.u); cells += cellXml(wide(c, s), g ? `<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="${ALIGN[sideOf(b, o, g.text)]}"/></w:pPr>${run(g, o, sz)}</w:p>` : empty, span + (o.v > 1 ? '<w:vMerge w:val="restart"/><w:vAlign w:val="center"/>' : '')); } else cells += cellXml(wide(c, s), empty, span + (up ? '<w:vMerge/>' : '')); c += s; }
        return `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells}</w:tr>`; }).join('')}</w:tbl>`;
    };
    const gap = (b, f) => b.gap ? `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${Math.round(b.gap * 240 * f)}" w:lineRule="exact"/></w:pPr></w:p>` : '';
    const small = '<w:spacing w:before="0" w:after="0" w:line="60" w:lineRule="exact"/>';
    return { kind: 'scan', units, blocks: out,
      html: (cell, only) => out.map((o, k) => only != null && k !== only ? '' : `<div class="sheet${paper(k).land ? ' land' : ''}">${o.map(b => { const top = b.gap ? `margin-top:${b.gap}em;` : ''; if (b.t !== 'table') return `<p style="${top}margin-bottom:.3em;margin-left:${b.in || 0}%;text-align:${b.al === 'j' ? 'justify' : ALIGN[b.al]};font-size:${b.sz / 12}em;${b.b ? 'font-weight:700;' : ''}${b.i ? 'font-style:italic;' : ''}${b.line ? 'text-decoration:underline;' : ''}">${cell(b.u)}</p>`; return `<table class="bd-${b.bd || 'all'}" style="${top}font-size:${tab(b) / 12}em"><colgroup>${b.g.w.map(v => `<col style="width:${v * 100}%">`).join('')}</colgroup>${b.g.rows.map(r => `<tr>${r.map(q => `<td${q.s > 1 ? ` colspan="${q.s}"` : ''}${q.v > 1 ? ` rowspan="${q.v}"` : ''} style="text-align:${ALIGN[sideOf(b, q, q.u ? q.u.text : '')]};${q.b ? 'font-weight:700' : ''}">${q.u ? cell(q.u) : ''}</td>`).join('')}</tr>`).join('')}</table>`; }).join('')}</div>`).join(''),
      save: async (get) => {
      const body = out.map((o, k) => {
        const p = paper(k), W0 = p.w - 2 * M, f = fit(o, p, get), last = k === out.length - 1, sect = `<w:sectPr><w:type w:val="nextPage"/><w:pgSz w:w="${p.w}" w:h="${p.h}"${p.land ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${M}" w:right="${M}" w:bottom="${M}" w:left="${M}" w:header="500" w:footer="500" w:gutter="0"/></w:sectPr>`;
        return o.map((b, i) => b.t === 'table' ? table(b, W0, f, get) + (o[i + 1]?.t === 'table' ? `<w:p><w:pPr>${small}</w:pPr></w:p>` : '') : `${gap(b, f)}<w:p><w:pPr><w:spacing w:before="0" w:after="60"/>${b.in ? `<w:ind w:left="${Math.round(W0 * b.in / 100)}"/>` : ''}<w:jc w:val="${ALIGN[b.al]}"/></w:pPr>${run(get(b.u), b, b.sz * f)}</w:p>`).join('') + (last ? `<w:p><w:pPr>${small}</w:pPr></w:p>${sect}` : `<w:p><w:pPr>${small}${sect}</w:pPr></w:p>`);
      }).join('');
      const z = new JSZip(); z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
      z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
      z.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}"><w:body>${body}</w:body></w:document>`);
      return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    } };
  }
  // This year's items that last year's format has no place for.
  function unplaced(st, vals, typed = {}) {
    const F = facts(st), used = new Set([...Object.values(vals.set), ...Object.values(typed)].flatMap(t => [...String(t).matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(m => m[1])));
    return Object.entries(F).filter(([k, x]) => /^[rpixla]_(?!total$)/.test(k) && !used.has(k) && Engine.num(x.v.replace(/[()]/g, ''))).map(([, x]) => x);
  }
  // The final text of one unit. vals: {set:{id:text}, keep:{id:1}, why:{id:reason}}, typed: {id:text}
  function resolver(st, vals, typed) {
    const F = facts(st), to = startOf(st.audit.year), from = startOf(st.audit.prev?.year) || to - 1, sh = t => shift(t, from, to);
    return u => {
      const base = sh(u.text), T = typed[u.id], S = vals.set[u.id];
      if (T != null) return { text: fill(T, F), typed: true };
      if (S != null) { const text = fill(S, F), old = figures(base), bad = figures(S).some(x => !old.includes(x)) || text.includes('[?]'); return { text, flag: bad || !!vals.why[u.id], why: vals.why[u.id] || (bad ? 'Check this figure' : '') }; }
      const why = vals.why[u.id]; if (why) return { text: base, flag: true, why };
      const left = figures(base).filter(x => !/^20\d\d$/.test(x)).length && !vals.keep[u.id];
      if (u.date && !vals.keep[u.id]) return { text: base, shiftOnly: true, shift: sh, flag: true, why: 'Date from last year' };
      return { text: base, shiftOnly: true, shift: sh, flag: !!left, why: left ? 'Figure from last year, not matched' : '' };
    };
  }
  return { shift, facts, fill, figures, openDocx, openXlsx, openScan, cleanBlocks, unplaced, resolver, startOf };
})();
if (typeof module !== 'undefined') module.exports = Format;

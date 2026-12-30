// Writes the audit report as a PDF: legal pages, upright, with real text. No library is needed.
// Words in Telugu are drawn as small pictures, because the built-in fonts of a PDF have no Telugu.
const PdfOut = (() => {
  const W = 612, H = 1008, A = 32, table = t => t.split(' ').map(Number);
  const WID = {
    H: table('278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'),
    HB: table('278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584'),
    T: table('250 333 408 500 500 833 778 180 333 333 500 564 250 333 250 278 500 500 500 500 500 500 500 500 500 500 278 278 564 564 564 444 921 722 667 667 722 611 556 722 722 333 389 722 611 889 722 722 556 722 667 556 611 722 722 944 722 722 611 333 278 333 469 500 333 444 500 444 500 444 333 500 500 278 278 500 278 778 500 500 500 500 333 389 278 500 500 722 500 500 444 480 200 480 541'),
    TB: table('250 333 555 500 500 1000 833 278 333 333 500 570 250 333 250 278 500 500 500 500 500 500 500 500 500 500 333 333 570 570 570 500 930 722 667 722 722 667 611 778 778 389 500 778 667 944 722 778 611 778 722 556 667 722 722 1000 722 722 667 333 278 333 581 500 333 500 556 444 556 444 333 500 556 278 333 556 278 833 556 500 556 556 444 389 333 556 500 722 500 500 444 394 220 394 520'),
  };
  const NAMES = { H: 'Helvetica', HB: 'Helvetica-Bold', HI: 'Helvetica-Oblique', HBI: 'Helvetica-BoldOblique', T: 'Times-Roman', TB: 'Times-Bold', TI: 'Times-Italic', TBI: 'Times-BoldItalic' };
  const EXTRA = { '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153 };
  const code = c => { const n = c.codePointAt(0); return n < 127 || (n >= 160 && n < 256) ? n : EXTRA[c]; }, plain = t => [...t].every(c => code(c) != null), clean = t => String(t ?? '').replace(/₹/g, 'Rs.').replace(/\t/g, ' ').replace(/[\u0000-\u0009\u000b-\u001f\u200b-\u200d\ufeff]/g, m => /[\u200c\u200d]/.test(m) ? m : '');
  let pen; const canvas = (font, sz) => { if (typeof document === 'undefined') return null; pen = pen || document.createElement('canvas').getContext('2d'); pen.font = `${font.includes('I') ? 'italic ' : ''}${font.includes('B') ? 'bold ' : ''}${sz}px ${font[0] === 'T' ? 'serif' : '"Nirmala UI","Noto Sans Telugu",sans-serif'}`; return pen; };
  function width(t, font, sz) { if (!plain(t)) { const g = canvas(font, 100); return g ? g.measureText(t).width * sz / 100 : t.length * sz * .55; } const w = WID[font.replace('I', '')]; let n = 0; for (const c of t) { const k = code(c); n += w[k - A] ?? (font[0] === 'T' ? 500 : 556); } return n * sz / 1000; }
  // Lines of a text inside a width. Spaces at the start of a paragraph stay.
  function wrap(t, font, sz, w) {
    const out = []; for (const p of t.split('\n')) { const lead = p.match(/^ */)[0]; let now = lead, any = false; for (let x of p.slice(lead.length).split(/ +/)) { const join = any ? now + ' ' + x : now + x; if (width(join, font, sz) <= w || (!any && !now.trim() && width(x, font, sz) <= w && !lead)) { now = join; any = true; continue; } if (any) { out.push(now); now = ''; } while (width(x, font, sz) > w && x.length > 1) { let k = x.length - 1; while (k > 1 && width(x.slice(0, k), font, sz) > w) k--; out.push(x.slice(0, k)); x = x.slice(k); } now = x; any = true; } out.push(now); out[out.length - 1] = out.at(-1) + '\n'; }
    return out;
  }

  function paper() {
    const pages = []; let ops, pics;
    const f = n => String(Math.round(n * 100) / 100), rgb = c => c.map(x => f(x / 255)).join(' ');
    return {
      pages, page() { ops = []; pics = []; pages.push({ ops, pics }); },
      line(x1, y1, x2, y2, w = .5) { ops.push(`${f(w)} w ${f(x1)} ${f(H - y1)} m ${f(x2)} ${f(H - y2)} l S`); }, box(x, y, w, h, c) { ops.push(`${rgb(c)} rg ${f(x)} ${f(H - y - h)} ${f(w)} ${f(h)} re f 0 g`); },
      clip(x, y, w, h) { ops.push(`q ${f(x)} ${f(H - y - h)} ${f(w)} ${f(h)} re W n`); }, end() { ops.push('Q'); },
      text(x, y, t, font, sz, color, space = 0) {
        if (!t.trim()) return; if (!plain(t) && canvas(font, sz)) return this.pic(x, y, t, font, sz);
        const s = [...t].map(c => { const k = code(c) ?? 63; return k === 40 || k === 41 || k === 92 ? '\\' + String.fromCharCode(k) : k > 126 ? '\\' + k.toString(8).padStart(3, '0') : String.fromCharCode(k); }).join('');
        ops.push(`BT ${color ? rgb(color) + ' rg ' : ''}/${font} ${f(sz)} Tf ${f(space)} Tw ${f(x)} ${f(H - y)} Td (${s}) Tj ET${color ? ' 0 g' : ''}`);
      },
      pic(x, y, t, font, sz) { const K = 4, w = Math.ceil(width(t, font, sz) * K) + 4, h = Math.ceil(sz * 1.5 * K), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#000'; g.font = canvas(font, sz * K).font; g.fillText(t, 0, sz * 1.08 * K); pics.push({ w, h, data: atob(c.toDataURL('image/jpeg', .92).split(',')[1]) }); ops.push(`q ${f(w / K)} 0 0 ${f(h / K)} ${f(x)} ${f(H - y - sz * .42)} cm /P${pics.length} Do Q`); },
      async save(title) {
        const obj = [null, '', ''], add = s => obj.push(s) - 1, pack = async s => { if (typeof CompressionStream === 'undefined') return [s, '']; const b = await new Response(new Blob([bytes(s)]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer(), u = new Uint8Array(b); let o = ''; for (let i = 0; i < u.length; i += 30000) o += String.fromCharCode(...u.subarray(i, i + 30000)); return [o, '/Filter/FlateDecode']; };
        const fonts = Object.entries(NAMES).map(([k, n]) => `/${k} ${add(`<</Type/Font/Subtype/Type1/BaseFont/${n}/Encoding/WinAnsiEncoding>>`)} 0 R`).join(''), kids = [];
        for (const p of pages) { const [s, how] = await pack(p.ops.join('\n')), c = add(`<</Length ${s.length}${how}>>\nstream\n${s}\nendstream`), im = p.pics.map((q, i) => `/P${i + 1} ${add(`<</Type/XObject/Subtype/Image/Width ${q.w}/Height ${q.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${q.data.length}>>\nstream\n${q.data}\nendstream`)} 0 R`).join(''); kids.push(add(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Contents ${c} 0 R/Resources<</Font<<${fonts}>>${im ? `/XObject<<${im}>>` : ''}>>>>`)); }
        obj[1] = '<</Type/Catalog/Pages 2 0 R>>'; obj[2] = `<</Type/Pages/Count ${kids.length}/Kids[${kids.map(k => k + ' 0 R').join(' ')}]>>`; const info = add(`<</Title(${String(title).replace(/[^ -~]/g, '').replace(/[()\\]/g, '')})>>`);
        let o = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'; const at = []; obj.forEach((s, i) => { if (!i) return; at[i] = o.length; o += `${i} 0 obj\n${s}\nendobj\n`; }); const x = o.length;
        return bytes(o + `xref\n0 ${obj.length}\n0000000000 65535 f \n${at.slice(1).map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${obj.length}/Root 1 0 R/Info ${info} 0 R>>\nstartxref\n${x}\n%%EOF`);
      },
    };
  }
  const bytes = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

  // One cell or paragraph: its text inside x, y, w, h. The type gets smaller when it does not fit.
  function put(P, t, { x, y, w, h, font, sz, al, va, color, line, wraps, room, open }) {
    t = clean(t); if (!t.trim()) return; const pad = Math.min(2, w / 10), max = Math.max(4, w - 2 * pad); let l, z = sz; if (!wraps) t = t.replace(/\n/g, ' ');
    for (;; z *= .95) { l = wraps ? wrap(t, font, z, max) : [open ? t : t + '\n']; const wide = wraps ? 0 : width(t, font, z), fits = wraps ? l.length * z * 1.17 <= h + z * .25 : wide <= (room ?? max); if (fits || z < sz * .55) break; }
    const over = !wraps && width(t, font, z) > (room ?? max) + 1; if (over) P.clip(al === 'left' ? x : x - ((room ?? max) - w) / 2, y, (room ?? max) + 4, h);
    const lh = z * 1.17, tall = l.length * lh; let top = va === 'top' ? y + 1 : va === 'middle' ? y + (h - tall) / 2 : y + h - tall - 1; if (top < y && wraps) top = y;
    l.forEach((s, i) => { const last = s.endsWith('\n'); s = s.replace(/\n$/, ''); const n = width(s, font, z), gaps = (s.trim().match(/ /g) || []).length, just = al === 'justify' && !last && gaps, at = al === 'right' ? x + w - pad - n : al === 'center' ? x + (w - n) / 2 : x + pad, base = top + i * lh + z * .92; P.text(at, base, s, font, z, color, just && plain(s) ? (max - n) / ((s.match(/ /g) || []).length || 1) : 0); if (line) P.line(at, base + z * .12, at + n, base + z * .12, .5); }); if (over) P.end();
  }

  // ---------- a workbook, sheet by sheet
  const RULE = { thin: .5, hair: .25, dotted: .4, dashed: .5, medium: 1, mediumDashed: 1, thick: 1.6, double: 1.2 }, hue = c => c?.argb && /^[0-9A-F]{8}$/i.test(c.argb) ? [2, 4, 6].map(i => parseInt(c.argb.substr(i, 2), 16)) : null;
  async function workbook(B, title) { const P = paper(); for (const s of B.sheets) if (!s.helper) sheet(P, B, s.ws); if (!P.pages.length) P.page(); return P.save(title); }
  function sheet(P, B, ws) {
    const a = Sheets.area(ws); if (!a.r2) return; const p = ws.pageSetup, m = { left: .7, right: .7, top: .75, bottom: .75, ...(p.margins || {}) }, ml = m.left * 72, mt = m.top * 72, availW = W - ml - m.right * 72, availH = H - mt - m.bottom * 72;
    const cw = [], X = []; let wide = 0; for (let c = a.c1; c <= a.c2; c++) { X[c] = wide; wide += cw[c] = Sheets.widthOf(ws.getColumn(c)); } X[a.c2 + 1] = wide;
    let k = Math.min(p.fitToPage ? 1 : (p.scale || 100) / 100, availW / wide), text = (r, c) => { const mk = B.marks.get(ws.id + '|' + r + '|' + c); if (mk?.skip) return ''; const t = B.calc.text(ws, r, c); return Sheets.veiled(B, ws, r, c, t) ? '' : t; };
    const fontOf = f => (/times|roman|bookman|palatino|cambria|garamond|georgia|serif/i.test(f?.name || '') && !/sans/i.test(f?.name || '') ? 'T' : 'H') + (f?.bold || /bold|black|aharoni/i.test(f?.name || '') ? 'B' : '') + (f?.italic ? 'I' : '');
    const span = {}, inside = new Set(); for (const g of Object.values(ws._merges || {})) { const q = g.model; span[q.top + ',' + q.left] = q; for (let r = q.top; r <= q.bottom; r++) for (let c = q.left; c <= q.right; c++) { if (r > q.top) inside.add(`${r},${c},top`); if (r < q.bottom) inside.add(`${r},${c},bottom`); if (c > q.left) inside.add(`${r},${c},left`); if (c < q.right) inside.add(`${r},${c},right`); } }
    const rh = []; for (let r = a.r1; r <= a.r2; r++) { const row = ws.getRow(r); let h = row.hidden ? 0 : row.height; if (h == null) { h = ws.properties?.defaultRowHeight || 15; for (let c = a.c1; c <= a.c2; c++) { const q = ws.findCell(r, c), al = q?.alignment; if (!q || q.isMerged || !(al?.wrapText || al?.horizontal === 'justify')) continue; const t = clean(text(r, c)); if (t) h = Math.max(h, wrap(t, fontOf(q.font), q.font?.size || 11, cw[c] - 4).length * (q.font?.size || 11) * 1.17 + 3); } } rh[r] = h; }
    const breaks = new Set((ws.rowBreaks || []).map(b => b.id)), split = k => { const l = [[a.r1, a.r1]]; let y = 0; for (let r = a.r1; r <= a.r2; r++) { if (r > l.at(-1)[0] && (y + rh[r] * k > availH + 1 || breaks.has(r - 1))) { l.push([r, r]); y = 0; } y += rh[r] * k; l.at(-1)[1] = r; } return l; };
    // A little smaller, when that saves a page with only a few lines on it. The Excel file asks for one page in the same case.
    let parts = split(k); const least = B.moves[ws.id] || (p.fitToPage && p.fitToHeight === 1) ? .7 : .9; for (let q = .99; q >= least; q -= .01) { const l = split(k * q); if (l.length < parts.length) { parts = l; k *= q; break; } }
    while (parts.length > 1) { const [f, z] = parts.at(-1); let any = false; for (let r = f; r <= z && !any; r++) for (let c = a.c1; c <= a.c2; c++) if (text(r, c).trim()) { any = true; break; } if (any) break; parts.pop(); }
    const left = ml + (p.horizontalCentered ? (availW - wide * k) / 2 : 0);
    for (const [f, z] of parts) {
      P.page(); const Y = []; let t = mt; for (let r = f; r <= z + 1; r++) { Y[r] = t; t += (rh[r] || 0) * k; } const lines = [], todo = [];
      for (let r = f; r <= z; r++) for (let c = a.c1; c <= a.c2; c++) {
        const q = ws.findCell(r, c); if (!q || !rh[r] || !cw[c]) continue; const x = left + X[c] * k, w = cw[c] * k, h = rh[r] * k, b = q.border || {};
        for (const [s, l] of [['top', [x, Y[r], x + w, Y[r]]], ['bottom', [x, Y[r] + h, x + w, Y[r] + h]], ['left', [x, Y[r], x, Y[r] + h]], ['right', [x + w, Y[r], x + w, Y[r] + h]]]) if (b[s]?.style && !inside.has(`${r},${c},${s}`)) lines.push([...l, (RULE[b[s].style] || .5) * Math.max(k, .7)]);
        if (q.isMerged && q.master !== q) continue; const big = span[r + ',' + c];
        if (q.fill?.type === 'pattern' && q.fill.pattern === 'solid') { const u = hue(q.fill.fgColor); if (u && u.some(n => n < 250)) P.box(x, Y[r], big ? (X[Math.min(big.right, a.c2) + 1] - X[c]) * k : w, big ? Y[Math.min(big.bottom, z) + 1] - Y[r] : h, u); } const v = text(r, c); if (!v.trim()) continue;
        const g = span[r + ',' + c], c2 = Math.min(g?.right || c, a.c2), r2 = Math.min(g?.bottom || r, z), al = q.alignment || {}, raw = B.calc.value(ws, r, c), side = al.horizontal === 'centerContinuous' ? 'center' : al.horizontal && !/general|fill/.test(al.horizontal) ? al.horizontal : typeof raw === 'number' ? 'right' : 'left', W1 = (X[c2 + 1] - X[c]) * k;
        // Words that are not wrapped run over into the empty cells beside them.
        const wraps = !!al.wrapText || side === 'justify' || side === 'distributed'; let R1 = 0, L1 = 0; if (!wraps && typeof raw !== 'number') { for (let e = c2 + 1; e <= a.c2 && !text(r, e).trim(); e++) R1 += cw[e] * k; for (let e = c - 1; e >= a.c1 && !text(r, e).trim(); e--) L1 += cw[e] * k; }
        const room = W1 - 4 + (side === 'center' ? 2 * Math.min(L1, R1) : side === 'right' ? L1 : R1), fc = hue(q.font?.color);
        todo.push([v, { x, y: Y[r], w: W1, h: Y[r2 + 1] - Y[r], font: fontOf(q.font), sz: (q.font?.size || 11) * k, al: side === 'distributed' ? 'justify' : side, va: al.vertical === 'justify' || al.vertical === 'distributed' ? 'top' : al.vertical || 'bottom', wraps, room, line: !!q.font?.underline && q.font.underline !== 'none', color: fc && fc.some(n => n) && !fc.every(n => n > 235) ? fc : null }]);
      }
      for (const l of lines) P.line(...l); for (const l of todo) put(P, ...l);
    }
  }

  // ---------- paragraphs and tables, for a scanned or a Word report
  // Block: { t: 'p', text, al, b, i, line, sz, in, gap, flag } or { t: 'table', w: [share of the width], rows: [[{ c, s, v, text, al, b, sz, flag }]], bd, gap }.
  async function flow(sheets, title, onePage) {
    const P = paper(), M = 50, WW = W - 2 * M, HH = H - 2 * M, font = o => 'T' + (o.b ? 'B' : '') + (o.i ? 'I' : ''), AL = { l: 'left', c: 'center', r: 'right', j: 'justify' };
    const size = (b, f) => { if (b.t === 'p') { const z = b.sz * f, n = wrap(clean(b.text), font(b), z, WW * (1 - (b.in || 0) / 100) - 4).length; return [n * z * 1.2 + 3 * f]; } return b.rows.map(r => Math.max(8, ...r.map(o => { if (o.v > 1) return 0; const z = o.sz * f, w = b.w.slice(o.c, o.c + o.s).reduce((x, y) => x + y, 0) * WW - 5; return clean(o.text).trim() ? wrap(clean(o.text), font(o), z, w).length * z * 1.2 + 3 : z * 1.2 + 3; }))); };
    for (const bl of sheets) {
      let f = 1; const tall = () => bl.reduce((n, b) => n + (b.gap || 0) * 12 * f + size(b, f).reduce((x, y) => x + y, 0) + (b.t === 'table' ? 5 : 0), 0); if (onePage) while (f > .6 && tall() > HH) f -= .04;
      P.page(); let y = M; const need = h => { if (y + h > H - M + 1 && y > M) { P.page(); y = M; } };
      for (const b of bl) {
        y += (b.gap || 0) * 12 * f; const hs = size(b, f);
        if (b.t === 'p') { const x = M + WW * (b.in || 0) / 100, w = WW * (1 - (b.in || 0) / 100), z = b.sz * f, ls = wrap(clean(b.text), font(b), z, w - 4), lh = z * 1.2; for (let i = 0; i < ls.length;) { need(lh); const n = Math.max(1, Math.min(ls.length - i, Math.floor((H - M + 1 - y) / lh))), part = ls.slice(i, i + n); part.forEach((s, q) => { const end = s.endsWith('\n'); if (b.flag) P.box(x, y + q * lh, Math.min(w, width(s.trim(), font(b), z) + 4), lh, [255, 255, 0]); put(P, s.replace(/\n$/, ''), { x, y: y + q * lh, w, h: lh, font: font(b), sz: z, al: AL[b.al], va: 'top', wraps: false, open: !end, line: b.line }); }); y += n * lh; i += n; } y += 3 * f; continue; }
        const X = [0]; b.w.forEach(v => X.push(X.at(-1) + v * WW)); const on = s => !b.bd || b.bd === 'all' || (b.bd === 'rows' && /top|bottom/.test(s));
        b.rows.forEach((r, i) => { need(hs[i]); for (const o of r) { const x = M + X[o.c], w = X[Math.min(o.c + o.s, b.w.length)] - X[o.c], h = hs.slice(i, i + (o.v || 1)).reduce((p, q) => p + q, 0); if (o.flag) P.box(x, y, w, h, [255, 255, 0]); if (on('top')) { P.line(x, y, x + w, y); P.line(x, y + h, x + w, y + h); } if (on('left')) { P.line(x, y, x, y + h); P.line(x + w, y, x + w, y + h); } put(P, o.text, { x, y, w, h, font: font(o), sz: o.sz * f, al: AL[o.al], va: 'middle', wraps: true }); } y += hs[i]; });
        if (b.bd === 'outer') { const t = hs.reduce((p, q) => p + q, 0), x = M, w = X.at(-1); P.line(x, y - t, x + w, y - t); P.line(x, y, x + w, y); P.line(x, y - t, x, y); P.line(x + w, y - t, x + w, y); } y += 5 * f;
      }
    }
    if (!P.pages.length) P.page(); return P.save(title);
  }
  const money = t => /^\(?-?[\d,.\s]*\d[\d,.\s]*\)?$/.test(String(t).trim());
  function scan(doc, get, title) {
    return flow(doc.blocks.map(o => o.map(b => { if (b.t !== 'table') { const g = get(b.u); return { t: 'p', text: g.text, flag: g.flag, al: b.al, b: b.b, i: b.i, line: b.line, sz: b.sz, in: b.in, gap: b.gap }; } const sz = b.sz || (b.g.n > 6 ? 8.5 : 10.5); return { t: 'table', w: b.g.w, bd: b.bd, gap: b.gap, rows: b.g.rows.map(r => r.map(q => { const g = q.u ? get(q.u) : { text: '' }; return { c: q.c, s: q.s, v: q.v, text: g.text, flag: g.flag, b: q.b, sz, al: q.al || (q.s === 1 && b.al?.[q.c]) || (money(g.text) ? 'r' : 'l') }; })) }; })), title, true);
  }
  // A Word file: its paragraphs and tables in their order.
  function docx(doc, get, title) {
    const by = new Map(doc.units.map(u => [u.p, u])), kid = (n, name) => [...n.childNodes].filter(x => x.localName === name), one = (n, ...p) => p.reduce((x, k) => x && kid(x, k)[0], n), val = (n, k = 'val') => n && [...n.attributes].find(x => x.localName === k)?.value, on = n => !!n && !/^(0|false|none)$/.test(val(n) || '1');
    const para = p => { const u = by.get(p), g = u ? get(u) : { text: '' }, r = kid(p, 'r').find(q => kid(q, 't').length) || kid(p, 'r')[0], pr = r && one(r, 'rPr'), al = { center: 'c', right: 'r', end: 'r', both: 'j' }[val(one(p, 'pPr', 'jc'))] || 'l'; return { t: 'p', text: g.text, flag: g.flag, al, b: on(pr && one(pr, 'b')), i: on(pr && one(pr, 'i')), line: on(pr && one(pr, 'u')), sz: Math.min(20, +(val(pr && one(pr, 'sz')) || 22) / 2) }; };
    const walk = (n, out) => { for (const x of n.childNodes) { if (x.localName === 'p') { const b = para(x); if (b.text.trim()) out.push(b); else if (out.length && out.at(-1).t !== 'space') out.push({ t: 'p', text: ' ', al: 'l', sz: 6 }); if ([...x.getElementsByTagNameNS('*', 'br')].some(q => val(q, 'type') === 'page')) out.push('page'); } else if (x.localName === 'tbl') out.push(tbl(x)); else if (x.localName === 'sdt') { const c = one(x, 'sdtContent'); if (c) walk(c, out); } } return out; };
    const tbl = t => {
      let grid = kid(one(t, 'tblGrid') || t, 'gridCol').map(c => +(val(c, 'w') || 0)); const rows = [], open = {};
      kid(t, 'tr').forEach(tr => { const row = []; let c = 0; for (const tc of kid(tr, 'tc')) { const pr = one(tc, 'tcPr'), s = +(val(pr && one(pr, 'gridSpan')) || 1), vm = pr && one(pr, 'vMerge'), inner = walk(tc, []).filter(b => b !== 'page' && (b.t === 'table' || b.text.trim())), ps = inner.flatMap(b => b.t === 'table' ? b.rows.flat() : [b]), f = ps[0] || {}; if (vm && val(vm) !== 'restart' && open[c]) open[c].v++; else { const o = { c, s, v: 1, text: ps.map(b => b.text).join('\n'), flag: ps.some(b => b.flag), al: f.al || 'l', b: f.b, i: f.i, sz: Math.min(f.sz || 10, 14) }; row.push(o); open[c] = vm ? o : null; } c += s; } rows.push(row); while (grid.length < c) grid.push(grid.at(-1) || 1000); });
      const sum = grid.reduce((a, b) => a + b, 0) || 1; if (!grid.length) grid = [1]; return { t: 'table', w: grid.map(v => v / (sum || 1)), rows, bd: 'all' };
    };
    const first = doc.units.find(u => !/header|footer/.test(u.at)) || doc.units[0]; const all = first ? walk(first.p.ownerDocument.getElementsByTagNameNS('*', 'body')[0] || first.p.parentNode, []) : [], sheets = [[]]; for (const b of all) b === 'page' ? sheets.push([]) : sheets.at(-1).push(b); return flow(sheets.filter(s => s.length), title, false);
  }
  return { workbook, scan, docx, wrap, width };
})();
if (typeof module !== 'undefined') module.exports = PdfOut;

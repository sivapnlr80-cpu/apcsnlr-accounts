// Works out the formulas of a workbook opened with ExcelJS, so a report can be shown and printed without Excel.
// A formula it does not know keeps the result that was saved in the file.
const Calc = (() => {
  class Err { constructor(c) { this.c = c; } toString() { return this.c; } }
  const VALUE = new Err('#VALUE!'), NA = new Err('#N/A'), REF = new Err('#REF!'), DIV = new Err('#DIV/0!'), NAME = new Err('#NAME?');
  const colNo = t => [...t].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0), colName = n => { let s = ''; for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
  const ZERO = Date.UTC(1899, 11, 30), serial = d => (d.getTime() - ZERO) / 864e5, dateOf = n => new Date(ZERO + Math.round(n * 864e5)), dmy = d => [String(d.getUTCDate()).padStart(2, '0'), String(d.getUTCMonth() + 1).padStart(2, '0'), d.getUTCFullYear()].join('-');
  const isDate = f => /[dy]/i.test(String(f || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')) && !/general/i.test(f || '');
  class Range { constructor(ws, r1, c1, r2, c2) { Object.assign(this, { ws, r1, c1, r2, c2 }); } }

  const TOK = /\s*(?:("(?:[^"]|"")*")|((?:(?:'(?:[^']|'')+'|[A-Za-z_][\w.]*)!)?\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?(?![\w(.]))|(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+)|([A-Za-z_][\w.]*)(?=\s*\()|(TRUE|FALSE)\b|(#[A-Z/0!?]+)|(<>|<=|>=|[-+*\/^&=<>%(),]))/gyi;
  // A formula becomes a function of its place: f(env) with env = { ws, r, c, at(ws, r, c) }.
  function parse(src) {
    const t = []; TOK.lastIndex = 0; let i = 0;
    while (TOK.lastIndex < src.length) { const at = TOK.lastIndex, m = TOK.exec(src); if (!m) { if (!src.slice(at).trim()) break; throw new Error('formula'); } t.push(m[1] != null ? ['s', m[1].slice(1, -1).replace(/""/g, '"')] : m[2] ? ['r', m[2]] : m[3] ? ['n', +m[3]] : m[4] ? ['f', m[4].toUpperCase()] : m[5] ? ['b', /true/i.test(m[5])] : m[6] ? ['e', m[6]] : ['o', m[7]]); }
    const is = (...o) => t[i]?.[0] === 'o' && o.includes(t[i][1]), need = o => { if (!is(o)) throw new Error('formula'); i++; };
    const left = (next, ops) => () => { let a = next(); while (is(...ops)) { const o = t[i++][1], p = a, q = next(); a = e => binary(o, one(p(e), e), one(q(e), e)); } return a; };
    const atom = () => {
      const [k, v] = t[i++] || []; if (k === 's' || k === 'n' || k === 'b') return () => v; if (k === 'e') return () => new Err(v);
      if (k === 'r') { const m = v.match(/^(?:(.+)!)?\$?([A-Za-z]+)\$?(\d+)(?::\$?([A-Za-z]+)\$?(\d+))?$/), s = m[1] && m[1].replace(/^'|'$/g, '').replace(/''/g, "'"), a = [+m[3], colNo(m[2].toUpperCase()), +(m[5] || m[3]), colNo((m[4] || m[2]).toUpperCase())]; return e => { const ws = s ? e.ws.workbook.getWorksheet(s) : e.ws; return ws ? new Range(ws, ...a) : REF; }; }
      if (k === 'f') { need('('); const l = []; if (!is(')')) do { l.push(is(',') || is(')') ? () => null : expr()); } while (is(',') && ++i); need(')'); const f = FN[v]; return f ? e => f(e, l) : () => { throw new Error('unknown'); }; }
      if (k === 'o' && v === '(') { const a = expr(); need(')'); return a; } throw new Error('formula');
    };
    const post = () => { let a = atom(); while (is('%')) { i++; const p = a; a = e => { const n = num(one(p(e), e)); return n instanceof Err ? n : n / 100; }; } return a; };
    const unary = () => { if (is('-', '+')) { const o = t[i++][1], a = unary(); return e => { const n = num(one(a(e), e)); return n instanceof Err || o === '+' ? n : -n; }; } return post(); };
    const add = left(left(left(unary, ['^']), ['*', '/']), ['+', '-']), cat = left(add, ['&']), expr = left(cat, ['=', '<>', '<', '>', '<=', '>=']), out = expr(); if (i < t.length) throw new Error('formula'); return out;
  }
  // One value out of a range: the cell itself, or the one in line with the formula.
  const one = (v, e) => !(v instanceof Range) ? v : e.at(v.ws, v.r1 === v.r2 ? v.r1 : e.r >= v.r1 && e.r <= v.r2 ? e.r : v.r1, v.c1 === v.c2 ? v.c1 : e.c >= v.c1 && e.c <= v.c2 && v.r1 !== v.r2 ? e.c : v.c1);
  const num = v => { if (v == null) return 0; if (typeof v === 'number' || v instanceof Err) return v; if (typeof v === 'boolean') return +v; const s = String(v).replace(/,/g, '').trim(); return s && Number.isFinite(+s) ? +s : VALUE; };
  const str = v => v == null ? '' : typeof v === 'number' ? general(v) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : v;
  const general = n => String(+(+n).toPrecision(11));
  function binary(o, a, b) {
    if (a instanceof Err) return a; if (b instanceof Err) return b; if (o === '&') return str(a) + str(b);
    if ('+-*/^'.includes(o)) { a = num(a); b = num(b); if (a instanceof Err) return a; if (b instanceof Err) return b; return o === '+' ? a + b : o === '-' ? a - b : o === '*' ? a * b : o === '^' ? a ** b : b ? a / b : DIV; }
    if (a == null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0; if (b == null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0;
    const k = x => typeof x === 'number' ? 0 : typeof x === 'string' ? 1 : 2, p = k(a) !== k(b) ? k(a) - k(b) : typeof a === 'string' ? (a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0) : Math.abs(a - b) < 1e-9 ? 0 : a - b;
    return o === '=' ? p === 0 : o === '<>' ? p !== 0 : o === '<' ? p < 0 : o === '>' ? p > 0 : o === '<=' ? p <= 0 : p >= 0;
  }
  const cells = (v, e) => { if (!(v instanceof Range)) return [v]; const o = [], z = Math.min(v.r2, v.ws.rowCount); for (let r = v.r1; r <= z; r++) for (let c = v.c1; c <= v.c2; c++) o.push(e.at(v.ws, r, c)); return o; };
  const stop = v => { if (v instanceof Err) throw v; return v; }, N = (l, i, e, d) => l[i] ? stop(num(one(l[i](e), e))) : d, S = (l, i, e) => String(stop(str(one(l[i](e), e)))), B = (l, i, e) => { const v = stop(one(l[i](e), e)); return typeof v === 'string' ? /^true$/i.test(v) : !!v; };
  const safe = f => (e, l) => { try { return f(e, l); } catch (x) { if (x instanceof Err) return x; throw x; } }, nums = (e, l) => l.flatMap(a => { const v = a(e); return cells(v, e).map(stop).filter(x => typeof x === 'number' || (!(v instanceof Range) && x != null)).map(num); });
  const round = (f) => (e, l) => { const n = N(l, 0, e), p = 10 ** N(l, 1, e, 0); return f(n * p * (1 + (n ? 1e-15 : 0))) / p; }, part = k => (e, l) => { const v = stop(one(l[0](e), e)); let n = num(v); if (n instanceof Err) { const m = String(v).match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/); if (!m) return VALUE; n = serial(new Date(Date.UTC(+m[3], m[2] - 1, +m[1]))); } if (n < 0) return new Err('#NUM!'); const d = dateOf(n); return n < 1 ? [0, 1, 1900][k] : [d.getUTCDate(), d.getUTCMonth() + 1, d.getUTCFullYear()][k]; };
  const find = low => (e, l) => { let a = S(l, 0, e), b = S(l, 1, e); if (low) { a = a.toLowerCase(); b = b.toLowerCase(); } const p = b.indexOf(a, N(l, 2, e, 1) - 1); return p < 0 ? VALUE : p + 1; };
  const same = (a, b) => typeof a === 'string' && typeof b === 'string' ? a.toLowerCase() === b.toLowerCase() : a === b;
  const look = flip => (e, l) => { const k = stop(one(l[0](e), e)), g = l[1](e), n = N(l, 2, e), near = l[3] ? B(l, 3, e) : true; if (!(g instanceof Range)) return NA; let hit = 0; const z = flip ? g.c2 - g.c1 : Math.min(g.r2, g.ws.rowCount) - g.r1; for (let i = 0; i <= z; i++) { const v = flip ? e.at(g.ws, g.r1, g.c1 + i) : e.at(g.ws, g.r1 + i, g.c1); if (v == null) continue; if (near ? typeof v === typeof k && binary('<=', v, k) === true : same(v, k)) { hit = i + 1; if (!near) break; } } if (!hit) return NA; return (flip ? e.at(g.ws, g.r1 + n - 1, g.c1 + hit - 1) : e.at(g.ws, g.r1 + hit - 1, g.c1 + n - 1)) ?? 0; };
  const is = f => (e, l) => f(one(l[0](e), e));
  const FN = Object.fromEntries(Object.entries({
    IF: (e, l) => B(l, 0, e) ? (l[1] ? one(l[1](e), e) ?? 0 : true) : l[2] ? one(l[2](e), e) ?? 0 : false, IFERROR: (e, l) => { const v = one(l[0](e), e); return v instanceof Err ? one(l[1](e), e) : v; }, IFNA: (e, l) => { const v = one(l[0](e), e); return v === NA ? one(l[1](e), e) : v; },
    AND: (e, l) => l.every((_, i) => B(l, i, e)), OR: (e, l) => l.some((_, i) => B(l, i, e)), NOT: (e, l) => !B(l, 0, e),
    SUM: (e, l) => nums(e, l).reduce((a, b) => a + stop(b), 0), MIN: (e, l) => { const n = nums(e, l); return n.length ? Math.min(...n) : 0; }, MAX: (e, l) => { const n = nums(e, l); return n.length ? Math.max(...n) : 0; }, COUNT: (e, l) => nums(e, l).length, COUNTA: (e, l) => l.flatMap(a => cells(a(e), e)).filter(v => v != null).length, AVERAGE: (e, l) => { const n = nums(e, l); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : DIV; },
    ABS: (e, l) => Math.abs(N(l, 0, e)), INT: (e, l) => Math.floor(N(l, 0, e)), MOD: (e, l) => { const a = N(l, 0, e), b = N(l, 1, e); return b ? a - b * Math.floor(a / b) : DIV; }, ROUND: round(n => Math.sign(n) * Math.round(Math.abs(n))), ROUNDUP: (e, l) => { const n = N(l, 0, e), p = 10 ** N(l, 1, e, 0); return Math.sign(n) * Math.ceil(Math.abs(n) * p - 1e-9) / p; }, ROUNDDOWN: (e, l) => { const n = N(l, 0, e), p = 10 ** N(l, 1, e, 0); return Math.trunc(n * p + Math.sign(n) * 1e-9) / p; }, FLOOR: (e, l) => { const n = N(l, 0, e), s = N(l, 1, e, 1); return s ? Math.floor(n / s + 1e-9) * s : DIV; }, CEILING: (e, l) => { const n = N(l, 0, e), s = N(l, 1, e, 1); return s ? Math.ceil(n / s - 1e-9) * s : 0; },
    CONCATENATE: (e, l) => l.map((_, i) => S(l, i, e)).join(''), CONCAT: (e, l) => l.flatMap(a => cells(a(e), e)).map(v => stop(str(v))).join(''), LEFT: (e, l) => S(l, 0, e).slice(0, N(l, 1, e, 1)), RIGHT: (e, l) => { const s = S(l, 0, e), n = N(l, 1, e, 1); return n > 0 ? s.slice(-n) : ''; }, MID: (e, l) => { const a = N(l, 1, e); return S(l, 0, e).slice(a - 1, a - 1 + N(l, 2, e)); }, LEN: (e, l) => S(l, 0, e).length, REPT: (e, l) => S(l, 0, e).repeat(Math.max(0, N(l, 1, e))), CHAR: (e, l) => String.fromCharCode(N(l, 0, e)),
    UPPER: (e, l) => S(l, 0, e).toUpperCase(), LOWER: (e, l) => S(l, 0, e).toLowerCase(), PROPER: (e, l) => S(l, 0, e).toLowerCase().replace(/(^|[^a-z])([a-z])/g, (m, a, b) => a + b.toUpperCase()), TRIM: (e, l) => S(l, 0, e).replace(/ +/g, ' ').replace(/^ | $/g, ''), SUBSTITUTE: (e, l) => { const s = S(l, 0, e), a = S(l, 1, e), b = S(l, 2, e), n = N(l, 3, e, 0); if (!a) return s; if (!n) return s.split(a).join(b); let i = 0; return s.split(a).reduce((x, y) => x + (++i === n ? b : a) + y); }, VALUE: (e, l) => N(l, 0, e), TEXT: (e, l) => { const v = stop(one(l[0](e), e)); return typeof v === 'string' ? (Number.isFinite(+v) && v.trim() ? show(+v, S(l, 1, e)) : v) : show(num(v), S(l, 1, e)); }, FIND: find(false), SEARCH: find(true),
    CHOOSE: (e, l) => { const n = Math.floor(N(l, 0, e)); return l[n] && n > 0 ? one(l[n](e), e) : VALUE; }, VLOOKUP: look(false), HLOOKUP: look(true), DAY: part(0), MONTH: part(1), YEAR: part(2), DATE: (e, l) => serial(new Date(Date.UTC(N(l, 0, e), N(l, 1, e) - 1, N(l, 2, e)))), TODAY: () => Math.floor(serial(new Date())),
    MATCH: (e, l) => { const k = stop(one(l[0](e), e)), i = cells(l[1](e), e).findIndex(v => same(v, k)); return i < 0 ? NA : i + 1; }, INDEX: (e, l) => { const g = l[0](e), r = N(l, 1, e, 1), c = N(l, 2, e, 1); return g instanceof Range ? (g.r1 === g.r2 && !l[2] ? e.at(g.ws, g.r1, g.c1 + r - 1) : e.at(g.ws, g.r1 + r - 1, g.c1 + c - 1)) : g; }, SUMIF: (e, l) => { const a = l[0](e), k = one(l[1](e), e), s = l[2] ? cells(l[2](e), e) : cells(a, e), m = String(k).match(/^(<>|<=|>=|<|>|=)(.*)$/), w = m ? (m[2] !== '' && Number.isFinite(+m[2]) ? +m[2] : m[2]) : k; return cells(a, e).reduce((n, v, i) => n + (binary(m?.[1] || '=', v, w) === true && typeof s[i] === 'number' ? s[i] : 0), 0); },
    ISNUMBER: is(v => typeof v === 'number'), ISTEXT: is(v => typeof v === 'string'), ISERROR: is(v => v instanceof Err), ISNA: is(v => v === NA), ISBLANK: is(v => v == null),
  }).map(([k, f]) => [k, safe(f)]));

  // A number the way its cell shows it.
  function show(n, f) {
    f = String(f || 'General'); const p = f.split(';'); if (p.length > 1) { if (n < 0) { f = p[1]; n = -n; } else f = n === 0 && p.length > 2 ? p[2] : p[0]; if (!f) return ''; }
    if (isDate(f)) { const d = dateOf(n), M = d.toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' }); if (f === 'mm-dd-yy' || f === 'm/d/yy') return dmy(d); return f.replace(/\[[^\]]*\]|\\/g, '').replace(/"([^"]*)"|d{1,4}|m{1,4}|y{2,4}/gi, (t, q) => { if (q != null) return q; const k = t.toLowerCase(), z = k.length; return k[0] === 'd' ? (z > 2 ? d.toLocaleString('en-GB', { weekday: z > 3 ? 'long' : 'short', timeZone: 'UTC' }) : String(d.getUTCDate()).padStart(z, '0')) : k[0] === 'm' ? (z > 3 ? M : z > 2 ? M.slice(0, 3) : String(d.getUTCMonth() + 1).padStart(z, '0')) : z > 2 ? d.getUTCFullYear() : String(d.getUTCFullYear()).slice(2); }); }
    if (/general|@/i.test(f)) return general(n); const m = f.replace(/"[^"]*"|\[[^\]]*\]|\\.|_.|\*./g, '').match(/[#0,]*[#0](?:\.([0#]+))?/); if (!m) return f.replace(/["\\]/g, '');
    const pct = f.includes('%'), dp = (m[1] || '').length, least = (m[1] || '').replace(/#/g, '').length, zeros = (m[0].split('.')[0].match(/0/g) || []).length, x = Math.abs(pct ? n * 100 : n);
    let s = m[0].includes(',') ? x.toLocaleString('en-IN', { minimumFractionDigits: least, maximumFractionDigits: dp }) : (+(x + 1e-9 * (x ? 1 : 0)).toFixed(dp)).toFixed(least > 0 || !dp ? dp : 0); if (!m[0].includes(',')) { const [a, b] = s.split('.'); s = a.padStart(zeros, '0') + (b ? '.' + b : ''); }
    const lead = (f.match(/^[^#0]*/) || [''])[0].replace(/\[[^\]]*\]|_.|\*./g, '').replace(/["\\]/g, ''); return (n < 0 && +s.replace(/,/g, '') ? '-' : '') + lead + s + (pct ? '%' : /\)/.test(f) ? ')' : '');
  }
  // of(wb): value(ws, r, c), text(ws, r, c) as shown in the cell, and clear() after a change.
  function of(wb) {
    let seen = new Map(); const made = new Map();
    const plain = v => v == null || v === '' ? null : v instanceof Date ? serial(v) : typeof v !== 'object' ? v : v.richText ? v.richText.map(t => t.text).join('') : v.error ? new Err(v.error) : v.text != null ? plain(v.text) : null;
    function at(ws, r, c) {
      const k = ws.id + ',' + r + ',' + c; if (seen.has(k)) return seen.get(k); const q = ws.findCell(r, c); if (!q || (q.isMerged && q.master !== q)) return null; seen.set(k, 0);
      let v; const f = q.formula; if (!f) v = plain(q.value);
      else { try { if (!made.has(f)) made.set(f, parse(f.replace(/^=/, ''))); const e = { ws, r, c, at }; v = one(made.get(f)(e), e) ?? 0; } catch { v = plain(q.result); if (v == null) v = NAME; } if (typeof v === 'number' && !Number.isFinite(v)) v = VALUE; }
      seen.set(k, v); return v;
    }
    const text = (ws, r, c) => { const v = at(ws, r, c); return v == null ? '' : v instanceof Err ? v.c : typeof v === 'number' ? show(v, ws.findCell(r, c).numFmt) : str(v); };
    return { value: at, text, clear: () => { seen = new Map(); } };
  }
  return { of, show, colNo, colName, Err, dmy };
})();
if (typeof module !== 'undefined') module.exports = Calc;

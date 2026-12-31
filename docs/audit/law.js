// Suggests the APCS Act section or Rule for a defect. law.json holds the text of the Act and Rules only (public law).
// The auditor reads the text and decides; nothing is added to a defect without a click.
const Law = (() => {
  const STOP = new Set('the of and to a an in is be or by for on as at that this which shall may any such from with it are not was were has have had been no under society societies committee registrar member members act rules'.split(' '));
  // Words auditors use, and the words the law uses for the same thing.
  const SAME = { books: 'accounts register', register: 'books', registers: 'books accounts', convened: 'meeting', conducted: 'meeting', invested: 'investment', distributed: 'disposal', profit: 'profits', loss: 'surcharge', misappropriation: 'surcharge misapplied', rectified: 'rectification defects', loan: 'loans borrowings', borrowed: 'borrowings', election: 'elections' };
  const stem = w => w.length > 4 ? w.replace(/(ings|ing|ed|es|s)$/, '') : w;
  const words = t => (String(t).toLowerCase().match(/[a-z]{3,}/g) || []).filter(w => !STOP.has(w));
  let seen = null, index = null;
  function build(R) {
    const df = {}, docs = R.map(r => {
      const head = new Set(words(r.h).map(stem)), tf = {};
      for (const w of words(r.h + ' ' + r.x).map(stem)) tf[w] = (tf[w] || 0) + 1;
      for (const w in tf) df[w] = (df[w] || 0) + 1;
      return { r, head, tf, len: Object.values(tf).reduce((s, n) => s + n, 0) };
    });
    seen = R; index = { df, docs, avg: docs.reduce((s, d) => s + d.len, 0) / docs.length };
  }
  function suggest(text, R, n = 3) {
    if (seen !== R) build(R);
    const q = new Set(words(text).flatMap(w => [w, ...words(SAME[w] || '')]).map(stem)), N = R.length;
    return index.docs.map(d => {
      let s = 0;
      for (const w of q) {
        const f = d.tf[w]; if (!f) continue;
        const idf = Math.log(1 + (N - index.df[w] + 0.5) / (index.df[w] + 0.5));
        s += idf * (f * 2.2 / (f + 1.2 * (0.25 + 0.75 * d.len / index.avg)) + (d.head.has(w) ? 2 : 0));
      }
      return [s, d.r];
    }).filter(x => x[0] > 4).sort((a, b) => b[0] - a[0]).slice(0, n).map(x => x[1]);
  }
  const cite = r => r.r ? `Rule ${r.n}, APCS Rules 1964` : `Section ${r.n}, APCS Act 1964`;
  const add = (text, r) => text.includes(cite(r)) ? text : `${text.trim()} [${cite(r)}]`.trim();
  // Sections and rules typed in a defect that are in neither the Act nor the Rules.
  function unknown(text, R) {
    return [...String(text).matchAll(/\b(section|sec\.?|rule)\s*(\d{1,3}(?!\d)(?:-?[A-Z]{1,2}\b)?)/gi)].filter(m => {
      const rule = /^r/i.test(m[1]) ? 1 : 0, n = m[2].replace('-', '').toUpperCase();
      const [, base, sub] = n.match(/^(\d+)([A-Z]*)$/);
      // An inserted section such as 55-A is printed inside the text of section 55.
      return !R.some(r => r.r === rule && (String(r.n).toUpperCase() === n || (sub && String(r.n) === base && new RegExp(`\\b${base}\\s*-?\\s*${sub}\\b`).test(r.x))));
    }).map(m => `${/^r/i.test(m[1]) ? 'Rule' : 'Section'} ${m[2]}`);
  }
  // Puts a "Find the section" button under each defect box. Choosing one types it in the box.
  let data = null;
  const load = () => data || (data = fetch('law.json?v=1').then(r => { if (!r.ok) throw Error(); return r.json(); }).catch(e => { data = null; throw e; }));
  function wire(root, selector) {
    root.querySelectorAll(selector).forEach(t => {
      const host = document.createElement('div'), b = document.createElement('button'), out = document.createElement('div');
      b.type = 'button'; b.textContent = 'Find the section'; host.append(b, out);
      (t.closest('label') || t).after(host);
      b.onclick = async () => {
        let R; out.textContent = 'Looking…';
        try { R = await load(); } catch { out.textContent = 'The Act and Rules did not load. Check the network and try again.'; return; }
        out.textContent = '';
        const say = s => { const p = document.createElement('p'); p.className = 'small mut'; p.textContent = s; out.append(p); };
        const wrong = unknown(t.value, R); if (wrong.length) say(`Not found in this copy of the Act or Rules: ${wrong.join(', ')}. Check the number.`);
        const found = suggest(t.value, R);
        say(found.length ? 'Suggestions only. Read the text before adding one.' : 'No matching section found. Write the defect in English with more detail.');
        for (const r of found) {
          const d = document.createElement('details'), s = document.createElement('summary'), x = document.createElement('p'), a = document.createElement('button');
          s.textContent = `${cite(r)}: ${r.h}`; x.textContent = r.x; x.className = 'small'; x.style.whiteSpace = 'pre-line';
          a.type = 'button'; a.textContent = 'Add to this defect';
          a.onclick = () => { t.value = add(t.value, r); t.dispatchEvent(new Event('change')); };
          d.append(s); if (r.am) { const w = document.createElement('p'); w.className = 'small'; w.textContent = 'An amendment Act mentions this section. Check the current wording.'; d.append(w); }
          d.append(x, a); out.append(d);
        }
      };
    });
  }
  return { suggest, cite, add, unknown, wire };
})();
if (typeof module !== 'undefined') module.exports = Law;

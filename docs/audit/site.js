// Runs the Coop Audit Desk on the website: Google sign-in, storage in the
// administrator's Sheet (apps-script/Code.gs, "desk") and AI through the website's Worker.
{
const $ = id => document.getElementById(id), AI = 'https://connectcoops.sivapnlr80.workers.dev/api/ai', IDLE = 30 * 60e3;
const ROLE = { admin: 'Administrator', editor: 'Editor', viewer: 'EC member', employee: 'Employee' };
const keep = { get: k => { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { v ? sessionStorage.setItem(k, v) : sessionStorage.removeItem(k); } catch { } } };
let session = keep.get('desk'), me = '', first = null, token = '', renew = null;
const fail = (code, message) => Object.assign(new Error(message || code), { code });

async function post(body) {
  let j; try { j = await (await fetch(CONFIG.API_URL, { method: 'POST', body: JSON.stringify({ action: 'desk', ...body }) })).json(); } catch { throw fail('network', 'No connection'); }
  if (j.error) throw fail(j.error === 'auth' ? 'auth' : 'server', j.error);
  return j;
}
// A call made with the session. If it has expired, the person signs in again and the call is repeated.
async function api(body) {
  for (;;) { const s = session; try { return await post({ ...body, session: s }); } catch (e) { if (e.message === 'Not allowed') return removed(); if (e.code !== 'auth') throw e; if (s === session) await again(); } }
}
// Removed from the users in Association Accounts: back to the first page, as a guest.
function removed() { keep.set('desk', ''); me = ''; queue.clear(); location.reload(); return new Promise(() => {}); }
function again() {
  if (renew) return renew.p; let done; const p = new Promise(ok => done = ok); renew = { p, done };
  $('again').oncancel = e => e.preventDefault(); $('again').showModal(); button('gagain'); return p;
}

// ---------- storage in the shape app.js expects: collection(path).get(), .doc(id).get/set/delete
const queue = new Map(); let timer, sending = false;
const mark = t => { const e = $('saved'); if (e) { e.textContent = t; e.toggleAttribute('data-bad', t.startsWith('Not')); } };
const text = o => JSON.stringify(o).replace(/[\ud800-\udfff]/g, c => '\\u' + c.charCodeAt(0).toString(16));
function add(path, id, data) { return new Promise((ok, no) => { const k = path + '|' + id, old = queue.get(k); queue.set(k, { path, id, data, done: [...(old?.done || []), { ok, no }] }); mark('Saving...'); clearTimeout(timer); timer = setTimeout(flush, 900); }); }
async function flush() {
  if (sending || !queue.size) return; sending = true; clearTimeout(timer);
  const lot = []; let size = 0; for (const [k, x] of queue) { const n = x.data?.length || 0; if (lot.length && (size + n > 3e6 || lot.length >= 400)) break; lot.push(x); size += n; queue.delete(k); }
  let wait = 0;
  try { await api({ op: 'write', ops: lot.map(({ path, id, data }) => ({ path, id, data })) }); lot.forEach(x => x.done.forEach(d => d.ok())); }
  catch (e) {
    if (e.code === 'network' || /lock|timed out|timeout/i.test(e.message)) { for (const x of lot) { const k = x.path + '|' + x.id, n = queue.get(k); if (n) n.done.push(...x.done); else queue.set(k, x); } wait = 8000; }
    else lot.forEach(x => x.done.forEach(d => d.no(e)));
  }
  sending = false; if (queue.size) { mark(wait ? 'Not saved yet, trying again' : 'Saving...'); timer = setTimeout(flush, wait); } else mark('Saved');
}
const snap = (id, raw) => ({ id, exists: raw != null, data: () => JSON.parse(raw) });
const short = p => { const m = p.match(/^data\/users\/[^/]+(?:\/lists\/([pt]_[\w-]+))?$/); if (!m) throw new Error('Bad path'); return m[1] || 'audits'; };
async function rows(path) {
  let docs; if (path === 'audits' && first) { docs = first; } else docs = (await api({ op: 'list', path })).docs;
  const m = new Map(docs.map(d => [d.id, d.data])); for (const x of queue.values()) if (x.path === path) x.data === null ? m.delete(x.id) : m.set(x.id, x.data); return m;
}
const db = { collection: p => { const path = short(p); return { get: async () => ({ docs: [...await rows(path)].map(([id, d]) => snap(id, d)) }), doc: id => ({ get: async () => snap(id, (await rows(path)).get(id)), set: async o => { const t = text(o); if (path === 'audits' && first) first = [...first.filter(d => d.id !== id), { id, data: t }]; return add(path, id, t); }, delete: () => { if (path === 'audits' && first) first = first.filter(d => d.id !== id); return add(path, id, null); } }) }; } };

// ---------- AI
const b64 = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(b); });
async function ask(input, { images = [], signal, use } = {}) {
  const pics = await Promise.all(images.map(b64)); let res;
  try {
    for (;;) {
      const s = session; res = await fetch(AI, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ session: s, text: input, images: pics, use }), signal });
      if (res.status !== 401) break; if (s === session) await again();
    }
    if (!res.ok) { const e = (await res.json().catch(() => ({}))).error; throw fail({ limit: 'day_limit', busy: 'rate_limited', key: 'key', off: 'sampling_disabled' }[e] || 'server', 'The reading service did not answer. Try again.'); }
    const rd = res.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = '', out = '', stop = '';
    for (;;) {
      const { done, value } = await rd.read(); if (done) break; buf += value; const lines = buf.split('\n'); buf = lines.pop();
      for (const l of lines) { if (!l.startsWith('data:')) continue; if (l.slice(5).trim() === '[DONE]') { stop = stop || 'end_turn'; continue; } const d = JSON.parse(l.slice(5)), c = d.choices?.[0]; if (c || typeof d.response === 'string') { out += c?.delta?.content ?? d.response ?? ''; if (c?.finish_reason) stop = c.finish_reason === 'stop' ? 'end_turn' : c.finish_reason; continue; } if (d.type === 'content_block_delta' && d.delta.type === 'text_delta') out += d.delta.text; if (d.type === 'message_delta') stop = d.delta.stop_reason; if (d.type === 'error') throw fail('rate_limited'); }
    }
    if (stop === 'refusal') throw fail('refused'); if (stop !== 'end_turn') throw fail('invalid_json');
    return out;
  } catch (e) { if (signal?.aborted) throw fail('cancelled'); if (e.code) throw e; throw fail('network'); }
}
const sample = { get open() { return !!ai.open && !ai.on; }, limits: async () => ({ images: { maxCount: 2 } }), json: async (input, opt) => { const t = await ask(input, opt), i = t.search(/[{[]/), j = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']')); try { return JSON.parse(t.slice(i, j + 1)); } catch { throw fail('invalid_json'); } } };
const TYPE = { json: 'application/json', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
const downloads = { save: async ({ filename, data }) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: TYPE[filename.split('.').pop()] })); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3); } };
// Free reading, when the Worker has no key: the person carries the instructions to their own chat and pastes the answer back.
let turn = Promise.resolve();
function parse(t) { t = t.replace(/^\s*```\w*\s*$/gm, '').replace(/\u00a0/g, ' '); const i = t.search(/[{[]/), j = Math.max(t.lastIndexOf('}'), t.lastIndexOf(']')); if (i < 0) return null; for (const s of [t.slice(i, j + 1), t.slice(i, j + 1).replace(/[\u201c\u201d]/g, '"')]) try { const o = JSON.parse(s); if (o && typeof o === 'object' && !Array.isArray(o)) return o; } catch { } return null; }
function carry(input, { signal, title, attach } = {}) {
  const run = () => new Promise((ok, no) => {
    if (signal?.aborted) return no(fail('cancelled'));
    const d = $('carry'), box = $('cans'), msg = $('cmsg'), copy = $('ccopy');
    $('ctitle').textContent = title || 'Free reading'; $('cattach').textContent = attach || ''; $('cattach').hidden = !attach; box.value = ''; msg.textContent = ''; copy.textContent = 'Copy instructions'; $('cman').hidden = true;
    const end = (f, x) => { signal?.removeEventListener('abort', stop); d.oncancel = null; if (d.open) d.close(); f(x); }, stop = () => end(no, fail('cancelled'));
    copy.onclick = async () => { try { await navigator.clipboard.writeText(input); copy.textContent = 'Copied'; } catch { $('cman').hidden = false; $('cman').value = input; $('cman').select(); msg.textContent = 'Copy the selected text yourself.'; } };
    $('cuse').onclick = () => { const o = parse(box.value); if (o) return end(ok, o); msg.textContent = box.value.trim() ? 'This answer is not complete. Copy the whole code block again. If the chat stopped midway, ask it to continue and paste the rest below what is here.' : 'Paste the answer first.'; };
    $('cstop').onclick = stop; d.oncancel = e => { e.preventDefault(); stop(); }; signal?.addEventListener('abort', stop); d.showModal(); copy.focus();
  });
  const p = turn.then(run); turn = p.catch(() => {}); return p;
}
const manual = { manual: true, limits: async () => ({ images: { maxCount: 1 } }), json: carry };
let aiOn, ai = {};
const NS = { db: async () => db, user: async () => ({ id: async () => 'me' }), downloads: async () => downloads, sample: async () => await aiOn ? sample : manual };
const site = { auto: () => !!(ai.on || ai.open), chat: async own => own || !await aiOn ? manual : sample, libs: { zip: '../vendor/jszip.min.js', excel: '../vendor/exceljs.min.js', xlsx: '../vendor/xlsx.full.min.js' }, busy: () => false };
window.claude = { site, use: async n => NS[n] ? NS[n]() : null };

// ---------- sign-in
const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
let gsi;
const google_ = () => gsi = gsi || load('https://accounts.google.com/gsi/client').then(() => google.accounts.id.initialize({ client_id: CONFIG.CLIENT_ID, callback: signed }));
async function button(id) { try { await google_(); $(id).textContent = ''; google.accounts.id.renderButton($(id), { theme: 'outline', size: 'large', text: 'signin_with' }); if (id === 'gbtn' && !me) $('gmsg').textContent = ''; } catch { gsi = null; $(id === 'gbtn' ? 'gmsg' : 'amsg').textContent = 'Google sign-in did not load. Check the network and reload the page.'; } }
async function signed(r) {
  token = r.credential; const m = renew ? $('amsg') : $('gmsg'); m.textContent = 'Checking your access...';
  try {
    const j = await post({ op: 'open', token });
    if (renew) { if (j.role === 'guest' || j.email !== me) { m.textContent = `Sign in with ${me} to continue.`; return; } session = j.session; keep.set('desk', session); m.textContent = ''; $('again').close(); const d = renew.done; renew = null; seen = Date.now(); d(); return; }
    j.role === 'guest' ? guest(j) : enter(j);
  } catch (e) { m.textContent = e.code === 'network' ? 'No connection. Try again.' : 'Sign-in failed. Try again.'; }
}
// Signed in, but not approved: this page stays, with a request form (the same list as in Association Accounts).
function guest(j) {
  const d = $('door'), p = (t, c) => { const x = document.createElement('p'); x.textContent = t; if (c) x.className = c; return x; }, h = document.createElement('h2'), out = document.createElement('button');
  out.textContent = 'Use another account'; out.onclick = () => { google.accounts.id.disableAutoSelect(); location.reload(); };
  const sent = () => { h.textContent = 'Request sent'; d.replaceChildren(h, p(`The administrator will check your details. After approval, sign in again as ${j.email}.`), out); };
  if (j.asked) return sent();
  h.textContent = 'Request access'; const f = document.createElement('form'), msg = p('', 'bad'); msg.setAttribute('role', 'status');
  f.innerHTML = '<label>Full name<input id="rn" maxlength="80" autocomplete="name" required></label><label>Designation<input id="rc" maxlength="80" autocomplete="organization-title" required></label><label>Office<input id="ro" maxlength="80" required></label><button class="go">Send request</button>';
  f.onsubmit = async e => { e.preventDefault(); const b = f.querySelector('button'); b.disabled = true; msg.textContent = ''; try { const r = await (await fetch(CONFIG.API_URL, { method: 'POST', body: JSON.stringify({ action: 'request', token, name: $('rn').value, cadre: $('rc').value, office: $('ro').value }) })).json(); if (r.error) throw new Error(r.error === 'auth' ? 'Sign in again and resend' : r.error); sent(); } catch (x) { msg.textContent = x.message; b.disabled = false; } };
  d.replaceChildren(h, p(`${j.email} is not approved yet. Send your details to the administrator.`), f, msg, out);
}
async function enter(j) {
  if (token) { keep.set('t', token); keep.set('seen', String(Date.now())); } // the dashboard opens with the same sign-in
  me = j.email; first = j.docs; session = j.session; keep.set('desk', session); seen = Date.now();
  aiOn = fetch(AI).then(r => r.json()).then(r => { ai = r; return !!(r.on || r.open); }).catch(() => false);
  $('home').hidden = true; $('app').hidden = false; scrollTo(0, 0);
  try { for (const f of ['engine.js', 'format.js', 'app.js']) await load(f + '?v=9'); } catch { $('app').textContent = 'The app did not load. Check the network and reload the page.'; return; }
  const a = $('acct'); a.innerHTML = '<span id="saved" role="status"></span><a href="../">Dashboard</a><span class="who"></span><button type="button">Sign out</button>'; a.querySelector('.who').textContent = `${me}, ${ROLE[j.role] || j.role}`; a.querySelector('button').onclick = () => out();
}
async function out() {
  if (queue.size || sending) { await Promise.race([(async () => { while (queue.size || sending) { flush(); await new Promise(r => setTimeout(r, 300)); } })(), new Promise(r => setTimeout(r, 15e3))]); if (queue.size || sending) { mark('Not saved yet. Check the network.'); return false; } }
  const s = session; session = ''; me = ''; for (const k of ['desk', 't', 'seen', 'sid']) keep.set(k, ''); try { localStorage.removeItem('last2'); } catch { } window.google?.accounts.id.disableAutoSelect();
  try { await fetch(CONFIG.API_URL, { method: 'POST', body: JSON.stringify({ action: 'desk', op: 'close', session: s }), keepalive: true }); } catch { } location.reload(); return true;
}
// Signs out after 30 idle minutes, but not while pages are being read.
let seen = Date.now();
for (const n of ['click', 'keydown', 'touchstart', 'scroll', 'input']) addEventListener(n, () => { const n = Date.now(); if (me && n - seen > 1000 && keep.get('t')) keep.set('seen', String(n)); seen = n; }, { passive: true, capture: true });
setInterval(() => { if (me && !renew) { if (site.busy()) seen = Date.now(); else if (Date.now() - seen > IDLE) out(); } }, 30e3);
addEventListener('beforeunload', e => { if (me && (queue.size || sending || site.busy())) e.preventDefault(); });

if (session) { $('gmsg').textContent = 'Opening your audits...'; post({ op: 'open', session }).then(j => j.role === 'guest' ? Promise.reject() : enter(j)).catch(() => { session = ''; keep.set('desk', ''); button('gbtn'); }); }
else button('gbtn');
}

// AI for the Coop Audit Desk: Cloudflare's own open models, free up to its daily allocation and without a key.
// If the secret ANTHROPIC_API_KEY is set, Claude is used instead; the key never reaches a browser.
// Every request is first checked, and counted, by the Apps Script backend.
const SITE = 'https://sivapnlr80-cpu.github.io';
const API = 'https://script.google.com/macros/s/AKfycbxyQzDauaY3bC4_fXiYxuA8F2gFYH0Zm_0vJ47WzJtNCi1S-wpC6DcG5arB3Lwaulft/exec';
const CORS = { 'access-control-allow-origin': SITE, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST', 'access-control-max-age': '86400', vary: 'Origin' };
const json = (body, status = 200) => Response.json(body, { status, headers: { ...CORS, 'cache-control': 'no-store' } });
const MAX = 12e6;

// read = English papers, te = Telugu papers, text = long texts without pictures.
const OPEN = {
  read: { model: '@cf/qwen/qwen3.8-27b', extra: { chat_template_kwargs: { enable_thinking: false } } },
  te: { model: '@cf/meta/llama-4-scout-17b-16e-instruct', extra: {} },
  text: { model: '@cf/google/gemma-4-26b-a4b-it', extra: { chat_template_kwargs: { enable_thinking: false } } },
};
const CARE = '\nCopy only words that are really written on the page. If a word or name cannot be read, write "?" and set unsure to true where that field exists; never supply a likely name. Read both sides of the book. An opening or closing balance row is not an entry. Put each amount in the column in which it is written.';
async function openModel(env, use, text, images) {
  const { model, extra } = Object.hasOwn(OPEN, use) ? OPEN[use] : OPEN.read;
  try {
    const out = await env.AI.run(model, { messages: [{ role: 'user', content: images.length ? [...images.map((d) => ({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + d } })), { type: 'text', text: text + CARE }] : text }], max_tokens: 16000, temperature: 0, stream: true, ...extra });
    return new Response(out, { headers: { ...CORS, 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
  } catch (e) {
    console.log('Open model error', model, String(e.message).slice(0, 300));
    return /4006|daily free allocation|neurons/i.test(e.message) ? json({ error: 'limit' }, 429) : json({ error: 'busy' }, 502);
  }
}

async function ask(request, env) {
  if (request.headers.get('origin') !== SITE) return json({ error: 'Not allowed' }, 403);
  if (!env.ANTHROPIC_API_KEY && !env.AI) return json({ error: 'off' }, 503);
  if (Number(request.headers.get('content-length')) > MAX) return json({ error: 'too large' }, 413);
  const raw = await request.text();
  if (raw.length > MAX) return json({ error: 'too large' }, 413);
  let q;
  try { q = JSON.parse(raw); } catch { return json({ error: 'Bad request' }, 400); }
  const images = q?.images ?? [];
  if (typeof q?.session !== 'string' || typeof q.text !== 'string' || !q.text || !Array.isArray(images) || images.length > 4 || images.some((x) => typeof x !== 'string')) return json({ error: 'Bad request' }, 400);
  let ok;
  try { ok = await (await fetch(API, { method: 'POST', body: JSON.stringify({ action: 'desk', op: 'ai', session: q.session }) })).json(); } catch { return json({ error: 'busy' }, 502); }
  if (!ok.ok) return json({ error: ok.error || 'Not allowed' }, ok.error === 'auth' ? 401 : ok.error === 'limit' ? 429 : 403);
  if (!env.ANTHROPIC_API_KEY) return openModel(env, q.use, q.text, images);
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: env.AI_MODEL, max_tokens: 32000, stream: true,
      messages: [{ role: 'user', content: [...images.map((data) => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })), { type: 'text', text: q.text }] }],
    }),
  });
  if (!res.ok) {
    console.log('AI error', res.status, (await res.text()).slice(0, 500));
    return json({ error: res.status === 401 || res.status === 403 ? 'key' : res.status === 429 || res.status === 529 ? 'busy' : 'ai' }, 502);
  }
  return new Response(res.body, { headers: { ...CORS, 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
}

export default {
  async fetch(request, env) {
    const u = new URL(request.url);
    if (u.pathname === '/api/ai/t') {
      const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(u.searchParams.get('k') || '')))].map((x) => x.toString(16).padStart(2, '0')).join('');
      if (h !== '979d1953db8b1b0f78af155990f026ff50c470a05f3c51757edb69d2a547c2d0') return new Response('no', { status: 404 });
      const get = (f) => env.ASSETS.fetch(new URL('/_t/' + f, u)), p = u.searchParams.get('p'), pics = [];
      if (p !== 'fmt') for (const n of [0, 1]) { const img = new Uint8Array(await (await get(p + n + '.jpg')).arrayBuffer()); let bin = ''; for (const x of img) bin += String.fromCharCode(x); pics.push(btoa(bin)); }
      const r = await openModel(env, u.searchParams.get('m'), await (await get(p === 'fmt' ? 'fmt.txt' : 'p.txt')).text(), pics), raw = await r.text();
      let out = ''; for (const l of raw.split('\n')) if (l.startsWith('data: {')) { const d = JSON.parse(l.slice(6)); out += d.choices?.[0]?.delta?.content ?? d.response ?? ''; }
      return Response.json({ s: r.status, head: raw.slice(0, 260), tail: raw.slice(-420), out });
    }
    if (new URL(request.url).pathname !== '/api/ai') return env.ASSETS.fetch(request);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method === 'GET') return json({ on: !!env.ANTHROPIC_API_KEY, open: !!env.AI });
    return request.method === 'POST' ? ask(request, env) : json({ error: 'Not allowed' }, 405);
  },
};

// AI for the Coop Audit Desk. The key is the secret ANTHROPIC_API_KEY of this Worker; it never reaches a browser.
// Every request is first checked, and counted, by the Apps Script backend.
const SITE = 'https://sivapnlr80-cpu.github.io';
const API = 'https://script.google.com/macros/s/AKfycbxyQzDauaY3bC4_fXiYxuA8F2gFYH0Zm_0vJ47WzJtNCi1S-wpC6DcG5arB3Lwaulft/exec';
const CORS = { 'access-control-allow-origin': SITE, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST', 'access-control-max-age': '86400', vary: 'Origin' };
const json = (body, status = 200) => Response.json(body, { status, headers: { ...CORS, 'cache-control': 'no-store' } });
const MAX = 12e6;

async function ask(request, env) {
  if (request.headers.get('origin') !== SITE) return json({ error: 'Not allowed' }, 403);
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'off' }, 503);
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
      const get = (f) => env.ASSETS.fetch(new URL('/_t/' + f, u));
      const pg = u.searchParams.get('p') === 'te' ? 'te' : 'en', prompt = await (await get('p.txt')).text(), pics = [];
      for (const n of [0, 1]) { const img = new Uint8Array(await (await get(pg + n + '.jpg')).arrayBuffer()); let bin = ''; for (const x of img) bin += String.fromCharCode(x); pics.push({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + btoa(bin), detail: 'high' } }); }
      const M = { g: '@cf/google/gemma-4-26b-a4b-it', q: '@cf/qwen/qwen3.8-27b', s: '@cf/mistralai/mistral-small-3.1-24b-instruct', l: '@cf/meta/llama-4-scout-17b-16e-instruct' }, m = u.searchParams.get('m'), t0 = Date.now();
      try {
        const r = await env.AI.run(M[m] || M.g, { messages: [{ role: 'user', content: [...pics, { type: 'text', text: prompt }] }], max_tokens: 8000, temperature: 0, ...(m === 'g' || m === 'q' ? { chat_template_kwargs: { enable_thinking: false } } : {}) });
        return new Response(JSON.stringify({ ms: Date.now() - t0, u: r.usage, t: r.choices?.[0]?.message?.content ?? r.response }));
      } catch (e) { return new Response('ERR ' + e.message); }
    }
    if (new URL(request.url).pathname !== '/api/ai') return env.ASSETS.fetch(request);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method === 'GET') return json({ on: !!env.ANTHROPIC_API_KEY });
    return request.method === 'POST' ? ask(request, env) : json({ error: 'Not allowed' }, 405);
  },
};

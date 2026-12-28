// AI for the Coop Audit Desk: Cloudflare's own open models, free up to its daily allocation and without a key.
// When that allocation is finished and the secret GEMINI_API_KEY is set, Google's free Gemini tier reads instead.
// If the secret ANTHROPIC_API_KEY is set, Claude is used instead; the key never reaches a browser.
// Every request is first checked, and counted, by the Apps Script backend.
const SITE = 'https://sivapnlr80-cpu.github.io';
const API = 'https://script.google.com/macros/s/AKfycbxyQzDauaY3bC4_fXiYxuA8F2gFYH0Zm_0vJ47WzJtNCi1S-wpC6DcG5arB3Lwaulft/exec';
const CORS = { 'access-control-allow-origin': SITE, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST', 'access-control-max-age': '86400', 'access-control-expose-headers': 'x-reader', vary: 'Origin' };
const json = (body, status = 200) => Response.json(body, { status, headers: { ...CORS, 'cache-control': 'no-store' } });
const MAX = 12e6;

// rate = credits (neurons) for a million input and output tokens, from Cloudflare's price list.
// read = English papers and all texts, te = Telugu papers.
const OPEN = {
  read: { model: '@cf/qwen/qwen3.8-27b', rate: [40909, 290909], extra: { chat_template_kwargs: { enable_thinking: false } } },
  te: { model: '@cf/meta/llama-4-scout-17b-16e-instruct', rate: [24545, 77273], extra: {} },
};
const CARE = '\nCopy only words that are really written on the page. If a word or name cannot be read, write "?" and set unsure to true where that field exists; never supply a likely name. Read both sides of the book. An opening or closing balance row is not an entry. Put each amount in the column in which it is written.';
const tell = (session, body) => fetch(API, { method: 'POST', body: JSON.stringify({ action: 'desk', op: 'used', session, ...body }) }).then((r) => r.text()).catch(() => {});
// Passes the answer on unchanged and, at its end, tells the backend how many credits it used.
function metered(src, ctx, session, count) {
  const rd = src.getReader(), td = new TextDecoder();
  let buf = '', out = 0, usage = null, over;
  ctx.waitUntil(new Promise((ok) => { over = ok; }).then(() => {
    return tell(session, count(usage, out));
  }));
  const look = (l) => {
    if (!l.startsWith('data:')) return;
    try {
      const d = JSON.parse(l.slice(5));
      out += (d.choices?.[0]?.delta?.content ?? d.response ?? '').length;
      if (d.usage?.prompt_tokens > 0 && d.usage.completion_tokens >= 0) usage = d.usage;
    } catch { }
  };
  return new ReadableStream({
    async pull(c) {
      try {
        const { done, value } = await rd.read();
        if (done) { look(buf); over(); return c.close(); }
        c.enqueue(value);
        buf += td.decode(value, { stream: true });
        const lines = buf.split('\n'); buf = lines.pop(); lines.forEach(look);
      } catch (e) { over(); c.error(e); }
    },
    cancel(why) { over(); return rd.cancel(why); },
  });
}
// Free models of GEMINI_MODEL in turn: each has its own daily limit. Null when none of them answers.
async function gemini(env, ctx, session, messages, retry) {
  let busy = false;
  for (const model of String(env.GEMINI_MODEL || '').split(',').map((m) => m.trim()).filter(Boolean)) {
    try {
      const res = await fetch('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.GEMINI_API_KEY },
        body: JSON.stringify({ model, messages, stream: true, stream_options: { include_usage: true }, max_tokens: 32000, reasoning_effort: 'low', temperature: retry ? 0.4 : 0 }),
      });
      if (res.ok) return new Response(metered(res.body, ctx, session, (u) => ({ gem: model, tok: u?.total_tokens || 0 })), { headers: { ...CORS, 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-reader': 'Gemini' } });
      const why = (await res.text()).slice(0, 4000);
      console.log('Gemini error', model, res.status, why.slice(0, 300));
      if (res.status === 401 || res.status === 403 || /api key/i.test(why)) return json({ error: 'key' }, 502);
      // Google names the limit that was hit: the day's, or only the minute's.
      if (res.status === 429 && /PerDay/i.test(why)) ctx.waitUntil(tell(session, { gem: model, full: true, limit: Number(/PerDay[\s\S]*?"quotaValue":\s*"?(\d+)/.exec(why)?.[1]) || 0 }));
      else if (res.status === 429 || res.status >= 500) busy = true;
    } catch (e) { console.log('Gemini error', model, String(e.message).slice(0, 200)); busy = true; }
  }
  return busy ? json({ error: 'busy' }, 502) : null;
}
const AGAIN = '\nAn earlier answer to this request was not valid JSON or never ended. Give one short, complete, valid JSON object and stop. At most 3 issues.';
async function openModel(env, ctx, session, { use, text, max, retry }, images) {
  if (retry === true) text += AGAIN;
  const { model, rate, extra } = Object.hasOwn(OPEN, use) ? OPEN[use] : OPEN.read;
  const messages = [{ role: 'user', content: images.length ? [...images.map((d) => ({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + d } })), { type: 'text', text: text + CARE }] : text }];
  try {
    const out = await env.AI.run(model, { messages, max_tokens: Math.min(16000, Math.max(1000, Number(max) || 16000)), temperature: retry === true ? 0.4 : 0, stream: true, ...extra });
    return new Response(metered(out, ctx, session, (u, chars) => { const i = u ? u.prompt_tokens : (text.length + CARE.length) / 4 + images.length * 2000, o = u ? u.completion_tokens : chars / 3; return { n: Math.max(1, Math.round((i * rate[0] + o * rate[1]) / 1e6)), est: !u }; }), { headers: { ...CORS, 'content-type': 'text/event-stream', 'cache-control': 'no-store' } });
  } catch (e) {
    console.log('Open model error', model, String(e.message).slice(0, 300));
    if (!/4006|daily free allocation|neurons/i.test(e.message)) return json({ error: 'busy' }, 502);
    ctx.waitUntil(tell(session, { full: true }));
    return (env.GEMINI_API_KEY && await gemini(env, ctx, session, messages, retry === true)) || json({ error: 'limit' }, 429);
  }
}

async function ask(request, env, ctx) {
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
  if (!env.ANTHROPIC_API_KEY) return openModel(env, ctx, q.session, q, images);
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
  async fetch(request, env, ctx) {
    if (new URL(request.url).pathname !== '/api/ai') return env.ASSETS.fetch(request);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (request.method === 'GET') return json({ on: !!env.ANTHROPIC_API_KEY, open: !!env.AI, backup: !!env.GEMINI_API_KEY });
    return request.method === 'POST' ? ask(request, env, ctx) : json({ error: 'Not allowed' }, 405);
  },
};

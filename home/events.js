// Events under the flag: entered in the accounts app (Settings → Events), scrolled bottom to top.
(() => {
  // Same web app as docs/config.js.
  const API = 'https://script.google.com/macros/s/AKfycbxyQzDauaY3bC4_fXiYxuA8F2gFYH0Zm_0vJ47WzJtNCi1S-wpC6DcG5arB3Lwaulft/exec';
  const box = document.querySelector('.events'), view = box.querySelector('.ticker'), track = view.firstElementChild;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = '';
  const el = (tag, text, cls) => {
    const e = document.createElement(tag);
    e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const item = (x) => {
    const li = document.createElement('li'), body = document.createElement('div');
    if (x.d) {
      const d = new Date(x.d + 'T00:00'), date = el('time', '', 'date');
      date.dateTime = x.d;
      date.append(el('b', String(d.getDate())), el('span', d.toLocaleString('en-IN', { month: 'short' }) + ' ' + d.getFullYear()));
      li.append(date);
    } else li.append(el('span', '📌', 'date'));
    body.append(el('h4', x.t));
    if (x.n) body.append(el('p', x.n));
    li.append(body);
    return li;
  };
  function show(events) {
    const key = JSON.stringify(events);
    if (key === shown) return;
    shown = key;
    box.hidden = !events.length;
    track.classList.remove('run');
    track.replaceChildren();
    if (!events.length) return;
    const list = document.createElement('ul');
    list.append(...events.map(item));
    track.append(list);
    // A second copy makes the loop seamless; a short list is padded to the window's height.
    if (still) return;
    list.style.minHeight = view.clientHeight + 'px';
    const copy = list.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    track.append(copy);
    track.style.animationDuration = Math.max(10, list.offsetHeight / 28) + 's';
    track.classList.add('run');
  }
  view.addEventListener('click', () => view.classList.toggle('paused'));
  try { show(JSON.parse(localStorage.getItem('events') || '[]')); } catch (e) { /* no saved copy */ }
  fetch(API, { method: 'POST', body: JSON.stringify({ action: 'events' }) })
    .then((r) => r.json())
    .then((j) => {
      if (!Array.isArray(j.events)) return;
      const events = j.events.slice().sort((a, b) => String(a.d).localeCompare(b.d));
      try { localStorage.setItem('events', JSON.stringify(events)); } catch (e) { /* storage off */ }
      show(events);
    })
    .catch(() => {});
})();

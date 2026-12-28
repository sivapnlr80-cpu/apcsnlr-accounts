// News and events: entered in the accounts app (Settings → News / Events). The latest five show first.
(() => {
  // Same web app as docs/config.js.
  const API = 'https://script.google.com/macros/s/AKfycbxyQzDauaY3bC4_fXiYxuA8F2gFYH0Zm_0vJ47WzJtNCi1S-wpC6DcG5arB3Lwaulft/exec';
  const FIRST = 5;
  const feed = document.querySelector('.feed'), list = feed.querySelector('.notices'), copy = feed.querySelector('.copy'), empty = document.querySelector('.empty'), more = document.getElementById('more'), latest = document.querySelector('.latest');
  const pictures = {};
  let items = [], all = false;
  const post = (body) => fetch(API, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.json());
  const today = () => new Date().toLocaleDateString('en-CA');
  // Coming events, nearest first; then news, newest first. A past event is not shown.
  const order = (a) => [
    ...a.filter((x) => x.k !== 'news' && (!x.d || x.d >= today())).sort((x, y) => String(x.d).localeCompare(y.d)),
    ...a.filter((x) => x.k === 'news').sort((x, y) => String(y.d).localeCompare(x.d)),
  ];
  const el = (tag, text = '', cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
  const kind = (x) => (x.k === 'news' ? 'News' : 'Event');
  const item = (x) => {
    const li = el('li'), body = el('div'), date = el(x.d ? 'time' : 'span', '', 'date');
    if (x.d) {
      const d = new Date(x.d + 'T00:00');
      date.dateTime = x.d;
      date.append(el('b', String(d.getDate())), el('span', d.toLocaleString('en-IN', { month: 'short' })), el('span', String(d.getFullYear())));
    }
    body.append(el('small', kind(x)), el('h4', x.t));
    if (x.n) body.append(el('p', x.n));
    if (x.img) {
      const button = el('button', '', 'pic'), img = el('img');
      button.type = 'button';
      img.alt = x.t;
      img.dataset.id = x.img;
      // The known size holds the place, so the page does not jump when the picture arrives.
      if (x.w && x.h) Object.assign(img, { width: x.w, height: x.h });
      button.append(img);
      body.append(button);
    }
    li.append(date, body);
    return li;
  };
  const paint = (id) => feed.querySelectorAll('img[data-id]').forEach((img) => {
    if (img.dataset.id === id && pictures[id]) img.src = pictures[id];
  });
  function loadPictures(shown) {
    shown.filter((x) => x.img).forEach((x) => {
      if (x.img in pictures) return paint(x.img);
      pictures[x.img] = '';
      post({ action: 'image', id: x.img })
        .then((j) => { if (j.data) { pictures[x.img] = j.data; paint(x.img); } else delete pictures[x.img]; })
        .catch(() => { delete pictures[x.img]; });
    });
  }
  function draw() {
    const shown = all ? items : items.slice(0, FIRST);
    list.replaceChildren(...shown.map(item));
    // A second copy follows the first, so the scrolling has no end.
    copy.replaceChildren(...shown.map(item));
    copy.querySelectorAll('button').forEach((b) => { b.tabIndex = -1; });
    empty.hidden = items.length > 0;
    more.hidden = all || items.length <= FIRST;
    latest.hidden = !items.length;
    if (items.length) {
      const { d, t } = items[0];
      latest.lastElementChild.textContent = d ? `${new Date(d + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · ${t}` : t;
    }
    loadPictures(shown);
  }
  more.addEventListener('click', () => { all = true; draw(); });
  // Tapping a picture opens it large.
  const zoom = el('dialog', '', 'zoom');
  zoom.addEventListener('click', () => zoom.close());
  document.body.append(zoom);
  feed.addEventListener('click', (e) => {
    const img = e.target.closest('.pic')?.firstElementChild;
    if (!img?.src) return;
    zoom.replaceChildren(Object.assign(el('img'), { src: img.src, alt: img.alt }));
    zoom.showModal();
  });
  const show = (a) => { items = order(a); draw(); };
  let saved = null;
  try { saved = localStorage.getItem('events'); show(JSON.parse(saved || '[]')); } catch (e) { draw(); }
  post({ action: 'events' })
    .then((j) => {
      if (!Array.isArray(j.events)) return;
      const next = JSON.stringify(j.events);
      if (next === saved) return;
      try { localStorage.setItem('events', next); } catch (e) { /* storage off */ }
      show(j.events);
    })
    .catch(() => {});
  // Wide screens: the list moves up by itself and stops under the mouse or keyboard focus.
  const wide = matchMedia('(min-width:861px)'), still = matchMedia('(prefers-reduced-motion:reduce)');
  const SPEED = 30; // pixels a second
  let pos = 0, last = 0, hover = false;
  feed.addEventListener('mouseenter', () => { hover = true; });
  feed.addEventListener('mouseleave', () => { hover = false; });
  function move(now) {
    const gap = Math.min(now - last, 100);
    last = now;
    const loop = wide.matches && !still.matches && list.offsetHeight > feed.clientHeight;
    copy.hidden = !loop;
    if (!loop || hover || zoom.open || feed.matches(':focus-within')) pos = feed.scrollTop;
    else {
      const end = copy.offsetTop - list.offsetTop;
      pos = (pos + (SPEED * gap) / 1000) % end;
      feed.scrollTop = pos;
    }
    requestAnimationFrame(move);
  }
  requestAnimationFrame(move);
})();

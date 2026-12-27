// News & Events under the flag: entered in the accounts app (Settings → News / Events), scrolled bottom to top.
(() => {
  // Same web app as docs/config.js.
  const API = 'https://script.google.com/macros/s/AKfycbxyQzDauaY3bC4_fXiYxuA8F2gFYH0Zm_0vJ47WzJtNCi1S-wpC6DcG5arB3Lwaulft/exec';
  const box = document.querySelector('.events'), view = box.querySelector('.ticker'), track = view.firstElementChild;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = '';
  const pictures = {};
  const post = (body) => fetch(API, { method: 'POST', body: JSON.stringify(body) }).then((r) => r.json());
  const today = () => new Date().toLocaleDateString('en-CA');
  // News first, newest on top; then events, nearest first. A past event is not shown.
  const order = (list) => [
    ...list.filter((x) => x.k === 'news').sort((a, b) => String(b.d).localeCompare(a.d)),
    ...list.filter((x) => x.k !== 'news' && (!x.d || x.d >= today())).sort((a, b) => String(a.d).localeCompare(b.d)),
  ];
  const el = (tag, text, cls) => {
    const e = document.createElement(tag);
    e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const item = (x) => {
    const li = document.createElement('li'), head = document.createElement('div'), body = document.createElement('div');
    head.className = 'line';
    if (x.d) {
      const d = new Date(x.d + 'T00:00'), date = el('time', '', 'date');
      date.dateTime = x.d;
      date.append(el('b', String(d.getDate())), el('span', d.toLocaleString('en-IN', { month: 'short' }) + ' ' + d.getFullYear()));
      head.append(date);
    } else head.append(el('span', x.k === 'news' ? '📰' : '📌', 'date'));
    body.append(el('em', x.k === 'news' ? 'News' : 'Event', x.k === 'news' ? 'tag news' : 'tag'), el('h4', x.t));
    if (x.n) body.append(el('p', x.n));
    head.append(body);
    li.append(head);
    if (x.img) {
      const img = document.createElement('img');
      img.alt = x.t;
      img.dataset.id = x.img;
      // The known size holds the place, so the scroll does not jump when the picture arrives.
      if (x.w && x.h) Object.assign(img, { width: x.w, height: x.h });
      li.append(img);
    }
    return li;
  };
  const paint = (id) => track.querySelectorAll('img[data-id]').forEach((img) => {
    if (img.dataset.id === id && pictures[id]) img.src = pictures[id];
  });
  function loadPictures(events) {
    events.filter((x) => x.img).forEach((x) => {
      if (x.img in pictures) return paint(x.img);
      pictures[x.img] = '';
      post({ action: 'image', id: x.img })
        .then((j) => { if (j.data) { pictures[x.img] = j.data; paint(x.img); } else delete pictures[x.img]; })
        .catch(() => { delete pictures[x.img]; });
    });
  }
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
    setTimeout(() => loadPictures(events), 0);
    // A second copy makes the loop seamless; a short list is padded to the window's height.
    if (still) return;
    list.style.minHeight = view.clientHeight + 'px';
    const copy = list.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    track.append(copy);
    track.style.animationDuration = Math.max(10, list.offsetHeight / 28) + 's';
    track.classList.add('run');
  }
  // Tapping a picture opens it large; tapping elsewhere pauses or resumes the scroll.
  const zoom = document.createElement('dialog');
  zoom.className = 'zoom';
  zoom.addEventListener('click', () => zoom.close());
  document.body.append(zoom);
  view.addEventListener('click', (e) => {
    if (e.target.tagName !== 'IMG' || !e.target.src) return view.classList.toggle('paused');
    const big = document.createElement('img');
    big.src = e.target.src;
    big.alt = e.target.alt;
    zoom.replaceChildren(big);
    zoom.showModal();
  });
  try { show(order(JSON.parse(localStorage.getItem('events') || '[]'))); } catch (e) { /* no saved copy */ }
  post({ action: 'events' })
    .then((j) => {
      if (!Array.isArray(j.events)) return;
      const events = order(j.events);
      try { localStorage.setItem('events', JSON.stringify(events)); } catch (e) { /* storage off */ }
      show(events);
    })
    .catch(() => {});
})();

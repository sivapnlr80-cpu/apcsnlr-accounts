// Phone: a section closes once it is scrolled past and opens as it is reached, so the page stays short.
// Sections change only while the page is still, and what is on the screen does not move.
(() => {
  const phone = matchMedia('(max-width:700px)'), root = document.documentElement;
  const units = [...document.querySelectorAll('#news,.about,.story>div,.sites')];
  const byHand = new Set();
  let timer, touching = false;
  const isOpen = (u) => !u.classList.contains('closed');
  const set = (u, open) => {
    u.classList.toggle('closed', !open);
    u.querySelector('h3 button')?.setAttribute('aria-expanded', open);
  };
  // Changes a section above what is being read, then scrolls by the same height.
  const setAbove = (u, open) => {
    // The position is read first: a shorter page can move it.
    const y = scrollY - u.offsetHeight;
    set(u, open);
    scrollTo({ top: y + u.offsetHeight, behavior: 'instant' });
  };
  function settle() {
    if (!phone.matches) return;
    if (touching) return later();
    const h = innerHeight;
    // From the last to the first, so that a change above never affects one already placed.
    let reading = false; // an open section further down covers the middle of the screen
    [...units].reverse().forEach((u) => {
      const r = u.getBoundingClientRect();
      if (r.bottom <= 0) { byHand.delete(u); if (isOpen(u)) setAbove(u, false); }
      else if (r.top >= h) { byHand.delete(u); set(u, false); }
      else if (!isOpen(u) && !byHand.has(u) && (r.top < 0 || reading)) setAbove(u, true);
      const now = u.getBoundingClientRect();
      if (isOpen(u) && now.bottom > 0 && now.top < h / 2) reading = true;
    });
    units.forEach((u) => {
      const r = u.getBoundingClientRect();
      if (r.bottom > 0 && r.top < h * 0.75 && !isOpen(u) && !byHand.has(u)) set(u, true);
    });
  }
  function later() { clearTimeout(timer); timer = setTimeout(settle, 160); }
  function mode() {
    root.classList.toggle('fold', phone.matches);
    units.forEach((u) => {
      const h3 = u.querySelector('h3'), text = h3.textContent;
      if (phone.matches) {
        const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text });
        b.addEventListener('click', () => { byHand.add(u); set(u, !isOpen(u)); });
        h3.replaceChildren(b);
      } else h3.textContent = text;
      set(u, true);
    });
    byHand.clear();
    settle();
  }
  document.querySelector('.latest').addEventListener('click', () => set(units[0], true));
  const top = document.getElementById('top');
  top.addEventListener('click', () => scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }));
  addEventListener('scroll', () => { top.hidden = scrollY < 400; later(); }, { passive: true });
  addEventListener('touchstart', () => { touching = true; }, { passive: true });
  for (const n of ['touchend', 'touchcancel']) addEventListener(n, (e) => { touching = e.touches.length > 0; later(); }, { passive: true });
  phone.addEventListener('change', mode);
  mode();
})();

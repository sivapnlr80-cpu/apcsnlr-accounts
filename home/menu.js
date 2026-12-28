// Executive Officers Desk: opens under the mouse, or by a tap or the keyboard.
(() => {
  const menu = document.querySelector('.menu'), button = menu.querySelector('button');
  const set = (open) => { menu.classList.toggle('open', open); button.setAttribute('aria-expanded', open); };
  const mouse = (fn) => (e) => { if (e.pointerType === 'mouse') fn(); };
  menu.addEventListener('pointerenter', mouse(() => set(true)));
  menu.addEventListener('pointerleave', mouse(() => set(false)));
  // With a mouse it is already open, so a click there does not close it again.
  button.addEventListener('click', (e) => set(e.pointerType === 'mouse' || !menu.classList.contains('open')));
  document.addEventListener('click', (e) => { if (!menu.contains(e.target)) set(false); });
  menu.addEventListener('focusout', (e) => { if (e.relatedTarget && !menu.contains(e.relatedTarget)) set(false); });
  menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { set(false); button.focus(); } });
})();

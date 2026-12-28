// Telugu / English: each element's Telugu text is in data-te.
(() => {
  const button = document.getElementById('lang');
  const items = [...document.querySelectorAll('[data-te]')].map((el) => [el, el.textContent, el.dataset.te]);
  const set = (te) => {
    document.documentElement.lang = te ? 'te' : 'en';
    items.forEach(([el, en, telugu]) => { el.textContent = te ? telugu : en; });
    button.textContent = te ? 'English' : 'తెలుగు';
    button.lang = te ? 'en' : 'te';
    try { localStorage.setItem('lang', te ? 'te' : 'en'); } catch (e) { /* storage off */ }
    document.dispatchEvent(new Event('lang'));
  };
  button.addEventListener('click', () => set(document.documentElement.lang !== 'te'));
  let saved = '';
  try { saved = localStorage.getItem('lang'); } catch (e) { /* storage off */ }
  if (saved === 'te') set(true);
})();

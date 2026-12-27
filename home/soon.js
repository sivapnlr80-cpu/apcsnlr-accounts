// Blocks whose page is not ready yet open a notice instead.
(() => {
  const dialog = document.getElementById('soon');
  document.querySelectorAll('[data-soon]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    dialog.showModal();
  }));
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
})();

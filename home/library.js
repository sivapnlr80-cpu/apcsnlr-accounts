(() => {
  const $ = (s) => document.querySelector(s);
  const el = (tag, text = '') => Object.assign(document.createElement(tag), { textContent: text });
  const list = $('#files'), view = $('#view'), img = view.querySelector('img'), none = view.querySelector('p'), q = $('#q');
  const narrow = matchMedia('(max-width:700px)');
  let tab = 0, picked = '';
  const show = (id, name, row) => {
    picked = id;
    view.hidden = false;
    view.querySelector('h4').textContent = name;
    none.hidden = true;
    img.hidden = false;
    img.alt = 'First page of ' + name;
    img.src = `https://drive.google.com/thumbnail?id=${id}&sz=w800`;
    $('#get').href = `https://drive.google.com/uc?export=download&id=${id}`;
    $('#open').href = `https://drive.google.com/file/d/${id}/view`;
    list.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === row.firstChild)));
    if (narrow.matches) row.append(view);
    else $('.split').append(view);
  };
  img.addEventListener('error', () => { img.hidden = true; none.hidden = false; });
  function draw() {
    const word = q.value.trim().toLowerCase();
    // A search looks in every category.
    const files = word ? LIB.flatMap((c) => c[1]).filter((f) => f[1].toLowerCase().includes(word)) : LIB[tab][1];
    $('.split').append(view);
    view.hidden = true;
    list.replaceChildren(...files.map(([id, name]) => {
      const li = el('li'), button = el('button', name);
      button.type = 'button';
      button.addEventListener('click', () => show(id, name, li));
      li.append(button);
      return li;
    }));
    if (!files.length) list.append(el('li', 'No files found.'));
    const i = files.findIndex((f) => f[0] === picked);
    if (i >= 0) show(...files[i], list.children[i]);
    [...$('#tabs').children].forEach((b, n) => b.setAttribute('aria-pressed', String(!word && n === tab)));
  }
  $('#tabs').append(...LIB.map(([name], n) => {
    const b = el('button', name);
    b.type = 'button';
    b.addEventListener('click', () => { tab = n; q.value = ''; draw(); });
    return b;
  }));
  q.addEventListener('input', draw);
  narrow.addEventListener('change', draw);
  draw();
})();

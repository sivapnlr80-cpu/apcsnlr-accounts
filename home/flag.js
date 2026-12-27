(() => {
  const img = document.querySelector('.flag img');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const run = () => {
    const w = img.naturalWidth, h = img.naturalHeight, pad = 30, pole = 140;
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = w;
    c.height = h + pad * 2;
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', img.alt);
    img.replaceWith(c);
    const draw = t => {
      g.clearRect(0, 0, w, c.height);
      g.drawImage(img, 0, 0, pole, h, 0, pad, pole, h);
      for (let x = pole; x < w; x += 2) {
        const k = (x - pole) / (w - pole), p = x / 65 - t / 260;
        const y = pad + Math.sin(p) * 26 * k, sw = Math.min(2, w - x);
        g.drawImage(img, x, 0, sw, h, x, y, sw + .6, h);
        const s = Math.cos(p) * .2 * Math.min(1, k * 3);
        g.globalCompositeOperation = 'source-atop';
        g.fillStyle = s > 0 ? `rgba(0,0,0,${s})` : `rgba(255,255,255,${-s})`;
        g.fillRect(x, 0, sw, c.height);
        g.globalCompositeOperation = 'source-over';
      }
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  };
  img.complete ? run() : img.addEventListener('load', run);
})();

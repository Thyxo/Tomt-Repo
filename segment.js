/* Udskæring: find baggrundsfarven og del screenshot'et op i ikoner.
   Ren logik uden DOM, ud over at hvert stykke tegnes på sit eget canvas. */
(function (root) {
  const dist = (d, i, c) => {
    const r = d[i] - c[0], g = d[i + 1] - c[1], b = d[i + 2] - c[2];
    return Math.sqrt(r * r * 0.3 + g * g * 0.59 + b * b * 0.11) * 1.7;
  };

  // Hyppigste farve (kvantiseret 4 bit) i et område. Kanter vægtes højt.
  function dominantColor(d, W, x0, y0, x1, y1) {
    const hist = new Map();
    const step = Math.max(1, Math.round((x1 - x0) / 120));
    for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) {
      const i = (y * W + x) * 4;
      const k = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | (d[i + 2] >> 4);
      const edge = (x - x0 < step * 3 || x1 - x < step * 3) ? 3 : 1;
      const e = hist.get(k) || { n: 0, r: 0, g: 0, b: 0 };
      e.n += edge; e.r += d[i] * edge; e.g += d[i + 1] * edge; e.b += d[i + 2] * edge;
      hist.set(k, e);
    }
    let best = null;
    for (const e of hist.values()) if (!best || e.n > best.n) best = e;
    return [best.r / best.n, best.g / best.n, best.b / best.n];
  }

  // Del et område op i sammenhængende klumper på et grid af celler.
  function blobs(d, W, rx, ry, rw, rh, bg, tol, cell, grow) {
    const cw = Math.ceil(rw / cell), ch = Math.ceil(rh / cell);
    const fg = new Uint8Array(cw * ch);
    for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
      let n = 0;
      const ys = ry + cy * cell, xs = rx + cx * cell;
      const ye = Math.min(ry + rh, ys + cell), xe = Math.min(rx + rw, xs + cell);
      for (let y = ys; y < ye && n < 2; y++) for (let x = xs; x < xe; x++) {
        if (dist(d, (y * W + x) * 4, bg) > tol && ++n >= 2) break;
      }
      fg[cy * cw + cx] = n >= 2 ? 1 : 0;
    }
    // Udvid (dilatér) så bogstaver og ikon + tekst hænger sammen.
    let grown = fg;
    if (grow > 0) {
      const tmp = new Uint8Array(cw * ch);
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        let on = 0;
        for (let dx = -grow; dx <= grow && !on; dx++) { const xx = x + dx; if (xx >= 0 && xx < cw && fg[y * cw + xx]) on = 1; }
        tmp[y * cw + x] = on;
      }
      grown = new Uint8Array(cw * ch);
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        let on = 0;
        for (let dy = -grow; dy <= grow && !on; dy++) { const yy = y + dy; if (yy >= 0 && yy < ch && tmp[yy * cw + x]) on = 1; }
        grown[y * cw + x] = on;
      }
    }
    const label = new Int32Array(cw * ch);
    const out = [];
    const stack = [];
    for (let s = 0; s < cw * ch; s++) {
      if (!grown[s] || label[s]) continue;
      const id = out.length + 1;
      let minx = 1e9, miny = 1e9, maxx = -1, maxy = -1, real = 0;
      label[s] = id; stack.push(s);
      while (stack.length) {
        const p = stack.pop(), x = p % cw, y = (p / cw) | 0;
        if (fg[p]) { real++; if (x < minx) minx = x; if (y < miny) miny = y; if (x > maxx) maxx = x; if (y > maxy) maxy = y; }
        const nb = [x > 0 ? p - 1 : -1, x < cw - 1 ? p + 1 : -1, y > 0 ? p - cw : -1, y < ch - 1 ? p + cw : -1];
        for (const q of nb) if (q >= 0 && grown[q] && !label[q]) { label[q] = id; stack.push(q); }
      }
      out.push({ id, real, x: rx + minx * cell, y: ry + miny * cell, x2: Math.min(rx + rw, rx + (maxx + 1) * cell), y2: Math.min(ry + rh, ry + (maxy + 1) * cell) });
    }
    return { list: out.filter(b => b.real > 0), label, cw, ch };
  }

  function cut(d, W, b, bg, tol, owner) {
    const w = b.x2 - b.x, h = b.y2 - b.y;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h);
    const o = img.data;
    const lo = tol * 0.45, hi = tol;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((b.y + y) * W + b.x + x) * 4, j = (y * w + x) * 4;
      if (!owner(b.x + x, b.y + y)) continue;
      const dd = dist(d, i, bg);
      const a = dd <= lo ? 0 : dd >= hi ? 1 : (dd - lo) / (hi - lo);
      o[j] = d[i]; o[j + 1] = d[i + 1]; o[j + 2] = d[i + 2]; o[j + 3] = a * 255;
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  function segment(imageData, opts) {
    const { data: d, width: W, height: H } = imageData;
    const tol = opts.tol || 40;
    const cell = Math.max(2, Math.round(W / 180));
    const grow = Math.max(1, Math.round((opts.merge ? W * 0.022 : W * 0.009) / cell));
    const bg = dominantColor(d, W, 0, 0, W, H);
    const minArea = (W * 0.012) ** 2;
    const pieces = [];

    function run(rx, ry, rw, rh, bgc, depth) {
      const r = blobs(d, W, rx, ry, rw, rh, bgc, tol, cell, grow);
      for (const b of r.list) {
        const w = b.x2 - b.x, h = b.y2 - b.y;
        if (w * h < minArea) continue;
        // Store flader (fx docken) skæres igen med deres egen farve som baggrund.
        if (depth === 0 && w > W * 0.6 && h < H * 0.4) {
          const inner = dominantColor(d, W, b.x, b.y, b.x2, b.y2);
          const pad = cell * 2;
          run(b.x + pad, b.y + pad, w - pad * 2, h - pad * 2, inner, 1);
          continue;
        }
        const owner = (x, y) => r.label[(((y - ry) / cell) | 0) * r.cw + (((x - rx) / cell) | 0)] === b.id;
        pieces.push({ x: b.x, y: b.y, w, h, canvas: cut(d, W, b, bgc, tol, owner) });
      }
    }
    run(0, 0, W, H, bg, 0);
    return { bg, pieces };
  }

  root.Segment = { segment, dominantColor };
})(window);

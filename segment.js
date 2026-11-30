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
    const cell = Math.max(2, Math.round(W / 300));
    // Lille udvidelse: binder bogstaver sammen, men ikke tætte ikoner.
    const grow = Math.max(1, Math.round(W * 0.004 / cell));
    const bg = dominantColor(d, W, 0, 0, W, H);
    const minArea = (W * 0.012) ** 2;
    const pieces = [];

    function run(rx, ry, rw, rh, bgc, depth) {
      const r = blobs(d, W, rx, ry, rw, rh, bgc, tol, cell, grow);
      r.list.forEach((b) => { b.ids = [b.id]; });
      // Saml tekst under ikoner: en lav klump lige under en anden, vandret centreret.
      if (opts.merge) {
        const sorted = r.list.slice().sort((a, b) => (b.x2 - b.x) * (b.y2 - b.y) - (a.x2 - a.x) * (a.y2 - a.y));
        for (const lab of r.list.slice()) {
          const cx = (lab.x + lab.x2) / 2, lh = lab.y2 - lab.y;
          const host = sorted.find((a) => a !== lab && !a.dead && a.ids.length === 1 && cx > a.x && cx < a.x2 &&
            lab.y >= a.y2 - cell && lab.y - a.y2 < W * 0.04 && lh < (a.y2 - a.y) * 0.35 && (lab.x2 - lab.x) > lh * 1.5);
          if (!host) continue;
          host.ids.push(lab.id); lab.dead = true;
          host.x = Math.min(host.x, lab.x); host.x2 = Math.max(host.x2, lab.x2); host.y2 = Math.max(host.y2, lab.y2);
        }
      }
      const wide = [];
      for (const b of r.list) {
        if (b.dead) continue;
        const w = b.x2 - b.x, h = b.y2 - b.y;
        if (w * h < minArea) continue;
        // Rester af dockens kant: små stykker langs regionens rand.
        if (depth === 1 && w * h < (W * 0.06) ** 2 && (b.x - rx < cell * 4 || b.y - ry < cell * 4 || rx + rw - b.x2 < cell * 4 || ry + rh - b.y2 < cell * 4)) continue;
        // Store flader (fx docken) skæres igen med deres egen farve som baggrund.
        if (depth === 0 && w > W * 0.6 && h < H * 0.4) {
          // Samles og skæres igen samlet nedenfor (kanten kan være delt i flere stykker).
          wide.push(b);
          continue;
        }
        const owner = (x, y) => r.label[(((y - ry) / cell) | 0) * r.cw + (((x - rx) / cell) | 0)] === b.id || b.ids.includes(r.label[(((y - ry) / cell) | 0) * r.cw + (((x - rx) / cell) | 0)]);
        if (pieces.some((q) => {
          const ix = Math.min(q.x + q.w, b.x2) - Math.max(q.x, b.x), iy = Math.min(q.y + q.h, b.y2) - Math.max(q.y, b.y);
          return ix > 0 && iy > 0 && ix * iy > 0.5 * Math.min(q.w * q.h, w * h);
        })) continue;
        pieces.push({ x: b.x, y: b.y, w, h, canvas: cut(d, W, b, bgc, tol, owner) });
      }
      if (wide.length) {
        const x = Math.min(...wide.map((b) => b.x)), y = Math.min(...wide.map((b) => b.y));
        const x2 = Math.max(...wide.map((b) => b.x2)), y2 = Math.max(...wide.map((b) => b.y2));
        const inner = dominantColor(d, W, x, y, x2, y2), pad = cell * 3;
        run(x + pad, y + pad, x2 - x - pad * 2, y2 - y - pad * 2, inner, 1);
      }
    }
    // Statuslinjen (klokke, net, batteri) springes over: den hører til telefonen, ikke hjemmeskærmen.
    const top = opts.skipStatus === false ? 0 : Math.round(Math.min(H * 0.06, W * 0.14));
    run(0, top, W, H - top, bg, 0);
    return { bg, pieces };
  }

  root.Segment = { segment, dominantColor };
})(window);

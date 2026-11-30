/* Simpel 2D-fysik: cirkler med rotation, vægge og kollisioner. */
(function (root) {
  function World() {
    this.bodies = [];
    this.gx = 0; this.gy = 0;      // tyngde (px/s²)
    this.ax = 0; this.ay = 0;      // inerti fra telefonens bevægelse
    this.bounce = 0.6; this.drag = 0.01; this.spin = 0.25;
    this.W = 0; this.H = 0;
    this.home = false;
  }

  World.prototype.add = function (b) {
    b.vx = 0; b.vy = 0; b.a = 0; b.va = 0;
    b.m = b.r * b.r;
    this.bodies.push(b);
  };

  World.prototype.step = function (dt) {
    const n = 4, h = dt / n, bs = this.bodies;
    for (let s = 0; s < n; s++) {
      const damp = Math.pow(1 - this.drag, h * 60);
      for (const b of bs) {
        if (b.held) continue;
        if (this.home) {
          b.vx += ((b.hx - b.x) * 40 - b.vx * 9) * h;
          b.vy += ((b.hy - b.y) * 40 - b.vy * 9) * h;
          b.va += (-b.a * 40 - b.va * 9) * h;
        } else {
          b.vx += (this.gx + this.ax) * h;
          b.vy += (this.gy + this.ay) * h;
          b.vx *= damp; b.vy *= damp; b.va *= Math.pow(0.94, h * 60);
          b.va -= Math.sin(b.a) * 14 * (1 - this.spin) * h; // retter sig blidt op
        }
        if (b.va > 4) b.va = 4; else if (b.va < -4) b.va = -4;
        b.x += b.vx * h; b.y += b.vy * h; b.a += b.va * h;
      }
      if (this.home) continue;
      // Kollisioner mellem ikoner.
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
        const A = bs[i], B = bs[j];
        const dx = B.x - A.x, dy = B.y - A.y, rr = A.r + B.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr || d2 === 0) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, pen = rr - d;
        const ia = A.held ? 0 : 1 / A.m, ib = B.held ? 0 : 1 / B.m, sum = ia + ib;
        if (!sum) continue;
        A.x -= nx * pen * ia / sum; A.y -= ny * pen * ia / sum;
        B.x += nx * pen * ib / sum; B.y += ny * pen * ib / sum;
        const rvx = B.vx - A.vx, rvy = B.vy - A.vy;
        const vn = rvx * nx + rvy * ny;
        if (vn > 0) continue;
        const jn = -(1 + this.bounce) * vn / sum;
        A.vx -= jn * nx * ia; A.vy -= jn * ny * ia;
        B.vx += jn * nx * ib; B.vy += jn * ny * ib;
        const vt = rvx * -ny + rvy * nx;
        A.va += vt / A.r * 0.15 * this.spin * (ia ? 1 : 0); B.va -= vt / B.r * 0.15 * this.spin * (ib ? 1 : 0);
      }
      // Vægge.
      for (const b of bs) {
        if (b.held) continue;
        const e = this.bounce;
        if (b.x < b.r) { b.x = b.r; if (b.vx < 0) { b.va -= b.vy / b.r * 0.3 * this.spin; b.vx = -b.vx * e; b.vy *= 0.97; } }
        if (b.x > this.W - b.r) { b.x = this.W - b.r; if (b.vx > 0) { b.va += b.vy / b.r * 0.3 * this.spin; b.vx = -b.vx * e; b.vy *= 0.97; } }
        if (b.y < b.r) { b.y = b.r; if (b.vy < 0) { b.va += b.vx / b.r * 0.3 * this.spin; b.vy = -b.vy * e; b.vx *= 0.97; } }
        if (b.y > this.H - b.r) { b.y = this.H - b.r; if (b.vy > 0) { b.va -= b.vx / b.r * 0.3 * this.spin; b.vy = -b.vy * e; b.vx *= 0.97; } }
      }
    }
  };

  World.prototype.pick = function (x, y) {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i];
      if ((x - b.x) ** 2 + (y - b.y) ** 2 < (b.r * 1.1) ** 2) return b;
    }
    return null;
  };

  root.Physics = { World };
})(window);

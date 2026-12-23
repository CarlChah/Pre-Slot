/* The floor plan, drawn on a canvas. Each half shows one plan with the same crew and orders. The back wall is at the top. */
const VIEW2D = (() => {
  const INK = '#ecebe8', MUTED = '#9a9994';
  // Where every slot sits on the floor, in feet. Levels lie side by side, the lowest next to the aisle.
  function footprint(B) {
    const n = B.slots.length, R = new Float32Array(n * 4), levels = B.aisles.map((_, a) => { let m = 0; for (let l = 0; l < n; l++) if (B.aisle[l] === a) m = Math.max(m, B.slots[l].level); return m + 1; });
    B.slots.forEach((s, l) => { const a = B.aisle[l], A = B.aisles[a], d = A.depth / levels[a], h = 8 / s.posCount, x = s.side ? A.x + A.width / 2 + s.level * d : A.x - A.width / 2 - (s.level + 1) * d; R.set([x, (s.bay - 1) * 8 + s.pos * h, d, h], l * 4); });
    return R;
  }
  const at = (path, t, hint) => {   // the path point at or before t
    let i = hint.i || 0; if (path[i * 4] > t) i = 0; const n = path.length / 4; while (i + 1 < n && path[(i + 1) * 4] <= t) i++; hint.i = i;
    const j = Math.min(i + 1, n - 1), t0 = path[i * 4], t1 = path[j * 4], f = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 0;
    return { x: path[i * 4 + 1] + (path[j * 4 + 1] - path[i * 4 + 1]) * f, y: path[i * 4 + 2] + (path[j * 4 + 2] - path[i * 4 + 2]) * f, state: path[i * 4 + 3], i };
  };
  // Where the totes are on the conveyor at time t. A tote is on the list from one zone to the next, or while it waits in line.
  function totes(sim, t) { const b = sim.belt, out = []; let lo = 0, hi = b.length / 4; while (lo < hi) { const m = lo + hi >> 1; if (b[m * 4] <= t) lo = m + 1; else hi = m; } for (let j = lo - 1; j >= 0 && j > lo - 400; j--) if (b[j * 4 + 2] > t) out.push(b[j * 4 + 1] + (b[j * 4 + 3] - b[j * 4 + 1]) * (t - b[j * 4]) / (b[j * 4 + 2] - b[j * 4])); return out; }
  function create(canvas) {
    const g = canvas.getContext('2d'); let B = null, R = null, base = [], frames = [], W = 0, H = 0, dpr = 1, key = '';
    const FOOT = 21, BACK = 14;   // room for packing in front and the reserve behind
    function resize() { const r = canvas.getBoundingClientRect(); dpr = Math.min(2, window.devicePixelRatio || 1); W = r.width; H = r.height; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); key = ''; }
    function setBuilding(b) { B = b; R = footprint(b); key = ''; }
    function layout(n) {
      const stack = W < 700 && n === 2, cols = stack ? 1 : n, rows = stack ? 2 : 1, gap = 14, w = (W - gap * (cols - 1)) / cols, h = (H - gap * (rows - 1)) / rows, head = 30;
      frames = Array.from({ length: n }, (_, i) => { const bx = (i % cols) * (w + gap), by = (cols === 1 ? i : 0) * (h + gap), k = Math.min((w - 12) / (B.width + 8), (h - head - 4) / (B.length + FOOT + BACK + 14)); return { bx, by, w, h, k, ox: bx + (w - B.width * k) / 2, oy: by + head + (BACK + 7) * k + Math.max(0, (h - head - 4 - (B.length + FOOT + BACK + 14) * k) / 2) }; });
    }
    const X = (f, x) => f.ox + x * f.k, Y = (f, y) => f.oy + (B.length - y) * f.k;
    // Racks and slots only change with the plan or the coloring, so they are kept as a picture.
    function still(side, f, i, color) {
      const c = base[i] || (base[i] = document.createElement('canvas')); c.width = Math.round(f.w * dpr); c.height = Math.round(f.h * dpr);
      const q = c.getContext('2d'); q.setTransform(dpr, 0, 0, dpr, -f.bx * dpr, -f.by * dpr);
      q.fillStyle = '#0e0f11'; q.beginPath(); q.roundRect(f.bx, f.by, f.w, f.h, 10); q.fill();
      q.fillStyle = '#17191c'; q.fillRect(X(f, -4), Y(f, B.length + BACK), (B.width + 8) * f.k, (B.length + BACK + FOOT) * f.k);
      q.strokeStyle = 'rgba(255,255,255,.14)'; q.lineWidth = 1; q.strokeRect(X(f, -4), Y(f, B.length + BACK), (B.width + 8) * f.k, (B.length + BACK + FOOT) * f.k);
      const gap = f.k > 2.4 ? .8 : .35;
      for (let l = 0; l < B.slots.length; l++) { const x = X(f, R[l * 4]), y = Y(f, R[l * 4 + 1] + R[l * 4 + 3]), w = R[l * 4 + 2] * f.k, h = R[l * 4 + 3] * f.k, fill = color(l, side); q.fillStyle = fill || '#202327'; q.fillRect(x + gap / 2, y + gap / 2, Math.max(.6, w - gap), Math.max(.6, h - gap)); }
      const zoned = B.slots.map((s, l) => s.zone ? l : -1).filter(l => l >= 0); if (zoned.length) { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; const z = B.slots[zoned[0]].zone; for (const l of zoned) if (B.slots[l].zone === z) { x0 = Math.min(x0, R[l * 4]); x1 = Math.max(x1, R[l * 4] + R[l * 4 + 2]); y0 = Math.min(y0, R[l * 4 + 1]); y1 = Math.max(y1, R[l * 4 + 1] + R[l * 4 + 3]); } q.strokeStyle = '#fbb315'; q.setLineDash([4, 3]); q.strokeRect(X(f, x0) - 1.5, Y(f, y1) - 1.5, (x1 - x0) * f.k + 3, (y1 - y0) * f.k + 3); q.setLineDash([]); }
      q.fillStyle = MUTED; q.font = `500 ${Math.max(9, Math.min(12, f.k * 3.6))}px "IBM Plex Sans", sans-serif`; q.textAlign = 'center'; q.textBaseline = 'middle';
      B.aisles.forEach(a => q.fillText(a.name, X(f, a.x), Y(f, -3.4)));
      const Z = side.zones; if (Z) {   // zone picking: who works where, and the conveyor along the front
        q.strokeStyle = 'rgba(255,255,255,.34)'; q.lineWidth = 1.2; for (let z = 0; z < Z.n; z++) { const a = B.aisles[Z.first[z]], b = B.aisles[Z.last[z]], x0 = X(f, a.x0 + .8), x1 = X(f, b.x1 - .8), y = Y(f, B.length + 1.6); q.beginPath(); q.moveTo(x0, y + 4); q.lineTo(x0, y); q.lineTo(x1, y); q.lineTo(x1, y + 4); q.stroke(); q.fillText((x1 - x0 > 44 ? 'Zone ' : '') + (z + 1), (x0 + x1) / 2, Y(f, B.length + 4.6)); }
        q.fillStyle = '#3a4048'; q.fillRect(X(f, B.aisles[0].x - 6), Y(f, -8.6), (B.aisles[B.aisles.length - 1].x - B.aisles[0].x + 12) * f.k, 2.4 * f.k);
      }
      q.fillStyle = '#2b3036'; q.beginPath(); q.roundRect(X(f, B.depot.x - 17), Y(f, B.depot.y - 1), 34 * f.k, 7.5 * f.k, 4); q.fill(); q.fillStyle = INK; q.fillText('Packing', X(f, B.depot.x), Y(f, B.depot.y - 5));
      return c;
    }
    // sides: [{ title, value, sim, at }]; color(slot, side) gives a fill or null for an empty slot; k says when to redraw the stills
    function draw(sides, t, o) {
      if (!B || !W) return; const nk = o.key + '|' + sides.map(s => s.key).join() + W + H;
      if (nk !== key) { layout(sides.length); sides.forEach((s, i) => still(s, frames[i], i, o.color)); key = nk; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      sides.forEach((s, i) => {
        const f = frames[i], sim = s.sim; g.drawImage(base[i], f.bx, f.by, f.w, f.h);
        g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = s.color; g.beginPath(); g.arc(f.bx + 17, f.by + 17, 5, 0, 7); g.fill(); g.fillStyle = INK; g.font = '600 15px "IBM Plex Sans", sans-serif'; g.fillText(s.title, f.bx + 29, f.by + 17.5); g.textAlign = 'right'; g.font = '500 13px "IBM Plex Sans", sans-serif'; g.fillStyle = '#c4c3bf'; g.fillText(s.value, f.bx + f.w - 14, f.by + 17.5);
        if (o.select != null) for (const [l, col] of o.select(s)) { g.strokeStyle = col; g.lineWidth = 2; g.strokeRect(X(f, R[l * 4]) - 2, Y(f, R[l * 4 + 1] + R[l * 4 + 3]) - 2, R[l * 4 + 2] * f.k + 4, R[l * 4 + 3] * f.k + 4); }
        if (!sim || o.quiet) return;
        const r = Math.max(2.6, Math.min(6, f.k * 1.5)); s.hints = s.hints || [];
        // slots glow for a moment after a pick
        const pk = sim.picks; let lo = 0, hi = pk.length / 4; while (lo < hi) { const m = lo + hi >> 1; if (pk[m * 4] < t) lo = m + 1; else hi = m; }
        for (let j = lo - 1; j >= 0 && pk[j * 4] > t - 45; j--) { const l = pk[j * 4 + 1]; g.fillStyle = `rgba(255,255,255,${.75 * (1 - (t - pk[j * 4]) / 45)})`; g.fillRect(X(f, R[l * 4]), Y(f, R[l * 4 + 1] + R[l * 4 + 3]), R[l * 4 + 2] * f.k, R[l * 4 + 3] * f.k); }
        if (sim.belt.length) { const w = Math.max(3, f.k * 1.7); g.fillStyle = '#d2ab78'; for (const x of totes(sim, t)) g.fillRect(X(f, x) - w / 2, Y(f, -9.8) - w / 2, w, w); }
        sim.trucks.forEach((p, j) => { const h = s.hints[100 + j] || (s.hints[100 + j] = {}), a = at(p, t, h); g.fillStyle = a.state === 3 ? '#55506e' : '#9887ef'; g.strokeStyle = '#0e0f11'; g.lineWidth = 1.2; g.beginPath(); g.roundRect(X(f, a.x) - r * 1.1, Y(f, a.y) - r * 1.1, r * 2.2, r * 2.2, 2); g.fill(); g.stroke(); });
        sim.paths.forEach((p, j) => {
          const h = s.hints[j] || (s.hints[j] = {}), a = at(p, t, h), x = X(f, a.x), y = Y(f, a.y);
          if (a.state !== 3) { g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(x, y); for (let q = a.i; q >= 0 && p[q * 4] > t - 75; q--) g.lineTo(X(f, p[q * 4 + 1]), Y(f, p[q * 4 + 2])); g.stroke(); }
          g.fillStyle = a.state === 2 ? '#dc3c3d' : '#ffffff'; g.strokeStyle = '#0e0f11'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
        });
      });
    }
    function pick(px, py) {
      for (let i = 0; i < frames.length; i++) { const f = frames[i]; if (px < f.bx || px > f.bx + f.w || py < f.by || py > f.by + f.h) continue; const x = (px - f.ox) / f.k, y = B.length - (py - f.oy) / f.k; for (let l = 0; l < B.slots.length; l++) if (x >= R[l * 4] && x < R[l * 4] + R[l * 4 + 2] && y >= R[l * 4 + 1] && y < R[l * 4 + 1] + R[l * 4 + 3]) return { side: i, slot: l }; return { side: i, slot: -1 }; }
      return null;
    }
    return { resize, setBuilding, draw, pick };
  }
  return { create, at, footprint, totes };
})();

/* The floor plan, drawn on a canvas. Each half shows one plan with the same crew and orders. The back wall is at the top. */
const VIEW2D = (() => {
  const TYPES = PRESLOT.TYPES;
  const INK = '#ecebe8', MUTED = '#9a9994';
  // Where every slot sits on the floor, in feet. Levels lie side by side, the lowest next to the aisle.
  function footprint(B) {
    const n = B.slots.length, R = new Float32Array(n * 4), levels = B.aisles.map((_, a) => { let m = 0; for (let l = 0; l < n; l++) if (B.aisle[l] === a) m = Math.max(m, B.slots[l].level); return m + 1; });
    B.slots.forEach((s, l) => { const a = B.aisle[l], A = B.aisles[a], d = A.depth / levels[a], h = 8 / s.posCount, x = s.side ? A.x + A.width / 2 + s.level * d : A.x - A.width / 2 - (s.level + 1) * d; R.set([x, B.starts[s.bay - 1] + s.pos * h, d, h], l * 4); });
    return R;
  }
  const at = (path, t, hint) => {   // the path point at or before t
    let i = hint.i || 0; if (path[i * 4] > t) i = 0; const n = path.length / 4; while (i + 1 < n && path[(i + 1) * 4] <= t) i++; hint.i = i;
    const j = Math.min(i + 1, n - 1), t0 = path[i * 4], t1 = path[j * 4], f = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 0;
    return { x: path[i * 4 + 1] + (path[j * 4 + 1] - path[i * 4 + 1]) * f, y: path[i * 4 + 2] + (path[j * 4 + 2] - path[i * 4 + 2]) * f, state: path[i * 4 + 3], i };
  };
  // Where the totes are on the conveyor at time t. A tote is on the list from one zone to the next, or while it waits in line.
  function totes(sim, t) { const b = sim.belt, out = []; let lo = 0, hi = b.length / 4; while (lo < hi) { const m = lo + hi >> 1; if (b[m * 4] <= t) lo = m + 1; else hi = m; } for (let j = lo - 1; j >= 0 && j > lo - 400; j--) if (b[j * 4 + 2] > t) out.push(b[j * 4 + 1] + (b[j * 4 + 3] - b[j * 4 + 1]) * (t - b[j * 4]) / (b[j * 4 + 2] - b[j * 4])); return out; }
  // Footsteps: how often people have walked each bay of each aisle, and each stretch of the cross-aisles, up to time t.
  const HEAT = ['#f0ede6', '#fbe3cf', '#f7b98a', '#ea7f43', '#cf5a22', '#97310f', '#6b1d0a'], heat = f => HEAT[Math.min(HEAT.length - 1, Math.floor(Math.sqrt(Math.max(0, f)) * HEAT.length))];
  function floorCells(B) {   // [middle x, middle y, width, length] in feet
    const A = B.aisles, out = []; A.forEach(a => { for (let b = 0; b < B.bays; b++) out.push([a.x, B.starts[b] + 4, a.width - 1, 8]); }); for (const y of [-7, B.length + 7, ...B.mid ? [B.midY] : []]) for (let k = 0; k + 1 < A.length; k++) out.push([(A[k].x + A[k + 1].x) / 2, y, A[k + 1].x - A[k].x, 5]); return out;
  }
  function footsteps(B, sim, t) {
    if (!sim.steps) {
      const A = B.aisles, nB = B.nBays, wide = B.mid ? 14 : 0, rows = B.mid ? 3 : 2, list = [], span = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)), at = new Map(A.map((a, i) => [Math.round(a.x * 100), i]));
      for (const p of sim.paths) for (let i = 4; i < p.length; i += 4) {
        const t1 = p[i], x0 = Math.min(p[i - 3], p[i + 1]), x1 = Math.max(p[i - 3], p[i + 1]), y0 = Math.min(p[i - 2], p[i + 2]), y1 = Math.max(p[i - 2], p[i + 2]);
        if (y1 - y0 > .01 && x1 - x0 < .01) { const a = at.get(Math.round(x0 * 100)); if (a != null) for (let b = Math.max(0, Math.floor((y0 - wide) / 8)); b < B.bays && B.starts[b] < y1; b++) { const s = span(y0, y1, B.starts[b], B.starts[b] + 8); if (s > 0) list.push([t1, a * B.bays + b, s / 8]); } }
        else if (x1 - x0 > .01) for (let k = 0; k + 1 < A.length; k++) { const s = span(x0, x1, A[k].x, A[k + 1].x); if (s > 0) list.push([t1, nB + (y0 < 0 ? 0 : B.mid && Math.abs(y0 - B.midY) < 1 ? 2 : 1) * (A.length - 1) + k, s / (A[k + 1].x - A[k].x)]); }
      }
      list.sort((a, b) => a[0] - b[0]); const all = new Float32Array(nB + rows * (A.length - 1)); for (const [, c, v] of list) all[c] += v; sim.steps = { list, all, now: new Float32Array(all.length), i: 0, t: 0, top: all.reduce((a, v, c) => c < nB ? Math.max(a, v) : a, 1) };   // the cross-aisles are always busiest, so they do not set the scale
    }
    const s = sim.steps; if (t < s.t) { s.now.fill(0); s.i = 0; } while (s.i < s.list.length && s.list[s.i][0] <= t) { const [, c, v] = s.list[s.i++]; s.now[c] += v; } s.t = t; return s;
  }
  function create(canvas) {
    const g = canvas.getContext('2d'); let pair = null, foot = [], cells = [], base = [], frames = [], W = 0, H = 0, dpr = 1, key = '';
    const FOOT = 21, BACK = 14;   // room for packing in front and the reserve behind
    function resize() { const r = canvas.getBoundingClientRect(); dpr = Math.min(2, window.devicePixelRatio || 1); W = r.width; H = r.height; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); key = ''; }
    function setBuilding(b) { pair = b; foot = b.map(footprint); cells = []; key = ''; }   // the building of the starting plan and of the new one; often the same
    function layout(n, [top, bottom], head) {
      const wide = Math.max(...pair.map(b => b.width)), long = Math.max(...pair.map(b => b.length));   // one scale for both
      const stack = W < 700 && n === 2, cols = stack ? 1 : n, rows = stack ? 2 : 1, gap = 14, w = (W - gap * (cols - 1)) / cols, h = (H - top - bottom - gap * (rows - 1)) / rows;
      frames = Array.from({ length: n }, (_, i) => { const bx = (i % cols) * (w + gap), by = top + (cols === 1 ? i : 0) * (h + gap), k = Math.min((w - 12) / (wide + 8), (h - head - 4) / (long + FOOT + BACK + 14)); return { bx, by, w, h, k, oy: by + head + (BACK + 7) * k + Math.max(0, (h - head - 4 - (long + FOOT + BACK + 14) * k) / 2) }; });
    }
    const X = (f, x) => f.ox + x * f.k, Y = (f, y) => f.oy + (f.B.length - y) * f.k;
    // Racks and slots only change with the plan or the coloring, so they are kept as a picture.
    function still(side, f, i, color) {
      const B = f.B, R = f.R;
      const c = base[i] || (base[i] = document.createElement('canvas')); c.width = Math.round(f.w * dpr); c.height = Math.round(f.h * dpr);
      const q = c.getContext('2d'); q.setTransform(dpr, 0, 0, dpr, -f.bx * dpr, -f.by * dpr);
      q.fillStyle = '#0e0f11'; q.beginPath(); q.roundRect(f.bx, f.by, f.w, f.h, 10); q.fill();
      q.fillStyle = '#f5f3ee'; q.fillRect(X(f, -4), Y(f, B.length + BACK), (B.width + 8) * f.k, (B.length + BACK + FOOT) * f.k);
      q.strokeStyle = 'rgba(255,255,255,.14)'; q.lineWidth = 1; q.strokeRect(X(f, -4), Y(f, B.length + BACK), (B.width + 8) * f.k, (B.length + BACK + FOOT) * f.k);
      const gap = f.k > 2.4 ? .8 : .35;
      for (let l = 0; l < B.slots.length; l++) { const x = X(f, R[l * 4]), y = Y(f, R[l * 4 + 1] + R[l * 4 + 3]), w = R[l * 4 + 2] * f.k, h = R[l * 4 + 3] * f.k, fill = color(l, side); q.fillStyle = fill || '#fff'; q.fillRect(x + gap / 2, y + gap / 2, Math.max(.6, w - gap), Math.max(.6, h - gap)); if (!fill && w > 3 && h > 3) { q.strokeStyle = '#cfcbc2'; q.lineWidth = .7; q.strokeRect(x + gap, y + gap, w - 2 * gap, h - 2 * gap); } }
      const zoned = B.slots.map((s, l) => s.zone ? l : -1).filter(l => l >= 0); if (zoned.length) { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; const z = B.slots[zoned[0]].zone; for (const l of zoned) if (B.slots[l].zone === z) { x0 = Math.min(x0, R[l * 4]); x1 = Math.max(x1, R[l * 4] + R[l * 4 + 2]); y0 = Math.min(y0, R[l * 4 + 1]); y1 = Math.max(y1, R[l * 4 + 1] + R[l * 4 + 3]); } q.strokeStyle = '#8a5a00'; q.setLineDash([4, 3]); q.strokeRect(X(f, x0) - 1.5, Y(f, y1) - 1.5, (x1 - x0) * f.k + 3, (y1 - y0) * f.k + 3); q.setLineDash([]); }
      q.fillStyle = '#5f5d57'; q.font = `500 ${Math.max(9, Math.min(12, f.k * 3.6))}px "IBM Plex Sans", sans-serif`; q.textAlign = 'center'; q.textBaseline = 'middle';
      let free = -1e9; for (const a of B.aisles) { const x = X(f, a.x), half = q.measureText(a.name).width / 2; if (x - half < free) continue; q.fillText(a.name, x, Y(f, -3.4)); free = x + half + 5; }
      // the kind of rack over each run of aisles; the ones that changed in blue
      for (let i = 0, j; i < B.aisles.length; i = j) { j = i; while (j < B.aisles.length && B.aisles[j].type === B.aisles[i].type && B.aisles[j].fresh === B.aisles[i].fresh) j++; const a = B.aisles[i], z = B.aisles[j - 1], name = TYPES[a.type].name, short = TYPES[a.type].short, room = (z.x1 - a.x0) * f.k, x = X(f, (a.x0 + z.x1) / 2), y = Y(f, B.length + BACK) - 9; q.fillStyle = a.fresh ? '#1f5fae' : '#5f5d57'; const t = q.measureText(name).width < room ? name : q.measureText(short).width < room + 6 ? short : ''; if (t) q.fillText(t, x, y); if (a.fresh) q.fillRect(X(f, a.x0), Y(f, B.length + BACK + .6), room, 1.8); }
      q.fillStyle = '#5f5d57';
      const Z = side.zones; if (Z) {   // zone picking: who works where, and the conveyor along the front
        q.strokeStyle = 'rgba(0,0,0,.4)'; q.lineWidth = 1.2; for (let z = 0; z < Z.n; z++) { const a = B.aisles[Z.first[z]], b = B.aisles[Z.last[z]], x0 = X(f, a.x0 + .8), x1 = X(f, b.x1 - .8), y = Y(f, B.length + 1.6); q.beginPath(); q.moveTo(x0, y + 4); q.lineTo(x0, y); q.lineTo(x1, y); q.lineTo(x1, y + 4); q.stroke(); q.fillText((x1 - x0 > 44 ? 'Zone ' : '') + (z + 1), (x0 + x1) / 2, Y(f, B.length + 4.6)); }
        q.fillStyle = '#b9b6ae'; q.fillRect(X(f, B.aisles[0].x - 6), Y(f, -8.6), (B.aisles[B.aisles.length - 1].x - B.aisles[0].x + 12) * f.k, 2.4 * f.k);
      }
      q.fillStyle = '#2b3036'; q.beginPath(); q.roundRect(X(f, B.depot.x - 17), Y(f, B.depot.y - 1), 34 * f.k, 7.5 * f.k, 4); q.fill(); q.fillStyle = INK; q.fillText(f.k > 2.6 ? 'Doors and packing' : 'Doors', X(f, B.depot.x), Y(f, B.depot.y - 5));
      return c;
    }
    // sides: [{ title, value, sim, at }]; color(slot, side) gives a fill or null for an empty slot; k says when to redraw the stills
    function draw(sides, t, o) {
      if (!pair || !W) return; const room = o.room || [0, 0], big = o.room ? 18 : 15, nk = [o.key, sides.map(s => s.key).join(), W, H, room].join('|');
      if (nk !== key) { layout(sides.length, room, big * 2); sides.forEach((s, i) => { const f = frames[i]; f.B = pair[s.i]; f.R = foot[s.i]; f.side = s.i; f.ox = f.bx + (f.w - f.B.width * f.k) / 2; }); sides.forEach((s, i) => still(s, frames[i], i, o.color)); key = nk; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      sides.forEach((s, i) => {
        const f = frames[i], { B, R } = f, sim = s.sim; g.drawImage(base[i], f.bx, f.by, f.w, f.h);
        g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = s.color; g.beginPath(); g.arc(f.bx + 17, f.by + 17, 5, 0, 7); g.fill(); g.fillStyle = INK; g.font = `600 ${big}px "IBM Plex Sans", sans-serif`; g.fillText(s.title, f.bx + 29, f.by + 17.5); g.textAlign = 'right'; g.font = `500 ${big - 2}px "IBM Plex Sans", sans-serif`; g.fillStyle = '#c4c3bf'; if (!o.film) g.fillText(s.value, f.bx + f.w - 14, f.by + 17.5);
        if (o.steps) { const v = footsteps(B, sim, t).now, top = o.top; cells[s.i] = cells[s.i] || floorCells(B); cells[s.i].forEach(([cx, cy, cw, ch], c) => { if (v[c] < .5) return; g.fillStyle = heat(v[c] / top); g.fillRect(X(f, cx - cw / 2), Y(f, cy + ch / 2), cw * f.k + .4, ch * f.k + .4); }); }
        if (o.select != null) for (const [l, col] of o.select(s)) { g.strokeStyle = '#1f6feb'; g.lineWidth = 2.5; g.strokeRect(X(f, R[l * 4]) - 2, Y(f, R[l * 4 + 1] + R[l * 4 + 3]) - 2, R[l * 4 + 2] * f.k + 4, R[l * 4 + 3] * f.k + 4); if (col === '#ffffff') { g.beginPath(); g.arc(X(f, R[l * 4] + R[l * 4 + 2] / 2), Y(f, R[l * 4 + 1] + R[l * 4 + 3] / 2), 15, 0, 7); g.stroke(); } }   // a ring around the chosen item, because a slot can be tiny
        if (o.film) {   // the moves of the story: boxes on their way, from packing when they are new in the building
          const mid = (i, l) => [foot[i][l * 4] + foot[i][l * 4 + 2] / 2, foot[i][l * 4 + 1] + foot[i][l * 4 + 3] / 2], z = Math.max(7, f.k * 3.4);
          for (const m of o.film) { const [x0, y0] = m.a ? mid(...m.a) : [B.depot.x, B.depot.y], [x1, y1] = mid(s.i, m.b), e = m.f < .5 ? 2 * m.f * m.f : 1 - (2 - 2 * m.f) ** 2 / 2, x = X(f, x0 + (x1 - x0) * e), y = Y(f, y0 + (y1 - y0) * e); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(X(f, x0), Y(f, y0)); g.lineTo(x, y); g.stroke(); g.fillStyle = m.color; g.strokeStyle = '#1f6feb'; g.lineWidth = 1.8; g.beginPath(); g.roundRect(x - z / 2, y - z / 2, z, z, 2); g.fill(); g.stroke(); }
          return;
        }
        if (!sim || o.quiet) return;
        const r = Math.max(2.6, Math.min(6, f.k * 1.5)); s.hints = s.hints || [];
        // slots glow for a moment after a pick
        const pk = sim.picks; let lo = 0, hi = pk.length / 4; while (lo < hi) { const m = lo + hi >> 1; if (pk[m * 4] < t) lo = m + 1; else hi = m; }
        for (let j = lo - 1; j >= 0 && pk[j * 4] > t - 45; j--) { const l = pk[j * 4 + 1]; g.fillStyle = `rgba(31,111,235,${.75 * (1 - (t - pk[j * 4]) / 45)})`; g.fillRect(X(f, R[l * 4]), Y(f, R[l * 4 + 1] + R[l * 4 + 3]), R[l * 4 + 2] * f.k, R[l * 4 + 3] * f.k); }
        if (sim.belt.length) { const w = Math.max(3, f.k * 1.7); g.fillStyle = '#a9743a'; for (const x of totes(sim, t)) g.fillRect(X(f, x) - w / 2, Y(f, -9.8) - w / 2, w, w); }
        sim.trucks.forEach((p, j) => { const h = s.hints[100 + j] || (s.hints[100 + j] = {}), a = at(p, t, h); g.fillStyle = a.state === 3 ? '#a9c9c3' : '#0b8f7c'; g.strokeStyle = '#fff'; g.lineWidth = 1.2; g.beginPath(); g.roundRect(X(f, a.x) - r * 1.1, Y(f, a.y) - r * 1.1, r * 2.2, r * 2.2, 2); g.fill(); g.stroke(); });
        sim.paths.forEach((p, j) => {
          const h = s.hints[j] || (s.hints[j] = {}), a = at(p, t, h), x = X(f, a.x), y = Y(f, a.y), lead = o.follow && o.follow.who === j; g.globalAlpha = o.follow && !lead ? .3 : 1;
          if (a.state !== 3) { g.strokeStyle = lead ? '#1f6feb' : 'rgba(31,111,235,.55)'; g.lineWidth = lead ? 3 : 1.3; g.beginPath(); g.moveTo(x, y); for (let q = a.i; q >= 0 && p[q * 4] > (lead ? o.follow.t : t - 75); q--) g.lineTo(X(f, p[q * 4 + 1]), Y(f, p[q * 4 + 2])); g.stroke(); }
          g.fillStyle = a.state === 2 ? '#d6249f' : '#1f6feb'; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, lead ? r * 1.7 : r, 0, 7); g.fill(); g.stroke();
        }); g.globalAlpha = 1;
      });
    }
    function pick(px, py) {
      for (let i = 0; i < frames.length; i++) { const f = frames[i], { B, R } = f; if (px < f.bx || px > f.bx + f.w || py < f.by || py > f.by + f.h) continue; const x = (px - f.ox) / f.k, y = B.length - (py - f.oy) / f.k; for (let l = 0; l < B.slots.length; l++) if (x >= R[l * 4] && x < R[l * 4] + R[l * 4 + 2] && y >= R[l * 4 + 1] && y < R[l * 4 + 1] + R[l * 4 + 3]) return { side: i, slot: l }; return { side: i, slot: -1 }; }
      return null;
    }
    return { resize, setBuilding, draw, pick };
  }
  return { create, at, footprint, totes, footsteps, floorCells, heat, HEAT };
})();

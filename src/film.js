/* Which box flies where, and when, to get from the starting plan to the new one. The story uses it to show the moves.
   No page code in here, so the tests can check that the film ends in exactly the plan on the page. */
const FILM = (() => {
  // plan: what the worker returned. at: the plan to end in. n: how many of the ranked moves are made.
  // skip: how many of them are made before the film begins. seconds: how long the film may take. fly: how long one box is in the air.
  // A flight is { item, a, b, t0, t1, step }: a is the slot it leaves, as [building, slot], or null when it comes from the dock.
  function script({ plan, at, n, items, seconds, fly, skip = 0 }) {
    const { base, from, steps, out, changed, free, perItem } = plan, nS = plan.slots.length, who = new Int32Array(nS).fill(-1), flights = [], ready = new Map(), open = new Float64Array(nS), gone = new Set(out);
    const list = [];   // what happens, in order: the boxes that take off together
    if (free) [...Array(items).keys()].filter(s => at[s] >= 0).sort((a, b) => perItem[b][0] - perItem[a][0]).forEach(s => list.push([[s, null, at[s]], ...(at[items + s] >= 0 ? [[s, null, at[items + s]]] : [])]));
    else {
      from.forEach((l, k) => { if (l >= 0 && !(changed && gone.has(k % items))) who[l] = k % items; });
      if (changed) for (const s of out) if (from[s] >= 0) list.push([[s, base[s] >= 0 ? [0, base[s]] : null, from[s]]]);
      const now = Int32Array.from(from); for (const m of steps.slice(0, skip)) { if (m.swap >= 0) { const to = m.second ? m.swapTo : m.from; now[m.swap] = to; who[to] = m.swap; } else if (!m.second) who[m.from] = -1; who[m.to] = m.item; if (!m.second) now[m.item] = m.to; }
      for (const m of steps.slice(skip, n)) {
        const go = [[m.item, [1, now[m.item]], m.to, m.second]]; if (m.swap >= 0) { const to = m.second ? m.swapTo : m.from; go.push([m.swap, [1, now[m.swap]], to]); now[m.swap] = to; } if (!m.second) now[m.item] = m.to; list.push(go);
      }
    }
    const gap = Math.max(0, seconds - fly) / Math.max(1, list.length - 1), first = Int32Array.from(who);
    list.forEach((go, k) => {   // a box waits until it has landed itself, and until the one before it has left the place
      const t0 = Math.max(k * gap, ...go.map(([s]) => ready.get(s) || 0), ...go.map(([, , b]) => open[b])), t1 = t0 + fly;
      for (const [item, a, b, stays] of go) { flights.push({ item, a, b, t0, t1, step: k + 1, stays: !!stays }); ready.set(item, t1); if (a && a[0] === 1 && !stays) open[a[1]] = t0; }
    });
    // At the same moment a box lands before it takes off again, or it would stay behind in the slot.
    const events = flights.flatMap(f => [...(f.a && f.a[0] === 1 && !f.stays ? [[f.t0, 0, f]] : []), [f.t1, 1, f]]).sort((x, y) => x[0] - y[0] || y[1] - x[1]);
    return { first, flights, events, steps: list.length, end: flights.reduce((a, f) => Math.max(a, f.t1), 0) };
  }
  // Plays a script: go(t) moves the clock on, and then who says which item stands in each slot.
  function player(s) {
    const p = { who: Int32Array.from(s.first), i: 0, landed: 0, air: [], go(t) { let news = false; for (; p.i < s.events.length && s.events[p.i][0] <= t; p.i++) { const [, lands, f] = s.events[p.i]; news = true; if (lands) { p.who[f.b] = f.item; p.landed = Math.max(p.landed, f.step); } else if (p.who[f.a[1]] === f.item) p.who[f.a[1]] = -1; } p.air = s.flights.filter(f => f.t0 <= t && f.t1 > t); return news; } }; return p;
  }
  return { script, player };
})();
if (typeof module !== 'undefined') module.exports = FILM;

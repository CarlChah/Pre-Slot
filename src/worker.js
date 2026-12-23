/* Runs next to the engine, off the page's main thread. The page posts { id, cmd, ... } and gets { id, ok, ... } back.
   plan: build the problem, make the starting plan and the ranked moves.   look: everything the page shows for the first n moves. */
const PRESLOT_WORKER = (() => {
  const E = typeof PRESLOT !== 'undefined' ? PRESLOT : require('./engine.js');
  const MAX_TRIPS = 1200;
  let W = null;
  const each = (at, f) => { for (let s = 0; s < at.length / 2; s++) f(at[s], s); };   // the main slot of every item
  // Orders as they would be with more or less demand per family: lines are dropped or doubled up at random.
  function outlook(orders, items, growth, volume = 100) {
    const given = orders;
    if (volume !== 100) {   // more or fewer orders of the same kind, mixed into each day
      const rnd = E.random(5), list = []; orders.forEach(o => { let n = Math.floor(volume / 100) + (rnd() < volume / 100 % 1 ? 1 : 0); while (n--) list.push([o.day, rnd(), o]); });
      const order = new Map([...new Set(orders.map(o => o.day))].map((d, i) => [d, i])); orders = list.sort((a, b) => order.get(a[0]) - order.get(b[0]) || a[1] - b[1]).map(x => x[2]);
    }
    if (!growth || !Object.values(growth).some(g => g !== 0)) return orders.length ? orders : given;
    const rnd = E.random(11), out = orders.map(o => ({ day: o.day, lines: [] })), byDay = new Map(); out.forEach((o, i) => { if (!byDay.has(o.day)) byDay.set(o.day, []); byDay.get(o.day).push(i); });
    orders.forEach((o, i) => { for (const ln of o.lines) { let f = 1 + (growth[items[ln[0]].family] || 0) / 100; for (let first = true; f > 0; f--, first = false) if (rnd() < f) { const list = byDay.get(o.day); out[first ? i : list[Math.floor(rnd() * list.length)]].lines.push(ln); } } });
    const kept = out.filter(o => o.lines.length); return kept.length ? kept : given;   // never plan for no orders at all
  }
  function plan({ data, building, rules, start, growth, volume, locked, ms, prior }, progress) {
    const slots = data.slots || E.slotsFromSettings(building), B = E.building(slots, building.depot), orders = outlook(data.orders, data.items, growth, volume);
    const days = [...new Set(orders.map(o => o.day))].sort(), nCheck = days.length >= 4 ? Math.max(1, Math.min(3, Math.floor(days.length / 4))) : 0, cut = days[days.length - nCheck];
    const past = nCheck ? orders.filter(o => o.day < cut) : orders, check = nCheck ? orders.filter(o => o.day >= cut) : orders;
    const P = E.problem(B, data.items, past, rules, MAX_TRIPS), Q = E.problem(B, data.items, check, rules);
    const at = new Map(slots.map((s, i) => [s.id, i])), notes = [];
    let base, steps, unplaced = [];
    if (start === 'today') {
      const nI = data.items.length; base = new Int32Array(2 * nI).fill(-1); data.items.forEach((it, s) => { if (it.slot && at.has(it.slot)) base[s] = at.get(it.slot); });
      const seen = new Set(); each(base, (l, s) => { if (l < 0) return; if (seen.has(l)) base[s] = -1; else seen.add(l); });
      let apart = 0; data.items.forEach((it, s) => { if (!it.slot2 || base[s] < 0) return; const l = at.get(it.slot2); if (l != null && !seen.has(l) && B.beside[base[s]].includes(l)) { base[nI + s] = l; seen.add(l); } else apart++; }); if (apart) notes.push({ kind: 'apart', n: apart });   // a second slot counts when it is right beside the first
      const homeless = []; each(base, (l, s) => { if (l < 0 && P.lines[s] + Q.lines[s] > 0) homeless.push(s); });
      if (homeless.length) {   // items without a slot get the best free one, so both plans carry the same work
        const used = new Set(base), near = E.access(P);
        for (const s of homeless.sort((a, b) => P.lines[b] - P.lines[a])) { let best = -1, bc = Infinity; for (let l = 0; l < slots.length; l++) if (!used.has(l) && E.fits(P, s, l)) { const c = P.lines[s] * near[l] * .25 + E.reachSec(P, s, l) + E.refillSec(P, s, l); if (c < bc) { bc = c; best = l; } } if (best >= 0) { base[s] = best; used.add(best); } else unplaced.push(s); }
        notes.push({ kind: 'homeless', n: homeless.length - unplaced.length });
      }
      const misfits = []; each(base, (l, s) => { if (l >= 0 && !E.fits(P, s, l)) misfits.push(s); });
      if (misfits.length) notes.push({ kind: 'misfits', n: misfits.length, items: misfits.slice(0, 200) });
    } else { base = E.fill(P, 'abc'); each(base, (l, s) => { if (l < 0) unplaced.push(s); }); }
    E.useZones(P, base); E.useZones(Q, null, P);
    const free = start !== 'today', from = base, lock = new Set(locked || []), big = Math.max(1, Math.min(3, data.items.length / 3500));   // large files get more time
    const r = E.improve(P, from, { free, locked: lock, prior, ms: ms || big * 9000, tries: 16, annealMs: free ? big * 2500 : 0, progress });
    steps = free ? [] : r.steps;
    W = { B, P, Q, orders, slots, base, steps, best: free ? r.at : null, days, check: [...new Set(check.map(o => o.day))], free };
    const jb = E.judge(Q, base), curve = [];
    if (!free) { const N = steps.length, pts = new Set([0, N]); for (const k of [10, 25, 50, 75, 100, 150, 200, 300, 400, 600, 800, 1200, 1600, 2400, 3200]) if (k < N) pts.add(k); let work = 0, i = 0; for (const n of [...pts].sort((a, b) => a - b)) { for (; i < n; i++) work += steps[i].workMin; curve.push({ n, hours: work / 60, saved: jb.total - E.judge(Q, E.after(base, steps, n)).total }); } }
    const perItem = data.items.map((_, s) => [P.lines[s], P.units[s]]);
    return { slots, base, steps, curve, free, days, check: W.check, unseen: nCheck > 0, notes, unplaced, perItem, zones: P.zones, ms: r.ms, finished: r.finished, kinds: B.kinds.length };
  }
  function look({ n, manual, day }) {
    const { P, Q, base, steps, best, free } = W, at = free ? Int32Array.from(best) : E.after(base, steps, n), applied = [];
    if (manual && manual.length) { const who = new Map(); at.forEach((l, s) => { if (l >= 0) who.set(l, s % P.nI); }); for (const [s, l] of manual) { const from = at[s], t = who.has(l) ? who.get(l) : -1; if (from === l || at[P.nI + s] >= 0 || (t >= 0 && at[P.nI + t] >= 0) || !E.fits(P, s, l) || (t >= 0 && !E.fits(P, t, from))) continue; at[s] = l; who.set(l, s); if (t >= 0) { at[t] = from; who.set(from, t); } else who.delete(from); applied.push([s, l]); } }
    const simDay = W.days.includes(day) ? day : W.check[W.check.length - 1];
    let D = Q; if (!W.check.includes(simDay)) { if (!W.dayP || W.dayP.day !== simDay) { W.dayP = { day: simDay, P: E.useZones(E.problem(W.B, P.items, W.orders.filter(o => o.day === simDay), P.rules), null, P) }; } D = W.dayP.P; }
    return { at, applied, day: simDay, today: E.judge(Q, base), plan: E.judge(Q, at), simToday: E.simulate(D, base, simDay), simPlan: E.simulate(D, at, simDay) };
  }
  // How a plan holds up on a busier day: when the crew finishes, and the smallest crew that finishes inside the shift.
  // Not for zones: a zone plan is made for one crew size, and another crew needs another plan.
  function busy({ at, volume }) {
    const { P, Q } = W, day = W.check[W.check.length - 1], limit = P.rules.shiftHours * 3600, most = 60, end = n => E.simulate(Q, at, day, { quiet: true, volume, pickers: n }).end;
    let lo = 1, hi = most, need = null;
    if (!P.zones && end(hi) <= limit) { while (lo < hi) { const m = lo + hi >> 1; if (end(m) <= limit) hi = m; else lo = m + 1; } need = lo; }
    return { end: end(P.rules.pickers), need, most, orders: Math.round(volume * W.orders.filter(o => o.day === day).length) };
  }
  // The most orders a day the crew can finish inside the shift, as a multiple of the check day.
  function limitOf({ at }) {
    const { P, Q } = W, day = W.check[W.check.length - 1], limit = P.rules.shiftHours * 3600, ends = v => E.simulate(Q, at, day, { quiet: true, volume: v }).end; let lo = 0, hi = 1; while (hi < 8 && ends(hi) <= limit) { lo = hi; hi *= 1.5; }
    for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; if (ends(m) <= limit) lo = m; else hi = m; } return { most: lo, orders: Math.round(lo * W.orders.filter(o => o.day === day).length) };
  }
  // The slots one item could take in the plan on screen, swapping with whoever is there.
  function ask({ item, at }) {
    const { P, B } = W, who = new Int32Array(B.slots.length).fill(-1); at.forEach((l, s) => { if (l >= 0) who[l] = s % P.nI; });
    return { ok: Uint8Array.from(who, (t, l) => E.fits(P, item, l) && (t < 0 || t === item || (at[P.nI + t] < 0 && E.fits(P, t, at[item]))) ? 1 : 0) };
  }
  const run = (m, progress) => m.cmd === 'plan' ? plan(m, progress) : ({ look, ask, busy, limitOf })[m.cmd](m);
  return { run, plan, look, ask, busy, limitOf, outlook };
})();
if (typeof module !== 'undefined') module.exports = PRESLOT_WORKER;
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  let kept = null;
  self.onmessage = e => {
    const m = e.data; if (m.data) kept = m.data; else if (m.cmd === 'plan') m.data = kept;
    try { self.postMessage({ id: m.id, ok: true, ...PRESLOT_WORKER.run(m, steps => self.postMessage({ id: m.id, progress: steps })) }); }
    catch (err) { self.postMessage({ id: m.id, ok: false, error: err && err.message || String(err) }); }
  };
}

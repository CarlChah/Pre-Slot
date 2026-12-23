/* Runs next to the engine, off the page's main thread. The page posts { id, cmd, ... } and gets { id, ok, ... } back.
   plan: build the problem, make the starting plan and the ranked moves.   look: everything the page shows for the first n moves. */
const PRESLOT_WORKER = (() => {
  const E = typeof PRESLOT !== 'undefined' ? PRESLOT : require('./engine.js');
  const MAX_TRIPS = 1200;
  let W = null;
  // Orders as they would be with more or less demand per family: lines are dropped or doubled up at random.
  function outlook(orders, items, growth) {
    if (!growth || !Object.values(growth).some(g => g !== 0)) return orders;
    const rnd = E.random(11), out = orders.map(o => ({ day: o.day, lines: [] })), byDay = new Map(); out.forEach((o, i) => { if (!byDay.has(o.day)) byDay.set(o.day, []); byDay.get(o.day).push(i); });
    orders.forEach((o, i) => { for (const ln of o.lines) { let f = 1 + (growth[items[ln[0]].family] || 0) / 100; for (let first = true; f > 0; f--, first = false) if (rnd() < f) { const list = byDay.get(o.day); out[first ? i : list[Math.floor(rnd() * list.length)]].lines.push(ln); } } });
    return out.filter(o => o.lines.length);
  }
  function plan({ data, building, rules, start, growth, locked, ms }, progress) {
    const slots = data.slots || E.slotsFromSettings(building), B = E.building(slots, building.depot), orders = outlook(data.orders, data.items, growth);
    const days = [...new Set(orders.map(o => o.day))].sort(), nCheck = days.length >= 4 ? Math.max(1, Math.min(3, Math.floor(days.length / 4))) : 0, cut = days[days.length - nCheck];
    const past = nCheck ? orders.filter(o => o.day < cut) : orders, check = nCheck ? orders.filter(o => o.day >= cut) : orders;
    const P = E.problem(B, data.items, past, rules, MAX_TRIPS), Q = E.problem(B, data.items, check, rules);
    const at = new Map(slots.map((s, i) => [s.id, i])), notes = [];
    let base, steps, unplaced = [];
    if (start === 'today') {
      base = Int32Array.from(data.items, it => it.slot && at.has(it.slot) ? at.get(it.slot) : -1);
      const seen = new Set(); base.forEach((l, s) => { if (l < 0) return; if (seen.has(l)) base[s] = -1; else seen.add(l); });
      const homeless = []; base.forEach((l, s) => { if (l < 0 && P.lines[s] + Q.lines[s] > 0) homeless.push(s); });
      if (homeless.length) {   // items without a slot get the best free one, so both plans carry the same work
        const used = new Set(base), near = E.access(P);
        for (const s of homeless.sort((a, b) => P.lines[b] - P.lines[a])) { let best = -1, bc = Infinity; for (let l = 0; l < slots.length; l++) if (!used.has(l) && E.fits(P, s, l)) { const c = P.lines[s] * near[l] * .25 + E.reachSec(P, s, l) + E.refillSec(P, s, l); if (c < bc) { bc = c; best = l; } } if (best >= 0) { base[s] = best; used.add(best); } else unplaced.push(s); }
        notes.push({ kind: 'homeless', n: homeless.length - unplaced.length });
      }
      const misfits = []; base.forEach((l, s) => { if (l >= 0 && !E.fits(P, s, l)) misfits.push(s); });
      if (misfits.length) notes.push({ kind: 'misfits', n: misfits.length, items: misfits.slice(0, 200) });
    } else { base = E.fill(P, 'abc'); base.forEach((l, s) => { if (l < 0) unplaced.push(s); }); }
    const free = start !== 'today', from = free ? E.fill(P, 'smart') : base, lock = new Set(locked || []);
    const r = E.improve(P, from, { free, locked: lock, ms: ms || 9000, tries: 16, progress });
    steps = free ? [] : r.steps;
    W = { B, P, Q, orders, slots, base, steps, best: free ? r.at : null, days, check: [...new Set(check.map(o => o.day))], free };
    const jb = E.judge(Q, base), curve = [];
    if (!free) { const N = steps.length, pts = new Set([0, N]); for (const k of [10, 25, 50, 75, 100, 150, 200, 300, 400, 600, 800, 1200, 1600, 2400, 3200]) if (k < N) pts.add(k); let work = 0, i = 0; for (const n of [...pts].sort((a, b) => a - b)) { for (; i < n; i++) work += steps[i].workMin; curve.push({ n, hours: work / 60, saved: jb.total - E.judge(Q, E.after(base, steps, n)).total }); } }
    const perItem = data.items.map((_, s) => [P.lines[s], P.units[s]]);
    return { slots, base, steps, curve, free, days, check: W.check, unseen: nCheck > 0, notes, unplaced, perItem, ms: r.ms, finished: r.finished, kinds: B.kinds.length };
  }
  function look({ n, manual, day }) {
    const { P, Q, base, steps, best, free } = W, at = free ? Int32Array.from(best) : E.after(base, steps, n), applied = [];
    if (manual && manual.length) { const who = new Map(); at.forEach((l, s) => { if (l >= 0) who.set(l, s); }); for (const [s, l] of manual) { const from = at[s], t = who.has(l) ? who.get(l) : -1; if (from === l || !E.fits(P, s, l) || (t >= 0 && !E.fits(P, t, from))) continue; at[s] = l; who.set(l, s); if (t >= 0) { at[t] = from; who.set(from, t); } else who.delete(from); applied.push([s, l]); } }
    const simDay = W.days.includes(day) ? day : W.check[W.check.length - 1];
    let D = Q; if (!W.check.includes(simDay)) { if (!W.dayP || W.dayP.day !== simDay) { W.dayP = { day: simDay, P: E.problem(W.B, P.items, W.orders.filter(o => o.day === simDay), P.rules) }; } D = W.dayP.P; }
    return { at, applied, day: simDay, today: E.judge(Q, base), plan: E.judge(Q, at), simToday: E.simulate(D, base, simDay), simPlan: E.simulate(D, at, simDay) };
  }
  // What each candidate slot would cost one item, for the slot inspector.
  function ask({ item, n, manual }) {
    const { P, base, steps, best, free, B } = W, at = free ? Int32Array.from(best) : E.after(base, steps, n);
    if (manual) for (const [s, l] of manual) { const t = at.indexOf(l), from = at[s]; at[s] = l; if (t >= 0 && t !== s) at[t] = from; }
    const cap = B.kinds.map(l => P.cap[item][B.shape[l]]);
    const ok = Uint8Array.from({ length: B.slots.length }, (_, l) => { const t = at.indexOf(l); return E.fits(P, item, l) && (t < 0 || t === item || E.fits(P, t, at[item])) ? 1 : 0; });
    return { ok, cap: B.slots.map((_, l) => cap[B.kind[l]]) };
  }
  const run = (m, progress) => m.cmd === 'plan' ? plan(m, progress) : m.cmd === 'look' ? look(m) : ask(m);
  return { run, plan, look, ask, outlook };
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

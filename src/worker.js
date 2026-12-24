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
  // Today's plan from the item list: a slot for every item, second slots where they are right beside the first. Items
  // without a slot get the best free one, so both plans carry the same work.
  function todays(P, Q, items, notes, unplaced) {
    const { slots } = P.B, nI = items.length, at = new Map(slots.map((s, i) => [s.id, i])), base = new Int32Array(2 * nI).fill(-1), seen = new Set(); items.forEach((it, s) => { if (it.slot && at.has(it.slot)) base[s] = at.get(it.slot); });
    each(base, (l, s) => { if (l < 0) return; if (seen.has(l)) base[s] = -1; else seen.add(l); });
    let apart = 0; items.forEach((it, s) => { if (!it.slot2 || base[s] < 0) return; const l = at.get(it.slot2); if (l != null && !seen.has(l) && P.B.beside[base[s]].includes(l)) { base[nI + s] = l; seen.add(l); } else apart++; }); if (apart) notes.push({ kind: 'apart', n: apart });
    const homeless = []; each(base, (l, s) => { if (l < 0 && P.lines[s] + Q.lines[s] > 0) homeless.push(s); });
    if (homeless.length) { const lost = house(P, base, homeless).lost; unplaced.push(...lost); notes.push({ kind: 'homeless', n: homeless.length - lost.length }); }
    const misfits = []; each(base, (l, s) => { if (l >= 0 && !E.fits(P, s, l)) misfits.push(s); }); if (misfits.length) notes.push({ kind: 'misfits', n: misfits.length, items: misfits.slice(0, 200) });
    return base;
  }
  // Gives each of these items the best free slot, busiest first. With `push`, one item may make room by moving to a free slot itself.
  function house(P, at, list, push, locked) {
    const nI = P.nI, nS = P.nS, who = new Int32Array(nS).fill(-1), near = E.access(P), cost = (s, l) => P.lines[s] * near[l] * .25 + E.reachSec(P, s, l) + E.refillSec(P, s, l), lost = [], pushed = []; at.forEach((l, s) => { if (l >= 0) who[l] = s % nI; });
    const bestFree = s => { let best = -1, bc = Infinity; for (let l = 0; l < nS; l++) if (who[l] < 0 && E.fits(P, s, l)) { const c = cost(s, l); if (c < bc) { bc = c; best = l; } } return best; };
    for (const s of list.sort((a, b) => P.lines[b] - P.lines[a])) {
      const l = bestFree(s); if (l >= 0) { at[s] = l; who[l] = s; continue; } let done = false;
      if (push) { const swaps = []; for (let q = 0; q < nS; q++) { const t = who[q]; if (t >= 0 && at[nI + t] < 0 && at[t] === q && !locked.has(t) && E.fits(P, s, q)) swaps.push([P.lines[t], q]); } swaps.sort((a, b) => a[0] - b[0]); for (const [, q] of swaps.slice(0, 200)) { const t = who[q], e = bestFree(t); if (e < 0) continue; at[t] = e; who[e] = t; at[s] = q; who[q] = s; pushed.push(t); done = true; break; } }
      if (!done) lost.push(s);
    }
    return { lost, pushed };
  }
  // Days with a normal amount of work. A Sunday with three orders says little about a plan.
  function fullDays(days, orders) { const n = new Map(days.map(d => [d, 0])); for (const o of orders) n.set(o.day, n.get(o.day) + o.lines.length); const mid = [...n.values()].sort((a, b) => a - b)[days.length >> 1], full = days.filter(d => n.get(d) >= mid * .4); return full.length >= 4 ? full : days; }
  // racks is { aisle: kind } for the aisles that get another kind of rack. From today's slots only the new plan has them;
  // from an empty building both plans do.
  function plan({ nightMin, data, building, racks, rules, start, growth, volume, locked, ms, prior, annealMs, lead }, progress) {
    const old = data.slots || E.slotsFromSettings(building), today = start === 'today', slots = racks && Object.keys(racks).length ? E.reRack(old, racks, building) : old, changed = today && slots.some((s, i) => s !== old[i]), B = E.building(slots, building.depot, building.cross), orders = outlook(data.orders, data.items, growth, volume);
    const days = [...new Set(orders.map(o => o.day))].sort(), nCheck = days.length >= 4 ? Math.max(1, Math.min(3, Math.floor(days.length / 4))) : 0, unseen = new Set(fullDays(days, orders).slice(-nCheck || Infinity));
    const past = nCheck ? orders.filter(o => !unseen.has(o.day)) : orders, check = nCheck ? orders.filter(o => unseen.has(o.day)) : orders, problems = B => [E.problem(B, data.items, past, rules, MAX_TRIPS), E.problem(B, data.items, check, rules)];
    const [P, Q] = problems(B), nI = data.items.length, notes = [], lock = new Set(locked || []); let base, from, now = { B, P, Q }, out = [], unplaced = [];
    if (today) {
      if (changed) { const B0 = E.building(old, building.depot, building.cross), [P0, Q0] = problems(B0); now = { B: B0, P: P0, Q: Q0 }; }
      base = from = todays(now.P, now.Q, data.items, notes, unplaced); E.useZones(now.P, base); E.useZones(now.Q, null, now.P);
      if (changed) {   // everything in an aisle that changes comes out and finds a place in the new building
        const at = new Map(slots.map((s, i) => [s, i])), to = Int32Array.from(old, s => at.get(s) ?? -1); from = Int32Array.from(base, l => l < 0 ? -1 : to[l]); each(from, (l, s) => { if (l < 0) { from[nI + s] = -1; if (base[s] >= 0) out.push(s); } });
        const r = house(P, from, [...out], true, lock); out.push(...r.pushed.filter(s => !out.includes(s))); unplaced = [...unplaced, ...r.lost]; if (r.lost.length) notes.push({ kind: 'crowded', n: r.lost.length });
      }
    } else { base = E.abc(P).at; from = rules.method === 'zones' ? base : E.fill(P, 'abc'); each(base, (l, s) => { if (l < 0) unplaced.push(s); }); }
    if (!today || changed) { E.useZones(P, from); E.useZones(Q, null, P); }
    const free = !today, big = Math.max(1, Math.min(3, nI / 3500));   // large files get more time
    const most = ms || big * 9000, mix = free ? annealMs || big * 2500 : 0, told = !!lead, search = (at, ms, annealMs) => E.improve(P, at, { free, room: free ? Math.ceil(E.ROOM * B.slots.length) : 0, locked: lock, loose: new Set(out), prior, ms, tries: 16, annealMs, progress }); let first = from, spent = 0;
    if (free && rules.method !== 'zones') {   // two starting points. With few orders per item it matters which, so both get a short try and the better one goes on. Someone who knows says which one leads
      if (lead) first = lead === 'abc' ? base : from;
      else { const tries = [['usual', from], ['abc', base]].map(([name, at]) => { const r = search(at, Math.min(most / 5, big * 1500), Math.min(mix / 5, big * 600)); return { name, ...r, total: E.judge(P, r.at).total }; }), won = tries[1].total < tries[0].total ? tries[1] : tries[0]; lead = won.name; first = won.at; spent = tries[0].ms + tries[1].ms; }
    }
    const r = search(first, most, Math.max(mix * .6, mix - big * 1200)); r.ms += spent;
    const steps = free ? [] : r.steps;
    W = { B, P, Q, now, orders, slots, base, from, steps, best: free ? r.at : null, days, check: [...new Set(check.map(o => o.day))], free };
    const jb = E.judge(now.Q, base), number = free && !told ? E.judge(Q, E.byNumber(P)) : null; let curve = [];
    if (!free) { const N = steps.length, pts = new Set([0, N]); for (const k of [10, 25, 50, 75, 100, 150, 200, 300, 400, 600, 800, 1200, 1600, 2400, 3200]) if (k < N) pts.add(k); let work = 0, i = 0; for (const n of [...pts].sort((a, b) => a - b)) { for (; i < n; i++) work += steps[i].workMin; curve.push({ n, hours: work / 60, saved: jb.total - E.judge(Q, E.after(from, steps, n)).total }); } if (nightMin > 0) curve = joined(curve, nights({ nightMin }).points); }
    const perItem = data.items.map((_, s) => [P.lines[s], P.units[s]]), moveOut = out.reduce((a, s) => a + Math.max(rules.moveMin[base[s] >= 0 ? now.B.slots[base[s]].type : 'pallet'], from[s] >= 0 ? rules.moveMin[slots[from[s]].type] : 0), 0) / 60;
    return { slots, base, from: free ? base : from, steps, out, moveOut, changed, old: changed ? old : null, curve, free, days, check: W.check, unseen: nCheck > 0, notes, unplaced, perItem, zones: P.zones, zones0: now.P.zones, ms: r.ms, lead, number: number && number.total, finished: r.finished, kinds: B.kinds.length };
  }
  // What the plan saves at the end of every night, and with a quarter of the moves. With very many nights it stops in time.
  function nights({ nightMin }) {
    const { Q, now, base, from, steps } = W, ends = new Set([Math.round(steps.length / 4)]), points = [], t0 = Date.now(), before = E.judge(now.Q, base).total, hours = [0]; let m = Infinity; steps.forEach((s, i) => { hours.push(hours[i] + s.workMin / 60); if (m + s.workMin > nightMin) { if (i) ends.add(i); m = 0; } m += s.workMin; });
    for (const n of [...ends].sort((a, b) => a - b)) { if (Date.now() - t0 > 400) break; points.push({ n, hours: hours[n], saved: before - E.judge(Q, E.after(from, steps, n)).total }); } return { points };
  }
  const joined = (a, b) => [...new Map([...a, ...b].map(p => [p.n, p])).values()].sort((x, y) => x.n - y.n);
  function look({ n, manual, day }) {
    const { P, Q, now, base, from: first, steps, best, free } = W, at = free ? Int32Array.from(best) : E.after(first, steps, n), applied = [];
    if (manual && manual.length) { const who = new Map(); at.forEach((l, s) => { if (l >= 0) who.set(l, s % P.nI); }); for (const [s, l] of manual) { const from = at[s], t = who.has(l) ? who.get(l) : -1; if (from === l || at[P.nI + s] >= 0 || (t >= 0 && at[P.nI + t] >= 0) || !E.fits(P, s, l) || (t >= 0 && !E.fits(P, t, from))) continue; at[s] = l; who.set(l, s); if (t >= 0) { at[t] = from; who.set(from, t); } else who.delete(from); applied.push([s, l]); } }
    const simDay = W.days.includes(day) ? day : W.check[W.check.length - 1];
    let D = Q, D0 = now.Q; if (!W.check.includes(simDay)) { if (!W.dayP || W.dayP.day !== simDay) { const list = W.orders.filter(o => o.day === simDay), one = (B, like) => E.useZones(E.problem(B, P.items, list, P.rules), null, like), P1 = one(W.B, P); W.dayP = { day: simDay, P: P1, P0: now.B === W.B ? P1 : one(now.B, now.P) }; } D = W.dayP.P; D0 = W.dayP.P0; }
    return { at, applied, day: simDay, today: E.judge(now.Q, base), plan: E.judge(Q, at), simToday: E.simulate(D0, base, simDay), simPlan: E.simulate(D, at, simDay), apart: free ? apartOf(P, at) : 0 };
  }
  const apartOf = (P, at) => Math.max(0, E.reserve(P, at, P.rules.stockDays) - E.above(P.B.slots));   // reserve pallets that do not fit above the pick slots
  // A quick look at many buildings, each filled the simple way and judged on a few hundred trips. Good enough to tell which are worth a plan.
  let seen = null;
  function rough({ data, list, rules, growth, volume }) {
    const key = JSON.stringify([growth, volume]); if (!seen || seen.data !== data || seen.key !== key) seen = { data, key, orders: outlook(data.orders, data.items, growth, volume) };
    return { list: list.map(b => { const slots = E.slotsFromSettings(b), B = E.building(slots, b.depot, b.cross), P = E.problem(B, data.items, seen.orders, rules, 300), at = E.fill(P, 'abc'); let lost = 0; for (let s = 0; s < P.nI; s++) if (at[s] < 0) lost++; return { cost: E.judge(E.useZones(P, at), at).cost, frame: E.bayPrices(slots, rules), area: E.areaOf(B), apart: apartOf(P, at), slots: slots.length, lost }; }) };
  }
  // What re-slotting the whole running building by sales would do instead: how many items move, for how many hours, and what it saves a day.
  function rank() {
    const { now, base, free } = W, { B, P, Q } = now, { nI } = P, min = P.rules.moveMin, zones = P.zones; if (free) return null;
    const { at, lost } = E.abc(P, Array.from({ length: nI }, (_, s) => base[s] >= 0 ? B.slots[base[s]].type : null)), a = E.judge(Q, base); E.useZones(Q, null, P); const b = E.judge(Q, at); P.zones = Q.zones = zones; let moves = 0, work = 0;
    for (let s = 0; s < nI; s++) if (at[s] >= 0 && at[s] !== base[s]) { moves++; work += Math.max(min[B.slots[at[s]].type], base[s] >= 0 ? min[B.slots[base[s]].type] : 0); }
    return lost > base.subarray(0, nI).filter(l => l < 0).length ? null : { moves, hours: work / 60, saved: a.total - b.total, walk: a.sec.walk - b.sec.walk, refill: a.sec.refill - b.sec.refill };
  }
  // How a plan holds up on a busier day: when the crew finishes, and the smallest crew that finishes inside the shift.
  // Not for zones: a zone plan is made for one crew size, and another crew needs another plan.
  // side 0 is the starting plan, side 1 the new one.
  function busy({ at, volume, side }) {
    const { P, Q } = side ? W : W.now, day = W.check[W.check.length - 1], limit = P.rules.shiftHours * 3600, most = 60, end = n => E.simulate(Q, at, day, { quiet: true, volume, pickers: n }).end;
    let lo = 1, hi = most, need = null;
    if (!P.zones && end(hi) <= limit) { while (lo < hi) { const m = lo + hi >> 1; if (end(m) <= limit) hi = m; else lo = m + 1; } need = lo; }
    return { end: end(P.rules.pickers), need, most, orders: Math.round(volume * W.orders.filter(o => o.day === day).length) };
  }
  // The most orders a day the crew can finish inside the shift, as a multiple of the check day.
  function limitOf({ at, side }) {
    const { P, Q } = side ? W : W.now, day = W.check[W.check.length - 1], limit = P.rules.shiftHours * 3600, ends = v => E.simulate(Q, at, day, { quiet: true, volume: v }).end; let lo = 0, hi = 1; while (hi < 8 && ends(hi) <= limit) { lo = hi; hi *= 1.5; }
    for (let i = 0; i < 7; i++) { const m = (lo + hi) / 2; if (ends(m) <= limit) lo = m; else hi = m; } return { most: lo, orders: Math.round(lo * W.orders.filter(o => o.day === day).length) };
  }
  // The slots one item could take in the plan on screen, swapping with whoever is there.
  function ask({ item, at }) {
    const { P, B } = W, who = new Int32Array(B.slots.length).fill(-1); at.forEach((l, s) => { if (l >= 0) who[l] = s % P.nI; });
    return { ok: Uint8Array.from(who, (t, l) => E.fits(P, item, l) && (t < 0 || t === item || (at[P.nI + t] < 0 && E.fits(P, t, at[item]))) ? 1 : 0) };
  }
  // Where one item could go: the best slot of every kind of rack for it, and what each costs in seconds a day against the
  // slot it has in the plan on screen. Whoever sits there now takes the item's slot. Also what it is ordered with.
  function where({ item: s, at }) {
    const { P, B, orders } = W, nI = P.nI, who = new Int32Array(B.slots.length).fill(-1), near = E.access(P); at.forEach((l, i) => { if (l >= 0) who[l] = i % nI; });
    const from = at[s], paper = (i, l) => E.reachSec(P, i, l) + E.refillSec(P, i, l) + P.lines[i] * near[l] * .25, kinds = {}, now = E.judge(P, at).total;
    const free = [...near.keys()].filter(l => l !== from && E.fits(P, s, l) && (who[l] < 0 || from >= 0 && at[nI + who[l]] < 0 && E.fits(P, who[l], from)));
    for (const l of free) { const t = who[l]; (kinds[B.slots[l].type] = kinds[B.slots[l].type] || []).push([paper(s, l) + (t >= 0 ? paper(t, from) - paper(t, l) : 0), l]); }
    const best = [];
    for (const type in kinds) {
      let top = null; for (const [, l] of kinds[type].sort((a, b) => a[0] - b[0]).slice(0, 10)) { const to = Int32Array.from(at), t = who[l]; to[s] = l; to[nI + s] = -1; if (t >= 0) to[t] = from; const j = E.judge(P, to), d = j.total - now; if (!top || d < top.sec) top = { type, slot: l, swap: t, sec: d, reach: E.reachSec(P, s, l), refill: E.refillSec(P, s, l), refills: E.refills(P, s, l) }; }
      best.push(top);
    }
    const no = E.KINDS.filter(t => !kinds[t] && B.aisles.some(a => a.type === t) && !(from >= 0 && B.slots[from].type === t)), ordered = new Map(); let mine = 0;
    for (const o of orders) if (o.lines.some(l => l[0] === s)) { mine++; for (const [t] of o.lines) if (t !== s) ordered.set(t, (ordered.get(t) || 0) + 1); }
    const share = new Float64Array(nI); for (const o of orders) for (const [t] of o.lines) share[t]++;
    const mates = [...ordered].filter(([, n]) => n >= 3 && n / mine >= .04).map(([t, n]) => ({ item: t, n, share: n / mine, lift: n * orders.length / (mine * share[t]) })).filter(m => m.lift > 1.5).sort((a, b) => b.n * Math.min(b.lift, 6) - a.n * Math.min(a.lift, 6)).slice(0, 4);
    let closer = 0; if (from >= 0) for (const v of near) if (v < near[from]) closer++;
    return { item: s, best: best.sort((a, b) => a.sec - b.sec), no, mates, orders: mine, days: W.days.length, closer: from >= 0 ? closer / near.length : 1 };
  }
  // How sure the savings are: seconds saved on every day on its own, and what is left of them when some of the items swap
  // their sales with others, as they do over the months. The plans stay as they are.
  const DAYS = 40, SWAPS = [.1, .2, .3, .5];
  function sure({ at }) {
    const { P, now, base, orders } = W, seen = new Set(W.check), list = W.days.slice(-DAYS), byDay = new Map(list.map(d => [d, []])); for (const o of orders) if (byDay.has(o.day)) byDay.get(o.day).push(o);
    const both = (part, max) => { const one = (B, like) => E.useZones(E.problem(B, P.items, part, P.rules, max), null, like), b = one(W.B, P), a = now.B === W.B ? b : one(now.B, now.P); return [E.judge(a, base), E.judge(b, at)]; };
    const days = list.map(day => { const [a, b] = both(byDay.get(day)); return { day, check: seen.has(day), lines: a.lines, today: a.total, plan: b.total }; });
    const part = orders.filter(o => seen.has(o.day)), sold = [...P.lines.keys()].filter(s => P.lines[s] > 0), drift = SWAPS.map(share => {
      let today = 0, plan = 0; for (const seed of [1, 2, 3]) {
        const rnd = E.random(seed * 97), pick = sold.map(s => [rnd(), s]).sort((x, y) => x[0] - y[0]).slice(0, Math.round(sold.length * share)).map(x => x[1]), to = Int32Array.from(P.items.keys()); pick.forEach((s, i) => { to[s] = pick[(i + 1) % pick.length]; });
        const [a, b] = both(part.map(o => ({ day: o.day, lines: o.lines.map(([s, q]) => [to[s], q]) })), MAX_TRIPS); today += a.total / 3; plan += b.total / 3; } return { share, saved: today - plan }; }), [a, b] = both(part, MAX_TRIPS);
    return { days, drift, saved: a.total - b.total };
  }
  // Did the moves work: the orders since, day by day, on the slots of now and on the ones from before. `was` has the slots
  // of every moved item from before, as [item, slot, second slot].
  function proof({ orders, was }) {
    const { now, P } = W, days = [...new Set(orders.map(o => o.day))].sort(), full = new Set(fullDays(days, orders)), make = part => E.useZones(E.problem(now.B, P.items, part, P.rules), null, now.P), all = make(orders), old = [...P.items]; for (const [s, slot, slot2] of was) if (old[s]) old[s] = { ...old[s], slot, slot2 };
    const before = todays(all, all, old, [], []), after = todays(all, all, P.items, [], []), byDay = new Map(days.map(d => [d, []])); for (const o of orders) byDay.get(o.day).push(o);
    const list = days.slice(-DAYS).map(day => { const D = make(byDay.get(day)), a = E.judge(D, before), b = E.judge(D, after); return { day, full: full.has(day), lines: a.lines, was: a.total, now: b.total }; }), count = list.filter(d => d.full), mean = f => count.reduce((a, d) => a + f(d), 0) / count.length;
    return { days: list, saved: mean(d => d.was - d.now), lines: mean(d => d.lines) };
  }
  // The seconds for each line with which the starting plan runs at a given number of lines per picker hour.
  function match({ rate }) {
    const { Q } = W.now, { base } = W, at = pickSec => { const rules = { ...Q.rules, pickSec }; return E.judge({ ...Q, rules, waitK: .5 * (pickSec + 2 * rules.unitSec) }, base).rate; }; let lo = 0, hi = 600; if (at(lo) < rate) return { pickSec: null, most: at(lo) }; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (at(m) > rate) lo = m; else hi = m; } return { pickSec: Math.round(hi * 10) / 10 };
  }
  const run = (m, progress) => m.cmd === 'plan' ? plan(m, progress) : ({ look, rough, ask, where, rank, busy, limitOf, sure, match, nights, proof })[m.cmd](m);
  return { run, plan, look, rough, ask, where, busy, limitOf, sure, match, nights, proof, joined, outlook };
})();
if (typeof module !== 'undefined') module.exports = PRESLOT_WORKER;
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  let kept = null;
  self.onmessage = e => {
    const m = e.data; if (m.data) kept = m.data; else if (m.cmd === 'plan' || m.cmd === 'rough') m.data = kept;
    try { self.postMessage({ id: m.id, ok: true, ...PRESLOT_WORKER.run(m, steps => self.postMessage({ id: m.id, progress: steps })) }); }
    catch (err) { self.postMessage({ id: m.id, ok: false, error: err && err.message || String(err) }); }
  };
}

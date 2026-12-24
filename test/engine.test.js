const test = require('node:test'), assert = require('node:assert/strict');
const E = require('../src/engine.js'), W = require('../src/worker.js'), SAMPLE = require('../src/sample.js');
const small = { ...E.BUILDING, racks: ['pallet', 'pallet', 'flow', 'flow', 'shelf'], bays: 6, hazmatBays: 1 };
const rules = o => ({ ...E.RULES, ...o });

function tiny(seed, over = {}, nItems = 60, nOrders = 90) {   // a small random warehouse
  const r = E.random(seed), slots = E.slotsFromSettings(small), B = E.building(slots, small.depot);
  const items = Array.from({ length: nItems }, (_, i) => ({ id: 'I' + i, name: 'Item ' + i, family: 'F' + i % 3, l: 8 + r() * 6, w: 6 + r() * 5, h: 5 + r() * 6, wt: 3 + r() * 45, perPallet: 40, zone: '', fragile: r() < .2, alike: i % 10 < 2 ? 'G' + (i / 10 | 0) : '', slot: '' }));
  const orders = Array.from({ length: nOrders }, (_, i) => ({ id: 'O' + i, day: 'day ' + i % 3, lines: [...new Set(Array.from({ length: 1 + r() * 6 | 0 }, () => r() * r() * nItems | 0))].map(s => [s, 1 + (r() * 4 | 0)]) }));
  const P = E.problem(B, items, orders, rules(over)); return { P, B, slots, items, orders };
}
const valid = (P, at) => { const seen = new Set(); at.forEach((l, s) => { if (l < 0) return; assert.ok(!seen.has(l), 'two items in one slot'); seen.add(l); assert.ok(E.fits(P, s % P.nI, l), 'a limit is broken'); if (s >= P.nI) assert.ok(P.B.beside[at[s - P.nI]].includes(l), 'a second slot is not beside the first'); }); };

test('the route a picker walks is as long as the length the optimizer uses', () => {
  for (const routing of ['short', 's', 'return']) { const { P } = tiny(3, { routing }), at = E.fill(P, 'abc'), feet = E.router(P);
    for (const t of P.trips) { const pts = E.route(P, t, at); let d = 0; for (let i = 1; i < pts.length; i++) d += Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y); assert.ok(Math.abs(d - feet(t, at)) < .05, `${routing}: ${d} and ${feet(t, at)}`); assert.equal(pts.filter(p => p.pick).length, t.items.length); } }
});
test('with a cross-aisle in the middle, people change aisles there and the lengths still match', () => {
  for (const routing of ['short', 's', 'return']) for (const method of ['cart', 'zones']) for (const cross of [1, 2, 3, 5]) {
    const { P: old, slots, items, orders } = tiny(3, { routing, method, pickers: 3 }), B = E.building(slots, small.depot, cross), P = E.problem(B, items, orders, old.rules), at = E.fill(P, 'abc'); E.useZones(P, at); E.useZones(old, at, P); assert.equal(B.length, old.B.length + 14); assert.equal(B.midY, cross * 8 + 7);
    const feet = E.router(P), before = E.router(old), walks = [-7, B.midY, B.length + 7, B.depot.y], Z = P.zones;
    for (const t of P.trips) { const total = feet(t, at), part = Z && [...feet.part], legs = Z ? [...part.keys()].filter(z => part[z]) : [0]; let sum = 0, picked = 0, aisles = 0;
      for (const z of legs) { const pts = Z ? E.route(P, t, at, Z, z) : E.route(P, t, at); picked += pts.filter(p => p.pick).length; aisles += new Set(pts.filter(p => p.pick).map(p => p.x)).size; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y); sum += dx + dy; if (dx > .01) assert.ok(dy < .01 && walks.some(y => Math.abs(y - a.y) < .01), `${routing}: through the racks at ${a.y}`); } }
      assert.ok(Math.abs(sum + (Z ? legs.length * P.rules.passSec * E.SPEED : 0) - total) < .05, `${routing} ${method}: ${sum} and ${total}`); assert.equal(picked, t.items.length); if (routing === 'short') assert.ok(total <= before(t, at) + 28 * aisles + .05); } }
});
test('a cross-aisle saves walking in a long building, and no item is spread over both sides of it', () => {
  const d = SAMPLE.build(), slots = E.slotsFromSettings(E.BUILDING), walk = cross => { const P = E.problem(E.building(slots, .5, cross), d.items, d.orders.slice(0, 1500), rules()), at = E.fill(P, 'abc'), feet = E.router(P); return P.trips.reduce((a, t) => a + feet(t, at), 0); }; assert.ok(walk(8) < .95 * walk(0));
  const B = E.building(slots, .5, 8); B.beside.forEach((list, l) => list.forEach(m => assert.equal(B.y[l] > B.midY, B.y[m] > B.midY))); for (const odd of [0, 16, 99, -3, NaN, undefined]) assert.equal(E.building(slots, .5, odd).length, 128);
  const r = W.plan({ data: d, building: { ...E.BUILDING, cross: 8 }, rules: E.RULES, start: 'today', growth: {}, volume: 100, locked: [], ms: 1500 }); assert.ok(r.steps.length > 0 && !r.unplaced.length);
});
test('pallet racks hold reserve above the pick slots, and what does not fit is counted', () => {
  const one = (type, levels = 1, bays = 1) => E.slotsFromSettings({ ...E.BUILDING, racks: [type], bays, hazmatBays: 0, levels: { ...E.BUILDING.levels, [type]: levels } }); assert.equal(E.above(one('pallet')), 8); assert.equal(E.above(one('pallet', 2)), 4); assert.equal(E.above(one('double', 1, 3)), 48); for (const t of ['lane', 'deck', 'flow', 'shelf', 'bins']) assert.equal(E.above(one(t)), 0);   // two sides, two pallets wide, two levels up
  assert.deepEqual(E.place(E.RULES), { area: 12, rack: E.RULES.bayCost.pallet / 6 }); const { P } = tiny(4), at = E.fill(P, 'abc'); let was = 0; assert.equal(E.reserve(P, at, 0), 0); for (const days of [5, 28, 90]) { const n = E.reserve(P, at, days); assert.ok(n >= was); was = n; }
  const s = P.lines.reduce((b, v, i) => v > P.lines[b] ? i : b, 0), held = P.cap[s][P.B.shape[at[s]]], none = Int32Array.from(at).fill(-1), only = Int32Array.from(none); only[s] = at[s]; assert.equal(E.reserve(P, none, 28) - E.reserve(P, only, 28), Math.ceil(P.units[s] * 28 / 40) - Math.ceil(Math.max(0, P.units[s] * 28 - held) / 40));
});
test('a quick look at a building agrees with its plan, and a new building keeps 5% of its slots free', () => {
  const data = SAMPLE.build(), at = { data, rules: E.RULES, growth: {}, volume: 100 }, list = [E.BUILDING, { ...E.BUILDING, bays: 20 }, { ...E.BUILDING, racks: ['pallet', 'pallet', 'shelf', 'shelf', 'shelf', 'shelf', 'shelf'] }], r = W.rough({ ...at, list }).list; assert.equal(r[0].lost, 0); assert.ok(r[1].area > r[0].area && r[1].frame > r[0].frame && r[1].apart < r[0].apart); assert.ok(r[2].apart > r[0].apart);
  const b = { ...E.BUILDING, racks: [...Array(6).fill('pallet'), 'shelf', 'shelf'], levels: { ...E.BUILDING.levels, shelf: 5 }, bays: 20 }, p = W.plan({ ...at, building: b, start: 'empty', locked: [], ms: 2500, annealMs: 500, lead: 'usual' }), look = W.look({ n: 0, manual: [] }), full = look.at.filter(l => l >= 0).length, q = W.rough({ ...at, list: [b] }).list[0];
  assert.ok(full > data.items.length && full <= p.slots.length - Math.ceil(.05 * p.slots.length)); assert.ok(Math.abs(q.cost / look.plan.cost - 1) < .25); assert.ok(Math.abs(q.apart - look.apart) < .1 * q.apart);
});
test('the shortest-way rule is never longer than the simple rules', () => {
  const a = ['short', 's', 'return'].map(routing => { const { P } = tiny(5, { routing }), at = E.fill(P, 'abc'), feet = E.router(P); return P.trips.map(t => feet(t, at)); });
  a[0].forEach((v, i) => { assert.ok(v <= a[1][i] + .01); assert.ok(v <= a[2][i] + .01); });
});
test('moves can be done in order, keep every limit, and save what they say', () => {
  const { P } = tiny(8, { horizonDays: 400 }), start = E.fill(P, 'abc'), r = E.improve(P, start, { ms: 4000 }); assert.ok(r.steps.length > 3); valid(P, start); valid(P, r.at);
  let at = start, before = E.judge(P, at);
  for (const m of r.steps) { assert.equal(at[m.item], m.from); assert.equal(at.indexOf(m.to), m.swap); if (m.second && m.swap >= 0) assert.equal(at.indexOf(m.swapTo), -1); at = E.after(at, [m], 1); valid(P, at); const now = E.judge(P, at); assert.ok(Math.abs(before.total - now.total - m.gain) < .05, `said ${m.gain}, saved ${before.total - now.total}`); before = now; }
  assert.deepEqual([...at], [...r.at]);
});
test('no listed move takes longer to pay back than allowed', () => {
  const { P } = tiny(9, { horizonDays: 60 }), start = E.fill(P, 'abc'), r = E.improve(P, start, { ms: 4000 }); for (const m of r.steps) assert.ok(m.score > 0);
});
test('fast sellers get a second slot only when it saves work, and it halves their refills', () => {
  const { P } = tiny(8, { horizonDays: 400 }), start = E.fill(P, 'abc'), r = E.improve(P, start, { ms: 4000 }), m = r.steps.find(x => x.second); assert.ok(m, 'the test case has one'); for (const x of r.steps.filter(y => y.second)) assert.ok(x.score > 0);
  const lone = Int32Array.from(start), wide = Int32Array.from(start); lone.fill(-1); lone[m.item] = m.from; wide.set(lone); wide[P.nI + m.item] = m.to; assert.ok(Math.abs(E.judge(P, wide).refills * 2 - E.judge(P, lone).refills) < 1e-6);
  const off = E.improve({ ...P, rules: { ...P.rules, secondSlots: false } }, start, { ms: 4000 }); assert.ok(!off.steps.some(x => x.second));
});
const zoned = (seed, over, ...n) => { const t = tiny(seed, { method: 'zones', pickers: 3, ...over }, ...n), at = E.fill(t.P, 'abc'); E.useZones(t.P, at); return { ...t, at }; };
test('zones share out every aisle once, and no other cut has a lighter busiest zone', () => {
  const { P, B, at } = zoned(6), Z = P.zones; assert.equal(Z.n, 3); assert.equal(Z.first[0], 0); assert.equal(Z.last[2], B.aisles.length - 1); for (let z = 1; z < 3; z++) assert.equal(Z.first[z], Z.last[z - 1] + 1);
  const one = E.zonesFor(P, at, B.aisles.length); assert.equal(one.n, 5); assert.equal(E.zonesFor(P, at, 40).n, 5, 'never more zones than aisles');
  const alone = B.aisles.map((_, a) => { const only = Int32Array.from(at, l => l >= 0 && B.aisle[l] === a ? l : -1), j = E.judge({ ...P, zones: one }, only); return j.zones[a]; }), cost = cuts => Math.max(...cuts.slice(1).map((c, i) => alone.slice(cuts[i], c).reduce((a, b) => a + b, 0)));
  let best = Infinity; for (let a = 1; a < 4; a++) for (let b = a + 1; b < 5; b++) best = Math.min(best, cost([0, a, b, 5])); assert.ok(cost([0, Z.first[1], Z.first[2], 5]) <= best * 1.06);
});
test('in zones, the walk is as long as the optimizer thinks and nobody leaves their aisles', () => {
  for (const routing of ['short', 's', 'return']) { const { P, at } = zoned(3, { routing }), feet = E.router(P), Z = P.zones;
    for (const t of P.trips) { const total = feet(t, at), part = [...feet.part]; let sum = 0; for (let z = 0; z < Z.n; z++) { if (!part[z]) continue; const pts = E.route(P, t, at, Z, z); let d = 0; for (let i = 1; i < pts.length; i++) d += Math.abs(pts[i].x - pts[i - 1].x) + Math.abs(pts[i].y - pts[i - 1].y); assert.ok(Math.abs(d + P.rules.passSec * E.SPEED - part[z]) < .05); sum += part[z]; } assert.ok(Math.abs(sum - total) < .05); } }
});
test('in zones, moves keep every limit, save what they say and even out the work', () => {
  const { P, at: start } = zoned(8, { horizonDays: 400 }), r = E.improve(P, start, { ms: 4000 }); assert.ok(r.steps.length > 3); valid(P, r.at); let at = start, before = E.judge(P, at); const first = before;
  for (const m of r.steps) { at = E.after(at, [m], 1); const now = E.judge(P, at); assert.ok(Math.abs(before.total - now.total - m.gain) < .05, `said ${m.gain}, saved ${before.total - now.total}`); before = now; }
  assert.ok(before.sec.wait < first.sec.wait);
});
test('the zone day picks every line, one person to a zone, and waits about as long as estimated', () => {
  const { P, B, at } = zoned(4, { trucks: 1 }, 60, 600), r = E.simulate(P, at, 'day 1'), j = E.judge({ ...P, trips: P.trips.filter(t => t.day === 'day 1'), days: 1, walkDays: 1, lines: P.lines, units: P.units }, at); assert.equal(r.lines, P.trips.filter(t => t.day === 'day 1').reduce((a, t) => a + t.lines, 0)); assert.equal(r.paths.length, 3);
  r.paths.forEach((p, z) => { for (let i = 0; i < p.length; i += 4) { if (i) assert.ok(p[i] >= p[i - 4] - .01); if (p[i + 3] === 1 && p[i + 2] > 0) { const a = B.aisles.findIndex(q => Math.abs(q.x - p[i + 1]) < .01); assert.equal(P.zones.of[a], z); } } });
  for (let i = 0; i < r.belt.length; i += 4) assert.ok(r.belt[i + 2] >= r.belt[i]); assert.ok(Math.abs(r.wait - j.sec.wait) < .12 * r.work, `${r.wait} against ${j.sec.wait}`);
});
test('locked items stay put', () => {
  const { P } = tiny(8, { horizonDays: 400 }), start = E.fill(P, 'abc'), free = E.improve(P, start, { ms: 4000 }), locked = new Set(free.steps.slice(0, 4).flatMap(m => [m.item, m.swap]).filter(s => s >= 0)), r = E.improve(P, start, { ms: 4000, locked }); for (const s of locked) assert.equal(r.at[s], start[s]);
});
test('the optimizer gets within 2% of the best of every possible plan', () => {
  // 7 items in 7 slots spread over the building: 5,040 plans, all tried
  const { B, slots, items, orders } = tiny(12, {}, 7, 40), some = [0, 9, 23, 30, 60, 85, 118].filter(l => slots[l]), keep = E.building(some.map(l => slots[l]), .5), P = E.problem(keep, items.map(i => ({ ...i, wt: 5 })), orders, rules({ heavyFirst: false, separateAlikes: false })); void B;
  let best = Infinity; const go = (at, left) => { if (!left.length) { best = Math.min(best, E.judge(P, Int32Array.from(at)).total); return; } left.forEach((l, i) => { if (E.fits(P, at.length, l)) go([...at, l], left.filter((_, j) => j !== i)); }); }; go([], some.map((_, i) => i));
  const got = E.judge(P, E.improve(P, E.fill(P, 'smart'), { free: true, ms: 3000, floor: .001 }).at).total; assert.ok(got <= best * 1.02, `${got} against ${best}`);
});
test('the simulated day picks every line and never puts two pickers in one bay', () => {
  const { P, B } = tiny(4, { pickers: 6, trucks: 1 }, 60, 300), at = E.fill(P, 'smart'), r = E.simulate(P, at, 'day 1'); const want = P.trips.filter(t => t.day === 'day 1').reduce((a, t) => a + t.lines, 0); assert.equal(r.lines, want);
  const busy = []; for (const p of r.paths) for (let i = 0; i + 4 < p.length; i += 4) { assert.ok(p[i + 4] >= p[i] - .01); if (p[i + 3] === 1) { const a = B.aisles.findIndex(q => Math.abs(q.x - p[i + 1]) < .01); busy.push([a * B.bays + Math.floor(p[i + 2] / 8), p[i], p[i + 4]]); } }
  busy.sort((a, b) => a[0] - b[0] || a[1] - b[1]); for (let i = 1; i < busy.length; i++) if (busy[i][0] === busy[i - 1][0]) assert.ok(busy[i][1] >= busy[i - 1][2] - .02, 'two pickers in one bay');
  assert.ok(Math.abs(r.walk + r.pick + r.wait + r.setup - r.work) < .01);
  const k = r.stock, first = new Set(); for (let i = 0; i < k.length; i += 3) { assert.ok(k[i + 2] >= 0 && k[i + 2] <= 1); if (i) assert.ok(k[i] >= k[i - 3]); if (k[i] < 0) first.add(k[i + 1]); } assert.equal(first.size, at.filter(l => l >= 0).length, 'every filled slot starts with stock'); assert.ok(r.refills > 0); let full = 0; for (let i = 0; i < k.length; i += 3) if (k[i] > 0 && k[i + 2] === 1) full++; assert.equal(full, r.refills);
});
test('capacity respects size, weight and the one-high flow lanes', () => {
  const item = { l: 12, w: 10, h: 8, wt: 20, perPallet: 0 }; assert.equal(E.capacity(item, { type: 'flow', w: 46, d: 96, h: 19, maxW: 450 }), 22); assert.equal(E.capacity({ ...item, wt: 1 }, { type: 'flow', w: 46, d: 96, h: 19, maxW: 450 }), 32); assert.equal(E.capacity({ ...item, h: 25 }, { type: 'shelf', w: 46, d: 34, h: 16, maxW: 300 }), 0); assert.equal(E.capacity({ ...item, perPallet: 60 }, { type: 'pallet', w: 46, d: 48, h: 60, maxW: 2200 }), 60);
});
test('the sample plan beats today on days it has not seen, in both starting points', () => {
  const data = SAMPLE.build(), base = { data, building: E.BUILDING, rules: E.RULES, ms: 12000 };
  const p = W.plan({ ...base, start: 'today' }), l = W.look({ n: p.steps.length, manual: [], day: null }); assert.ok(p.unseen); assert.equal(p.notes.length, 0); assert.ok(l.plan.total < l.today.total * .97, `${l.plan.total} against ${l.today.total}`); valid({ ...E.problem(E.building(p.slots), data.items, data.orders, E.RULES) }, l.at);
  assert.ok(Math.abs(l.simPlan.rate / l.plan.rate - 1) < .06, 'the simulation and the estimate agree');
  const e = W.plan({ ...base, start: 'empty' }), k = W.look({ n: 0, manual: [], day: null }); assert.equal(e.unplaced.length, 0); assert.ok(k.plan.total < k.today.total * .97);
});
test('a busier day takes longer, and more pickers finish it sooner', () => {
  const { P } = tiny(4, { pickers: 4 }, 60, 300), at = E.fill(P, 'smart'), end = o => E.simulate(P, at, 'day 1', { quiet: true, ...o }).end; assert.equal(end({}), E.simulate(P, at, 'day 1').end); assert.ok(end({ volume: 1.5 }) > end({}) * 1.3); assert.ok(end({ volume: 2 }) > end({ volume: 1.5 })); assert.ok(end({ pickers: 8 }) < end({}));
});
test('order volume adds whole orders to every day', () => {
  const { items, orders } = tiny(2, {}, 60, 600), up = W.outlook(orders, items, {}, 150), down = W.outlook(orders, items, {}, 50), per = (list, d) => list.filter(o => o.day === d).length; assert.ok(Math.abs(up.length / orders.length - 1.5) < .06); assert.ok(Math.abs(down.length / orders.length - .5) < .06); for (const d of ['day 0', 'day 1', 'day 2']) assert.ok(per(up, d) > per(orders, d)); const known = new Set(orders); assert.ok(up.every(o => known.has(o))); assert.equal(W.outlook(orders, items, {}, 100), orders);
});
test('a second slot from the file counts when it is beside the first, and is refilled half as often', () => {
  const { items, orders, slots } = tiny(15, {}, 60, 200), i = slots.findIndex(s => s.type === 'flow' && s.pos === 0), j = slots.findIndex(s => s.type === 'flow' && s.pos === 1 && s.aisle === slots[i].aisle && s.bay === slots[i].bay && s.side === slots[i].side && s.level === slots[i].level), far = slots.findIndex(s => s.type === 'flow' && s.bay === slots[i].bay + 3);
  const small1 = { ...items[0], l: 10, w: 8, h: 6, wt: 8, zone: '' }, run = slot2 => { const data = { items: [{ ...small1, slot: slots[i].id, slot2 }, ...items.slice(1)], orders, slots: null }, p = W.plan({ data, building: small, rules: rules({}), start: 'today', ms: 200 }); return { p, r: W.look({ n: 0, manual: [], day: null }).today }; };
  const one = run(''), two = run(slots[j].id), bad = run(slots[far].id); assert.equal(two.p.base[60], j); assert.equal(two.r.wide, 1); assert.ok(two.r.refills < one.r.refills); assert.equal(bad.p.base[60], -1); assert.equal(bad.p.notes.find(n => n.kind === 'apart').n, 1);
});
test('odd setups still give a legal plan and real numbers', () => {
  const { items, orders, slots } = tiny(15, {}, 60, 200), homes = items.map((it, i) => ({ ...it, slot: slots[(i * 7) % slots.length].id })), data = { items: homes, orders, slots: null };   // today's slots break some limits
  for (const [building, over, more] of [[small, { method: 'zones', pickers: 30 }, { start: 'today' }], [{ ...small, racks: ['pallet'] }, { pickers: 1, trucks: 1 }, { start: 'empty', volume: 50 }], [small, { horizonDays: 1000, ordersPerTrip: 12 }, { start: 'today', growth: { F0: -80, F1: -80, F2: -80 } }], [{ ...small, hazmatBays: 6 }, { method: 'zones', routing: 's' }, { start: 'empty', volume: 250 }]]) {
    const p = W.plan({ data, building, rules: rules(over), ms: 500, ...more }), l = W.look({ n: p.steps.length, manual: [], day: null }), P = E.problem(E.building(p.slots), homes, orders, rules(over)), used = new Set();
    l.at.forEach((s, i) => { if (s < 0) return; assert.ok(!used.has(s)); used.add(s); assert.ok(E.fits(P, i % items.length, s) || p.base[i] === s, 'only a slot that was already wrong may stay wrong'); }); for (const v of [l.plan.total, l.plan.rate, l.today.rate, l.simPlan.end, l.simPlan.rate, W.limitOf({ at: l.at }).orders]) assert.ok(Number.isFinite(v));
  }
  const one = { items: homes.slice(0, 1), orders: [{ id: 'a', day: 'd', lines: [[0, 1]] }], slots: null }; W.plan({ data: one, building: small, rules: rules({}), start: 'today', volume: 50 }); assert.equal(W.look({ n: 0, manual: [], day: null }).simPlan.lines, 1);
});
test('demand outlook changes the lines of that family only', () => {
  const { items, orders } = tiny(2, {}, 60, 600), count = list => list.reduce((m, o) => { o.lines.forEach(l => { m[items[l[0]].family]++; }); return m; }, { F0: 0, F1: 0, F2: 0 }), a = count(orders), b = count(W.outlook(orders, items, { F0: 100, F1: -50 })); assert.equal(b.F0, 2 * a.F0); assert.ok(Math.abs(b.F1 / a.F1 - .5) < .1); assert.equal(b.F2, a.F2);
});
test('another kind of rack changes only its own aisle, and keeps the bays and the hazmat area', () => {
  const b = { ...small, hazmatBays: 2 }, old = E.slotsFromSettings(b), now = E.reRack(old, { 2: 'flow', 5: 'bins' }, b), of = (list, a) => list.filter(s => s.aisle === a); for (const a of ['1', '3', '4']) assert.deepEqual(of(now, a), of(old, a)); assert.equal(E.reRack(old, { 1: 'pallet' }, b).length, old.length);
  assert.equal(of(now, '2').length, 6 * 2 * b.levels.flow * b.perLevel.flow); assert.ok(of(now, '2').every(s => s.type === 'flow')); assert.equal(new Set(now.map(s => s.id)).size, now.length); assert.deepEqual([...new Set(of(now, '5').filter(s => s.zone).map(s => s.bay))], [5, 6]);
});
test('racks loaded from behind have an aisle behind them, shared by two in a row', () => {
  const B = E.building(E.slotsFromSettings({ ...small, racks: ['pallet', 'flow', 'flow', 'lane'] })), A = B.aisles, T = E.TYPES; assert.equal(A[1].x0 - A[0].x1, T.flow.rear); assert.equal(A[2].x0 - A[1].x1, T.flow.rear); assert.equal(A[3].x0 - A[2].x1, T.lane.rear); assert.ok(B.width > A[3].x1);
});
test('deep racks hold more pallets, and a refill brings one or two of them', () => {
  const it = { l: 12, w: 10, h: 8, wt: 10, perPallet: 50 }, cap = type => E.capacity(it, { type, w: 46, d: E.TYPES[type].slotD, h: 60, maxW: E.TYPES[type].maxW }); assert.deepEqual(['pallet', 'double', 'lane'].map(cap), [50, 100, 200]); assert.deepEqual(['pallet', 'double', 'lane'].map(t => E.perRefill(t, cap(t))), [50, 100, 50]); assert.equal(E.perRefill('shelf', 40), 30);
});
test('new racks are compared with the racks of today, and nothing is lost on the way', () => {
  const data = SAMPLE.build(), run = racks => { const p = W.plan({ data, building: E.BUILDING, racks, rules: E.RULES, start: 'today', ms: 3000 }); return { p, l: W.look({ n: p.steps.length, manual: [], day: null }) }; }, a = run({}), b = run({ 6: 'double', 2: 'deck' });
  assert.equal(a.p.changed, false); assert.equal(b.p.changed, true); assert.ok(Math.abs(a.l.today.total - b.l.today.total) < 1e-6, 'today does not change'); assert.equal(b.l.simToday.end, a.l.simToday.end); assert.equal(b.l.plan.placed, data.items.length); assert.equal(b.p.unplaced.length, 0);
  const P = E.problem(E.building(b.p.slots), data.items, data.orders, E.RULES); valid(P, b.l.at); valid(P, W.look({ n: 0, manual: [], day: null }).at); const gone = new Set(['2', '6']); data.items.forEach((_, s) => { const home = b.p.old[b.p.base[s]]; if (gone.has(home.aisle)) assert.ok(b.p.out.includes(s)); else if (!b.p.out.includes(s)) assert.equal(b.p.slots[b.p.from[s]].id, home.id); }); assert.ok(b.p.moveOut > 0);
});
test('the place for one item: every other slot named is legal and its cost is what the plan would change by', () => {
  const data = SAMPLE.build(), p = W.plan({ data, building: E.BUILDING, rules: E.RULES, start: 'today', ms: 3000 }), at = W.look({ n: p.steps.length, manual: [], day: null }).at, days = new Set(p.days.filter(d => !p.check.includes(d))), P = E.problem(E.building(p.slots), data.items, data.orders.filter(o => days.has(o.day)), E.RULES, 1200), now = E.judge(P, at).total;
  for (const s of [0, 40, 400, 900]) { const r = W.where({ item: s, at }); assert.ok(r.best.length); for (const b of r.best) { const to = Int32Array.from(at); to[s] = b.slot; to[P.nI + s] = -1; if (b.swap >= 0) to[b.swap] = at[s]; valid(P, to); assert.ok(Math.abs(E.judge(P, to).total - now - b.sec) < .5); assert.equal(p.slots[b.slot].type, b.type); } for (const m of r.mates) assert.ok(m.share > 0 && m.share <= 1 && m.item !== s); }
});
test('a building sized for the items has room for all of them, and is not twice too big', () => {
  const d = SAMPLE.build(); for (const n of [30, 300, 1200]) { const items = d.items.slice(0, n), orders = d.orders.map(o => ({ ...o, lines: o.lines.filter(l => l[0] < n) })).filter(o => o.lines.length), b = E.suggest(items, orders, E.BUILDING), slots = E.slotsFromSettings(b); assert.ok(slots.length >= n * 1.1); assert.ok(slots.length < Math.max(400, n * 2)); const p = W.plan({ data: { items, orders, slots: null }, building: b, rules: E.RULES, start: 'empty', ms: 200 }); assert.equal(p.unplaced.length, 0); }
});
test('the building suggested for real orders costs far less than rules of thumb, and heavy, long or hazmat items still get a slot', () => {
  const d = require('../src/shop.js').build(), place = E.place(E.RULES), price = b => { const q = W.rough({ data: d, list: [{ cross: 0, ...b }], rules: E.RULES, growth: {}, volume: 100 }).list[0]; assert.equal(q.lost, 0); return q.frame + 5 * q.area * E.RULES.rent + 5 * q.cost * E.RULES.daysYear + q.apart * (place.rack + 5 * place.area * E.RULES.rent); };
  const thumb = { ...E.BUILDING, bays: 18, racks: ['pallet', ...Array(5).fill('flow'), ...Array(7).fill('shelf')] }, best = E.suggest(d.items, d.orders, E.BUILDING, E.RULES); assert.ok(price(best) < price(thumb) * .7);
  const s = SAMPLE.build(), odd = [{ wt: 45, l: 14, w: 10, h: 12 }, { wt: 20, l: 40, w: 20, h: 16 }, { zone: 'Hazmat', l: 12, w: 9, h: 8, wt: 20 }];
  for (const o of odd) { const items = s.items.slice(0, 500).map((it, i) => i % 3 ? it : { ...it, ...o }), orders = s.orders.map(x => ({ ...x, lines: x.lines.filter(l => l[0] < 500) })).filter(x => x.lines.length), b = E.suggest(items, orders, E.BUILDING, E.RULES), P = E.problem(E.building(E.slotsFromSettings(b)), items, [], E.RULES), at = E.fill(P, 'abc'); for (let i = 0; i < items.length; i++) assert.ok(at[i] >= 0, `item ${i} of ${JSON.stringify(o)}`); }
});
test('a truck that refills from the pick aisle closes the bay, and racks filled from behind keep it out', () => {
  const day = racks => { const items = SAMPLE.build(), b = { ...E.BUILDING, racks }, p = W.plan({ data: { ...items, slots: null }, building: b, rules: rules(), start: 'empty', ms: 800 }), l = W.look({ n: 0, manual: [] }); return [l.plan, l.simPlan]; };
  const [front, sim] = day(Array(11).fill('pallet')), [back, sim2] = day(Array(11).fill('flow'));
  assert.ok(front.blocked > 0 && sim.blocked > 0); assert.ok(front.blocked <= front.sec.wait); assert.equal(back.blocked, 0); assert.equal(sim2.blocked, 0);
});
test('families that should stay together end up in fewer aisles, the moves still save what they say, and it costs little', () => {
  const data = SAMPLE.build(), run = keepFamilies => { const p = W.plan({ data, building: E.BUILDING, rules: rules({ keepFamilies }), start: 'today', ms: 4000 }), l = W.look({ n: p.steps.length, manual: [] }); return { p, l }; }, a = run(false).l.plan, { p, l } = run(true), b = l.plan;
  assert.ok(b.familyAisles < a.familyAisles * .75, `${b.familyAisles} and ${a.familyAisles}`); assert.ok(b.total < a.total * 1.03, `${b.total} and ${a.total}`); assert.ok(b.total < l.today.total);
  const { P } = tiny(12, { horizonDays: 400, keepFamilies: true }), start = E.fill(P, 'abc'), r = E.improve(P, start, { ms: 3000 }); let at = start, before = E.judge(P, at); valid(P, r.at);
  for (const m of r.steps) { at = E.after(at, [m], 1); const now = E.judge(P, at); assert.ok(Math.abs(before.total - now.total - m.gain) < .05); before = now; }
});
test('the search through an empty building beats the plan it starts from by a clear margin, and a chosen search time is kept', () => {
  const data = SAMPLE.build(), t = Date.now(), p = W.plan({ data, building: E.BUILDING, rules: rules(), start: 'empty', annealMs: 4000 }), took = Date.now() - t, l = W.look({ n: 0, manual: [] }); assert.ok(took > 4000 && took < 25000, took); assert.ok(l.plan.total < l.today.total * .975, `${l.plan.total} and ${l.today.total}`);   // against a careful ABC plan
  assert.equal(p.unplaced.length, 0);
  const none = W.plan({ data: { ...data, orders: [{ id: '1', day: '2026-01-05', lines: [[0, 1]] }] }, building: E.BUILDING, rules: rules(), start: 'empty', annealMs: 200, locked: data.items.map((_, s) => s) }); assert.ok(none.base.length > 0);   // nothing may move
});

test('the ABC plan others are measured against is the best of its kinds, and sorting a running building by sales is counted fairly', () => {
  for (const kind of ['distributor', 'grocer']) {
    const data = SAMPLE.build(kind), { building, crew } = SAMPLE.setup(kind), r = rules(crew || {}), B = E.building(E.slotsFromSettings(building), building.depot), P = E.problem(B, data.items, data.orders, r), stay = data.items.map(i => B.slots.find(s => s.id === i.slot).type), plain = E.judge(P, E.fill(P, 'abc')).total, a = E.abc(P), b = E.abc(P, stay); valid(P, a.at); valid(P, b.at); assert.equal(a.lost, 0); assert.ok(a.total <= plain + 1e-6 && b.total <= a.total + 1e-6);
    const p = W.plan({ data, building, rules: r, start: 'today', nightMin: 480 }), l = W.look({ n: p.steps.length, manual: [] }), k = W.run({ cmd: 'rank' }); assert.ok(k.moves > p.steps.length * 2 && k.moves <= data.items.length); assert.ok(k.saved < l.today.total); assert.ok(Math.abs(l.today.total - W.look({ n: 0, manual: [] }).plan.total) < 1e-6, 'the comparison leaves the plan alone');
    const first = p.curve.find(c => c.n > 0); assert.ok(first.saved / first.hours > 2 * k.saved / k.hours, 'the first moves bring more for an hour of work');
  }
  const empty = W.plan({ data: SAMPLE.build(), building: E.BUILDING, rules: rules(), start: 'empty', annealMs: 200 }); assert.ok(empty.free); assert.equal(W.run({ cmd: 'rank' }), null);
});

test('with only an order file and few orders per item, the plan for an empty building still beats ABC', () => {
  const d = SAMPLE.build('distributor', 7); let n = 0;
  const items = d.items.map(({ id }) => ({ id, name: id, family: 'All items', l: 14, w: 10, h: 8, wt: 9.1, perPallet: 0, zone: '', fragile: false, alike: '', slot: '', slot2: '' })), orders = d.orders.flatMap(o => o.lines.map(l => ({ day: o.day, lines: [l] }))).filter(() => n++ % 3 === 0);
  const job = { cmd: 'plan', data: { items, orders, slots: null }, building: SAMPLE.setup('distributor').building, rules: { ...E.RULES }, start: 'empty', annealMs: 1000, ms: 4000 }, a = W.run(job), k = W.run({ cmd: 'look', n: 0 });
  assert.ok(['usual', 'abc'].includes(a.lead)); assert.ok(k.plan.total < k.today.total, `${k.plan.total} against ${k.today.total}`);
  assert.equal(W.run({ ...job, lead: 'usual' }).lead, 'usual');   // told where to start, it doesn't try both
});
test('shelves in the order of the item numbers: everything has a legal place, in order, and it costs more than ABC', () => {
  const d = SAMPLE.build('distributor', 7), B = E.building(E.slotsFromSettings(SAMPLE.setup('distributor').building), .5), P = E.problem(B, d.items, d.orders, { ...E.RULES }, 600), at = E.byNumber(P), used = at.filter(l => l >= 0), small = d.items.map((_, s) => s).sort((a, b) => +d.items[a].id - +d.items[b].id); let late = 0;
  assert.equal(new Set(used).size, used.length); at.forEach((l, s) => { if (l >= 0) assert.ok(E.fits(P, s, l)); }); for (let k = 1; k < small.length; k++) if (at[small[k]] < at[small[k - 1]]) late++; assert.ok(late < small.length * .3, `${late} out of order`); assert.ok(E.judge(P, at).total > E.judge(P, E.abc(P).at).total);
});

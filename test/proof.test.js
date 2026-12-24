const test = require('node:test'), assert = require('node:assert'), E = require('../src/engine.js'), D = require('../src/data.js'), SAMPLE = require('../src/sample.js'), W = require('../src/worker.js'), K = require('../src/work.js');
const small = () => { const d = SAMPLE.build(), items = d.items.slice(0, 200), orders = d.orders.map(o => ({ ...o, lines: o.lines.filter(l => l[0] < 200) })).filter(o => o.lines.length); return { ...d, items, orders }; };
const later = (base, day) => base.orders.filter(o => o.day === base.orders[0].day).map((o, i) => ({ ...o, id: 'n' + i, day }));

test('orders since the moves: only newer days, known items, and the oldest days make room', () => {
  const base = small(), last = base.orders[base.orders.length - 1].day, days = new Set(base.orders.map(o => o.day)), items = base.items.map(it => ({ ...it, id: '000' + it.id })).reverse(), n = items.length, back = list => list.map(o => ({ ...o, lines: o.lines.map(([s, q]) => [n - 1 - s, q]) }));
  const fresh = { items: [...items, { id: 'STRANGE' }], orders: [...back(base.orders.slice(-300)), ...back(later(base, '2026-12-21')), ...back(later(base, '2026-12-22')), { id: 'x', day: '2026-12-22', lines: [[n, 5]] }] }, r = D.since(base, fresh);
  assert.deepStrictEqual([...new Set(r.orders.map(o => o.day))], ['2026-12-21', '2026-12-22']); assert.deepStrictEqual(r.orders[0].lines, later(base, '2026-12-21')[0].lines); assert.strictEqual(r.left, 1); assert.deepStrictEqual(r.strange, ['STRANGE']);
  const kept = [...new Set(r.merged.map(o => o.day))]; assert.strictEqual(kept.length, days.size); assert.ok(!kept.includes([...days][0]) && !kept.includes([...days][1]) && kept.includes(last));
  assert.match(D.since(base, { items, orders: back(base.orders) }).problem, /no order after/); assert.match(D.since(base, { items, orders: [{ id: 'a', day: 'All orders', lines: [[0, 1]] }] }).problem, /no dates/); assert.match(D.since(base, { items: [{ id: 'Q' }], orders: [{ id: 'a', day: '2027-01-05', lines: [[0, 1]] }] }).problem, /None of the items/);
});

test('the proof compares the same orders on the slots from before and of now', () => {
  const base = small(), rules = { ...E.RULES, pickers: 3 }, ask = { building: E.BUILDING, rules, start: 'today', goal: 'balanced', ms: 1500 }, first = W.run({ cmd: 'plan', data: base, ...ask }), at = E.after(first.from, first.steps, first.steps.length), nI = base.items.length, id = l => l < 0 ? '' : first.slots[l].id;
  assert.ok(first.steps.length > 5); const was = base.items.map((it, s) => [s, id(first.from[s]), id(first.from[nI + s])]).filter(([s]) => at[s] !== first.from[s] || at[nI + s] !== first.from[nI + s]);
  const moved = { ...base, items: base.items.map((it, s) => ({ ...it, slot: id(at[s]), slot2: id(at[nI + s]) })) }; W.run({ cmd: 'plan', data: moved, ...ask }); const orders = [...later(base, '2026-12-21'), ...later(base, '2026-12-22')], r = W.run({ cmd: 'proof', orders, was });
  assert.strictEqual(r.days.length, 2); assert.ok(r.saved > 0, 'the moves save time on new days'); assert.ok(Math.abs(r.saved - r.days.reduce((a, d) => a + d.was - d.now, 0) / 2) < 1e-6);
  const none = W.run({ cmd: 'proof', orders, was: [] }); assert.ok(Math.abs(none.saved) < 1e-9, 'without moves there is nothing to prove');
});

test('the made-up weeks go on where the sample ends, and a proof survives saving', () => {
  const base = SAMPLE.build(), next = SAMPLE.later(base), days = [...new Set(next.map(o => o.day))]; assert.strictEqual(days.length, 5); assert.ok(days[0] > base.orders[base.orders.length - 1].day && !days.includes('2026-12-25')); assert.deepStrictEqual(SAMPLE.later(base), next); assert.ok(next.every(o => o.lines.every(l => l[0] < base.items.length && l[1] > 0)));
  const done = [{ n: 27, hours: 7.8, day: 21.5, h: .8, lines: 4000, was: [[3, 'A01-01-A1', ''], [9, 'A02-01-A1', 'A02-01-A2']] }], proof = { days: [{ day: '2026-12-21', full: true, lines: 4000, was: 9000, now: 8000 }], hours: .28, lines: 4000, promised: .8, moves: 27, left: 0, strange: 0 };
  const f = K.open(K.pack({ base, sample: true, added: [], setup: { start: 'today' }, saved: [], crew: { n: 2, h: 4 }, done, proof })); assert.deepStrictEqual(f.done, done); assert.deepStrictEqual(f.proof, proof);
  const bad = JSON.parse(K.pack({ base, sample: true, added: [], setup: {}, saved: [], crew: {}, done, proof })); bad.proof.days[0].day = '<img>'; bad.done[0].was = [['x', 1], [99999, 'a', 'b'], [2, { a: 1 }, 5]]; const g = K.open(JSON.stringify(bad)); assert.strictEqual(g.proof, null); assert.strictEqual(g.done[0].was.length, 1); assert.ok(g.done[0].was[0].slice(1).every(x => typeof x === 'string'));
});

test('every made-up company fits its building, starts with a slot for every item and has something to gain', () => {
  for (const kind of Object.keys(SAMPLE.COMPANIES)) {
    const d = SAMPLE.build(kind), { building, crew } = SAMPLE.setup(kind), ids = new Set(d.items.map(i => i.id)), slots = new Set(E.slotsFromSettings(building).map(s => s.id)), C = SAMPLE.COMPANIES[kind]; assert.strictEqual(ids.size, d.items.length); assert.ok(d.items.every(i => slots.has(i.slot)), kind + ': an item has no slot');
    const p = W.run({ cmd: 'plan', data: d, building, rules: { ...E.RULES, ...(crew || {}) }, start: 'today', goal: 'balanced', ms: 1500 }), l = W.run({ cmd: 'look', n: p.steps.length, manual: [] }); assert.strictEqual(p.unplaced.length, 0); assert.ok(l.today.total > l.plan.total * 1.02, kind); assert.ok(l.simToday.end < 8 * 3600, kind + ': the crew finishes in its shift');
    const families = new Set(d.items.map(i => i.family)); for (const [, , change] of C.seasons) for (const f of Object.keys(change)) assert.ok(families.has(f), f); assert.ok(SAMPLE.later(d, kind).length > 0);
  }
});

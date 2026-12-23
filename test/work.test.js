const test = require('node:test'), assert = require('node:assert/strict');
const E = require('../src/engine.js'), K = require('../src/work.js'), W = require('../src/worker.js'), D = require('../src/data.js'), SAMPLE = require('../src/sample.js');
const { weights, ...rules } = E.RULES, setup = { start: 'today', goal: 'walk', building: E.BUILDING, racks: { 3: 'lane' }, rules: { ...E.RULES, pickers: 9, keepFamilies: true }, growth: { Snacks: 40 }, volume: 120, locked: [4], manual: [[7, 200]], n: 60, added: 1 };
const added = [{ item: { id: 'NEW-1', name: 'New', zone: '', h: 6, perPallet: 0 }, like: 2, pct: 80 }], plan = { name: 'A', note: 'x', goal: 'Lowest labor', set: setup, m: { year: -5, back: Infinity, labor: 40 } };

test('saved work comes back as it was', () => {
  const base = SAMPLE.build(), w = K.open(K.pack({ base, sample: true, added, setup, saved: [plan], crew: { n: 3, h: 2.5 } }));
  assert.deepEqual(w.base.orders, base.orders); assert.equal(w.base.items.length, base.items.length); for (const k of ['id', 'name', 'family', 'l', 'w', 'h', 'wt', 'slot', 'zone', 'fragile', 'alike']) assert.deepEqual(w.base.items.map(i => i[k]), base.items.map(i => i[k]), k);
  assert.deepEqual(w.setup, setup); assert.deepEqual(w.added, added); assert.deepEqual(w.plans[0].m, plan.m); assert.deepEqual(w.crew, { n: 3, h: 2.5 }); assert.equal(w.sample, true);
  const slots = E.slotsFromSettings(E.BUILDING), own = K.open(K.pack({ base: { ...base, slots }, sample: false, added: [], setup, saved: [], crew: {} })); assert.deepEqual(own.base.slots, slots);
});
test('an edited or damaged file is refused, or put right where it can be', () => {
  const base = SAMPLE.build(), good = K.pack({ base: { ...base, orders: base.orders.slice(0, 200) }, sample: true, added, setup, saved: [plan], crew: {} }), as = f => { const o = JSON.parse(good); f(o); return K.open(JSON.stringify(o)); };
  assert.throws(() => K.open(good.slice(0, 900)), /cut off or damaged/); assert.throws(() => K.open('{"a":1}'), /not work saved/); assert.throws(() => as(o => { o.version = 9; }), /newer version/); assert.throws(() => as(o => { o.data.items = []; }), /no items/); assert.throws(() => as(o => { delete o.data.items[3].wt; }), /Item 4/); assert.throws(() => as(o => { o.data.orders = [{ lines: [[99999, 1]] }]; }), /no orders/);
  const w = as(o => { o.setup.rules.pickers = 1e9; o.setup.rules.method = 'robots'; o.setup.rules.pickSec = 'x'; o.setup.building.racks = ['attic', 'flow', 'pallet']; o.setup.building.levels = null; o.setup.locked = [1, -4, 'a', 1e7]; o.setup.manual = [[1, 5], 'no', [1]]; o.setup.goal = 'none'; o.added.push({ item: { name: 'Bad' }, like: 1e6, pct: 10 }); o.plans = 'none'; o.data.items[0].name = 7; });
  assert.equal(w.setup.rules.pickers, 60); assert.equal(w.setup.rules.method, 'cart'); assert.equal(w.setup.rules.pickSec, E.RULES.pickSec); assert.deepEqual(w.setup.building.racks, ['flow', 'pallet']); assert.deepEqual(w.setup.building.levels, E.BUILDING.levels); assert.deepEqual(w.setup.locked, [1]); assert.deepEqual(w.setup.manual, [[1, 5]]); assert.equal(w.setup.goal, 'balanced'); assert.equal(w.added.length, 1); assert.deepEqual(w.plans, []); assert.equal(w.base.items[0].name, '7');
  const p = W.plan({ data: D.withNew(w.base, w.added), ...w.setup, ms: 300 }); assert.ok(p.slots.length > 0 && isFinite(W.look({ n: 0, manual: w.setup.manual }).plan.total));
});

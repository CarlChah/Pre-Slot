const test = require('node:test'), assert = require('node:assert/strict');
const E = require('../src/engine.js'), K = require('../src/work.js'), W = require('../src/worker.js'), D = require('../src/data.js'), SAMPLE = require('../src/sample.js');
const { weights, ...rules } = E.RULES, setup = { start: 'today', goal: 'walk', building: E.BUILDING, racks: { 3: 'lane' }, rules: { ...E.RULES, pickers: 9, keepFamilies: true }, growth: { Snacks: 40 }, volume: 120, locked: [4], manual: [[7, 200]], n: 60, added: 1 };
const added = [{ item: { id: 'NEW-1', name: 'New', zone: '', h: 6, perPallet: 0 }, like: 2, pct: 80 }], plan = { name: 'A', note: 'x', goal: 'Lowest labor', set: setup, m: { year: -5, cost: 900, back: Infinity, labor: 40, rate: 88.5, walk: 31, refills: 12, golden: .5, wait: .2, spend: 9e5, area: 4e4, families: 2, frame: 81000, spare: .12, lines: 3100 } };

test('saved work comes back as it was', () => {
  const base = SAMPLE.build(), w = K.open(K.pack({ base, sample: true, added, setup, saved: [plan], crew: { n: 3, h: 2.5 }, done: [{ n: 27, hours: 7.8, day: 21.1 }] })); assert.deepEqual(w.done, [{ n: 27, hours: 7.8, day: 21.1, h: null, lines: 0, was: [] }]);   // from before a night kept more
  assert.deepEqual(w.base.orders, base.orders); assert.equal(w.base.items.length, base.items.length); for (const k of ['id', 'name', 'family', 'l', 'w', 'h', 'wt', 'slot', 'zone', 'fragile', 'alike']) assert.deepEqual(w.base.items.map(i => i[k]), base.items.map(i => i[k]), k);
  assert.deepEqual(w.setup, setup); assert.deepEqual(w.added, added); assert.deepEqual(w.plans[0].m, plan.m); assert.deepEqual(w.crew, { n: 3, h: 2.5, peak: { more: 100, weeks: 6 } }); assert.equal(w.sample, 'distributor');
  const slots = E.slotsFromSettings(E.BUILDING), own = K.open(K.pack({ base: { ...base, slots }, sample: false, added: [], setup, saved: [], crew: {} })); assert.deepEqual(own.base.slots, slots);
});
test('an edited or damaged file is refused, or put right where it can be', () => {
  const base = SAMPLE.build(), good = K.pack({ base: { ...base, orders: base.orders.slice(0, 200) }, sample: true, added, setup, saved: [plan], crew: {} }), as = f => { const o = JSON.parse(good); f(o); return K.open(JSON.stringify(o)); };
  assert.throws(() => K.open(good.slice(0, 900)), /cut off or damaged/); assert.throws(() => K.open('{"a":1}'), /not work saved/); assert.throws(() => as(o => { o.version = 9; }), /newer version/); assert.throws(() => as(o => { o.data.items = []; }), /no items/); assert.throws(() => as(o => { delete o.data.items[3].wt; }), /Item 4/); assert.throws(() => as(o => { o.data.orders = [{ lines: [[99999, 1]] }]; }), /no orders/);
  const w = as(o => { o.setup.rules.pickers = 1e9; o.setup.rules.method = 'robots'; o.setup.rules.pickSec = 'x'; o.setup.building.racks = ['attic', 'flow', 'pallet']; o.setup.building.levels = null; o.setup.locked = [1, -4, 'a', 1e7]; o.setup.manual = [[1, 5], 'no', [1]]; o.setup.goal = 'none'; o.added.push({ item: { name: 'Bad' }, like: 1e6, pct: 10 }); o.plans = 'none'; o.data.items[0].name = 7; });
  assert.equal(w.setup.rules.pickers, 60); assert.equal(w.setup.rules.method, 'cart'); assert.equal(w.setup.rules.pickSec, E.RULES.pickSec); assert.deepEqual(w.setup.building.racks, ['flow', 'pallet']); assert.deepEqual(w.setup.building.levels, E.BUILDING.levels); assert.deepEqual(w.setup.locked, [1]); assert.deepEqual(w.setup.manual, [[1, 5]]); assert.equal(w.setup.goal, 'balanced'); assert.equal(w.added.length, 1); assert.deepEqual(w.plans, []); assert.equal(w.base.items[0].name, '7');
  const p = W.plan({ data: D.withNew(w.base, w.added), ...w.setup, ms: 300 }); assert.ok(p.slots.length > 0 && isFinite(W.look({ n: 0, manual: w.setup.manual }).plan.total));
});
test('nothing in an edited file can pose as a day, a goal, a rack or a number', () => {
  const base = SAMPLE.build(), good = K.pack({ base: { ...base, orders: base.orders.slice(0, 200), slots: E.slotsFromSettings(E.BUILDING) }, sample: false, added, setup, saved: [plan], crew: {} }), as = f => { const o = JSON.parse(good); f(o); return K.open(JSON.stringify(o)); }, bad = '<img src=x onerror=alert(1)>';
  const w = as(o => { o.saved = bad; o.data.orders[0].day = bad; o.data.orders[1].day = '2026-99-99'; o.setup.goal = 'constructor'; o.setup.racks = { 3: 'toString', 4: { toString: bad }, 5: 'lane' }; o.setup.rules.pickers = bad; o.setup.rules.refillMin.pallet = bad; o.setup.building.bays = [bad]; o.setup.n = bad; o.crew = { n: bad, h: bad, peak: { more: bad, weeks: -4 } }; o.done = [{ n: bad, day: bad }, { n: 3, hours: bad, day: bad }, bad]; o.plans[0].m.labor = bad; o.plans.push({ ...o.plans[0], m: { ...plan.m, back: 'never', [bad]: 1 } }); });
  assert.equal(w.day, ''); assert.deepEqual(w.base.orders.slice(0, 2).map(o => o.day), ['All orders', 'All orders']); assert.equal(w.setup.goal, 'balanced'); assert.deepEqual(w.setup.racks, { 5: 'lane' }); assert.equal(w.setup.n, null); assert.deepEqual(w.crew, { n: 2, h: 4, peak: { more: 100, weeks: 1 } }); assert.deepEqual(w.done, [{ n: 3, hours: 0, day: 0, h: null, lines: 0, was: [] }]);
  assert.equal(w.plans.length, 1); assert.deepEqual(w.plans[0].m, plan.m); assert.ok(!JSON.stringify([w.setup, w.plans, w.crew, w.day]).includes('onerror'));
  for (const type of ['constructor', '__proto__', bad, { toString: bad }, null]) assert.throws(() => as(o => { o.data.slots[0].type = type; }), /unknown kind of rack/);
});

test('a made-up company of your own size has that size, and is still there in saved work', () => {
  const z = { items: 640, orders: 300, lines: 9, pickers: 5 }; assert.deepEqual(Object.keys(SAMPLE.RANGE), Object.keys(z));
  for (const kind of Object.keys(SAMPLE.COMPANIES)) {
    const d = SAMPLE.build(kind, undefined, z), days = new Set(d.orders.map(o => o.day)).size, lines = d.orders.reduce((a, o) => a + o.lines.length, 0) / d.orders.length, { building, crew } = SAMPLE.setup(kind, z); assert.equal(d.items.length, 640); assert.ok(Math.abs(d.orders.length / days / 300 - 1) < .08); assert.ok(Math.abs(lines / 9 - 1) < .12, `${kind} ${lines}`); assert.equal(crew.pickers, 5); assert.ok(d.items.every(i => i.slot)); assert.ok(building.bays > 0); assert.ok(SAMPLE.later(d, kind, z).length > 1000);
  }
  const base = SAMPLE.build('shop', undefined, { ...z, items: 100, orders: 20 }), save = size => K.open(K.pack({ base, sample: 'shop', size, added: [], setup, saved: [], crew: {} })).size; assert.deepEqual(save(z), z); assert.equal(save(null), null); assert.deepEqual(save({ items: '<b>', orders: 1e9, lines: -1, pickers: null }), { items: 100, orders: 10000, lines: 1, pickers: 1 });
  assert.deepEqual(SAMPLE.build('distributor').items.length, SAMPLE.usual('distributor').items);
});

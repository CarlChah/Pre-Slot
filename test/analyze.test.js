const test = require('node:test'), assert = require('node:assert'), E = require('../src/engine.js'), SAMPLE = require('../src/sample.js'), W = require('../src/worker.js'), K = require('../src/work.js'), { ANALYZE, INDUSTRY } = require('../src/analyze.js');
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
const item = (id, o = {}) => ({ id, name: id, family: 'F', l: 10, w: 10, h: 10, wt: 5, ...o });

test('ABC segments follow the running share, and an item nobody ordered is in none of them', () => {
  const items = ['a', 'b', 'c', 'd', 'e'].map(k => item(k)), lines = [70, 20, 8, 2], orders = [];
  lines.forEach((n, s) => { for (let i = 0; i < n; i++) orders.push({ id: s + '-' + i, day: `2026-12-${String(14 + i % 5)}`, lines: [[s, 1]] }); });
  const r = ANALYZE.run({ items, orders }, 'picks'); assert.deepStrictEqual(r.rows.map(x => x.cls), ['A', 'A', 'B', 'C', '-']); assert.deepStrictEqual(r.order.slice(0, 4), [0, 1, 2, 3]); near(r.rows[1].upTo, .9); near(r.picks || r.lines, 20); near(r.classes.A.move, .9);
  assert.strictEqual(r.bins[0].orders, 100); assert.strictEqual(r.rows[0].steady, 'X'); near(r.rows.reduce((a, x) => a + x.share, 0), 1);
});

test('the ranking changes with what counts as fast', () => {
  const items = [item('often'), item('many'), item('bulky', { l: 40, w: 24, h: 24, wt: 30 })], orders = [];
  for (let i = 0; i < 60; i++) orders.push({ id: 'o' + i, day: `2026-12-${14 + i % 5}`, lines: [[0, 1], ...(i % 6 ? [] : [[1, 40]]), ...(i % 4 ? [] : [[2, 12]])] });
  const top = by => ANALYZE.run({ items, orders }, by).order[0]; assert.strictEqual(top('picks'), 0); assert.strictEqual(top('units'), 1); assert.strictEqual(top('pallets'), 2);
});

test('pairs, rising products and busy days are found, and even sales give no false alarm', () => {
  const items = Array.from({ length: 40 }, (_, i) => item('i' + i)), orders = [], days = Array.from({ length: 15 }, (_, d) => new Date(Date.UTC(2026, 11, 7 + d + 2 * Math.floor(d / 5))).toISOString().slice(0, 10)); let n = 0;
  days.forEach((day, d) => { for (let i = 0; i < 40; i++) orders.push({ id: 'x' + n++, day, lines: [[i, 1]] }); for (let i = 0; i < 4; i++) orders.push({ id: 'p' + n++, day, lines: [[3, 1], [7, 1]] }); for (let i = 0; i < d * 2; i++) orders.push({ id: 'r' + n++, day, lines: [[11, 1]] }); if (d % 5 === 0) for (let i = 0; i < 60; i++) orders.push({ id: 'm' + n++, day, lines: [[i % 40, 1]] }); });
  const r = ANALYZE.run({ items, orders }, 'picks'); assert.deepStrictEqual([r.pairs[0].a, r.pairs[0].b], [3, 7]); assert.strictEqual(r.pairs[0].times, 60); assert.ok(r.rows[11].trend > .5); assert.deepStrictEqual(r.rows.filter(x => x.trend).map(x => x.s), [11]); assert.strictEqual(r.week.indexOf(Math.max(...r.week)), 1);
});

test('every industry has a company of its own, and its totals add up', () => {
  for (const [k, I] of Object.entries(INDUSTRY)) { assert.ok(E.FAST[I.fastBy], k); const d = SAMPLE.build(I.sample), r = ANALYZE.run(d, I.fastBy), sum = f => ['A', 'B', 'C', '-'].reduce((a, c) => a + r.classes[c][f], 0); assert.strictEqual(sum('items'), d.items.length); for (const f of ['move', 'picks', 'units', 'pallets']) near(sum(f), 1, 1e-6); near(r.families.reduce((a, f) => a + f.move, 0), 1, 1e-6); assert.strictEqual(r.bins.reduce((a, b) => a + b.orders, 0), d.orders.length); assert.ok(r.classes.A.items < d.items.length * .45 && r.classes.A.move >= .8 - 1e-9, k); }
});

test('no orders and a single day do not break the analysis', () => {
  const one = ANALYZE.run({ items: [item('a')], orders: [{ id: '1', day: 'All orders', lines: [[0, 2]] }] }, 'units'); assert.strictEqual(one.rows[0].cls, 'A'); assert.strictEqual(one.rows[0].steady, ''); assert.strictEqual(one.rows[0].trend, 0);
  const none = ANALYZE.run({ items: [item('a')], orders: [] }, 'picks'); assert.strictEqual(none.rows[0].cls, '-'); assert.ok(Object.values(none.classes.A).every(Number.isFinite));
});

test('fast by pallets brings the volume closer to the doors than fast by picks, and still saves labor', () => {
  const d = SAMPLE.build('grocer'), { building, crew } = SAMPLE.setup('grocer'), items = d.items, get = fastBy => W.run({ cmd: 'plan', data: d, building, rules: { ...E.RULES, ...crew, fastBy }, start: 'today', goal: 'balanced', ms: 2500 });
  const far = p => { const at = E.after(p.from, p.steps, p.steps.length); let all = 0, sum = 0; items.forEach((it, s) => { const v = E.movement('pallets', it, p.perItem[s][0], p.perItem[s][1]), q = p.slots[at[s]]; if (q && v > 0) { all += v; sum += v * q.bay; } }); return sum / all; };
  const a = get('picks'), b = get('pallets'); assert.ok(far(b) < far(a), `${far(b)} is not nearer than ${far(a)}`); assert.ok(b.curve[b.curve.length - 1].saved > 0);
});

test('the industry and the strategy survive saving, and a strange one is dropped', () => {
  const base = SAMPLE.build(), text = K.pack({ base, sample: true, industry: 'grocery', added: [], setup: { start: 'today', rules: { ...E.RULES, fastBy: 'pallets' } }, saved: [], crew: { n: 2, h: 4 } }), f = K.open(text); assert.strictEqual(f.industry, 'grocery'); assert.strictEqual(f.setup.rules.fastBy, 'pallets');
  const bad = JSON.parse(text); bad.industry = '<img src=x>'; bad.setup.rules.fastBy = 'constructor'; const g = K.open(JSON.stringify(bad)); assert.strictEqual(g.industry, null); assert.ok(!g.setup.rules || !('fastBy' in g.setup.rules) || E.FAST[g.setup.rules.fastBy]);
});

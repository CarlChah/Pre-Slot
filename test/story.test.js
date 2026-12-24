const test = require('node:test'), assert = require('node:assert/strict');
const E = require('../src/engine.js'), W = require('../src/worker.js'), FILM = require('../src/film.js'), SAMPLE = require('../src/sample.js');
const data = SAMPLE.build(), nI = data.items.length, make = o => W.plan({ data, building: E.BUILDING, rules: E.RULES, start: 'today', goal: 'balanced', ms: 900, ...o });

// Plays the whole film in small steps. A slot never holds two boxes on the way, and the end is the plan on the page.
function plays(plan, n) {
  const at = W.look({ n, manual: [] }).at, seconds = 14, fly = 1.15, s = FILM.script({ plan, at, n, items: nI, seconds, fly }), p = FILM.player(s), want = new Int32Array(plan.slots.length).fill(-1); at.forEach((l, i) => { if (l >= 0) want[l] = i % nI; });
  for (let t = 0; t <= s.end + .1; t += .05) { p.go(t); assert.ok(p.air.every(f => f.t0 <= t && f.t1 > t)); }
  assert.deepEqual(p.who, want); assert.equal(p.air.length, 0); assert.equal(p.landed, s.steps); assert.ok(s.end < seconds * 2, `the film takes ${s.end} seconds`);
  const lands = new Map(); for (const f of s.flights) { const l = lands.get(f.item); assert.ok(!l || l.step === f.step || f.t0 >= l.t1 - 1e-9, 'a box takes off before it has landed'); lands.set(f.item, f); } return s;
}
test('the story ends in exactly the plan on the page', () => { const p = make({}); plays(p, p.steps.length); plays(p, Math.round(p.steps.length / 3)); assert.equal(plays(p, 0).steps, 0); });
test('the story can begin after the first night', () => {
  const p = make({}), n = p.steps.length; for (const skip of [1, 27, n - 1]) {
    const at = W.look({ n, manual: [] }).at, s = FILM.script({ plan: p, at, n, items: nI, seconds: 12, fly: 1, skip }), first = new Int32Array(p.slots.length).fill(-1), want = first.slice(), q = FILM.player(s);
    W.look({ n: skip, manual: [] }).at.forEach((l, i) => { if (l >= 0) first[l] = i % nI; }); at.forEach((l, i) => { if (l >= 0) want[l] = i % nI; }); assert.deepEqual(s.first, first); assert.equal(s.steps, n - skip); q.go(s.end + 1); assert.deepEqual(q.who, want);
  }
});
test('every night on the list shows exactly what the plan saves by then', () => {
  const p = make({ nightMin: 480 }); let m = 0, k = 0; while (m + p.steps[k].workMin <= 480) m += p.steps[k++].workMin; const l = W.look({ n: k, manual: [] }), point = p.curve.find(c => c.n === k); assert.ok(point, 'the first night is on the curve'); assert.ok(Math.abs(point.saved - (l.today.total - l.plan.total)) < 1e-6); assert.ok(Math.abs(point.hours * 60 - m) < 1e-6);
  assert.ok(p.curve.every((c, i) => !i || c.n > p.curve[i - 1].n)); assert.ok(W.nights({ nightMin: 60 }).points.length > p.steps.length / 10);
});
test('a box that moves on the moment it lands leaves its slot empty', () => {
  const plan = { slots: [0, 1, 2, 3], base: [0, 1, -1, -1], from: [0, 1, -1, -1], out: [], changed: false, free: false, perItem: [[2, 2], [1, 1]], steps: [{ item: 0, from: 0, to: 2, swap: -1 }, { item: 0, from: 2, to: 3, swap: -1 }, { item: 1, from: 1, to: 0, swap: -1 }] }, s = FILM.script({ plan, at: [3, 0, -1, -1], n: 3, items: 2, seconds: 1, fly: 1 }), p = FILM.player(s);
  p.go(s.end + 1); assert.deepEqual([...p.who], [1, -1, -1, 0]);
});
test('also with other racks, and without second slots', () => {
  const p = make({ racks: { 2: 'lane', 3: 'deck' } }); assert.ok(p.out.length > 0); plays(p, p.steps.length); const r = make({ rules: { ...E.RULES, secondSlots: false } }); plays(r, r.steps.length);
});
test('also when an empty building fills up', () => { const p = make({ start: 'empty', annealMs: 200 }), s = plays(p, 0); assert.ok(s.flights.length > s.steps, 'second slots fill up as well'); assert.equal(s.steps, W.look({ n: 0, manual: [] }).plan.placed); assert.ok(s.flights.every(f => f.a === null)); });

test('the day-by-day savings add up to the savings on the page', () => {
  const p = make({}), at = W.look({ n: p.steps.length, manual: [] }), s = W.sure({ at: at.at }), days = s.days.filter(d => d.check); assert.deepEqual(days.map(d => d.day), p.check); assert.equal(s.days.length, p.days.length);
  const a = at.today.total - at.plan.total, b = days.reduce((x, d) => x + d.today - d.plan, 0) / days.length; assert.ok(Math.abs(a - b) < a * .15, `${a} and ${b}`); assert.ok(Math.abs(s.saved - a) < a * .15);
  assert.ok(s.drift.every(d => isFinite(d.saved))); assert.ok(s.drift[3].saved < s.drift[0].saved, 'the more items change, the less is left');
});
test('the crew pace people put in is the pace the starting plan gets', () => {
  make({}); for (const rate of [40, 90]) { const { pickSec } = W.match({ rate }); make({ rules: { ...E.RULES, pickSec } }); const got = W.look({ n: 0, manual: [] }).today.rate; assert.ok(Math.abs(got - rate) < .6, `${got}, not ${rate}`); make({}); }
  const r = W.match({ rate: 5000 }); assert.equal(r.pickSec, null); assert.ok(r.most > 100);
});

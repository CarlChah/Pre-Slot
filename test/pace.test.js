const test = require('node:test'), assert = require('node:assert/strict');
const { pacer } = require('../src/view3d.js'), steps = [{ ratio: 2 }, { ratio: 1.5 }, { ratio: 1.2 }, { ratio: 1 }, { ratio: 1, plain: true }, { ratio: .75, plain: true }, { ratio: .55, plain: true }];
// A made-up computer: fixed is the time a frame takes whatever its size, pixels what the full picture adds. Screens show 60 a second.
function run({ fixed, pixels, seconds, start = 0, odd = () => 0, screen = 1000 / 60 }) {
  const seen = []; let clock = 0; const p = pacer(steps, s => seen.push([Math.round(clock), s.ratio]), start), size = () => (p.ratio() / 2) ** 2 * (p.plain() ? .8 : 1); let n = 0;
  while (clock < seconds * 1000) { const cost = fixed + pixels * size() + odd(n++, clock), ms = Math.max(1, Math.ceil(cost / screen - 1e-9)) * screen; clock += ms; p.frame(ms); } return { p, seen, size };
}
test('a computer that keeps up always shows the full picture', () => {
  for (const [fixed, pixels] of [[1, 4], [3, 12], [2, 14]]) { const { p, seen } = run({ fixed, pixels, seconds: 120 }); assert.equal(p.level(), 0); assert.deepEqual(seen, []); }
  const fast = run({ fixed: 1, pixels: 9, seconds: 60, screen: 1000 / 120 }); assert.deepEqual(fast.seen, []);
});
test('a hiccup now and then changes nothing', () => { const { seen } = run({ fixed: 2, pixels: 10, seconds: 120, odd: n => n % 45 === 0 ? 180 : 0 }); assert.deepEqual(seen, []); });
test('a slow computer gets a lighter picture within two seconds, and stays there', () => {
  const { p, seen } = run({ fixed: 3, pixels: 60, seconds: 120 }); assert.ok(p.level() > 0 && p.ms() < 24); assert.ok(seen[0][0] < 2000, `after ${seen[0][0]} ms`); assert.ok(seen.length < 14, `${seen.length} changes`);
  const bad = run({ fixed: 8, pixels: 380, seconds: 60 }); assert.ok(bad.seen[0][0] < 3000 && bad.seen[0][1] <= 1); assert.ok(!bad.p.tired());
});
test('when less detail does not help, the full picture comes back', () => {
  const { p, seen } = run({ fixed: 30, pixels: 1, seconds: 50 }); assert.equal(p.level(), 0); assert.ok(seen.length <= 3);   // for example a browser that shows only 30 pictures a second to save power
});
test('the full picture comes back when the computer has time again', () => {
  const { p } = run({ fixed: 2, pixels: 10, seconds: 90, odd: (n, clock) => clock < 6000 ? 30 : 0 }); assert.equal(p.level(), 0);
  const a = run({ fixed: 2, pixels: 12, seconds: 60, start: 5 }); assert.equal(a.p.level(), 0);
});
test('a computer that is too slow for any 3D says so', () => { assert.ok(run({ fixed: 90, pixels: 300, seconds: 30 }).p.tired()); });

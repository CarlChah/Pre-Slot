// The money side, the sharing out of a night's moves, and the brief on paper.
const test = require('node:test'), assert = require('node:assert'), CASE = require('../src/case.js'), PDF = require('../src/pdf.js');

test('money goes out for the moves first and comes back day by day', () => {
  const c = CASE.cash({ first: 100, nights: [{ cost: 50, day: 20 }, { cost: 50, day: 40 }], days: 10 });
  assert.deepEqual(c.sum.slice(0, 4), [-100, -130, -140, -100]); assert.equal(c.end, 180); assert.equal(c.sum.length, 11); assert.equal(c.even, 6); assert.ok(c.sum[c.even - 1] < 0);
  assert.equal(CASE.cash({ first: 1000, nights: [{ cost: 0, day: 1 }], days: 10 }).even, null);
  const racks = CASE.cash({ first: 10, already: 5, nights: [], days: 4 }); assert.deepEqual(racks.sum, [-10, -5, 0, 5, 10]); assert.equal(racks.even, 2);
});

test('a peak needs people on top of the crew, and only those are counted', () => {
  const at = (crew, needs) => CASE.temps({ crew, needs, hours: 8, wage: 25, days: 30 }); assert.deepEqual(at(14, [25, 22]), { extra: [11, 8], fewer: 3, cost: 3 * 8 * 25 * 30 }); assert.deepEqual(at(24, [25, 22]), { extra: [1, 0], fewer: 1, cost: 6000 }); assert.deepEqual(at(30, [25, 22]), { extra: [0, 0], fewer: 0, cost: 0 }); assert.equal(at(5, [null, 60]), null);
});

test('everybody gets moves, nobody makes two at once, and a move waits for the slot it needs', () => {
  const steps = [{ from: 1, to: 2, swapTo: null, workMin: 10 }, { from: 2, to: 3, workMin: 4 }, { from: 7, to: 8, workMin: 5 }, { from: 9, to: 1, workMin: 6 }, { from: 11, to: 12, workMin: 9 }, { from: 13, to: 14, workMin: 3 }];
  for (const people of [1, 2, 3, 6]) {
    const { lists, end } = CASE.share(steps, people), all = lists.flat(); assert.equal(all.length, steps.length); assert.deepEqual(all.map(j => j.i).sort(), [0, 1, 2, 3, 4, 5]);
    for (const l of lists) for (let k = 1; k < l.length; k++) assert.ok(l[k].begin >= l[k - 1].end - 1e-9);
    const job = i => all.find(j => j.i === i); assert.ok(job(1).begin >= job(0).end); assert.ok(job(3).begin >= job(0).end); assert.ok(end <= 37 + 1e-9); if (people === 1) assert.equal(end, 37);
    for (const j of all) for (const i of j.after) assert.ok(job(i).who !== j.who && job(i).end <= j.begin + 1e-9);
  }
});

test('the PDF can be read by any reader', () => {
  const doc = PDF.create('A (short) brief').page().text(50, 50, 'Bracket ) and \\ and “quotes” – €5', { bold: true }).box(1, 2, 3, 4, { fill: '#112233' }).path([[0, 0], [10, 10]]).dot(5, 5, 2, '#000000').link(1, 1, 10, 10, 'https://example.com/a(b)').page().para(50, 50, 'word '.repeat(200), 200); assert.ok(doc > 50);
  const d = PDF.create('x').page().text(50, 50, 'a)b(c\\'), bytes = d.bytes(), text = Buffer.from(bytes).toString('latin1'); assert.ok(text.startsWith('%PDF-1.4')); assert.ok(text.includes('(a\\)b\\(c\\\\) Tj'));
  const start = +text.match(/startxref\n(\d+)/)[1]; assert.ok(text.slice(start).startsWith('xref')); const at = [...text.slice(start).matchAll(/^(\d{10}) 00000 n/gm)].map(m => +m[1]); at.forEach((k, i) => assert.ok(text.slice(k).startsWith(`${i + 1} 0 obj`)));
});

test('text on paper is measured, cut and wrapped by its real width', () => {
  assert.equal(PDF.width('Hello', 10), (722 + 556 + 222 + 222 + 556) / 100); assert.ok(PDF.width('Hello', 10, true) > PDF.width('Hello', 10));
  for (const l of PDF.wrap('One very_long_word_that_does_not_fit_on_a_line_at_all and some more words after it', 90, 9)) assert.ok(PDF.width(l, 9) <= 90);
  assert.equal(PDF.wrap('One two three four', 45, 10).join(' '), 'One two three four'); const c = PDF.cut('Sparkling water, value pack', 60, 9); assert.ok(c.endsWith('…') && PDF.width(c, 9) <= 60);
  assert.ok(PDF.can('Żółć, crème brûlée, Größe 5 €')); assert.ok(!PDF.can('молоко')); assert.ok(!PDF.can('牛乳'));
});

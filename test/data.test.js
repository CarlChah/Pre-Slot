const test = require('node:test'), assert = require('node:assert/strict');
const E = require('../src/engine.js'), D = require('../src/data.js'), X = require('../src/xlsx.js'), SAMPLE = require('../src/sample.js');
const csv = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, D.parseCsv(v)]));
const items = 'SKU,Description,Length (cm),Width (cm),Height (cm),Weight (kg)\nA1,"Soup, 12 pack",30,20,10,5\nA2,Chips,"30,5",20,10,2\n';

test('the template loads back with nothing lost', async () => {
  const d = SAMPLE.build(), slots = E.slotsFromSettings(E.BUILDING), bytes = await X.write(D.workbook(d, slots)), r = D.check(await X.read(bytes.buffer), 'template.xlsx');
  assert.deepEqual(r.issues, []); assert.equal(r.data.items.length, d.items.length); assert.equal(r.data.orders.length, d.orders.length); assert.equal(r.summary.lines, d.orders.reduce((a, o) => a + o.lines.length, 0));
  assert.deepEqual(r.data.items[5], d.items[5]); assert.deepEqual(r.data.slots.map(({ z, ...s }) => s), slots.map(({ z, ...s }) => s)); assert.equal(r.data.orders[3].day, d.orders[3].day);
});
test('csv with other titles, centimeters, kilos and decimal commas', () => {
  const r = D.check(csv({ products: items, 'order lines': 'Order No;Ship date;SKU;Qty\n1;3/14/2026;A1;2\n1;3/14/2026;A2;1\n2;15.03.2026;A1;1\n' }), 'x.csv'); assert.ok(r.data); assert.ok(Math.abs(r.data.items[0].l - 11.81) < .01); assert.ok(Math.abs(r.data.items[1].l - 12.008) < .01); assert.ok(Math.abs(r.data.items[0].wt - 11.02) < .01); assert.equal(r.data.items[0].name, 'Soup, 12 pack'); assert.deepEqual(r.data.orders.map(o => o.day), ['2026-03-14', '2026-03-15']);
});
test('missing sheets and columns are named', () => {
  assert.match(D.check(csv({ Items: items }), 'x').issues[0].text, /no Orders sheet/); const r = D.check(csv({ Items: 'Item ID,Name\nA,B\n', Orders: 'Order ID,Item ID,Quantity\n1,A,1\n' }), 'x'); assert.equal(r.data, null); assert.ok(r.issues.some(i => /"Weight \(lb\)" is missing/.test(i.text)));
});
test('bad rows are skipped and listed with their row numbers', () => {
  const r = D.check(csv({ Items: items + 'A1,Again,1,1,1,1\nA3,No size,,,,1\nA4,No weight,10,10,10,\n', Orders: 'Order ID,Date,Item ID,Quantity\n1,2026-01-05,A1,2\n1,2026-01-05,ZZ,2\n2,2026-01-06,A2,-1\n' }), 'x'); assert.equal(r.data.items.length, 2); assert.equal(r.data.orders.length, 1);
  assert.deepEqual(r.issues.find(i => /twice/.test(i.text)).rows, [4]); assert.deepEqual(r.issues.find(i => /above 0. The row/.test(i.text) && /Length/.test(i.text)).rows, [5]); assert.deepEqual(r.issues.find(i => /not on the Items/.test(i.text)).rows, [3]); assert.deepEqual(r.issues.find(i => /Quantity/.test(i.text)).rows, [4]);
});
test('dates in the usual forms', () => { assert.equal(D.dayOf(46000), '2025-12-09'); assert.equal(D.dayOf('2026-1-5'), '2026-01-05'); assert.equal(D.dayOf('25/12/2026'), '2026-12-25'); assert.equal(D.dayOf('soon'), null); assert.equal(D.number('1,234.5'), 1234.5); assert.equal(D.number('2,5'), 2.5); assert.equal(D.number('1.200,5'), 1200.5); assert.equal(D.number('1,234'), 1234); });

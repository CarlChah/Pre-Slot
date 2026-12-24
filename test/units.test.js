// Money and measures: only what is shown changes, and what somebody types comes back as typed.
const test = require('node:test'), assert = require('node:assert'), U = require('../src/units.js'), BOOKS = require('../src/books.js'), XLSX = require('../src/xlsx.js'), WORK = require('../src/work.js'), S = require('../src/sample.js');

// One file out of the zip an Excel workbook is.
function part(bytes, name) { const b = Buffer.from(bytes), at = b.indexOf(name) - 30, from = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), data = b.subarray(from, from + b.readUInt32LE(at + 18)); return (b.readUInt16LE(at + 8) ? require('node:zlib').inflateRawSync(data) : data).toString(); }

test('dollars and feet are the normal way, pounds and meters on request', () => {
  U.use(); assert.equal(U.money(-1234.4), '−$1,234'); assert.equal(U.near(1249), '$1,200'); assert.equal(U.price(27), '$27'); assert.equal(U.price(21.5), '$21.50'); assert.equal(U.far(14), '14 ft'); assert.equal(U.size(14, 10.25, 8), '14 × 10.3 × 8 in'); assert.equal(U.wt(35), '35 lb'); assert.equal(U.miles(5280), '1.0 mile'); assert.equal(U.area(24812), '24,800 sq ft');
  U.use({ cur: 'GBP', metric: true }); assert.equal(U.money(1323.6), '£1,000'); assert.equal(U.money(-.2), '£0'); assert.equal(U.far(14), '4.3 m'); assert.equal(U.size(10, 5, 1), '25.4 × 12.7 × 2.5 cm'); assert.equal(U.wt(220.462), '100 kg'); assert.equal(U.miles(32808.4), '10 km'); assert.equal(U.area(10763.9), '1,000 m²');
  U.use({ cur: '<b>', metric: 'yes' }); assert.equal(U.money(1), '$1'); assert.equal(U.metric, false);
});
test('an amount somebody types in is shown again as typed', () => {
  for (const cur of Object.keys(U.MONEY)) for (const metric of [false, true]) { U.use({ cur, metric }); for (const v of [.5, 8.25, 21.5, 99.99, 412, 2650]) for (const k of ['money', 'rent']) assert.equal(U.input(v / U.k[k], k), v, `${cur} ${k}`); for (const v of [71, 157.5, 15.9]) for (const k of ['in', 'lb']) assert.equal(U.input(v / U.k[k], k), v); }
  U.use();
});
test('the Excel file and saved work keep the money and the measures', async () => {
  const unit = { sign: '£', one: 'every £1', sqft: 'square meters', perSqft: 'square meter', money: 'Money' }, book = BOOKS.moving({ unit, title: 'T', lead: 'L', from: 'F', in: { wage: 20, pay: 1, days: 250, real: 1, fade: .2, rate: .1, rent: 80, years: 5 }, why: { wage: 'w', pay: 'p', days: 'd', fade: 'f', rent: 'r' }, lines: 100, labor: 40, builds: [], risks: [], steps: [], rests: [], ways: [{ name: 'All', moves: 3, work: 5, first: 0, hours: 1, lost: 0, on: true }] });
  const text = part(await XLSX.write(book), 'xl/styles.xml') + part(await XLSX.write(book), 'xl/charts/chart1.xml'); assert.equal(book.sign, '£'); assert.ok(!book.some(s => s.cells.flat().some(c => c && typeof c.v === 'string' && /\$|dollar|feet/i.test(c.v)))); assert.ok(text.includes('&quot;£&quot;#,##0')); assert.ok(!text.includes('&quot;$&quot;'));
  const base = S.build(), saved = WORK.open(WORK.pack({ base, sample: 'distributor', added: [], setup: {}, saved: [], crew: { n: 2, h: 4 }, shown: { cur: 'EUR', metric: true } })); assert.deepEqual(saved.shown, { cur: 'EUR', metric: true });
  assert.equal(WORK.open(WORK.pack({ base, sample: 'distributor', added: [], setup: {}, saved: [], crew: {} })).shown, null);
});

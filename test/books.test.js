// The business case in Excel: its formulas have to give the numbers on the page, and follow when a reader changes one.
const test = require('node:test'), assert = require('node:assert'), BOOKS = require('../src/books.js'), CASE = require('../src/case.js'), XLSX = require('../src/xlsx.js');
const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const WHY = { wage: 'w', pay: 'p', days: 'd', fade: 'f', rent: 'r' }, base = { title: 'Move <27> items', lead: 'It "pays" & more', from: 'Test', in: { wage: 27, pay: 1.5, days: 250, real: 1, fade: .2, rate: .1, rent: 11, years: 5 }, why: WHY, lines: 3000, labor: 40, builds: [], risks: [['Sales change', 'They do', 'Run it again']], steps: ['Go'], rests: [['Savings', 'Measured']] };
const nights = [{ cost: 200, day: 20 }, { cost: 300, day: 50 }, { cost: 100, day: 54 }], cost = 600 + 1000, line = CASE.cash({ first: 1000, nights, days: 250 });
const ways = () => [{ name: 'Tonight', moves: 5, work: 200 / 40.5, first: 0, hours: 20 / 27, lost: 0 }, { name: 'Every move', moves: 30, work: 600 / 40.5, first: 1000, hours: 2, lost: 250 - (line.end + cost) / 54, on: true }];
const row = (sheets, name, page = 'Business case') => sheets.find(s => s.name === page).cells.find(r => r[0] && r[0].v === name).map(c => c.v);

test('the formulas give what the page says', () => {
  const s = BOOKS.moving({ ...base, ways: ways() }); near(row(s, 'Costs once')[3], cost); near(row(s, 'Saves a year')[3], 54 * 250); assert.equal(row(s, 'Paid back in, working days')[3], Math.ceil(cost / 54)); near(row(s, 'Ahead after one year')[3], line.end); near(row(s, 'Ahead after three years')[3], line.end + 54 * 250 * (.8 + .64));
  near(row(s, 'Labor hours a day')[3], 38); near(row(s, 'Labor cost per line picked')[1], 40 * 27 / 3000); near(row(s, 'What waiting costs, each month')[1], 54 * 250 / 12); near(row(s, 'Worth today, three years discounted')[3], (line.end + cost) / 1.1 + 13500 * .8 / 1.21 + 13500 * .64 / 1.331 - cost);
  const months = s.find(x => x.name === 'Month by month').cells; near(months[1][2].v, -cost); near(months[13][2].v, line.end); near(months[37][2].v, line.end + 13500 * 1.44); assert.equal(months.length, 38);
});

test('other numbers from the reader change the result, down to nothing saved at all', () => {
  const s = BOOKS.moving({ ...base, ways: ways() }), put = (at, v) => { s[0].cells[at.slice(1) - 1][1].v = v; BOOKS.calc(s); };
  put(BOOKS.IN.wage, 54); near(row(s, 'Saves a year')[3], 54 * 2 * 250); near(row(s, 'Costs once')[3], 1200 + 1000); put(BOOKS.IN.real, .5); near(row(s, 'Saves a year')[3], 54 * 250); const even = row(s, 'Saved hours that must turn into money to break even in year one')[3]; put(BOOKS.IN.real, even); near(row(s, 'Ahead after one year')[3], 0, 1e-6);
  put(BOOKS.IN.real, 0); assert.equal(row(s, 'Paid back in, working days')[3], 'never'); assert.equal(row(s, 'Saved hours that must turn into money to break even in year one')[3], 'never'); near(row(s, 'Ahead after one year')[3], -2200); for (const p of s) for (const r of p.cells) for (const c of r) if (c && c.f) assert.ok(typeof c.v === 'string' || isFinite(c.v), c.f);
});

test('a new building: opening with ABC, and what each building costs', () => {
  const s = BOOKS.opening({ ...base, ways: [{ name: 'This plan', labor: 40, fix: 0, share: 0, on: true }, { name: 'ABC, fixed after 3 months', labor: 50, fix: 100, share: 62 / 250 }, { name: 'ABC, and leave it', labor: 50, fix: 0, share: 1 }], builds: [{ name: 'Small', racks: 200000, area: 20000, labor: 41, empty: .1, apart: 100, place: { area: 12, rack: 90 } }, { name: 'Large', racks: 300000, area: 30000, labor: 40, empty: .3, on: true }] });
  assert.deepEqual(row(s, 'Extra cost in the first year').slice(1), [0, 62 * 270 + 100 * 40.5, 67500]); assert.deepEqual(row(s, 'Extra cost in five years').slice(1), [0, 62 * 270 + 4050, 67500 * 5]);
  const small = 200000 + 100 * 90 + 5 * ((20000 + 100 * 12) * 11 + 41 * 27 * 250), large = 300000 + 5 * (30000 * 11 + 40 * 27 * 250); near(row(s, 'All of it, over the years you look at', 'Buildings')[1], small); near(row(s, 'More than the cheapest', 'Buildings')[2], large - small); assert.equal(row(s, 'More than the cheapest', 'Buildings')[1], 0);
});

test('the file holds the formulas, their values and the chart, and odd text stays text', async () => {
  const s = BOOKS.moving({ ...base, ways: ways() }), bytes = await XLSX.write(s), text = new TextDecoder('latin1').decode(bytes); for (const f of ['xl/charts/chart1.xml', 'xl/drawings/drawing1.xml', 'xl/worksheets/_rels/sheet2.xml.rels']) assert.ok(text.includes(f), f);
  const back = await XLSX.read(bytes), all = JSON.stringify(back instanceof Map ? [...back] : back); assert.ok(all.includes('Move <27> items')); assert.ok(all.includes('Every move'));
});

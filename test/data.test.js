const test = require('node:test'), assert = require('node:assert/strict');
const E = require('../src/engine.js'), W = require('../src/worker.js'), M = require('../src/match.js'), F = require('../src/files.js'), D = require('../src/data.js'), X = require('../src/xlsx.js'), SAMPLE = require('../src/sample.js');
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
  assert.match(D.check(csv({ Items: items }), 'x').issues[0].text, /no sheet with orders/); const r = D.check(csv({ Items: 'Item ID,Name,Length\nA,B,4\n', Orders: 'Item ID,Quantity\nA,1\n' }), 'x'); assert.equal(r.data, null); assert.ok(r.issues.some(i => i.bad && /matched to Order ID/.test(i.text)));
});
test('bad rows are skipped or repaired, and listed with their row numbers', () => {
  const r = D.check(csv({ Items: items + 'A1,Again,1,1,1,1\nA3,No size,,,,1\nA4,No weight,10,10,10,\n,Nothing,1,2,3,4\n', Orders: 'Order ID,Date,Item ID,Quantity\n1,2026-01-05,A1,2\n1,2026-01-05,ZZ,2\n2,2026-01-06,A2,-1\n' }), 'x'), rows = re => r.issues.find(i => re.test(i.text)).rows; assert.equal(r.data.items.length, 4); assert.equal(r.data.orders.length, 1);
  assert.deepEqual(rows(/twice/), [4]); assert.deepEqual(rows(/Length, width/), [5]); assert.deepEqual(rows(/Weight is missing/), [6]); assert.deepEqual(rows(/No item ID/), [7]); assert.deepEqual(rows(/not on the Items/), [3]); assert.deepEqual(rows(/zero or negative/), [4]);
  const [a, b, c, d] = r.data.items; assert.ok([a.l, b.l].includes(c.l)); assert.ok(d.wt > 0); assert.ok(a.l > 11 && a.l < 12, 'the second row does not replace the first');
});
test('dates in the usual forms', () => { assert.equal(D.dayOf(46000), '2025-12-09'); assert.equal(D.dayOf('2026-1-5'), '2026-01-05'); assert.equal(D.dayOf('25/12/2026'), '2026-12-25'); assert.equal(D.dayOf('soon'), null); assert.equal(D.number('1,234.5'), 1234.5); assert.equal(D.number('2,5'), 2.5); assert.equal(D.number('1.200,5'), 1200.5); assert.equal(D.number('1,234'), 1234); });
const D0 = SAMPLE.build(), S0 = E.slotsFromSettings(E.BUILDING), part = D0.orders.filter((_, i) => i % 6 === 0), file = (name, body) => { const b = typeof body === 'string' ? new TextEncoder().encode(body) : body; return { name, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; }, lines = f => part.flatMap(o => o.lines.map(([i, q], k) => f(o, D0.items[i], q, k))).join('\n');
const total = part.reduce((a, o) => a + o.lines.length, 0);
test('an SAP style export: its field names, German numbers and dates, old text encoding, zeros in front, own location codes', async () => {
  const spot = new Map(S0.map(s => [s.id, `H1-${String(s.aisle).padStart(2, '0')}-${String(s.bay * 2 - 1 + s.side).padStart(3, '0')}-${(s.level + 1) * 10}-${s.pos + 1}`])), de = x => String(Math.round(x * 100) / 100).replace('.', ','), latin = s => Uint8Array.from([...s].map(c => c.charCodeAt(0)));
  const r = await D.readFiles([file('MARA.csv', latin('Stand 12.12.2026\n\nMATNR;MAKTX;MATKL;LAENG;BREIT;HOEHE;MEABM;BRGEW;GEWEI;LGPLA\n' + D0.items.map(i => `${i.id.padStart(18, '0')};Dose Übergröße;${i.family};${de(i.l * 25.4)};${de(i.w * 25.4)};${de(i.h * 25.4)};MM;${de(i.wt / 2.20462)};KG;${spot.get(i.slot)}`).join('\r\n'))), file('LIPS.csv', 'VBELN;MATNR;LFIMG;WADAT\n' + lines((o, i, q) => `${o.id};${i.id};${de(q)};${o.day.split('-').reverse().join('.')}`))]);
  assert.ok(r.data); const { items, orders, slots } = r.data; assert.equal(items.length, D0.items.length); assert.equal(items[0].name, 'Dose Übergröße'); assert.ok(items.every((x, k) => Math.abs(x.l - D0.items[k].l) < .02 && Math.abs(x.wt - D0.items[k].wt) < .02)); assert.equal(r.summary.lines, total); assert.deepEqual(new Set(orders.map(o => o.day)), new Set(part.map(o => o.day)));
  const at = new Map(slots.map(s => [s.id, s])); for (const s of S0) { const q = at.get(spot.get(s.id)); if (q) assert.deepEqual([+q.aisle, q.bay, q.side, q.level, q.pos], [+s.aisle, s.bay, s.side, s.level, s.pos]); } assert.ok(items.every(i => at.has(i.slot)));
});
test('one flat order list is enough, also when the order number is only on its first line', async () => {
  const r = await D.readFiles([file('sales.csv', 'Order #,Created at,Lineitem sku,Lineitem quantity\n' + lines((o, i, q, k) => k ? `,,${i.id},${q}` : `#${o.id},${o.day} 10:22:01 -0500,${i.id},${q}`))]); assert.ok(r.data); assert.equal(r.summary.lines, total); assert.equal(r.data.orders.length, part.length); assert.ok(r.data.items.every(i => i.l > 0 && i.wt > 0)); assert.ok(r.issues.some(i => /no item sizes/.test(i.text)));
});
test('several order files, a location list that knows its items, and reserve locations', async () => {
  const by = new Map(D0.items.map(i => [i.slot, i.id])), us = d => { const [y, m, a] = d.split('-'); return `${+m}/${+a}/${y.slice(2)}`; }, book = k => file(`lines wk${k}.csv`, 'Shipment ID,Ship Date,Item Number,Shipped Qty\n' + part.filter((_, i) => i % 2 === k).flatMap(o => o.lines.map(([i, q]) => `${o.id},${us(o.day)},${D0.items[i].id},${q}`)).join('\n'));
  const r = await D.readFiles([file('Item Master.csv', 'Item Number,Description,Case Length (mm),Case Width (mm),Case Height (mm),Gross Weight (g),Hazmat\n' + D0.items.map((i, k) => `${i.id},"${i.name}",${k % 9 ? [i.l, i.w, i.h].map(x => Math.round(x * 25.4)).join() : '1,1,1'},${Math.round(i.wt * 453.592)},${i.zone ? 'Y' : 'N'}`).join('\n')), file('Locations.csv', 'Location,Loc Type,Aisle,Bay,Tier,Position,SKU,Zone\n' + S0.map(s => `${s.id},${{ pallet: 'PLT', flow: 'CF', shelf: 'STATIC' }[s.type]},${s.aisle},${s.bay * 2 - 1 + s.side},${s.level + 1},${s.pos + 1},${by.get(s.id) || ''},${s.zone ? 'HAZ' : 'FWD'}`).join('\n') + '\nR1,RESERVE,99,1,4,1,,\n'), book(0), book(1)]);
  assert.ok(r.data); assert.equal(r.summary.lines, total); assert.equal(r.data.slots.length, S0.length); r.data.slots.forEach((s, k) => assert.deepEqual([s.type, s.aisle, s.bay, s.side, s.level, s.pos, s.zone], [S0[k].type, S0[k].aisle, S0[k].bay, S0[k].side, S0[k].level, S0[k].pos, S0[k].zone]));
  r.data.items.forEach((i, k) => { assert.equal(i.slot, D0.items[k].slot); assert.equal(i.zone, D0.items[k].zone); assert.ok(i.l > 2); }); assert.equal(r.summary.guessed, Math.ceil(D0.items.length / 9));
});
test('files saved as Unicode text, web pages called .xls, and sizes in one cell', async () => {
  const u16 = s => { const b = new Uint8Array(2 + s.length * 2); b[0] = 255; b[1] = 254; for (let i = 0; i < s.length; i++) { b[2 + i * 2] = s.charCodeAt(i) & 255; b[3 + i * 2] = s.charCodeAt(i) >> 8; } return b; };
  const r = await D.readFiles([file('Artikel.txt', u16('Article\tDimensions (cm)\tWeight\nA1\t30 x 20 x 10\t5 kg\nA2\t40 x 30 x 20\t9 kg\n')), file('orders.xls', '<html><table><tr><th colspan=2>Report</th></tr><tr><th>Order Number</th><th>Article</th><th>Order Date</th></tr><tr><td>7</td><td>A1</td><td>05 Mar 2026</td></tr><tr><td>7</td><td>A&#50;</td><td>05 Mar 2026</td></tr></table>')]);
  assert.ok(r.data); const [a] = r.data.items; assert.deepEqual([a.l, a.w, a.h, a.wt].map(x => Math.round(x * 100) / 100), [11.81, 7.87, 3.94, 11.02]); assert.deepEqual(r.data.orders, [{ id: '7', day: '2026-03-05', lines: [[0, 1], [1, 1]] }]);
});
test('what cannot be used says why', async () => {
  const why = async (...f) => (await D.readFiles(f)).issues[0]; assert.match((await why(file('a.csv', ''))).text, /empty/); assert.match((await why(file('a.xls', Uint8Array.of(0xD0, 0xCF, 1, 2)))).text, /old \.xls/); assert.match((await why(file('a.pdf', '%PDF-1.7'))).text, /not supported/); assert.match((await why(file('a.xlsx', 'PK\u0003\u0004nothing here'))).text, /could not be read|not a valid/);
  const r = D.check(csv({ Items: items, Orders: 'Order ID,Item ID,Quantity\n1,Soup,1\n2,Chips,1\n' }), 'x'); assert.equal(r.data, null); assert.match(r.issues[0].text, /Only 0%.*"Soup".*"A1"/);
});
test('day and month: a number above 12 settles it, and otherwise the days that lie close together', () => {
  assert.equal(M.order(['03/04/2026', '13/04/2026']).order, 'day'); assert.equal(M.order(['04/03/2026', '04/13/2026']).order, 'month'); assert.deepEqual([M.order(['01/04/2026', '02/04/2026', '03/04/2026']).order, M.order(['04/01/2026', '04/02/2026', '04/03/2026']).order], ['day', 'month']); assert.equal(M.dayOf('02/03/2026', 'day'), '2026-03-02'); assert.equal(M.dayOf('Mar 5, 2026'), '2026-03-05'); assert.equal(M.dayOf('20260305'), '2026-03-05');
});
test('location codes in other shapes', () => {
  const make = f => { const out = []; for (let a = 1; a <= 5; a++) for (let b = 1; b <= 12; b++) for (let l = 1; l <= 3; l++) for (let p = 1; p <= 2; p++) out.push(f(a, b, l, p)); return out; }, pad = n => String(n).padStart(2, '0');
  for (const f of [(a, b, l, p) => `${String.fromCharCode(64 + a)}${pad(b)}-${l}${'AB'[p - 1]}`, (a, b, l, p) => `${pad(a)}.${pad(b)}.${'ABC'[l - 1]}.${p}`, (a, b, l, p) => pad(a) + pad(b) + pad(l) + pad(p), (a, b, l, p) => `WH2-A${pad(a)}-B${pad(b)}-L${l}-P${p}`]) { const ids = make(f), c = M.codes(ids), q = M.places(ids, c); assert.ok(c, f(1, 2, 3, 1)); assert.equal(new Set(q.map(x => x.aisle)).size, 5, c.example); assert.equal(new Set(q.map(x => [x.aisle, x.bay, x.side, x.level, x.pos].join())).size, ids.length, c.example); assert.equal(Math.max(...q.map(x => x.level)), 3, c.example); }
});
test('a mistyped year and a quiet Sunday do not become check days', () => {
  const lone = [{ id: 'x', day: '2062-01-01', lines: [[0, 1]] }], rows = [['Order ID', 'Date', 'Item ID', 'Quantity'], ...[...part, ...lone].flatMap(o => o.lines.map(([i, q]) => [o.id, o.day, D0.items[i].id, q]))], r = D.check([{ name: 'Items', rows: [['Item ID', 'Length', 'Width', 'Height', 'Weight'], ...D0.items.map(i => [i.id, i.l, i.w, i.h, i.wt])] }, { name: 'Orders', rows }], 'x'); assert.ok(r.data.orders.every(o => o.day < '2030')); assert.ok(r.issues.some(i => /months away/.test(i.text)));
  const last = part.map(o => o.day).sort().pop(), next = new Date(Date.parse(last) + 864e5).toISOString().slice(0, 10), p = W.plan({ data: { ...r.data, orders: [...r.data.orders, { id: 's', day: next, lines: [[0, 1]] }] }, building: E.BUILDING, rules: E.RULES, start: 'empty', ms: 200 }); assert.ok(p.days.includes(next)); assert.ok(!p.check.includes(next)); assert.ok(p.check.includes(last));
});
test('a new item borrows the sales of another one, spread over other orders, and is removed without a trace', () => {
  const base = require('../src/sample.js').build(), n = base.items.length, count = (d, s) => d.orders.reduce((a, o) => a + o.lines.filter(l => l[0] === s).length, 0), of = d => d.orders.reduce((a, o) => a + o.lines.length, 0), like = base.items.findIndex((_, s) => count(base, s) > 400), was = JSON.stringify(base.orders);
  const d = D.withNew(base, [{ item: { id: 'NEW-1', name: 'New', h: 5 }, like, pct: 150 }, { item: { id: 'NEW-2', name: 'Newer' }, like, pct: 20 }]);
  assert.equal(d.items.length, n + 2); assert.equal(d.items[n].h, 5); assert.equal(d.items[n].l, base.items[like].l); assert.equal(d.items[n].slot, ''); assert.equal(d.orders.length, base.orders.length);
  assert.ok(Math.abs(count(d, n) / count(base, like) - 1.5) < .1); assert.ok(Math.abs(count(d, n + 1) / count(base, like) - .2) < .06); assert.equal(count(d, like), count(base, like)); assert.equal(of(d) - of(base), count(d, n) + count(d, n + 1));
  const both = d.orders.filter(o => o.lines.some(l => l[0] === n) && o.lines.some(l => l[0] === like)).length; assert.ok(both < count(d, n) * .4); for (const o of d.orders) assert.equal(new Set(o.lines.map(l => l[0])).size, o.lines.length);
  assert.equal(JSON.stringify(base.orders), was); assert.equal(D.withNew(base, []), base);
  const p = require('../src/worker.js').plan({ data: d, building: require('../src/engine.js').BUILDING, rules: require('../src/engine.js').RULES, start: 'today', ms: 500 }); assert.ok(p.base[n] >= 0 && p.base[n + 1] >= 0);
});
test('column names in French, German and Spanish, and what online shops call them', () => {
  const read = (name, titles) => { const m = require('../src/match.js').sheet({ name, rows: [titles, titles.map(() => '1')] }, 0); return [m.kind, Object.fromEntries(Object.entries(m.col).map(([k, i]) => [k, i]))]; };
  const items = ['id', 'name', 'family', 'l', 'w', 'h', 'wt', 'slot'], orders = ['order', 'date', 'id', 'qty'], as = keys => Object.fromEntries(keys.map((k, i) => [k, i]));
  for (const t of [['Code article', 'Désignation', 'Famille', 'Longueur (cm)', 'Largeur (cm)', 'Hauteur (cm)', 'Poids (kg)', 'Emplacement'], ['Artikelnummer', 'Bezeichnung', 'Warengruppe', 'Länge mm', 'Breite mm', 'Höhe mm', 'Gewicht g', 'Lagerplatz'], ['Código', 'Descripción', 'Familia', 'Largo', 'Ancho', 'Alto', 'Peso', 'Ubicación'], ['Product code', 'Description', 'Department', 'Length cm', 'Width cm', 'Height cm', 'Weight g', 'Bin location']]) assert.deepEqual(read('Sheet1', t), ['Items', as(items)], t.join());
  for (const t of [['N° commande', "Date d'expédition", 'Code article', 'Qté'], ['Auftragsnr.', 'Lieferdatum', 'Artikelnr.', 'Menge'], ['Número de pedido', 'Fecha', 'Artículo', 'Cantidad'], ['Order no', 'Ship date', 'Product code', 'Pcs']]) assert.deepEqual(read('Sheet1', t), ['Orders', as(orders)], t.join());
});
test('location codes with a letter for the aisle, and left and right inside', () => {
  const M = require('../src/match.js'), all = f => ['A', 'B', 'C', 'D', 'E'].flatMap(a => Array.from({ length: 20 }, (_, b) => ['L', 'R'].flatMap(s => [1, 2, 3].flatMap(l => [1, 2].map(p => f(a, String(b + 1).padStart(2, '0'), s, l, p))))).flat());
  const read = (ids, one) => { const c = M.codes(ids); return M.places(ids, c)[ids.indexOf(one)]; }; assert.deepEqual(read(all((a, b, s, l, p) => `${a}${b}.${s}${l}.${p}`), 'B07.R3.2'), { aisle: 'B', bay: 7, side: 2, level: 3, pos: 2 });
  assert.deepEqual(read(all((a, b, s, l, p) => p === 1 ? `${a}-${b}-${s}-${l}` : '').filter(Boolean), 'C-12-L-2'), { aisle: 'C', bay: 12, side: 1, level: 2, pos: 1 });
  assert.deepEqual(read(['A1', 'A2', 'B1'].flatMap(a => Array.from({ length: 30 }, (_, b) => [1, 2, 3].map(l => `${a}-${String(b + 1).padStart(2, '0')}-${l}`)).flat()), 'A2-05-2').aisle, 'A2');   // zone and aisle stay one name
});
test('kinds of rack in other languages', async () => {
  const kinds = { Palette: 'pallet', Palettier: 'pallet', Palettenregal: 'pallet', Rayonnage: 'shelf', Fachbodenregal: 'shelf', Dynamique: 'flow', 'Durchlaufregal': 'flow', 'Behälter': 'bins', 'Double profondeur': 'double', 'Pallet flow': 'lane', 'Carton flow': 'flow', Shelving: 'shelf', 'Static bin shelving': 'bins' }, names = Object.keys(kinds);
  const slots = [['Slot ID', 'Type', 'Aisle', 'Bay', 'Level'], ...names.flatMap((k, a) => Array.from({ length: 6 }, (_, b) => [`${a + 10}-${b + 1}-1`, k, a + 10, b + 1, 1]))], r = D.check([{ name: 'Slots', rows: slots }, { name: 'Items', rows: [['Item ID', 'Length', 'Width', 'Height', 'Weight', 'Current slot'], ...names.map((_, a) => ['I' + a, 10, 8, 6, 5, `${a + 10}-1-1`])] }, { name: 'Orders', rows: [['Order ID', 'Item ID', 'Quantity'], ...names.map((_, a) => ['O' + a, 'I' + a, 1])] }], 'x.xlsx');
  for (const [a, k] of names.entries()) assert.equal(r.data.slots.find(s => s.id === `${a + 10}-1-1`).type, kinds[k], k);
});
test('an order export straight from a shop system: invoices, postage lines, returns and no sizes', () => {
  const rows = [['Invoice', 'StockCode', 'Description', 'Quantity', 'InvoiceDate', 'Price', 'Customer ID', 'Country']]; for (let i = 0; i < 40; i++) rows.push([536365 + (i >> 2), `2${100 + i % 9}A`, `LANTERN ${i % 9}`, i % 3 ? 2 : 24, `12/${1 + (i >> 3)}/10 8:26`, 2.5, 17850, 'United Kingdom']);
  rows.push([536365, 'POST', 'POSTAGE', 1, '12/1/10 8:26', 18, 17850, 'France'], [536366, 'C2', 'CARRIAGE', 1, '12/1/10 8:26', 50, 1, 'EIRE'], [536367, 'AMAZONFEE', 'AMAZON FEE', 1, '12/1/10 8:26', 13000, '', 'UK'], [536367, 'M', 'Manual', 1, '12/1/10 8:26', 5, '', 'UK'], ['C536379', '2100A', 'LANTERN 0', -1, '12/1/10 9:41', 2.5, 14527, 'UK']);
  const maps = D.match({ export: rows }), r = D.build(maps, 'export.csv'), again = D.build(maps, 'export.csv', { typical: 'box' }); assert.ok(r.data); assert.equal(maps[0].col.order, 0); assert.equal(r.data.items.length, 9); assert.equal(r.data.items[0].name, 'LANTERN 0'); assert.equal(r.summary.lines, 40); assert.equal(r.summary.days, 5);
  assert.ok(r.issues.some(x => /fee or a service/.test(x.text) && x.rows.length === 4)); assert.ok(r.issues.some(x => /return/.test(x.text) && x.rows.length === 1)); assert.equal(r.summary.typical, 'small'); assert.equal(r.data.items[0].l, 6); assert.equal(again.data.items[0].l, 9);
});
test('a fee on the item list gets no slot, and a real item with an odd name keeps its place', () => {
  const r = D.check(csv({ items: 'Item ID;Name;Length;Width;Height\nA1;Soup;12;8;6\nA2;Freight charge;;;\nA3;Shipping;14;10;8\n', orders: 'Order ID;Date;Item ID;Quantity\n1;2026-03-14;A1;2\n1;2026-03-14;A2;1\n1;2026-03-14;A3;1\n' }), 'x.csv'); assert.deepEqual(r.data.items.map(i => i.id), ['A1', 'A3']); assert.equal(r.summary.lines, 2); assert.equal(r.summary.typical, '');
});
test('the real orders in the page are whole', () => {
  const d = require('../src/shop.js').build(), days = [...new Set(d.orders.map(o => o.day))]; assert.equal(d.items.length, 2401); assert.equal(new Set(d.items.map(i => i.id)).size, 2401); assert.equal(d.orders.length, 783); assert.equal(days.length, 8); assert.equal(days[0], '2010-12-01');
  assert.ok(d.orders.every(o => o.lines.length && o.lines.every(([i, q]) => d.items[i] && q > 0 && Number.isInteger(q)))); assert.ok(!d.items.some(i => /postage|carriage|amazon fee/i.test(i.name)));
});

test('SAP tables as they come: ship dates, sizes, pick slots and the slot list in files of their own', () => {
  const id = i => i.id.padStart(18, '0'), sheets = [
    { name: 'LIPS', rows: [['VBELN', 'POSNR', 'MATNR', 'LFIMG', 'VRKME'], ...D0.orders.flatMap(o => o.lines.map(([i, q], k) => [o.id, k * 10 + 10, id(D0.items[i]), q, 'CS']))] },
    { name: 'LIKP', rows: [['VBELN', 'LFART', 'WADAT_IST'], ...D0.orders.map(o => ['00' + o.id, 'LF', o.day.replace(/-/g, '')])] },
    { name: 'MARM', rows: [['MATNR', 'MEINH', 'LAENG', 'BREIT', 'HOEHE', 'MEABM', 'BRGEW', 'GEWEI'], ...D0.items.map(i => [id(i), 'CS', i.l, i.w, i.h, 'IN', i.wt, 'LB'])] },
    { name: 'MLGT', rows: [['MATNR', 'LGNUM', 'LGTYP', 'LGPLA'], ...D0.items.map(i => [id(i), '001', '', i.slot])] },
    { name: 'LAGP', rows: [['LGNUM', 'LGTYP', 'LGPLA'], ...S0.map(s => ['001', s.type, s.id])] }];
  for (const list of [sheets, [...sheets].reverse()]) { const r = D.check(list, 'SAP'); assert.ok(r.data, JSON.stringify(r.issues)); const m = r.summary; assert.deepEqual([m.items, m.orders, m.days, m.slots, m.located], [D0.items.length, D0.orders.length, new Set(D0.orders.map(o => o.day)).size, S0.length, D0.items.length]); assert.ok(!r.issues.some(x => /twice|Item ID/.test(x.text))); const type = new Map(S0.map(s => [s.id, s.type])); assert.ok(r.data.slots.every(s => s.type === type.get(s.id))); }
  const odd = D.check([sheets[0], { name: 'LIKP', rows: [sheets[1].rows[0], ...sheets[1].rows.slice(1).map(r => ['X' + r[0], ...r.slice(1)])] }], 'SAP'); assert.equal(odd.summary.undated, 10); assert.ok(odd.issues.some(x => /No order in "LIKP"/.test(x.text)));
  const only = D.check([sheets[1]], 'SAP'); assert.equal(only.data, null); assert.ok(only.issues.some(x => x.bad));
});

test('an item with a row for the each, the case and the pallet is taken in the unit its orders use', () => {
  const master = rows => 'Item Number,UOM,Qty per UOM,Length,Width,Height,Weight\n' + rows.join('\n'), A = ['A,PLT,480,48,40,50,900', 'A,CS,12,16,12,10,24', 'A,EA,1,5,4,3,2'], B = ['B,CS,6,14,10,8,18', 'B,EA,1,6,4,4,3'], C = ['C,EA,1,9,9,9,4'];
  const orders = 'Order ID,Item ID,Quantity,UOM\n1,A,2,CS\n2,A,1,CS\n3,A,24,EA\n4,B,5,EA\n5,B,1,CS\n6,B,2,EA\n7,C,3,EA\n';
  for (const rows of [[...A, ...B, ...C], [...C, ...B, ...A].reverse(), [...A].reverse().concat(C, B)]) {
    const r = D.check(csv({ items: master(rows), orders }), 'x'), get = id => r.data.items.findIndex(i => i.id === id), a = r.data.items[get('A')], b = r.data.items[get('B')], q = (o, id) => r.data.orders.find(x => x.id === o).lines.find(l => l[0] === get(id))[1];
    assert.deepEqual([a.l, a.w, a.h, a.wt, a.perPallet], [16, 12, 10, 24, 40]); assert.deepEqual([b.l, b.wt, b.perPallet], [6, 3, 0]); assert.equal(r.data.items.length, 3); assert.deepEqual([q('1', 'A'), q('3', 'A'), q('4', 'B'), q('5', 'B'), q('7', 'C')], [2, 2, 5, 6, 3]);
    assert.ok(!r.issues.some(x => /twice/.test(x.text))); assert.match(r.issues.find(x => /converted/.test(x.text)).text, /^2 lines/); assert.ok(!('worth' in a));
  }
  const bare = D.check(csv({ items: master([...A, ...B, ...C]), orders: 'Order ID,Item ID,Quantity\n1,A,2\n2,B,1\n' }), 'x'); assert.equal(bare.data.items[0].l, 5); assert.ok(bare.issues.some(x => /do not say which/.test(x.text)));
  const named = D.check(csv({ items: 'Item Number,Description,UOM,Qty per UOM,Length,Width,Height,Weight\nA,Soup,EA,1,5,4,3,2\nA,,CS,12,16,12,10,24\n', orders: 'Order ID,Item ID,Quantity,UOM\n1,A,2,CS\n' }), 'x').data.items[0]; assert.deepEqual([named.name, named.l], ['Soup', 16]);
  const same = D.check(csv({ items: master(['A,CS,12,16,12,10,24', 'A,CS,12,9,9,9,9']), orders: 'Order ID,Item ID,Quantity,UOM\n1,A,2,CS\n' }), 'x'); assert.equal(same.data.items[0].l, 16); assert.ok(same.issues.some(x => /twice/.test(x.text)));
});

test('shoes and clothes: every size is an item of its own, also when the item list writes it another way', () => {
  const raw = 'codCustomer;orderNumber;Reference;Size (US);quantity (units);creationDate;waveNumber\nC1;1;8N10;9;2;19/10/2023 07:18;4\nC1;1;8N10;10.0;1;19/10/2023 07:18;4\nC2;2;8N10;9.0;1;20/10/2023 07:18;5\nC2;2;QV0B;XL;1;20/10/2023 07:18;5\nC2;3;QV0B;M;1;20/10/2023 07:18;5\n', r = D.check(csv({ Customer_Order: raw }), 'x');
  assert.ok(r.data, JSON.stringify(r.issues)); assert.deepEqual(r.data.items.map(i => i.id), ['8N10-9', '8N10-10', 'QV0B-XL', 'QV0B-M']); assert.deepEqual(r.data.orders.map(o => o.day), ['2023-10-19', '2023-10-20', '2023-10-20']); assert.ok(r.issues.some(x => /several sizes/.test(x.text)));
  const two = D.check(csv({ Customer_Order: raw, Products: 'Reference,Size,Length,Width,Height,Weight\n8N10,9,13,8,5,2.6\n8N10,10,14,8,5,2.8\nQV0B,M,10,8,2,.5\nQV0B,XL,11,9,2,.6\n' }), 'x'); assert.equal(two.data.items.find(i => i.id === '8N10-10').l, 14); assert.equal(two.summary.lines, 5);
  const plain = D.check(csv({ Orders: 'Order ID,Date,SKU,Size,Quantity\n1,2026-01-05,A,M,1\n2,2026-01-06,B,L,1\n3,2026-01-06,A,M,1\n' }), 'x'); assert.deepEqual(plain.data.items.map(i => i.id), ['A', 'B']);   // the SKU already says it all
  const dims = D.check(csv({ Items: 'SKU,Name,Size\nA,Soup,12 x 8 x 6\nB,Chips,16x12x10\n', Orders: 'Order ID,Date,SKU,Quantity\n1,2026-01-05,A,1\n2,2026-01-06,B,1\n' }), 'x'); assert.deepEqual([dims.data.items[0].l, dims.data.items[1].h], [12, 10]);
});
test('orders without dates are spread over the days somebody says, and the page says so', () => {
  const rows = Array.from({ length: 300 }, (_, i) => `${i + 1},${'ABCDE'[i % 5]},1`).join('\n'), sheets = csv({ Orders: 'Order ID,SKU,Quantity\n' + rows }), days = opt => new Set(D.check(sheets, 'x', opt).data.orders.map(o => o.day)).size;
  const r = D.check(sheets, 'x', {}); assert.equal(r.summary.undated, 10); assert.equal(days({}), 10); assert.ok(r.issues.some(x => /only a guess/.test(x.text))); assert.equal(days({ days: 60 }), 60); assert.equal(days({ days: 1 }), 1);
  const list = [...new Set(D.check(sheets, 'x', { days: 120 }).data.orders.map(o => o.day))]; assert.deepEqual([...list].sort(), list);
});
test('items that share a slot each get a part of it, and two digits can be the level and the place', () => {
  const at = []; for (const a of 'ABCD') for (let b = 1; b <= 10; b++) for (const p of ['11', '12', '13', '21', '22', '23']) at.push(`${a}-${String(b).padStart(2, '0')}-${p}`);
  const orders = n => 'Order ID,Date,SKU,Quantity,Location\n' + Array.from({ length: 800 }, (_, i) => `${i},2026-01-${String(5 + i % 8).padStart(2, '0')},S${i % n},1,${at[(i % n) % 90]}`).join('\n');
  const many = D.check(csv({ Orders: orders(300) }), 'x'); assert.ok(many.data); assert.equal(many.summary.located, 300); assert.ok(many.issues.some(x => /90 slots hold more than one item/.test(x.text)));
  const slots = many.data.slots, ids = new Set(slots.map(s => s.id)); assert.equal(slots.length, 300); assert.equal(ids.size, 300); assert.equal(new Set(slots.map(s => s.home)).size, 90); assert.ok(many.data.items.every(i => ids.has(i.slot))); assert.equal(new Set(many.data.items.map(i => i.slot)).size, 300);
  for (const s of slots) assert.ok(s.w > 0 && s.pos >= 0 && s.pos < s.posCount, s.id);
  const pile = D.check(csv({ Orders: orders(90) + '\n' + Array.from({ length: 40 }, (_, i) => `9${i},2026-01-12,P${i},1,DOCK-1`).join('\n') }), 'x'); assert.equal(pile.summary.located, 90); assert.ok(pile.issues.some(x => /DOCK-1 holds 40 items/.test(x.text))); assert.ok(!pile.data.slots.some(s => /DOCK/.test(s.id)));
  const few = D.check(csv({ Orders: orders(95) }), 'x'); assert.equal(few.summary.located, 95); const s = few.data.slots.find(x => x.id === 'A-01-23'); assert.deepEqual([s.level, s.pos], [1, 2]); const half = few.data.slots.filter(x => x.home === 'A-01-22'); assert.deepEqual(half.map(x => [x.id, x.level, x.pos]), [['A-01-22 (1)', 1, 2], ['A-01-22 (2)', 1, 3]]);
  const moved = D.check(csv({ Orders: 'Order ID,Date,SKU,Quantity,Location\n' + at.slice(0, 60).map((l, i) => `${i},2026-01-05,S${i},1,${l}`).join('\n') + '\n901,2026-03-20,S0,1,D-10-23\n902,2026-03-21,S0,1,D-10-23\n903,2026-03-21,S0,1,D-10-22\n' }), 'x'); assert.equal(moved.data.items[0].slot, 'D-10-23'); assert.ok(moved.issues.some(x => /1 item was picked from more than one slot/.test(x.text)));
});

test('top levels where nobody picks are reserve, unless the file says what they are', () => {
  const at = []; for (const a of 'ABCD') for (let b = 1; b <= 10; b++) for (const p of ['11', '12', '13', '21', '22', '23', '30', '40']) at.push(`${a}-${String(b).padStart(2, '0')}-${p}`);
  const low = at.filter(x => /[12].$/.test(x)), Orders = 'Order ID,Date,SKU,Quantity,Location\n' + Array.from({ length: 800 }, (_, i) => `${i},2026-01-${String(5 + i % 8).padStart(2, '0')},S${i % 200},1,${low[i % 200]}`).join('\n');
  const r = D.check(csv({ Orders, Slots: 'Slot\n' + at.join('\n') }), 'x'); assert.equal(r.data.slots.length, 240); assert.ok(r.issues.some(x => /80 slots left out as reserve, because next to nothing is picked from level 3 up/.test(x.text))); assert.equal(r.summary.located, 200);
  const told = D.check(csv({ Orders, Slots: 'Slot,Type\n' + at.map(x => x + ',Shelf').join('\n') }), 'x'); assert.equal(told.data.slots.length, 320);
  assert.equal(D.check(csv({ Orders, Slots: 'Slot\n' + at.join('\n') }), 'x', { spare: 'use' }).data.slots.length, 320);
  const wide = at.concat(low.map(x => x.replace(/^[A-D]/, c => 'EFGH'['ABCD'.indexOf(c)]))), opt = {}, aisles = D.check(csv({ Orders: Orders, Slots: 'Slot\n' + wide.join('\n') }), 'x', opt); assert.equal(aisles.data.slots.length, 240); assert.equal(opt.idle.where, 'from level 3 up and in aisles E, F, G and H'); assert.equal(opt.idle.n, 320);
  const few = D.check(csv({ Orders: Orders + '\n900,2026-01-12,T1,1,A-01-30\n', Slots: 'Slot\n' + at.join('\n') }), 'x'); assert.equal(few.data.slots.length, 241); assert.equal(few.summary.located, 201);
});
test('one pick history is enough: today comes from the slots the lines were picked from', () => {
  const lines = D0.orders.slice(0, 4000).flatMap(o => o.lines.map(([i, q]) => `${o.day},${o.id},${D0.items[i].id},${q},${D0.items[i].slot},P1`)).join('\n'), r = D.check(csv({ pick_history: 'Pick Date,Order,SKU,Qty Picked,From Location,Picker\n' + lines }), 'x');
  assert.ok(r.summary.located > 900 && r.summary.located === r.summary.items); const home = new Map(D0.items.map(i => [i.id, i.slot])); assert.ok(r.data.items.every(i => i.slot === home.get(i.id))); assert.ok(r.issues.some(x => /comes from the order lines/.test(x.text)));
  const shop = D.check(csv({ Orders: 'Order ID,Date,SKU,Quantity,Location\n' + Array.from({ length: 200 }, (_, i) => `${i},2026-01-${String(5 + i % 8).padStart(2, '0')},S${i % 50},1,Store ${i % 3}`).join('\n') }), 'x'); assert.equal(shop.summary.located, 0); assert.equal(shop.data.slots, null);
  const listed = D.check(csv({ Items: 'SKU,Current slot\n' + D0.items.map(i => `${i.id},${i.slot}`).join('\n'), picks: 'Pick Date,Order,SKU,Qty,From Location\n' + D0.orders.slice(0, 500).flatMap(o => o.lines.map(([i, q]) => `${o.day},${o.id},${D0.items[i].id},${q},X-99-99`)).join('\n') }), 'x'); assert.equal(listed.data.items[3].slot, D0.items[3].slot);
});

test('exports laid out the way common systems do it: the right column is the item, the slot and the order', () => {
  const os = D0.orders.slice(0, 600), n = os.reduce((a, o) => a + o.lines.length, 0), rows = f => os.flatMap((o, x) => o.lines.map(([i, q], k) => f(o, D0.items[i], q, k, x))), us = d => `${d.slice(5, 7)}/${d.slice(8)}/${d.slice(0, 4)}`;
  const kinds = {   // titles, rows, whether the file says where things are, and the name of an item
    shop: [['Order Number', 'Order Date', 'SKU', 'Item #', 'Item Name', 'Quantity (- Refund)'], rows((o, i, q, k) => [o.id, o.day, i.id, k + 1, i.name, q]), false, i => i.name],
    cart: [['Name', 'Email', 'Created at', 'Lineitem quantity', 'Lineitem name', 'Lineitem sku', 'Location'], rows((o, i, q, k) => ['#' + o.id, 'x', k ? '' : o.day + ' 09:00:00 -0500', q, i.name, i.id, 'Main']), false, i => i.name],
    picks: [['No.', 'Line No.', 'Source No.', 'Item No.', 'Description', 'Location Code', 'Zone Code', 'Bin Code', 'Quantity', 'Unit of Measure Code', 'Registering Date'], rows((o, i, q, k) => ['P' + o.id, k, 'SO' + o.id, i.id, i.name, 'MAIN', 'PICK', i.slot, q, 'CS', us(o.day)]), true, i => i.name],
    moves: [['Date', 'Reference', 'Product', 'From', 'To', 'Quantity', 'Unit'], rows((o, i, q) => [o.day + ' 08:12:11', 'WH/PICK/' + o.id, i.id, 'WH/Stock/' + i.slot, 'WH/Output', q, 'Units']), true, i => i.id],
    ledger: [['Date', 'Document Number', 'Name', 'Item', 'Quantity', 'Bin Number'], rows((o, i, q, k, x) => [us(o.day), 'IF' + o.id, 'Customer ' + x % 40, i.id, q, i.slot]), true, i => i.id],
    codes: [['TC_ORDER_ID', 'ITEM_NAME', 'QTY_PULLD', 'LOCN_BRCD', 'MOD_DATE_TIME'], rows((o, i, q) => [o.id, i.id, q, i.slot, o.day + ' 08:00:00.000']), true, i => i.id],
    tasks: [['TANUM', 'MATNR', 'VLPLA', 'NLPLA', 'VSOLM', 'MEINS', 'QDATU', 'VBELN'], rows((o, i, q) => ['T' + o.id, i.id, i.slot, 'X1', q, 'CS', o.day.replace(/-/g, ''), o.id]), true, i => i.id] };
  const by = new Map(D0.items.map(i => [i.id, i])), S = new Map(S0.map(s => [s.id, s])); for (const [k, [titles, list, placed, name]] of Object.entries(kinds)) {
    const r = D.check([{ name: 'export', rows: [titles, ...list] }], 'x'), m = r.summary; assert.ok(r.data, k + JSON.stringify(r.issues)); assert.deepEqual([m.orders, m.lines, m.days, m.located > 0], [os.length, n, new Set(os.map(o => o.day)).size, placed], k);
    for (const i of r.data.items) { const real = by.get(i.id); assert.ok(real, k); assert.equal(i.name, name(real), k); assert.equal(i.zone, ''); if (placed) assert.ok(i.slot.endsWith(real.slot), k); }
    if (r.data.slots) for (const s of r.data.slots) { const real = S.get(s.id.replace('WH/Stock/', '')); assert.deepEqual([+s.aisle, s.bay, s.side, s.level, s.pos], [+real.aisle, real.bay, real.side, real.level, real.pos], k); }
  }
});

test('location codes with the site in front, letters or two-digit places give the same building', () => {
  const z = n => String(n).padStart(2, '0'), c = n => String.fromCharCode(64 + n), styles = { plain: (a, b, l, p) => `${z(a)}-${z(b)}-${c(l)}${p}`, site: (a, b, l, p) => `W1-${z(a)}-${z(b)}-${c(l)}${p}`, path: (a, b, l, p) => `WH/Stock/${z(a)}-${z(b)}-${c(l)}${p}`, state: (a, b, l, p) => `NJ-${c(a)}-${z(b)}-${l}-${p}`, digits: (a, b, l, p) => `${c(a)}-${z(b)}-${l}${p}`, floor: (a, b, l, p) => `1-${c(a)}-${z(b)}-${l}${p}`, dots: (a, b, l, p) => [a, b, l, p].map(z).join('.'), packed: (a, b, l, p) => c(a) + z(b) + z(l) + z(p), short: (a, b, l, p) => c(a) + z(b) + l + p, half: (a, b, l, p) => `${z(a)}-${z(b)}-${l}${z(p)}`, glued: (a, b, l, p) => 'W1' + c(a) + z(b) + z(l) + z(p) };
  for (const [k, f] of Object.entries(styles)) { const want = [], ids = []; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 20; b++) for (let l = 1; l <= 4; l++) for (let p = 1; p <= 3; p++) { ids.push(f(a, b, l, p)); want.push([a, Math.ceil(b / 2), b % 2 ? 1 : 2, l, p]); }
    const code = M.codes(ids), got = M.places(ids, code), names = [...new Set(got.map(o => o.aisle))]; assert.equal(names.length, 6, k); got.forEach((o, i) => assert.deepEqual([names.indexOf(o.aisle) + 1, o.bay, o.side, o.level, o.pos], want[i], `${k} ${ids[i]}`)); }
  const one = []; for (let b = 1; b <= 20; b++) for (let l = 1; l <= 4; l++) for (let p = 1; p <= 3; p++) one.push(`A-${z(b)}-${l}-${p}`); assert.equal(M.codes(one).roles.join(), 'aisle,bay,level,pos');   // one aisle is still an aisle
  const run = []; for (let a = 1; a <= 4; a++) for (let k = 1; k <= 60; k++) run.push(`${c(a)}-${String(k).padStart(3, '0')}`); assert.equal(M.codes(run).roles.join(), 'aisle,bay');   // a number that just runs on is not cut up
});

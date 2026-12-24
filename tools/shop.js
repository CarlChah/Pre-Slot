// Makes src/shop.js, the real orders that can be opened in the page, from a public file.
//   node tools/shop.js online_retail_II_20k.csv
// The file: https://sagemaker-sample-files.s3.amazonaws.com/datasets/tabular/online_retail/online_retail_II_20k.csv
// It holds the first rows of Online Retail II: Chen, D. (2012), UCI Machine Learning Repository, https://doi.org/10.24432/C5CG6D, CC BY 4.0.
const fs = require('fs'), path = require('path'), DATA = require('../src/data.js');
(async () => {
  const file = process.argv[2]; if (!file) throw new Error('Name the file to read.');
  const { data } = await DATA.readFiles([new File([fs.readFileSync(file)], path.basename(file))]), b36 = n => n.toString(36), days = new Map();
  for (const o of data.orders) { if (!days.has(o.day)) days.set(o.day, []); days.get(o.day).push(`${o.id} ${o.lines.map(([i, q]) => b36(i) + (q > 1 ? '*' + b36(q) : '')).join(' ')}`); }
  const tidy = s => { const t = s.replace(/\s+/g, ' ').trim().toLowerCase(); return t[0].toUpperCase() + t.slice(1); }, items = data.items.map(i => `${i.id} ${tidy(i.name)}`), text = list => '`' + list.join('\n').replace(/[\\`$]/g, '\\$&') + '`';
  fs.writeFileSync(path.join(__dirname, '../src/shop.js'), `/* Real orders to try the page with: the first days of December 2010 at a UK gift shop, made by tools/shop.js.
   Online Retail II, Chen, D. (2012), UCI Machine Learning Repository, https://doi.org/10.24432/C5CG6D, CC BY 4.0. Changed: returns, postage
   and fees are left out, names are in small letters, and prices and customers are not in here. The sizes are an assumption, the shop gives none. */
const SHOP = (() => {
  const ITEMS = ${text(items)};
  const ORDERS = ${text([...days].map(([d, list]) => `${d}\n${list.join('\n')}`))};
  const n36 = s => parseInt(s, 36), size = { l: 6, w: 4, h: 2, wt: .4 };
  function build() {
    const items = ITEMS.split('\\n').map(t => { const cut = t.indexOf(' '); return { id: t.slice(0, cut), name: t.slice(cut + 1), family: 'All items', ...size, perPallet: 0, zone: '', fragile: false, alike: '', slot: '', slot2: '', guessed: true }; }), orders = []; let day = '';
    for (const row of ORDERS.split('\\n')) { if (/^\\d{4}-\\d\\d-\\d\\d$/.test(row)) { day = row; continue; } const [id, ...lines] = row.split(' '); orders.push({ id, day, lines: lines.map(x => { const [i, q] = x.split('*'); return [n36(i), q ? n36(q) : 1]; }) }); }
    return { name: 'UK gift shop, real orders', items, orders, slots: null, real: true };
  }
  return { build };
})();
if (typeof module !== 'undefined') module.exports = SHOP;
`);
  console.log(`${data.items.length} items, ${data.orders.length} orders`);
})();

// Makes the two files for a back test on a real floor: the picks before a day, to plan from, and the picks of the working days after it.
//   node tools/backtest.js Picking_Wave.csv Customer_Order.csv [days after, 20]
// The files: Furlan de Assis, R. (2024), Mendeley Data, https://data.mendeley.com/datasets/pf2w725pw3/1, CC BY 4.0. The dates of the picks are in the second one, by wave.
const fs = require('fs');
const table = file => { const [head, ...rows] = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).map(l => l.split(';').map(c => c.trim())); return { rows, at: name => { const i = head.indexOf(name); if (i < 0) throw new Error(`${file} has no column "${name}".`); return i; } }; };
const [picks, orders, after = '20'] = process.argv.slice(2); if (!orders) throw new Error('Name the picks and the orders.');
const o = table(orders), wave = o.at('waveNumber'), when = o.at('creationDate'), days = new Map();
for (const r of o.rows) { const [d, m, y] = r[when].split(' ')[0].split('/'); if (r[wave] && y && !days.has(r[wave])) days.set(r[wave], `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`); }
const p = table(picks), [w, item, size, qty, slot] = ['waveNumber', 'reference', 'Size (US)', 'quantityToPick (units)', 'locations'].map(p.at), lines = new Map();
for (const r of p.rows) { const day = days.get(r[w]); if (!day) continue; const key = [r[w], day, `${r[item]}-${r[size].replace(/\.0$/, '')}`, r[slot]].join(','); lines.set(key, (lines.get(key) || 0) + (+r[qty] || 0)); }   // one wave, one stop at a slot
const all = [...new Set([...lines.keys()].map(k => k.split(',')[1]))].sort(), cut = all[all.length - after];
for (const [name, keep] of [['before.csv', d => d < cut], ['since.csv', d => d >= cut]]) { const list = [...lines].filter(([k]) => keep(k.split(',')[1])); fs.writeFileSync(name, 'Order,Pick Date,SKU,From Location,Qty Picked\n' + list.map(([k, q]) => `${k},${q}`).join('\n') + '\n'); console.log(`${name}: ${list.length} lines on ${all.filter(keep).length} days`); }

/* What the orders say about the products: ABC segments, how steady each product sells, categories, the shape of the orders,
   what is bought together and what is changing. No page code in here, so the tests can run it. */
const INDUSTRY = {
  ecom: { name: 'E-commerce', short: 'E-commerce', sample: 'shop', fastBy: 'picks', families: false,
    about: 'Many small orders of one to three pieces, shipped to people at home.',
    how: 'Every line is a walk, whatever its size. So fast means picked often, and the best sellers go in flow racks and shelves at waist height by the packing stations.' },
  grocery: { name: 'Grocery retail', short: 'Grocery', sample: 'grocer', fastBy: 'pallets', families: false,
    about: 'Large orders of full cases, one store at a time.',
    how: 'Volume fills the trucks. So fast means pallets moved, bulky sellers sit by the doors, and heavy cases are picked before fragile ones so that store pallets stack well.' },
  goods: { name: 'Consumer goods', short: 'Consumer goods', sample: 'distributor', fastBy: 'units', families: false,
    about: 'Cases and pieces of household goods for shops and distributors.',
    how: 'A few products ship many units at a time. So fast means units moved, steady sellers get pallet positions near the doors, and slow ones go to shelves at the back.' },
};
const ANALYZE = (() => {
  const E = typeof PRESLOT !== 'undefined' ? PRESLOT : require('./engine.js');
  const A = .8, B = .95, BINS = [[1, 1, '1 line'], [2, 3, '2 to 3'], [4, 6, '4 to 6'], [7, 12, '7 to 12'], [13, 24, '13 to 24'], [25, Infinity, '25 or more']];
  const sum = v => { let t = 0; for (const x of v) t += x; return t; };
  function run({ items, orders }, by) {
    const days = [...new Set(orders.map(o => o.day))].sort(), nD = Math.max(1, days.length), dayAt = new Map(days.map((d, i) => [d, i])), nI = items.length, lines = new Float64Array(nI), units = new Float64Array(nI), daily = new Float64Array(nI * nD), picksDaily = new Float64Array(nI * nD), dayLines = new Float64Array(nD), dayMove = new Float64Array(nD), pallet = items.map(E.palletOf);
    const bins = BINS.map(([, , name]) => ({ name, orders: 0, lines: 0 })); let heavy = 0, pallets = 0;
    for (const o of orders) {
      const d = dayAt.get(o.day), n = o.lines.length, b = bins[BINS.findIndex(x => n >= x[0] && n <= x[1])]; if (b) { b.orders++; b.lines += n; }
      for (const [s, q] of o.lines) { const m = E.movement(by, items[s], 1, q); lines[s]++; units[s] += q; daily[s * nD + d] += m; picksDaily[s * nD + d]++; dayLines[d]++; dayMove[d] += m; pallets += q / pallet[s]; if (items[s].wt >= 35) heavy++; }
    }
    const move = Float64Array.from(items, (it, s) => E.movement(by, it, lines[s], units[s])), all = sum(move) || 1, order = [...move.keys()].sort((a, b) => move[b] - move[a] || a - b), allLines = sum(lines), allUnits = sum(units);
    const third = Math.floor(nD / 3), early = sum(dayLines.subarray(0, third)), late = sum(dayLines.subarray(nD - third)), rows = []; let run = 0;
    for (const s of order) {
      const cls = move[s] <= 0 ? '-' : run < A * all - 1e-9 ? 'A' : run < B * all - 1e-9 ? 'B' : 'C'; run += move[s];
      const v = daily.subarray(s * nD, (s + 1) * nD), mean = move[s] / nD, cv = mean > 0 ? Math.sqrt(sum(v.map(x => (x - mean) ** 2)) / nD) / mean : 0, steady = cls === '-' || nD < 5 ? '' : cv <= .5 ? 'X' : cv <= 1 ? 'Y' : 'Z';
      // rising or falling: its share of all lines in the last third of the days against the first, when that is more than chance
      const p = picksDaily.subarray(s * nD, (s + 1) * nD), a = sum(p.subarray(0, third)), b = early && late ? sum(p.subarray(nD - third)) * early / late : 0, sure = third >= 2 && Math.abs(b - a) > 3 * Math.sqrt(a + b), trend = sure && (b > a * 1.5 || b < a / 1.5) ? a ? b / a - 1 : Infinity : 0;
      rows[s] = { s, cls, steady, cv, trend, move: move[s] / nD, share: move[s] / all, upTo: run / all, picks: lines[s] / nD, units: units[s] / nD, pallets: units[s] / pallet[s] / nD };
    }
    const group = list => ({ items: list.length, move: sum(list.map(r => r.share)), picks: sum(list.map(r => lines[r.s])) / Math.max(1, allLines), units: sum(list.map(r => units[r.s])) / Math.max(1, allUnits), pallets: sum(list.map(r => r.pallets)) * nD / Math.max(1e-9, pallets) });
    const classes = Object.fromEntries(['A', 'B', 'C', '-'].map(c => [c, group(rows.filter(r => r.cls === c))])), cells = {}; for (const r of rows) if (r.steady) { const k = r.cls + r.steady, c = cells[k] = cells[k] || { items: 0, move: 0 }; c.items++; c.move += r.share; }
    const fams = new Map(); rows.forEach(r => { const f = items[r.s].family || 'All items'; if (!fams.has(f)) fams.set(f, []); fams.get(f).push(r); });
    const families = [...fams].map(([name, list]) => { const g = group(list); return { name, ...g, a: list.filter(r => r.cls === 'A').length, perLine: sum(list.map(r => units[r.s])) / Math.max(1, sum(list.map(r => lines[r.s]))), top: list.reduce((a, b) => b.share > a.share ? b : a).s }; }).sort((a, b) => b.move - a.move);
    const week = Array.from({ length: 7 }, () => []); days.forEach((d, i) => { const w = new Date(d + 'T12:00:00Z').getUTCDay(); if (w >= 0) week[w].push(dayMove[i]); });
    return { by, days, rows, order, all: all / nD, classes, cells, families, bins, week: week.map(v => v.length ? sum(v) / v.length : 0), dayMean: all / nD, orders: orders.length / nD, lines: allLines / nD, units: allUnits / nD, pallets: pallets / nD, perOrder: allLines / Math.max(1, orders.length), perLine: allUnits / Math.max(1, allLines), heavy: heavy / Math.max(1, allLines), pairs: pairsOf(orders, nI, lines) };
  }
  // What is ordered together more often than chance. Long histories are judged on an even sample of the orders.
  function pairsOf(orders, nI, lines) {
    const several = orders.filter(o => o.lines.length > 1 && o.lines.length <= 40), step = Math.max(1, several.length / 6000), seen = new Map(); let n = 0;
    for (let i = 0; i < several.length; i += step, n++) { const l = several[Math.floor(i)].lines; for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) { const x = Math.min(l[a][0], l[b][0]), y = Math.max(l[a][0], l[b][0]); if (x !== y) { const k = x * nI + y; seen.set(k, (seen.get(k) || 0) + 1); } } }
    const up = several.length / Math.max(1, n); return [...seen].filter(([, c]) => c >= 5).map(([k, c]) => { const a = Math.floor(k / nI), b = k % nI, times = Math.round(c * up); return { a, b, times, lift: times * orders.length / (lines[a] * lines[b]), share: times / Math.min(lines[a], lines[b]) }; }).filter(p => p.lift > 2 && p.share >= .05).sort((a, b) => b.times - a.times).slice(0, 8);
  }
  return { run, A, B };
})();
if (typeof module !== 'undefined') module.exports = { ANALYZE, INDUSTRY };

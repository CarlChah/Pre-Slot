/* The business case as a workbook. Every result in it is a formula, so whoever checks it can put in their own labor cost,
   days or doubts and see the payback move. The values stored beside the formulas come from the small calculator at the end,
   for viewers that show a file without working it out. */
const BOOKS = (() => {
  const letter = i => String.fromCharCode(65 + i), f = (f, s) => ({ f, s }), t = (v, s) => ({ v, s });
  const MONTHS = 36, IN = { wage: 'B7', pay: 'B8', days: 'B9', real: 'B10', fade: 'B11', rate: 'B12' };   // where the reader's numbers are
  const abs = c => c.replace(/([A-Z])(\d)/, '$$$1$$$2'), I = Object.fromEntries(Object.entries(IN).map(([k, c]) => [k, abs(c)])), far = Object.fromEntries(Object.entries(I).map(([k, c]) => [k, `'Business case'!${c}`]));
  const DOLLARS = { sign: '$', one: 'each dollar', sqft: 'square feet', perSqft: 'square foot', money: 'Dollars' };   // the words for money and floor, unless the page says otherwise
  const top = (x, cols) => [[t(x.title, 'title')], [t(x.lead, 'wrap')], [t(x.from, 'note')], [], [t('What you can change', 'head'), t('Value', 'headRight'), t('Where it comes from', 'headIn'), ...Array(cols - 3).fill(t('', 'head'))], [t('Blue numbers are yours to change. Everything else follows from them.', 'note')]];
  const inputs = (x, rows) => rows.map(([name, key, s, why]) => [t(name, 'name'), t(x.in[key], s), t(why, 'why')]);
  const SHARED = x => [['Labor cost an hour', 'wage', 'inMoney2', x.why.wage], ['Pay for moving stock, as a share of that', 'pay', 'inPct', x.why.pay], ['Working days a year', 'days', 'inInt', x.why.days], ['Saved hours that turn into money', 'real', 'inPct', 'All of them, if they come off overtime or temps, or save hiring. Put in what you really expect.'], ['Savings lost each year as sales change', 'fade', 'inPct', x.why.fade], ['Discount rate', 'rate', 'inPct', "An assumption. Use your company's own."]];
  const merges = (n, last) => [`A1:${last}1`, `A2:${last}2`, `A3:${last}3`, `A6:${last}6`, ...Array.from({ length: n }, (_, i) => `C${7 + i}:${last}${7 + i}`)];

  const tall = (S, x, n) => ({ 1: 24, 2: 14 * Math.max(1, Math.ceil(x.lead.length / 140)) + 2, ...Object.fromEntries(Array.from({ length: n }, (_, i) => [7 + i, Math.max(16, 12.5 * Math.ceil(S[6 + i][2].v.length / 84) + 3)])) });   // merged cells do not grow by themselves

  // From today's slots: doing nothing beside every way forward. x.ways: [{ name, moves, work, first, hours, lost, on }]
  function moving(x) {
    x = { unit: DOLLARS, ...x };
    const n = x.ways.length, cols = Math.max(6, n + 2), last = letter(cols - 1), way = i => letter(i + 2), S = [...top(x, cols), ...inputs(x, SHARED(x)), []]; let r = S.length;
    const line = (name, none, made, s, note) => { S.push([t(name, note ? 'bold' : ''), none == null ? t('–', 'right') : typeof none === 'object' ? none : t(none, s), ...x.ways.map((w, i) => { const c = made(w, way(i)); return { ...(typeof c === 'string' ? f(c) : t(c)), s: s + (w.on ? 'On' : '') }; })]); return ++r; }, head = name => { S.push([t(name, 'head'), t('Do nothing', 'headRight'), ...x.ways.map(w => t(w.name, 'headRight')), ...Array(cols - n - 2).fill(t('', 'head'))]); r++; };
    head('Measured by the tool'); const moves = line('Items to move', 0, w => w.moves == null ? '' : w.moves, 'int'), work = line('Hours of moving work, once', 0, w => w.work, 'dec'), first = line('Racks and other costs, once', 0, w => w.first, 'money'), hours = line('Less work a day, hours', 0, w => w.hours, 'dec2'), lost = line('Days of saving lost while moving', 0, w => w.lost, 'dec');
    const lines = line('Lines picked a day', x.lines, () => x.lines, 'int'), today = line('Labor hours a day', x.labor, (w, c) => `$B$${r + 1}-${c}${hours}`, 'dec'); S.push([]); r++;
    head('The money'); const cost = line('Costs once', 0, (w, c) => `${c}${work}*${I.wage}*${I.pay}+${c}${first}`, 'money', 1), day = line('Saves a working day', 0, (w, c) => `${c}${hours}*${I.wage}*${I.real}`, 'money2'), year = line('Saves a year', 0, (w, c) => `${c}${day}*${I.days}`, 'money', 1);
    const back = line('Paid back in, working days', null, (w, c) => `IF(${c}${day}>0,ROUNDUP(${c}${cost}/${c}${day},0),"never")`, 'int', 1), y1 = line('Saved in the first year, with the moves under way', 0, (w, c) => `${c}${day}*MAX(0,${I.days}-${c}${lost})`, 'money'), one = line('Ahead after one year', 0, (w, c) => `${c}${y1}-${c}${cost}`, 'money', 1), three = line('Ahead after three years', 0, (w, c) => `${c}${one}+${c}${year}*(1-${I.fade})+${c}${year}*(1-${I.fade})^2`, 'money', 1);
    line('Worth today, three years discounted', 0, (w, c) => `${c}${y1}/(1+${I.rate})+${c}${year}*(1-${I.fade})/(1+${I.rate})^2+${c}${year}*(1-${I.fade})^2/(1+${I.rate})^3-${c}${cost}`, 'money'); line(`Back in year one for ${x.unit.one} spent`, null, (w, c) => `IF(${c}${cost}>0,${c}${y1}/${c}${cost},"no cost")`, 'money2');
    line('Saved hours that must turn into money to break even in year one', null, (w, c) => `IF(${c}${y1}>0,IF(${c}${cost}*${I.real}<=${c}${y1},${c}${cost}*${I.real}/${c}${y1},"more than all"),"never")`, 'pct'); line('Labor cost per line picked', f(`B${today}*${I.wage}/B${lines}`, 'money3'), (w, c) => `${c}${today}*${I.wage}/${c}${lines}`, 'money3');
    const best = `MAX(C${year}:${way(n - 1 - x.ways.filter(w => w.other).length)}${year})`; line('What waiting costs, each month', f(`${best}/12`, 'money'), () => '', 'money', 1);
    // Month by month, with the first weeks lower because the moves are still under way.
    const far1 = (c, row) => `'Business case'!${c}$${row}`, rows = [[t('Month', 'head'), ...x.ways.map(w => t(w.name, 'headRight'))], [t(0, 'int'), ...x.ways.map((w, i) => f(`-${far1(way(i), cost)}`, 'money'))]];
    for (let m = 1; m <= MONTHS; m++) rows.push([t(m, 'int'), ...x.ways.map((w, i) => { const c = letter(i + 1), a = way(i), lostAt = k => `MAX(0,${far1(a, lost)}-A${k}*${far.days}/12)`; return f(`${c}${m + 1}+${far1(a, day)}*(${far.days}/12*(1-${far.fade})^INT((A${m + 2}-1)/12)-(${lostAt(m + 1)}-${lostAt(m + 2)}))`, 'money'); })]);
    const sheets = [{ name: 'Business case', cells: S, widths: [58, 15, ...Array(cols - 2).fill(17)], heights: tall(S, x, 6), merges: merges(6, last) }, { name: 'Month by month', cells: rows, widths: [9, ...x.ways.map(() => 18)], freeze: 1, chart: { title: `${x.unit.money} ahead, month by month`, x: 'Months from the start', cats: `'Month by month'!$A$2:$A$${MONTHS + 2}`, lines: x.ways.map((w, i) => ({ name: `'Month by month'!$${letter(i + 1)}$1`, at: `'Month by month'!$${letter(i + 1)}$2:$${letter(i + 1)}$${MONTHS + 2}`, on: w.on })), from: [n + 2, 1], to: [n + 12, 24] } }];
    return finish(sheets, x);
  }

  // A building that is not open yet: this plan beside opening with ABC, and the buildings tried. x.ways: [{ name, labor, fix, share, on }]
  function opening(x) {
    x = { unit: DOLLARS, ...x };
    const n = x.ways.length, cols = 6, last = 'F', way = i => letter(i + 1), five = x.builds.length ? [[`Rent, ${x.unit.sign.trim()} per ${x.unit.perSqft} a year`, 'rent', 'inMoney2', x.why.rent], ['Years to look at', 'years', 'inInt', 'A planning horizon. Use the length of the lease.']] : [], rent = "'Business case'!$B$11", years = "'Business case'!$B$12", S = [...top(x, cols), ...inputs(x, [...SHARED(x).slice(0, 4).map(a => a[1] === 'real' ? ['Extra hours that cost real money', 'real', 'inPct', 'All of them, if they are overtime or temps. Put in what you really expect.'] : a), ...five]), []]; let r = S.length;
    const head = name => { S.push([t(name, 'head'), ...x.ways.map(w => t(w.name, 'headRight')), ...Array(cols - n - 1).fill(t('', 'head'))]); r++; }, line = (name, made, s, bold) => { S.push([t(name, bold ? 'bold' : ''), ...x.ways.map((w, i) => { const c = made(w, way(i)); return { ...(typeof c === 'string' ? f(c) : t(c)), s: s + (w.on ? 'On' : '') }; })]); return ++r; };
    head('Measured by the tool'); const labor = line('Labor hours a day', w => w.labor, 'dec'), part = line('Part of the first year it stays like that', w => w.share, 'pct'), fix = line('Hours to move the items afterward, once', w => w.fix, 'dec'), lines = line('Lines picked a day', () => x.lines, 'int'); S.push([]); r++;
    head('The money'); const day = line('Extra labor a working day', (w, c) => `(${c}${labor}-$B$${labor})*${I.wage}*${I.real}`, 'money2'), first = line('Extra cost in the first year', (w, c) => `${c}${day}*${I.days}*${c}${part}+${c}${fix}*${I.wage}*${I.pay}`, 'money', 1); line('Extra cost in five years', (w, c) => `${c}${first}+IF(${c}${part}<1,0,4*${c}${day}*${I.days})`, 'money', 1); line('Labor a year at this rate', (w, c) => `${c}${labor}*${I.wage}*${I.days}`, 'money'); line('Labor cost per line picked', (w, c) => `${c}${labor}*${I.wage}/${c}${lines}`, 'money3');
    const sheets = [{ name: 'Business case', cells: S, widths: [48, 17, 25, 21, 17, 17], heights: tall(S, x, 4 + five.length), merges: merges(4 + five.length, last) }];
    if (x.builds.length) {
      const B = x.builds, N = B.length, at = i => letter(i + 1), rows = [[t('Building', 'head'), ...B.map(b => t(b.name, 'headWrap'))]], row = (name, made, s, bold) => { rows.push([t(name, bold ? 'bold' : ''), ...B.map((b, i) => { const c = made(b, at(i)); return { ...(typeof c === 'string' ? f(c) : t(c)), s: s + (b.on ? 'On' : '') }; })]); return rows.length; };
      const racks = row('Racks, once', b => b.racks, 'money'), area = row(`Pick area, ${x.unit.sqft}`, b => b.area, 'int'), apart = row('Reserve pallets it holds more than the building on screen', b => -(b.apart || 0), 'int'), shelf = row('Racks that saves elsewhere, once', (b, c) => `${c}${apart}*${(b.place || { rack: 0 }).rack.toFixed(2)}`, 'money'), floor = row(`Floor that saves elsewhere, ${x.unit.sqft}`, (b, c) => `${c}${apart}*${(b.place || { area: 0 }).area.toFixed(2)}`, 'int'), hours = row('Labor hours a day', b => b.labor, 'dec'), space = row('Rent a year', (b, c) => `(${c}${area}-${c}${floor})*${rent}`, 'money'), work = row('Labor a year', (b, c) => `${c}${hours}*${far.wage}*${far.days}`, 'money'), all = row('All of it, over the years you look at', (b, c) => `${c}${racks}-${c}${shelf}+${years}*(${c}${space}+${c}${work})`, 'money', 1); row('More than the cheapest', (b, c) => `${c}${all}-MIN($B${all}:$${at(N - 1)}${all})`, 'money'); row('Slots that stay empty', b => b.empty, 'pct');
      rows.push([], [t('Rack prices are planning numbers, not quotes: put your quotes in the first row. Rent is only saved if less space is leased or the rest is put to use. Pallet racks also hold reserve pallets above the pick slots. A building that holds fewer than the one on screen pays for racks and floor for them elsewhere, and one that holds more saves that.', 'note')]); sheets.push({ name: 'Buildings', cells: rows, widths: [54, ...B.map(() => 20)], heights: { 1: 58 }, freeze: 1 });
    }
    return finish(sheets, x);
  }
  // The risks, the next steps and what the numbers rest on, on sheets of their own.
  function finish(sheets, x) {
    sheets.push({ name: 'Risks and next steps', widths: [30, 70, 60], cells: [[t('What could go wrong', 'head'), t('What it means', 'head'), t('What we do', 'head')], ...x.risks.map(k => k.map((v, i) => t(v, i ? 'wrap' : 'bold'))), [], [t('Next steps', 'head'), t('', 'head'), t('', 'head')], ...x.steps.map((s, i) => [t(`Step ${i + 1}`, 'bold'), t(s, 'wrap')]), [], [t('What the numbers rest on', 'head'), t('', 'head'), t('', 'head')], ...x.rests.map(([a, b]) => [t(a, 'bold'), t(b, 'wrap')])] });
    const done = calc(sheets); done.sign = x.unit.sign; return done;   // the money formats of the file use it
  }

  /* ---------- the calculator ---------- */
  const FN = { MAX: a => Math.max(...a.flat()), MIN: a => Math.min(...a.flat()), SUM: a => a.flat().reduce((x, y) => x + y, 0), ROUNDUP: a => Math.ceil(a[0] - 1e-9), INT: a => Math.floor(a[0] + 1e-12) };
  function calc(sheets) {
    const by = new Map(sheets.map(s => [s.name, s])), cell = (s, c, row) => { const k = (s.cells[row] || [])[c]; if (k == null || typeof k !== 'object') return k == null ? 0 : k; if (k.f == null || k.f === '') return k.v == null || k.v === '' ? 0 : k.v; if (!k.done) { k.done = 1; k.v = run(k.f, s); } return k.v; };
    function run(text, home) {
      const T = text.match(/'[^']+'!|"[^"]*"|\$?[A-Z]\$?\d+|[A-Z]+(?=\()|\d+(?:\.\d+)?|[<>]=?|[-+*\/^(),:=]/g); let i = 0; const eat = x => T[i] === x && ++i, spot = () => { let s = home; if (/!$/.test(T[i])) s = by.get(T[i++].slice(1, -2)); const [, c, r] = T[i++].match(/([A-Z])\$?(\d+)/); return [s, c.charCodeAt(0) - 65, r - 1]; };
      function atom() {
        const k = T[i]; if (eat('(')) { const v = same(); eat(')'); return v; } if (eat('-')) return -atom(); if (k[0] === '"') { i++; return k.slice(1, -1); } if (/^\d/.test(k)) { i++; return +k; }
        if (/^[A-Z]+$/.test(k)) { i++; eat('('); const a = []; do a.push(same()); while (eat(',')); eat(')'); return k === 'IF' ? a[0] ? a[1] : a[2] : FN[k](a); }
        const [s, c, r] = spot(); if (!eat(':')) return cell(s, c, r); const [, c2, r2] = spot(), out = []; for (let y = r; y <= r2; y++) for (let x = c; x <= c2; x++) out.push(cell(s, x, y)); return out;
      }
      const power = () => { let v = atom(); while (eat('^')) v **= atom(); return v; }, times = () => { let v = power(); for (;;) if (eat('*')) v *= power(); else if (eat('/')) v /= power(); else return v; }, plus = () => { let v = times(); for (;;) if (eat('+')) v += times(); else if (eat('-')) v -= times(); else return v; };
      function same() { const v = plus(), k = T[i]; if (!/^[<>=]/.test(k || '')) return v; i++; const w = plus(); return k === '>' ? v > w : k === '<' ? v < w : k === '>=' ? v >= w : k === '<=' ? v <= w : v === w; }
      return same();
    }
    for (const s of sheets) s.cells.forEach((r, y) => r.forEach((k, x) => { if (k && k.f) { delete k.done; } })); for (const s of sheets) s.cells.forEach((r, y) => r.forEach((k, x) => cell(s, x, y))); return sheets;
  }
  return { moving, opening, calc, IN };
})();
if (typeof module !== 'undefined') module.exports = BOOKS;

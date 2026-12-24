/* A made-up distributor of household and grocery goods: items, two weeks of orders and where everything sits today.
   Today's plan was sensible when it was made. Demand has moved since, which is what usually wears a slotting plan out. */
const SAMPLE = (() => {
  const E = typeof PRESLOT !== 'undefined' ? PRESLOT : require('./engine.js');
  // family, items, share of demand, case size range (inches), weight per cubic foot, likes to be fragile, bulky share
  const FAMILIES = [
    ['Beverages', 112, 1.7, [10, 17], 46, 0, .38, ['Sparkling water', 'Cola', 'Orange juice', 'Iced tea', 'Lemonade', 'Tonic water', 'Apple juice', 'Energy drink']],
    ['Snacks', 160, 1.5, [10, 18], 9, .55, .16, ['Potato chips', 'Pretzels', 'Trail mix', 'Popcorn', 'Crackers', 'Granola bars', 'Rice cakes']],
    ['Canned goods', 145, 1.1, [9, 14], 48, 0, .2, ['Tomato soup', 'Black beans', 'Sweet corn', 'Tuna', 'Chickpeas', 'Peaches', 'Diced tomatoes']],
    ['Paper goods', 80, 1.25, [15, 24], 7, .2, .7, ['Paper towels', 'Bath tissue', 'Napkins', 'Facial tissue', 'Paper plates']],
    ['Cleaning', 125, .95, [9, 16], 34, 0, .22, ['Dish soap', 'Laundry liquid', 'Glass cleaner', 'Floor cleaner', 'Sponges', 'Bleach']],
    ['Personal care', 200, .9, [6, 12], 22, .1, 0, ['Shampoo', 'Conditioner', 'Body wash', 'Toothpaste', 'Hand soap', 'Deodorant', 'Lotion']],
    ['Baking', 115, .7, [8, 14], 36, .1, .15, ['Flour', 'Sugar', 'Baking powder', 'Cake mix', 'Vanilla', 'Cocoa', 'Honey']],
    ['Pet care', 85, .8, [10, 20], 24, 0, .35, ['Dry dog food', 'Cat litter', 'Cat food', 'Dog treats', 'Bird seed']],
    ['Household', 178, .5, [6, 13], 14, .35, 0, ['Light bulbs', 'Batteries', 'Storage bags', 'Foil wrap', 'Candles', 'Trash bags', 'Tape']],
  ];
  const SIZES = ['small', 'medium', 'large', 'value pack', '6 pack', '12 pack', 'refill', 'original', 'unscented', 'lemon', 'mint', 'classic', 'family size'];
  const DAYS = 15, ORDERS = 640;

  function make(buildingSettings = E.BUILDING, seed = 20) {
    const rnd = E.random(seed), pick = a => a[Math.floor(rnd() * a.length)], normal = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.2832 * rnd());
    const items = [], pull = [], pullThen = []; let id = 10010;
    FAMILIES.forEach(([family, count, demand, size, density, fragile, bulky, names], f) => {
      for (let i = 0; i < count; i++) {
        const big = rnd() < bulky, side = () => size[0] + rnd() * (size[1] - size[0]), name = names[i % names.length], variant = SIZES[(i * 5 + f) % SIZES.length];
        let l = side() * (big ? 1.25 : 1), w = side() * (big ? 1.05 : .8), h = big ? (density > 30 ? 11 + rnd() * 4 : 18.5 + rnd() * 4) : Math.min(14.5, side() * .75);
        const heavy = l * w * h / 1728 * density; if (heavy > 46) { const f = Math.cbrt((38 + rnd() * 14) / heavy); l *= f; w *= f; h *= f; }   // nobody ships a 100 lb case
        [l, w] = [Math.max(l, w), Math.min(l, w)]; l = Math.min(l, 28);
        const wt = Math.max(1, l * w * h / 1728 * density * (.8 + rnd() * .4)), r1 = x => Math.round(x * 2) / 2;
        const it = { id: String(id), name: `${name}, ${variant}`, family, l: r1(l), w: r1(w), h: r1(h), wt: Math.round(wt * 2) / 2, zone: '', fragile: rnd() < fragile, alike: '' };
        id += 1 + Math.floor(rnd() * 9);
        it.perPallet = Math.max(6, Math.min(Math.floor(2100 / it.wt), Math.floor(40 * 48 * 50 * .82 / (it.l * it.w * it.h))));
        if ((name === 'Bleach' || name === 'Batteries') && !big && items.filter(x => x.zone).length < 30) it.zone = 'Hazmat';
        if (name === 'Shampoo' || name === 'Conditioner' || name === 'Vanilla') it.alike = `${name} ${Math.floor(i / names.length / 4) + 1}`;
        const v = Math.exp(normal() * 1.25) * demand * (big ? 1.5 : 1); items.push(it); pull.push(v); pullThen.push(v * Math.exp(normal() * .9));
      }
    });
    // Items that are bought together: small sets, mostly inside a family.
    const sets = []; for (let k = 0; k < 150; k++) { const a = Math.floor(rnd() * items.length), same = items.map((x, i) => i).filter(i => items[i].family === items[a].family), set = new Set([a]); while (set.size < 4) set.add(rnd() < .75 ? pick(same) : Math.floor(rnd() * items.length)); sets.push([...set]); }
    const drawer = (weights, rnd2 = rnd) => { const cum = []; let t = 0; for (const x of weights) cum.push(t += x); return () => { const r = rnd2() * t; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = lo + hi >> 1; if (cum[m] < r) lo = m + 1; else hi = m; } return lo; }; };
    const draw = drawer(pull), drawSet = drawer(sets.map(s => Math.sqrt(s.reduce((a, i) => a + pull[i], 0))));
    const qty = i => 1 + Math.floor(-Math.log(1 - rnd()) * (items[i].perPallet < 40 ? 1.3 : .8));
    const orders = [], START = Date.UTC(2026, 10, 30); let no = 500100;
    const days = (out, from, count, rnd, draw) => { for (let d = 0, day = 0; d < count; day++) {
      const date = new Date(from + day * 864e5), wd = date.getUTCDay(); if (wd === 0 || wd === 6 || /-(12-25|01-01)$/.test(date.toISOString().slice(0, 10))) continue; d++;
      const n = Math.round(ORDERS * [0, 1.12, .97, .95, 1, 1.05][wd] * (.96 + rnd() * .08));
      for (let k = 0; k < n; k++) {
        const lines = new Map(), want = 1 + Math.floor(-Math.log(1 - rnd()) * 5.6);
        if (want > 2 && rnd() < .6) for (const i of sets[drawSet()]) if (rnd() < .8) lines.set(i, qty(i));
        for (let g = 0; lines.size < want && g < 60; g++) { const i = draw(); if (!lines.has(i)) lines.set(i, qty(i)); }
        out.push({ id: String(no++), day: date.toISOString().slice(0, 10), lines: [...lines] });
      }
    } return out; };
    days(orders, START, DAYS, rnd, draw);
    // Where things are today: slotted by the sales of six months ago, with some items put wherever there was room.
    const slots = E.slotsFromSettings(buildingSettings), B = E.building(slots, buildingSettings.depot), P = E.problem(B, items, orders, E.RULES);
    const old = pullThen.map(v => v * (rnd() < .2 ? .02 + rnd() * .3 : 1)), scale = P.totalLines / old.reduce((a, b) => a + b, 0), at = E.fill(P, 'today', Float64Array.from(old, v => v * scale));
    items.forEach((it, s) => { it.slot = at[s] >= 0 ? slots[at[s]].id : ''; it.slot2 = ''; });
    // The next week after a day, with sales that have moved on a little more every week.
    const later = last => {
      const from = Date.parse(last) + 864e5, weeks = Math.max(1, Math.round((from - START) / (7 * 864e5)) - DAYS / 5 + 1), r2 = E.random(900 + weeks), now = [...pull], turn = E.random(77); for (let k = 0; k < weeks; k++) for (let i = 0; i < now.length; i++) now[i] *= Math.exp((turn() + turn() + turn() - 1.5) * .5);
      no = 600000 + weeks * 10000; return days([], from, 5, r2, drawer(now, r2));
    };
    return { data: { name: 'Sample distributor', items, orders, slots: null }, later };
  }
  const build = (building, seed) => make(building, seed).data, later = data => make().later(data.orders.reduce((a, o) => o.day > a ? o.day : a, ''));
  // What a season does to this distributor: order volume in percent, and the change in demand by family in percent.
  const SEASONS = [['Normal', 100, {}], ['Summer', 120, { Beverages: 60, Snacks: 20, Baking: -40 }], ['Back to school', 110, { Snacks: 60, 'Personal care': 20, 'Paper goods': 20 }], ['Holidays', 140, { Baking: 90, Household: 50, Beverages: 20, 'Paper goods': 30 }]];
  return { build, later, DAYS, SEASONS };
})();
if (typeof module !== 'undefined') module.exports = SAMPLE;

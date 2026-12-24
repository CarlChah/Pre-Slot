/* Three made-up companies: items, three weeks of orders and where everything sits today. Today's plan was sensible when
   it was made. Demand has moved since, which is what usually wears a slotting plan out. */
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
  // The last entry of a family in the shop is what its products come in.
  const CARE = ['50 ml', '100 ml', '200 ml', 'travel size', 'refill', 'gift set', 'unscented', 'rose', 'mint', 'citrus', 'sensitive', 'classic', 'overnight'], SHADES = ['nude', 'coral', 'ruby', 'rose', 'berry', 'black', 'brown', 'clear', 'matte', 'shimmer', 'mini', 'gift set', 'classic'], COLORS = ['black', 'white', 'navy', 'green', 'rose', 'gray', 'small', 'medium', 'large', 'mini', 'classic', 'sand', 'blue'];
  const SHOP = [
    ['Skin care', 420, 1.6, [3, 7], 30, .1, 0, ['Face cream', 'Cleanser', 'Serum', 'Sunscreen', 'Eye cream', 'Toner', 'Face mask'], CARE],
    ['Makeup', 520, 1.3, [3, 6], 24, .3, 0, ['Lip gloss', 'Mascara', 'Foundation', 'Blush', 'Eyeliner', 'Brush set', 'Nail polish'], SHADES],
    ['Hair care', 320, 1.2, [4, 9], 38, 0, 0, ['Shampoo', 'Conditioner', 'Hair oil', 'Styling gel', 'Hair mask', 'Hair spray'], CARE],
    ['Phone accessories', 380, 1.1, [4, 8], 12, .1, 0, ['Phone case', 'Charging cable', 'Screen protector', 'Power bank', 'Earbuds', 'Car mount'], COLORS],
    ['Toys', 340, .9, [6, 13], 10, .15, .05, ['Building set', 'Puzzle', 'Plush bear', 'Toy car', 'Card game', 'Art kit'], COLORS],
    ['Home', 260, .7, [7, 14], 14, .5, .1, ['Scented candle', 'Photo frame', 'Vase', 'Cushion', 'Table lamp', 'Wall clock'], COLORS],
    ['Kitchen', 300, .9, [6, 13], 18, .2, .08, ['Water bottle', 'Lunch box', 'Mug', 'Cutting board', 'Storage jar', 'Knife set'], COLORS],
    ['Basics', 460, 1.4, [7, 12], 12, 0, 0, ['T-shirt', 'Socks', 'Leggings', 'Hoodie', 'Cap', 'Pajamas'], COLORS],
  ];
  const GROCER = [
    ['Water and soda', 140, 2.2, [11, 17], 48, 0, .5, ['Still water', 'Sparkling water', 'Cola', 'Iced tea', 'Orange soda', 'Tonic water']],
    ['Canned food', 210, 1.1, [9, 14], 48, 0, .15, ['Tomato soup', 'Black beans', 'Sweet corn', 'Tuna', 'Chickpeas', 'Peaches']],
    ['Pasta and rice', 130, 1.3, [10, 15], 34, 0, .3, ['Spaghetti', 'Penne', 'Rice', 'Noodles', 'Couscous']],
    ['Breakfast', 130, 1.2, [11, 19], 12, .3, .4, ['Corn flakes', 'Oats', 'Granola', 'Pancake mix', 'Syrup']],
    ['Snacks', 220, 1.5, [10, 18], 9, .55, .2, ['Potato chips', 'Pretzels', 'Popcorn', 'Crackers', 'Nut mix', 'Cookies']],
    ['Oils and sauces', 150, .9, [9, 13], 46, .25, .1, ['Olive oil', 'Ketchup', 'Mustard', 'Soy sauce', 'Mayonnaise', 'Vinegar']],
    ['Paper goods', 90, 1.6, [15, 24], 7, .1, .8, ['Paper towels', 'Bath tissue', 'Napkins', 'Facial tissue']],
    ['Cleaning', 120, .9, [10, 16], 36, 0, .3, ['Dish soap', 'Laundry liquid', 'Glass cleaner', 'Bleach', 'Floor cleaner']],
    ['Baby', 90, .9, [10, 19], 16, 0, .35, ['Diapers', 'Wipes', 'Baby food', 'Formula']],
    ['Pet food', 120, 1, [10, 19], 28, 0, .4, ['Dry dog food', 'Cat food', 'Cat litter', 'Dog treats']],
  ];
  // Each company: items by family, orders a day and lines in an order, how far sales have moved since the last re-slot, how
  // often items are bought together, orders by weekday, the crew, and what a season does: volume and demand by family in percent.
  const COMPANIES = {
    distributor: { name: 'Sample distributor', short: 'Distributor', title: 'Household goods distributor', about: '1,200 items, 640 orders a day with 6 lines each. Cases and pieces from pallets, carton flow and shelves.', families: FAMILIES, orders: 640, lines: 5.6, drift: .9, sets: 150, together: .6, week: [0, 1.12, .97, .95, 1, 1.05], tries: 60,
      seasons: [['Normal', 100, {}], ['Summer', 120, { Beverages: 60, Snacks: 20, Baking: -40 }], ['Back to school', 110, { Snacks: 60, 'Personal care': 20, 'Paper goods': 20 }], ['Holidays', 140, { Baking: 90, Household: 50, Beverages: 20, 'Paper goods': 30 }]] },
    shop: { name: 'Sample online shop', short: 'Online shop', title: 'Online shop', about: '3,000 small items, 4,000 orders a day with 2 or 3 lines each. A cart collects 12 orders at once. Best sellers change fast.', families: SHOP, orders: 4000, lines: 1.7, drift: 1.2, sets: 260, together: .7, week: [0, 1.3, 1, .92, .9, .95], tries: 60, crew: { pickers: 14, ordersPerTrip: 12, trucks: 4 },
      seasons: [['Normal', 100, {}], ['Black Friday', 220, { 'Phone accessories': 60, Toys: 50, Makeup: 20 }], ['Gift season', 160, { Toys: 90, Home: 60, Makeup: 30 }], ['Summer sale', 125, { 'Skin care': 40, Basics: 30, Home: -20 }]] },
    grocer: { name: 'Sample grocer', short: 'Grocer', title: 'Grocer that delivers to corner stores', about: '1,400 items, 520 store orders a day with 24 lines each. Full cases, one store at a time.', families: GROCER, orders: 520, lines: 24, drift: 1, sets: 120, together: .3, week: [0, 1.15, .9, .95, 1, 1.15], tries: 1200, crew: { pickers: 22, ordersPerTrip: 1, trucks: 8 }, more: { pallet: 3 },
      seasons: [['Normal', 100, {}], ['Summer', 115, { 'Water and soda': 70, Snacks: 20, Breakfast: -10 }], ['Before a holiday', 135, { Snacks: 40, 'Canned food': 20, 'Oils and sauces': 20 }], ['Winter', 105, { 'Canned food': 30, 'Pasta and rice': 20, 'Water and soda': -20 }]] },
  };
  const SIZES = ['small', 'medium', 'large', 'value pack', '6 pack', '12 pack', 'refill', 'original', 'unscented', 'lemon', 'mint', 'classic', 'family size'];
  const DAYS = 15, buildings = {};

  // The size somebody gives in place of a file. Families, habits and drift stay those of the company it is closest to.
  const RANGE = { items: [100, 10000], orders: [20, 10000], lines: [1, 60], pickers: [1, 60] }, MOST = 30000;   // lines a day
  const usual = kind => { const C = COMPANIES[kind]; return { items: C.families.reduce((a, f) => a + f[1], 0), orders: C.orders, lines: Math.round(C.lines + .5), pickers: (C.crew || E.RULES).pickers }; };
  function sized(C, z) {
    const by = z.items / C.families.reduce((a, f) => a + f[1], 0), crew = C.crew || E.RULES;
    const families = C.families.map(([n, count, ...rest]) => [n, Math.max(1, Math.round(count * by)), ...rest]); families[0][1] += z.items - families.reduce((a, f) => a + f[1], 0);
    return { ...C, name: `${C.short}, your size`, families, orders: z.orders, lines: Math.max(.5, z.lines - .5), sets: Math.max(8, Math.round(C.sets * by)), crew: { pickers: z.pickers, ordersPerTrip: crew.ordersPerTrip, trucks: Math.max(1, Math.round(z.pickers * .36)) }, more: {} };
  }
  const keyOf = (kind, size) => kind + (size ? JSON.stringify([size.items, size.orders, size.lines, size.pickers]) : '');

  // The building such a company would have today, from years of rules of thumb: pallet rack for what sells half a pallet a week or
  // fits nowhere else, carton flow for what is picked every day, shelving for the rest, with a tenth of the slots left empty.
  function grown(items, orders, b) {
    const days = Math.max(1, new Set(orders.map(o => o.day)).size), units = new Float64Array(items.length), picks = new Float64Array(items.length), n = { pallet: 0, flow: 0, shelf: 0 }, room = t => ({ type: t, w: Math.floor(96 / b.perLevel[t]) - 2, d: E.TYPES[t].slotD, h: E.TYPES[t].slotH, maxW: E.TYPES[t].maxW }), R = { pallet: room('pallet'), flow: room('flow'), shelf: room('shelf') }; for (const o of orders) for (const [i, q] of o.lines) { units[i] += q; picks[i]++; }
    items.forEach((it, i) => { const cap = t => E.capacity(it, R[t]) > 0; n[units[i] / days * 5 >= E.capacity(it, R.pallet) / 2 && picks[i] ? 'pallet' : picks[i] / days >= 1 && cap('flow') ? 'flow' : cap('shelf') ? 'shelf' : cap('flow') ? 'flow' : 'pallet']++; });
    const racks = bays => Object.keys(n).flatMap(t => Array(Math.ceil(n[t] * 1.1 / (bays * 2 * b.levels[t] * b.perLevel[t]))).fill(t)); let bays = 10; while (bays < 36 && racks(bays).length > bays * .8) bays += 2; return { ...b, bays, racks: racks(bays), hazmatBays: items.some(i => i.zone === 'Hazmat') ? b.hazmatBays : 0 };
  }
  function make(kind = 'distributor', seed = 20, size = null) {
    const C = size ? sized(COMPANIES[kind], size) : COMPANIES[kind], first = kind === 'distributor' && !size;
    const rnd = E.random(seed), pick = a => a[Math.floor(rnd() * a.length)], normal = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.2832 * rnd());
    const items = [], pull = [], pullThen = []; let id = 10010;
    C.families.forEach(([family, count, demand, size, density, fragile, bulky, names, comes = SIZES], f) => {
      for (let i = 0; i < count; i++) {
        const big = rnd() < bulky, side = () => size[0] + rnd() * (size[1] - size[0]), name = names[i % names.length], variant = comes[(i * 5 + f) % comes.length];
        let l = side() * (big ? 1.25 : 1), w = side() * (big ? 1.05 : .8), h = big ? (density > 30 ? 11 + rnd() * 4 : 18.5 + rnd() * 4) : Math.min(14.5, side() * .75);
        const heavy = l * w * h / 1728 * density; if (heavy > 46) { const f = Math.cbrt((38 + rnd() * 14) / heavy); l *= f; w *= f; h *= f; }   // nobody ships a 100 lb case
        [l, w] = [Math.max(l, w), Math.min(l, w)]; l = Math.min(l, 28);
        const wt = Math.max(1, l * w * h / 1728 * density * (.8 + rnd() * .4)), r1 = x => Math.round(x * 2) / 2;
        const twin = Math.floor(i / names.length / comes.length), it = { id: String(id), name: `${name}, ${variant}${twin && !first ? ` ${twin + 1}` : ''}`, family, l: r1(l), w: r1(w), h: r1(h), wt: Math.round(wt * 2) / 2, zone: '', fragile: rnd() < fragile, alike: '' };
        id += 1 + Math.floor(rnd() * 9);
        it.perPallet = Math.max(6, Math.min(Math.floor(2100 / it.wt), Math.floor(40 * 48 * 50 * .82 / (it.l * it.w * it.h))));
        if ((name === 'Bleach' || name === 'Batteries' || name === 'Power bank') && !big && items.filter(x => x.zone).length < 30) it.zone = 'Hazmat';
        if (name === 'Shampoo' || name === 'Conditioner' || name === 'Vanilla') it.alike = `${name} ${Math.floor(i / names.length / 4) + 1}`;
        const v = Math.exp(normal() * 1.25) * demand * (big ? 1.5 : 1); items.push(it); pull.push(v); pullThen.push(v * Math.exp(normal() * C.drift));
      }
    });
    // Items that are bought together: small sets, mostly inside a family.
    const sets = []; for (let k = 0; k < C.sets; k++) { const a = Math.floor(rnd() * items.length), same = items.map((x, i) => i).filter(i => items[i].family === items[a].family), set = new Set([a]); while (set.size < 4) set.add(rnd() < .75 ? pick(same) : Math.floor(rnd() * items.length)); sets.push([...set]); }
    const drawer = (weights, rnd2 = rnd) => { const cum = []; let t = 0; for (const x of weights) cum.push(t += x); return () => { const r = rnd2() * t; let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = lo + hi >> 1; if (cum[m] < r) lo = m + 1; else hi = m; } return lo; }; };
    const draw = drawer(pull), drawSet = drawer(sets.map(s => Math.sqrt(s.reduce((a, i) => a + pull[i], 0))));
    const qty = i => 1 + Math.floor(-Math.log(1 - rnd()) * (items[i].perPallet < 40 ? 1.3 : .8));
    const orders = [], START = Date.UTC(2026, 10, 30); let no = 500100;
    const days = (out, from, count, rnd, draw) => { for (let d = 0, day = 0; d < count; day++) {
      const date = new Date(from + day * 864e5), wd = date.getUTCDay(); if (wd === 0 || wd === 6 || /-(12-25|01-01)$/.test(date.toISOString().slice(0, 10))) continue; d++;
      const n = Math.round(C.orders * C.week[wd] * (.96 + rnd() * .08));
      for (let k = 0; k < n; k++) {
        const lines = new Map(), want = 1 + Math.floor(kind === 'grocer' ? C.lines * (.4 + 1.2 * rnd()) : -Math.log(1 - rnd()) * C.lines);
        if (want > (first ? 2 : 1) && rnd() < C.together) for (const i of sets[drawSet()]) if (rnd() < .8) lines.set(i, qty(i));
        for (let g = 0; lines.size < want && g < C.tries; g++) { const i = draw(); if (!lines.has(i)) lines.set(i, qty(i)); }
        out.push({ id: String(no++), day: date.toISOString().slice(0, 10), lines: [...lines] });
      }
    } return out; };
    days(orders, START, DAYS, rnd, draw);
    // Where things are today: slotted by the sales of six months ago, with some items put wherever there was room.
    const building = first ? E.BUILDING : grown(items, orders, JSON.parse(JSON.stringify(E.BUILDING))), grow = (t, n) => building.racks.splice(building.racks.indexOf(t), 0, ...Array(n).fill(t)); for (const t in C.more || {}) grow(t, C.more[t]);
    const old = pullThen.map(v => v * (rnd() < .2 ? .02 + rnd() * .3 : 1)), all = old.reduce((a, b) => a + b, 0); let slots, at;
    for (let k = 0; k < 6; k++) {   // for a size somebody made up, pallet aisles are added until everything has a place
      slots = E.slotsFromSettings(building); const P = E.problem(E.building(slots, building.depot), items, orders, E.RULES); at = E.fill(P, 'today', Float64Array.from(old, v => v * P.totalLines / all)); const left = items.filter((_, s) => at[s] < 0).length; if (!size || !left) break; grow('pallet', Math.ceil(left * 1.5 / (building.bays * 2 * building.levels.pallet * building.perLevel.pallet)));
    }
    items.forEach((it, s) => { it.slot = at[s] >= 0 ? slots[at[s]].id : ''; it.slot2 = ''; });
    // The next week after a day, with sales that have moved on a little more every week.
    const later = last => {
      const from = Date.parse(last) + 864e5, weeks = Math.max(1, Math.round((from - START) / (7 * 864e5)) - DAYS / 5 + 1), r2 = E.random(900 + weeks), now = [...pull], turn = E.random(77); for (let k = 0; k < weeks; k++) for (let i = 0; i < now.length; i++) now[i] *= Math.exp((turn() + turn() + turn() - 1.5) * .5);
      no = 600000 + weeks * 10000; return days([], from, 5, r2, drawer(now, r2));
    };
    return { data: { name: C.name, items, orders, slots: null }, later, building: buildings[keyOf(kind, size)] = building };
  }
  const build = (kind, seed, size) => make(kind, seed, size).data, later = (data, kind, size) => make(kind, 20, size).later(data.orders.reduce((a, o) => o.day > a ? o.day : a, ''));
  // The building and the crew that belong to a company.
  const setup = (kind, size) => ({ building: buildings[keyOf(kind, size)] || make(kind, 20, size).building, crew: size ? sized(COMPANIES[kind], size).crew : COMPANIES[kind].crew || null });
  return { build, later, setup, usual, DAYS, COMPANIES, RANGE, MOST };
})();
if (typeof module !== 'undefined') module.exports = SAMPLE;

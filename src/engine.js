/* The slotting engine. No page code in here, so it also runs in a worker and in Node tests.

   A building is a row of pick aisles between a front and a back cross-aisle, and if wanted a third one that cuts every
   aisle in two. Every slot has a size, a weight limit, a pick height and a zone. A plan says which slot each item sits in. Plans are judged on the pick trips that the real
   orders create, in seconds of work a day:
     walk     the length of every trip under the chosen routing rule
     reach    extra time for picks below or above the comfortable height, doubled for heavy items
     refill   trips to restock the slot, from its true capacity for that item
     wait     time pickers lose behind each other in the same bay, or in zone picking, when one zone has less to do
     pass     zone picking only: taking a tote off the conveyor and putting it back, once for every zone it stops at
   A plan is one list: at[item] is the item's slot and at[items + item] a second slot next to it, or -1 for none.
   Fit, weight, zone and lift-height limits are never broken. Lengths are feet unless a name says inches. */
const PRESLOT = (() => {
  const ROOM = 0.05, HIGH = 3;   // the share of its slots a new building keeps free for new items; how many pallets high pallet racks are
  const CROSS = 7, SPEED = 230 / 60, BELT = 1.5;   // half-width of a cross-aisle; walking and conveyor feet a second

  // Kinds of rack. Feet: aisle and depth of one rack, and rear, the restocking aisle behind it. Inches: base is the lowest
  // level, rise the next one up, then the room in one slot. `pallets` is how many stand in one slot, one behind the other;
  // without it, cases or pieces are stacked by hand. `visit` is how many pallets one refill brings.
  const TYPES = {
    pallet: { name: 'Pallet rack', short: 'Pallet', slot: 'pallet position', about: 'Full pallets on the floor with reserve above. For items that sell many cases a day.', aisle: 10, depth: 4, rear: 0, base: 4, rise: 64, slotH: 60, slotD: 48, maxW: 2200, stack: 99, pickIn: 28, pallets: 1, visit: 1, levels: 2, wide: [1, 2] },
    double: { name: 'Double-deep pallet rack', short: 'Double-deep', slot: 'double-deep position', about: 'Two pallets behind each other, filled in one visit. For steady big sellers, at the cost of a deeper building.', aisle: 10, depth: 8.5, rear: 0, base: 4, rise: 64, slotH: 60, slotD: 98, maxW: 4400, stack: 99, pickIn: 28, pallets: 2, visit: 2, levels: 1, wide: [1, 2] },
    lane: { name: 'Pallet flow lanes', short: 'Pallet flow', slot: 'pallet lane', about: 'Pallets roll to the front and are loaded from behind, out of the way of pickers. For the few biggest sellers.', aisle: 9, depth: 17, rear: 11, base: 9, rise: 72, slotH: 60, slotD: 200, maxW: 8800, stack: 99, pickIn: 28, pallets: 4, visit: 1, levels: 1, wide: [1, 2] },
    deck: { name: 'Case rack', short: 'Case rack', slot: 'case slot', about: 'Cases stacked by hand on decked beams. For bulky items that do not sell a pallet quickly.', aisle: 8, depth: 3.5, rear: 0, base: 5, rise: 25, slotH: 23, slotD: 42, maxW: 700, stack: 99, pickIn: 9, levels: 4, wide: [1, 4] },
    flow: { name: 'Carton flow', short: 'Carton flow', slot: 'flow lane', about: 'Cartons roll to the front and are loaded from behind. For steady sellers picked by the case or the piece.', aisle: 6, depth: 8, rear: 5, base: 16, rise: 22, slotH: 19, slotD: 96, maxW: 450, stack: 1, pickIn: 7, levels: 5, wide: [1, 6] },
    shelf: { name: 'Shelving', short: 'Shelf', slot: 'shelf slot', about: 'Plain shelves loaded from the front. Cheap, for slow and medium sellers.', aisle: 5, depth: 3, rear: 0, base: 8, rise: 18, slotH: 16, slotD: 34, maxW: 300, stack: 99, pickIn: 7, levels: 5, wide: [1, 6] },
    bins: { name: 'Small-part bins', short: 'Bins', slot: 'bin', about: 'Many small bins close together. For small, light items and long tails of slow ones.', aisle: 4, depth: 1.5, rear: 0, base: 8, rise: 12, slotH: 11, slotD: 18, maxW: 60, stack: 99, pickIn: 5, levels: 7, wide: [2, 8] },
  }, KINDS = Object.keys(TYPES);

  const row = (type, n) => Array(n).fill(type);
  const BUILDING = {
    racks: [...row('pallet', 6), ...row('flow', 3), ...row('shelf', 2)], bays: 16,   // the kind of rack in every aisle, from left to right
    levels: { pallet: 1, double: 1, lane: 1, deck: 3, flow: 3, shelf: 4, bins: 6 }, perLevel: { pallet: 2, double: 2, lane: 2, deck: 2, flow: 2, shelf: 2, bins: 6 },
    depot: 0.5, hazmatBays: 3, cross: 0,   // cross: how many bays stand in front of a middle cross-aisle, 0 for none
  };
  const RULES = {
    method: 'cart', passSec: 14, routing: 'short', ordersPerTrip: 4, pickers: 7, shiftHours: 8,
    goldenLow: 28, goldenHigh: 62, heavyLb: 35, heavyMaxIn: 62, keepHeavyLow: true, secondSlots: true, separateAlikes: true, heavyFirst: true, keepFamilies: false, familySec: 6, fastBy: 'picks',
    pickSec: 9, unitSec: 1.6, reachSec: 3, farReachSec: 6, tripSec: 90, refillMin: { pallet: 3, double: 4.4, lane: 2.2, deck: 2.2, flow: 1.6, shelf: 1.2, bins: .8 },
    wage: 27, daysYear: 255, trucks: 3, moveMin: { pallet: 9, double: 13, lane: 14, deck: 7, flow: 7, shelf: 5, bins: 3 }, horizonDays: 90, movePay: 100, otherCost: 0, rent: 11, stockDays: 28,   // rent in dollars a square foot a year; moving stock is paid at this percentage of the wage; other costs are paid once, in dollars
    bayCost: { pallet: 550, double: 1100, lane: 2600, deck: 800, flow: 1900, shelf: 320, bins: 480 },   // dollars for one 8 ft bay on one side of an aisle, installed
    weights: { walk: 1, reach: 1, refill: 1, wait: 1 },
  };
  // What makes a product fast. People who pick single pieces walk once for every line, whatever its size. Where cases and pallets
  // leave the building, every unit or pallet has to be carried to the door as well. With units or pallets, the plan counts a trip
  // between the slot and the door for each product's share of them, next to the walk of the real orders. It is a preference that
  // steers the plan, and not counted as time.
  const FAST = {
    picks: { name: 'Times picked', one: 'picks', note: 'Every order line counts once, whatever its size. Best for single pieces and small orders.' },
    units: { name: 'Units', one: 'units', note: 'Every unit or case that leaves counts. Best for case picking.' },
    pallets: { name: 'Pallets', one: 'pallets', note: 'Units turned into pallets by size, so bulky sellers count most. Best for full cases and pallets.' },
  }, CARRY = 1;
  const palletOf = it => it.perPallet > 0 ? it.perPallet : Math.max(1, Math.min(Math.floor(2100 / Math.max(.01, it.wt)), Math.floor(40 * 48 * 50 * .82 / Math.max(.01, it.l * it.w * it.h))));   // how many fill a pallet
  const movement = (by, it, lines, units) => by === 'units' ? units : by === 'pallets' ? units / palletOf(it) : lines;
  const GOALS = {
    balanced: { name: 'Lowest labor', note: 'Every second of work counts the same.', weights: { walk: 1, reach: 1, refill: 1, wait: 1 } },
    walk: { name: 'Least walking', note: 'Walking counts three times as much as the rest.', weights: { walk: 3, reach: 1, refill: 1, wait: 1 } },
    people: { name: 'Easiest on people', note: 'Bending, stretching and heavy lifts count five times as much.', weights: { walk: 1, reach: 5, refill: 1, wait: 1 } },
    refill: { name: 'Fewest refills', note: 'Restocking counts four times as much.', weights: { walk: 1, reach: 1, refill: 4, wait: 1 } },
    traffic: { name: 'Least congestion', note: 'Waiting counts six times as much, so fast movers spread out.', weights: { walk: 1, reach: 1, refill: 1, wait: 6 } },
  };

  function random(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const pad = n => String(n).padStart(2, '0');
  const letter = i => String.fromCharCode(65 + i);

  /* ---------- the building ---------- */
  // The slots one side of one bay gets from a kind of rack.
  function baySlots(out, type, aisle, bay, side, b, zone) {
    const T = TYPES[type], per = b.perLevel[type], label = /^\d+$/.test(aisle) ? pad(+aisle) : aisle;
    for (let level = 0; level < b.levels[type]; level++) for (let p = 0; p < per; p++)
      out.push({ id: `${label}-${pad(bay * 2 - 1 + side)}-${letter(level)}${p + 1}`, type, aisle, bay, side, level, pos: p, posCount: per,
        w: Math.floor(96 / per) - 2, d: T.slotD, h: T.slotH, z: T.base + level * T.rise + T.pickIn, base: T.base + level * T.rise, maxW: T.maxW, zone });
  }
  // Slots from the building settings. Bay 1 is at the front, next to packing. Hazmat goes at the back of the last aisle of shelves.
  function slotsFromSettings(b) {
    const slots = [], last = b.racks.lastIndexOf('shelf'), hazmat = last < 0 ? b.racks.length - 1 : last;
    b.racks.forEach((type, k) => { for (let bay = 1; bay <= b.bays; bay++) for (let side = 0; side < 2; side++) baySlots(slots, type, String(k + 1), bay, side, b, k === hazmat && bay > b.bays - b.hazmatBays ? 'Hazmat' : ''); });
    return slots;
  }
  // A building of the right size for these items. Each goes in the kind of rack where its floor, its rack and its refills cost
  // least in a year, and a tenth of the slots stays empty. A kind that would fill less than half an aisle is left out.
  function suggest(items, orders, b, rules = RULES) {
    b = { ...b, levels: { ...b.levels, shelf: 5, flow: 4 }, perLevel: { ...b.perLevel, shelf: 3, flow: 4 } }; const kinds = ['shelf', 'flow', 'pallet'], per = t => b.levels[t] * b.perLevel[t], spot = place(rules), days = Math.max(1, new Set(orders.map(o => o.day)).size), units = new Float64Array(items.length); for (const o of orders) for (const [i, q] of o.lines) units[i] += q / days;
    const cost = {}, room = {}; for (const t of kinds) { const T = TYPES[t], held = T.pallets ? 2 * T.pallets * (HIGH - b.levels[t]) : 0; room[t] = { type: t, w: Math.floor(96 / b.perLevel[t]) - 2, d: T.slotD, h: T.slotH, maxW: T.maxW }; cost[t] = ((8 * (T.depth + (T.aisle + T.rear) / 2) - held * spot.area) * rules.rent + (rules.bayCost[t] * (T.pallets ? 1 : b.levels[t] / BUILDING.levels[t]) - held * spot.rack) / 5) / per(t); }
    const caps = items.map(it => kinds.map(t => capacity(it, room[t]))), count = use => { const n = { pallet: 0, flow: 0, shelf: 0 }; items.forEach((it, i) => { let best = 'pallet', least = Infinity; kinds.forEach((t, k) => { if (!use.includes(t) || !caps[i][k]) return; const c = cost[t] + units[i] / perRefill(t, caps[i][k]) * rules.refillMin[t] / 60 * rules.wage * rules.daysYear; if (c < least) { least = c; best = t; } }); n[best]++; }); return n; };
    const lay = n => { const racks = bays => ['pallet', 'flow', 'shelf'].flatMap(t => Array(Math.ceil(n[t] * 1.1 / (bays * 2 * per(t)))).fill(t)); let bays = 10; while (bays < 36 && racks(bays).length > bays * .8) bays += 2; return { bays, racks: racks(bays) }; };
    let n = count(kinds), at = lay(n); if (n.flow && n.flow < at.bays * per('flow')) at = lay(n = count(['shelf', 'pallet'])); const hazmat = items.filter(i => i.zone === 'Hazmat').length, back = at.racks.includes('shelf') ? 'shelf' : at.racks[at.racks.length - 1];
    const out = { ...b, ...at, hazmatBays: hazmat ? Math.min(8, Math.max(b.hazmatBays, Math.ceil(hazmat * 1.1 / (2 * per(back))))) : 0 };
    // Weight and height rules can keep some items off the upper shelves. More pallet rack is added until everything has a place.
    let was = Infinity; for (let k = 0; k < 8; k++) { const P = problem(building(slotsFromSettings(out)), items, [], rules), used = fill(P, 'abc'); let lost = 0; for (let s = 0; s < P.nI; s++) if (used[s] < 0) lost++; if (!lost || lost >= was) { if (lost) out.racks.shift(); break; } was = lost; out.racks.unshift('pallet'); }
    return out;
  }
  // The same building with another kind of rack in some aisles: swap is { aisle name: kind }. Bays and zones stay where they are.
  function reRack(slots, swap, b) {
    const out = [], done = new Set(), zones = new Map(), places = new Map(), old = new Map();
    for (const s of slots) if (swap[s.aisle]) { const k = s.bay * 2 + s.side; if (s.zone) zones.set(s.aisle + '|' + k, s.zone); if (!places.has(s.aisle)) places.set(s.aisle, new Set()); places.get(s.aisle).add(k); if (!old.has(s.aisle)) old.set(s.aisle, s.type); }
    for (const s of slots) {
      if (!swap[s.aisle] || swap[s.aisle] === old.get(s.aisle)) { out.push(s); continue; } if (done.has(s.aisle)) continue; done.add(s.aisle);
      for (const k of [...places.get(s.aisle)].sort((x, y) => x - y)) baySlots(out, swap[s.aisle], s.aisle, k >> 1, k & 1, b, zones.get(s.aisle + '|' + k) || '');
    }
    return out;
  }
  // Aisle positions, side by side, and the numbers the optimizer needs for every slot.
  function building(slots, depotShare = 0.5, cross = 0) {
    const names = [...new Set(slots.map(s => s.aisle))], bays = slots.reduce((m, s) => Math.max(m, s.bay), 1), mid = cross >= 1 && Math.round(cross) < bays ? Math.round(cross) : 0, length = bays * 8 + (mid ? 2 * CROSS : 0);
    const aisles = []; let x = 0, behind = 0;
    for (const name of names) {
      const type = slots.find(s => s.aisle === name).type, T = TYPES[type]; x += Math.max(T.rear, behind, aisles.length ? 0.5 : 0); behind = T.rear;   // racks loaded from behind share the aisle between them
      aisles.push({ name, type, x: x + T.depth + T.aisle / 2, x0: x, x1: x + 2 * T.depth + T.aisle, width: T.aisle, depth: T.depth, rear: T.rear });
      x += 2 * T.depth + T.aisle;
    }
    x += behind + 0.5;
    const n = slots.length, B = {
      slots, aisles, bays, length, width: x - 0.5, top: 2 * CROSS + length, nBays: names.length * bays,
      mid, midY: mid * 8 + (mid && CROSS), starts: Float32Array.from({ length: bays }, (_, b) => b * 8 + (mid && b >= mid ? 2 * CROSS : 0)),   // the middle cross-aisle: how many bays are in front of it and where it is; and where each bay begins
      depot: { x: Math.max(4, Math.min(x - 4.5, (x - 0.5) * depotShare)), y: -CROSS - 4 },
      aisle: new Uint16Array(n), y: new Float32Array(n), z: new Float32Array(n), bayKey: new Uint32Array(n), shape: new Uint16Array(n), kind: new Uint16Array(n),
    };
    const index = new Map(names.map((a, i) => [a, i])), shapes = new Map(), kinds = new Map(); B.shapes = []; B.kinds = [];
    slots.forEach((s, i) => {
      B.aisle[i] = index.get(s.aisle); B.y[i] = B.starts[s.bay - 1] + (s.pos + 0.5) * 8 / s.posCount; B.z[i] = s.z;
      B.bayKey[i] = B.aisle[i] * bays + s.bay - 1;
      const key = [s.type, s.w, s.d, s.h, s.maxW].join();
      if (!shapes.has(key)) { shapes.set(key, B.shapes.length); B.shapes.push({ type: s.type, w: s.w, d: s.d, h: s.h, maxW: s.maxW }); }
      B.shape[i] = shapes.get(key);
      const kind = [key, s.z, s.base, s.zone, s.level > 0].join();   // slots of one kind are equal for every item, apart from where they are
      if (!kinds.has(kind)) { kinds.set(kind, B.kinds.length); B.kinds.push(i); }
      B.kind[i] = kinds.get(kind);
    });
    // The slots right beside each one, on the same level and of the same kind. An item can spread into them.
    const along = new Map(); slots.forEach((s, i) => { const k = [s.aisle, s.side, s.level].join('|'); if (!along.has(k)) along.set(k, []); along.get(k).push(i); });
    B.beside = slots.map(() => []); for (const list of along.values()) { list.sort((a, b) => B.y[a] - B.y[b]); for (let k = 1; k < list.length; k++) { const a = list[k - 1], b = list[k]; if (B.kind[a] === B.kind[b] && B.bayKey[b] - B.bayKey[a] <= 1 && (!mid || B.y[a] > B.midY === B.y[b] > B.midY)) { B.beside[a].push(b); B.beside[b].push(a); } } }
    return B;
  }

  /* ---------- what a building costs, and the reserve it holds ---------- */
  function bayPrices(slots, rules) { const bays = new Map(); let sum = 0; for (const q of slots) { const k = q.aisle + '|' + q.bay + '|' + q.side; if (!bays.has(k)) bays.set(k, { type: q.type, levels: new Set() }); bays.get(k).levels.add(q.level); } for (const { type, levels } of bays.values()) sum += rules.bayCost[type] * (TYPES[type].pallets ? 1 : levels.size / BUILDING.levels[type]); return sum; }
  const areaOf = B => (B.width + 8) * (B.length + 2 * CROSS);
  // Pallet racks also hold the reserve, above the slots that are picked from: two pallets side by side on every level up there, and twice that when they are two deep.
  function above(slots) { const bays = new Map(); for (const q of slots) if (q.type === 'pallet' || q.type === 'double') { const k = q.aisle + '|' + q.bay + '|' + q.side; bays.set(k, [TYPES[q.type].pallets, Math.max(bays.has(k) ? bays.get(k)[1] : 0, q.level + 1)]); } let n = 0; for (const [deep, levels] of bays.values()) n += 2 * deep * Math.max(0, HIGH - levels); return n; }
  // Pallets of stock that do not fit in the pick slots of a plan, with stock for this many days of sales.
  function reserve(P, at, days) { let n = 0; for (let s = 0; s < P.nI; s++) { const left = P.units[s] * days - (at[s] < 0 ? 0 : P.cap[s][P.B.shape[at[s]]] * (at[P.nI + s] >= 0 ? 2 : 1)); if (left > 0) n += Math.ceil(left / onePallet(P.items[s])); } return n; }
  // What one reserve pallet needs somewhere else, in racks of this kind with aisles like the ones here: square feet, and dollars of rack.
  const place = (rules, type = 'pallet') => { const T = TYPES[type], n = 2 * T.pallets * HIGH; return { area: 8 * (T.depth + T.aisle / 2) / n, rack: rules.bayCost[type] / n }; };

  /* ---------- items ---------- */
  const onePallet = item => item.perPallet || Math.max(1, Math.floor(40 * 48 * 48 * 0.85 / (item.l * item.w * item.h)));
  // What one refill brings: whole pallets when a pallet is empty, or a lane or shelf topped up at a quarter full.
  const perRefill = (type, cap) => Math.max(1, TYPES[type].pallets ? cap * TYPES[type].visit / TYPES[type].pallets : cap * 0.75);
  // How many selling units of an item one slot holds. 0 means it does not fit.
  function capacity(item, shape) {
    const T = TYPES[shape.type], byWeight = Math.floor(shape.maxW / Math.max(0.01, item.wt));
    let n;
    if (T.pallets) n = T.pallets * onePallet(item);
    else {
      const high = Math.min(T.stack, Math.floor((shape.h - 1) / item.h));
      n = high < 1 ? 0 : high * Math.max(Math.floor(shape.w / item.w) * Math.floor(shape.d / item.l), Math.floor(shape.w / item.l) * Math.floor(shape.d / item.w));
    }
    return Math.min(n, byWeight);
  }

  /* ---------- the problem: building, items, orders and rules put together ---------- */
  // orders: [{ day, lines: [[item index, quantity], ...] }]
  // A truck that refills from the pick aisle closes the bay while it works there. Nobody picks under it. A picker waits, but
  // no longer than PATIENCE seconds, and then works around it. Racks loaded from behind keep trucks out of the aisle.
  const PATIENCE = 60, DRIVEN = 40, LINE = 30, inBay = (rules, type) => TYPES[type].rear ? 0 : Math.max(25, rules.refillMin[type] * 60 - DRIVEN);
  // Seconds of waiting one refill causes for every pick a second that comes to its bay.
  function inTheWay(rules, type) { const b = inBay(rules, type); return b > PATIENCE ? PATIENCE * (b - PATIENCE) + PATIENCE ** 2 / 2 : b * b / 2; }
  const blockFactor = P => P.rules.trucks && !P.zones ? P.rules.pickers * .5 / (LINE * Math.max(1, P.totalLines)) : 0;   // picks a second in a bay, for each of its lines a day. Half, as in the simulated days: a truck is called by a pick, and the next one takes a while
  function bayBlocksOf(P, at) { const v = new Float64Array(P.B.nBays); for (let s = 0; s < P.nI; s++) if (at[s] >= 0) v[P.B.bayKey[at[s]]] += P.tBlock[s * P.nK + P.B.kind[at[s]]] * (spread(P, at, s) ? .5 : 1); return v; }
  function problem(B, items, orders, rules, maxTrips = Infinity) {
    const nI = items.length, nS = B.slots.length, days = [...new Set(orders.map(o => o.day))];
    const P = { B, items, rules, nI, nS, days: Math.max(1, days.length), trips: [], tripsOf: Array.from({ length: nI }, () => []), lines: new Float64Array(nI), units: new Float64Array(nI) };
    // trips: orders of a day in the order they came in, a few at a time on one cart
    for (const day of days) {
      const list = orders.filter(o => o.day === day);
      for (let i = 0; i < list.length; i += rules.ordersPerTrip) {
        const seen = new Map(); let lines = 0;
        for (const o of list.slice(i, i + rules.ordersPerTrip)) for (const [s, q] of o.lines) { const e = seen.get(s) || [0, 0]; e[0]++; e[1] += q; seen.set(s, e); lines++; }
        const t = P.trips.length, trip = { day, items: Uint32Array.from(seen.keys()), picks: [...seen.values()], lines };
        P.trips.push(trip);
        for (const [s, [l, q]] of seen) { P.tripsOf[s].push(t); P.lines[s] += l / P.days; P.units[s] += q / P.days; }
      }
    }
    P.totalLines = P.lines.reduce((a, b) => a + b, 0);
    P.move = Float64Array.from(items, (it, s) => movement(rules.fastBy, it, P.lines[s], P.units[s])); P.carry = null;
    if (rules.fastBy === 'units' || rules.fastBy === 'pallets') { const all = P.move.reduce((a, b) => a + b, 0) || 1; P.carry = P.move.map(v => CARRY * v / all * P.totalLines * .25); P.door = access(P); }
    P.cap = items.map(it => B.shapes.map(sh => capacity(it, sh)));
    P.groups = items.map(it => it.alike || ''); const fam = new Map(); P.family = Int32Array.from(items, it => { const f = it.family || ''; if (!fam.has(f)) fam.set(f, fam.size); return fam.get(f); }); P.nF = fam.size;
    P.heavy = Uint8Array.from(items, it => it.wt >= rules.heavyLb ? 1 : 0);
    P.reach = Float32Array.from(B.z, z => z >= rules.goldenLow && z <= rules.goldenHigh ? 0 : z < rules.goldenLow - 14 || z > rules.goldenHigh + 14 ? rules.farReachSec : rules.reachSec);
    P.along = Float32Array.from({ length: nS }, (_, i) => (B.aisle[i] + 0.5) / B.aisles.length);   // share of the way along a trip
    P.zones = null; P.waitK = 0.5 * (rules.pickSec + 2 * rules.unitSec);   // average wait when the bay is taken
    // Long histories: judge walking on an even sample of the trips, and everything else on all of them.
    P.walkDays = P.days;
    if (P.trips.length > maxTrips) {
      const every = P.trips.length / maxTrips, kept = []; for (let i = 0; i < maxTrips; i++) kept.push(P.trips[Math.floor(i * every)]);
      P.walkDays = P.days * maxTrips / P.trips.length; P.allTrips = P.trips.length; P.trips = kept; P.tripsOf = items.map(() => []); kept.forEach((t, i) => t.items.forEach(s => P.tripsOf[s].push(i)));
    } else P.allTrips = P.trips.length;
    P.seen = new Float64Array(nI); for (const t of P.trips) t.items.forEach((s, k) => { P.seen[s] += t.picks[k][0] / P.walkDays; });   // lines a day in the trips kept
    // Costs and limits by item and kind of slot, looked up millions of times by the optimizer.
    const nK = P.nK = B.kinds.length; P.ok = new Uint8Array(nI * nK); P.tReach = new Float32Array(nI * nK); P.tRefill = new Float32Array(nI * nK); P.nRefill = new Float32Array(nI * nK); P.tBlock = new Float32Array(nI * nK);
    for (let s = 0; s < nI; s++) B.kinds.forEach((l, k) => {
      const i = s * nK + k, cap = P.cap[s][B.shape[l]], slot = B.slots[l];
      P.ok[i] = cap > 0 && (items[s].zone || '') === slot.zone && !(rules.keepHeavyLow && P.heavy[s] && (TYPES[slot.type].pallets ? slot.level > 0 : slot.z > rules.heavyMaxIn)) ? 1 : 0;
      P.tReach[i] = P.lines[s] * P.reach[l] * (P.heavy[s] ? 2 : 1);
      P.nRefill[i] = P.units[s] / perRefill(slot.type, cap);
      P.tRefill[i] = P.nRefill[i] * rules.refillMin[slot.type] * 60; P.tBlock[i] = P.nRefill[i] * inTheWay(rules, slot.type);
    });
    return P;
  }
  // Whether an item may go in a slot, and the seconds a day that depend only on that pair.
  const fits = (P, s, l) => P.ok[s * P.nK + P.B.kind[l]] === 1;
  const reachSec = (P, s, l) => P.tReach[s * P.nK + P.B.kind[l]];
  const refills = (P, s, l) => P.nRefill[s * P.nK + P.B.kind[l]];
  const refillSec = (P, s, l) => P.tRefill[s * P.nK + P.B.kind[l]];
  const spread = (P, at, s) => at.length > P.nI && at[P.nI + s] >= 0;   // a lane or shelf twice as wide is refilled half as often
  // Heavy items late in the trip end up on top of light ones: a small nudge, not counted as time.
  const packNudge = (P, s, l) => (P.rules.heavyFirst ? P.lines[s] * (P.heavy[s] ? 2 * P.along[l] : P.items[s].fragile ? 2 * (1 - P.along[l]) : 0) : 0) + (P.carry ? P.carry[s] * P.door[l] : 0);
  function own(P, s, l) { const w = P.rules.weights; return w.reach * reachSec(P, s, l) + w.refill * refillSec(P, s, l) + packNudge(P, s, l); }

  /* ---------- routing ---------- */
  // Length in feet of one trip. An aisle can be walked through, or entered and left at the same end.
  function router(P) {
    const { B, rules } = P, nA = B.aisles.length, lo = new Float32Array(nA), hi = new Float32Array(nA), L = B.length, X = B.aisles.map(a => a.x), dx = B.depot.x, out = -B.depot.y - CROSS;
    const M = B.midY, front1 = new Float32Array(nA), back0 = new Float32Array(nA);   // with a middle cross-aisle: the last pick in front of it and the first one behind it
    const through = L + 2 * CROSS, NONE = 65535, Z = P.zones, passFeet = rules.passSec * SPEED, part = Z && new Float64Array(Z.n);
    // Feet for the picks k0..k1 of two flat lists: the aisle and the depth of each pick.
    function feetOf(A, Y, k0, k1) {
      let first = nA, last = -1; for (let i = 0; i < nA; i++) hi[i] = -1;
      for (let k = k0; k < k1; k++) { const a = A[k], y = Y[k]; if (a === NONE) continue; if (hi[a] < 0) { lo[a] = hi[a] = y; if (a < first) first = a; if (a > last) last = a; } else if (y > hi[a]) hi[a] = y; else if (y < lo[a]) lo[a] = y; }
      if (M) { for (let a = first; a <= last; a++) { front1[a] = -1; back0[a] = Infinity; } for (let k = k0; k < k1; k++) { const a = A[k], y = Y[k]; if (a === NONE) continue; if (y < M) { if (y > front1[a]) front1[a] = y; } else if (y < back0[a]) back0[a] = y; } }
      if (last < 0) return 0; if (!Z) return leg(first, last, dx, out);
      let feet = 0; part.fill(0);   // zone picking: every zone with a pick is a walk of its own, and passing the tote on counts as steps
      for (let z = Z.of[first]; z <= Z.of[last]; z++) { let a = Z.first[z], b = Z.last[z]; while (a <= b && hi[a] < 0) a++; if (a > b) continue; while (hi[b] < 0) b--; feet += part[z] = passFeet + leg(a, b, Z.x[z], 0); }
      return feet;
    }
    function leg(first, last, dx, out) {
      let front = 0, back = Infinity;
      if (rules.routing === 'return') { for (let a = first; a <= last; a++) if (hi[a] >= 0) front += 2 * (hi[a] + CROSS); }
      else if (M) front = blocks(first, last);
      else if (rules.routing === 's') {
        let atBack = false;
        for (let a = first; a <= last; a++) if (hi[a] >= 0) { if (a === last && !atBack) front += 2 * (hi[a] + CROSS); else { front += through; atBack = !atBack; } }
      } else for (let a = first; a <= last; a++) if (hi[a] >= 0) {
        const f = Math.min(front + 2 * (hi[a] + CROSS), back + through), b = Math.min(back + 2 * (L - lo[a] + CROSS), front + through);
        front = f; back = b;
      }
      return front + 2 * out + Math.abs(X[first] - dx) + (X[last] - X[first]) + Math.abs(X[last] - dx);
    }
    // The same with a middle cross-aisle. A picker comes to every aisle on one of three cross-aisles and leaves on one of them.
    const now = [0, 0, 0]; function blocks(first, last) {
      now[0] = 0; now[1] = now[2] = Infinity;
      for (let a = first; a <= last; a++) if (hi[a] >= 0) { const c = crossing(B, rules.routing === 's' && a < last, lo[a], front1[a], back0[a], hi[a]), [f, m, b] = now; now[0] = Math.min(f + c.ff, m + c.fm, b + c.fb); now[1] = Math.min(f + c.fm, m + c.mm, b + c.mb); now[2] = Math.min(f + c.fb, m + c.mb, b + c.bb); }
      return now[0];
    }
    // All trips laid end to end, with every item's places in them, so one move can be tried and undone cheaply.
    function ledger(at) {
      const n = P.trips.reduce((a, t) => a + t.items.length, 0), A = new Uint16Array(n), Y = new Float32Array(n), start = new Uint32Array(P.trips.length + 1), spots = Array.from({ length: P.nI }, () => []); let k = 0;
      P.trips.forEach((t, i) => { start[i] = k; for (const s of t.items) { const l = at[s]; A[k] = l < 0 ? NONE : B.aisle[l]; Y[k] = l < 0 ? 0 : B.y[l]; spots[s].push(k, i); k++; } start[P.trips.length] = k; });
      return { A, Y, start, spots, trip: i => feetOf(A, Y, start[i], start[i + 1]), put(s, l) { const a = B.aisle[l], y = B.y[l], list = spots[s]; for (let j = 0; j < list.length; j += 2) { A[list[j]] = a; Y[list[j]] = y; } } };
    }
    const one = { A: new Uint16Array(4096), Y: new Float32Array(4096) };
    function tripFeet(trip, at, extra = -1) { let n = trip.items.length; if (n >= one.A.length) { one.A = new Uint16Array(n + 1); one.Y = new Float32Array(n + 1); } for (let k = 0; k < n; k++) { const l = at[trip.items[k]]; one.A[k] = l < 0 ? NONE : B.aisle[l]; one.Y[k] = l < 0 ? 0 : B.y[l]; } if (extra >= 0) { one.A[n] = B.aisle[extra]; one.Y[n++] = B.y[extra]; } return feetOf(one.A, one.Y, 0, n); }
    tripFeet.ledger = ledger; tripFeet.part = part; return tripFeet;   // part: the feet of the last trip, zone by zone
  }
  // Feet to pick everything in one aisle that a middle cross-aisle cuts in two, from any of its three ends to any other: f front, m middle, b back.
  // lo..front1 are the picks in front of it, back0..hi the ones behind it. whole: turn only at a cross-aisle, as in S-shape.
  const CR = { ff: 0, fm: 0, fb: 0, mm: 0, mb: 0, bb: 0 };
  function crossing(B, whole, lo, front1, back0, hi) {
    const M = B.midY, d1 = M + CROSS, d2 = B.length + CROSS - M, near = lo < M, far = hi > M, m1 = near ? 2 * (whole ? d1 : M - lo) : 0, m2 = far ? 2 * (whole ? d2 : hi - M) : 0;
    CR.ff = far ? 2 * d1 + m2 : near ? 2 * (whole ? d1 : front1 + CROSS) : 0; CR.fm = d1 + m2; CR.fb = d1 + d2; CR.mm = m1 + m2; CR.mb = d2 + m1; CR.bb = near ? 2 * d2 + m1 : far ? 2 * (whole ? d2 : B.length + CROSS - back0) : 0; return CR;
  }
  // The same trip as stops in walking order, for the live view. Feet match tripFeet. In zone picking, only the part in zone z.
  function route(P, trip, at, Z, z) {
    const { B, rules } = P, byAisle = new Map(), L = B.length, frontY = -CROSS, backY = L + CROSS, home = Z ? [{ x: Z.x[z], y: frontY }] : [{ x: B.depot.x, y: B.depot.y }, { x: B.depot.x, y: frontY }];
    trip.items.forEach((s, k) => { const l = at[s]; if (l < 0) return; const a = B.aisle[l]; if (Z && Z.of[a] !== z) return; if (!byAisle.has(a)) byAisle.set(a, []); byAisle.get(a).push({ s, l, y: B.y[l], lines: trip.picks[k][0], qty: trip.picks[k][1] }); });
    const seq = [...byAisle.keys()].sort((a, b) => a - b), pts = [...home];
    if (!seq.length) return pts;
    if (B.mid && rules.routing !== 'return') { blockRoute(B, rules, seq, byAisle, pts); pts.push(...home.reverse()); return pts; }
    const how = [];   // t: walk through, r: in and out
    if (rules.routing === 'return') seq.forEach(() => how.push('r'));
    else if (rules.routing === 's') { let atBack = false; seq.forEach((a, i) => { if (i === seq.length - 1 && !atBack) how.push('r'); else { how.push('t'); atBack = !atBack; } }); }
    else {
      const trace = []; let front = 0, back = Infinity;
      for (const a of seq) {
        const ys = byAisle.get(a).map(p => p.y), hi = Math.max(...ys), lo = Math.min(...ys), t = L + 2 * CROSS, fr = front + 2 * (hi + CROSS), ft = back + t, br = back + 2 * (L - lo + CROSS), bt = front + t;
        trace.push([fr <= ft ? 'r' : 't', br < bt ? 'r' : 't']); front = Math.min(fr, ft); back = Math.min(br, bt);
      }
      let state = 0; for (let i = seq.length - 1; i >= 0; i--) { const h = trace[i][state]; how[i] = h; if (h === 't') state = 1 - state; }
    }
    let atBack = false;
    seq.forEach((a, i) => {
      const x = B.aisles[a].x, stops = byAisle.get(a), up = !atBack; pts.push({ x, y: atBack ? backY : frontY });
      stops.sort((p, q) => up ? p.y - q.y : q.y - p.y).forEach(p => pts.push({ x, y: p.y, pick: p }));
      if (how[i] === 't') atBack = !atBack;
      pts.push({ x, y: atBack ? backY : frontY });
    });
    pts.push(...home.reverse());
    return pts;
  }

  // The stops of a trip in a building with a middle cross-aisle, by the same rule as `blocks`.
  function blockRoute(B, rules, seq, byAisle, pts) {
    const M = B.midY, ends = [-CROSS, M, B.length + CROSS], NAMES = [['ff', 'fm', 'fb'], ['fm', 'mm', 'mb'], ['fb', 'mb', 'bb']], trace = []; let now = [0, Infinity, Infinity];
    const info = seq.map((a, i) => { const ys = byAisle.get(a).map(p => p.y), front = ys.filter(y => y < M), back = ys.filter(y => y >= M); return { whole: rules.routing === 's' && i < seq.length - 1, lo: Math.min(...ys), hi: Math.max(...ys), front1: front.length ? Math.max(...front) : -1, back0: back.length ? Math.min(...back) : Infinity }; });
    for (const k of info) { const c = crossing(B, k.whole, k.lo, k.front1, k.back0, k.hi), from = [0, 0, 0], next = [0, 1, 2].map(j => { let best = Infinity; for (let i = 0; i < 3; i++) { const v = now[i] + c[NAMES[i][j]]; if (v < best) { best = v; from[j] = i; } } return best; }); trace.push(from); now = next; }
    const legs = []; for (let i = seq.length - 1, j = 0; i >= 0; i--) { const from = trace[i][j]; legs[i] = [from, j]; j = from; }
    seq.forEach((a, i) => {
      const [from, to] = legs[i], k = info[i], near = k.lo < M, far = k.hi > M, x = B.aisles[a].x, left = [...byAisle.get(a)], up = k.whole ? ends[2] : k.hi, down = k.whole ? ends[0] : k.lo, turns = [];
      if (from + to === 0) turns.push(far ? up : k.whole ? M : k.front1); else if (from < 2 && to < 2) { if (from && to && near) turns.push(down, M); if (far) turns.push(up); } else if (from && to) { if (near) turns.push(down); else if (from === to) turns.push(k.whole ? M : k.back0); }
      let y = ends[from]; pts.push({ x, y }); for (const goal of [...turns, ends[to]]) { const lo = Math.min(y, goal), hi = Math.max(y, goal), on = left.filter(p => p.y >= lo && p.y <= hi).sort((p, q) => goal > y ? p.y - q.y : q.y - p.y); for (const p of on) { left.splice(left.indexOf(p), 1); pts.push({ x, y: p.y, pick: p }); } pts.push({ x, y: goal }); y = goal; }
    });
  }

  /* ---------- zones ---------- */
  // Pick and pass: neighbouring aisles are shared out between the pickers so that the busiest zone is as light as it can be.
  function zonesFor(P, at, people = P.rules.pickers) {
    const { B } = P, nA = B.aisles.length, n = Math.min(people, nA), sum = new Float64Array(nA + 1), w = new Float64Array(nA), far = new Float64Array(nA), whole = B.length + 2 * CROSS;
    for (let s = 0; s < P.nI; s++) if (at[s] >= 0) w[B.aisle[at[s]]] += handling(P, s, at[s]);
    for (const t of P.trips) { far.fill(-1); for (const s of t.items) if (at[s] >= 0) far[B.aisle[at[s]]] = Math.max(far[B.aisle[at[s]]], B.y[at[s]]); for (let a = 0; a < nA; a++) if (far[a] >= 0) w[a] += Math.min(whole, 2 * (far[a] + CROSS)) / SPEED / P.walkDays; }
    for (let a = 0; a < nA; a++) sum[a + 1] = sum[a] + w[a];
    const worst = Array.from({ length: n + 1 }, () => new Float64Array(nA + 1).fill(Infinity)), cut = worst.map(() => new Int32Array(nA + 1)); worst[0][0] = 0;
    for (let k = 1; k <= n; k++) for (let b = k; b <= nA; b++) for (let a = k - 1; a < b; a++) { const v = Math.max(worst[k - 1][a], sum[b] - sum[a]); if (v < worst[k][b]) { worst[k][b] = v; cut[k][b] = a; } }
    const Z = { n, of: new Uint8Array(nA), first: [], last: [], x: [] }; for (let k = n, b = nA; k > 0; k--) { const a = cut[k][b]; Z.first[k - 1] = a; Z.last[k - 1] = b - 1; Z.x[k - 1] = (B.aisles[a].x + B.aisles[b - 1].x) / 2; for (let i = a; i < b; i++) Z.of[i] = k - 1; b = a; }
    return Z;
  }
  // Sets a problem up for zone picking around a plan, or with the zones of another problem.
  function useZones(P, at, like) { if (P.rules.method === 'zones') P.zones = like ? like.zones : zonesFor(P, at); return P; }
  const handling = (P, s, l) => P.lines[s] * P.rules.pickSec + P.units[s] * P.rules.unitSec + reachSec(P, s, l);   // seconds a day of picking an item brings to its zone
  // The day lasts as long as the busiest zone, and the others stand idle meanwhile. Smoothed, so that every move
  // counts: 1.4 standard deviations is close to the gap between the busiest zone and the average, and matches the simulated day.
  function uneven(v) { let sum = 0, sq = 0; for (const x of v) { sum += x; sq += x * x; } return 1.4 * v.length * Math.sqrt(Math.max(0, sq / v.length - (sum / v.length) ** 2)); }

  /* ---------- judging a plan ---------- */
  function baySharesOf(P, at) { const v = new Float64Array(P.B.nBays); for (let s = 0; s < P.nI; s++) if (at[s] >= 0) v[P.B.bayKey[at[s]]] += P.lines[s]; return v; }
  const waitFactor = P => (P.rules.pickers - 1) * P.waitK * 0.45 / Math.max(1, P.totalLines);   // a picker stands at a bay for a little under half the time
  function judge(P, at) {
    const feet = router(P), r0 = P.rules; let walk = 0, reach = 0, refill = 0, nRefill = 0, golden = 0, heavyBad = 0, placed = 0;
    let stops = 0; const loads = P.zones && new Float64Array(P.zones.n);
    for (const t of P.trips) { walk += feet(t, at); if (loads) feet.part.forEach((v, z) => { if (v) { stops++; loads[z] += v / SPEED / P.walkDays; } }); }
    let wait = 0; if (loads) { for (let s = 0; s < P.nI; s++) if (at[s] >= 0) loads[P.zones.of[P.B.aisle[at[s]]]] += handling(P, s, at[s]); wait = uneven(loads); }
    let blocked = 0; if (!loads) { const v = baySharesOf(P, at), b = bayBlocksOf(P, at); for (let k = 0; k < v.length; k++) { wait += v[k] * v[k]; blocked += v[k] * b[k]; } blocked *= blockFactor(P); wait = wait * waitFactor(P) + blocked; }
    const none = Object.fromEntries(KINDS.map(k => [k, 0])), refillType = { ...none }, linesType = { ...none }, itemsType = { ...none }, often = [], aisleLines = new Float64Array(P.B.aisles.length), bands = { good: 0, stretch: 0, far: 0 }; let wide = 0;
    for (let s = 0; s < P.nI; s++) {
      const l = at[s]; if (l < 0) continue; placed++;
      const half = spread(P, at, s) ? .5 : 1, r = refills(P, s, l) * half; reach += reachSec(P, s, l); refill += refillSec(P, s, l) * half; nRefill += r; if (half < 1) wide++; const ty = P.B.slots[l].type; refillType[ty] += r; linesType[ty] += P.lines[s]; itemsType[ty]++; if (r > 1) often.push(s);
      aisleLines[P.B.aisle[l]] += P.lines[s];
      if (P.reach[l] === 0) golden += P.lines[s]; else if (P.heavy[s]) heavyBad += P.lines[s];
      bands[P.reach[l] === 0 ? 'good' : P.reach[l] === r0.farReachSec ? 'far' : 'stretch'] += P.lines[s];
    }
    const units = P.units.reduce((a, b) => a + b, 0), r = P.rules;
    const base = P.totalLines * r.pickSec + units * r.unitSec + P.allTrips / P.days * r.tripSec, pass = stops * r.passSec / P.walkDays, walkFeet = walk / P.walkDays - pass * SPEED;
    const sec = { base, walk: walkFeet / SPEED, reach, refill, wait, pass };
    const pickSec = sec.base + sec.walk + sec.reach + sec.wait + sec.pass;
    return { sec, blocked, total: pickSec + refill, pickSec, walkFeet, lines: P.totalLines, trips: P.allTrips / P.days, zones: loads && [...loads], stops: stops / Math.max(1, P.trips.length), refills: nRefill, refillType, linesType, itemsType, wide, often: often.length, oftenItems: often, aisleLines: [...aisleLines], bands, golden: golden / Math.max(1e-9, P.totalLines), heavyBad, placed, alikes: alikePairs(P, at), familyAisles: familyAisles(P, at),
      cost: (pickSec + refill) / 3600 * r.wage, rate: P.totalLines / Math.max(1e-9, pickSec / 3600) };
  }
  // Picks a day of every family in every aisle, and how many aisles a family is spread over: 1 when all of it is picked in one.
  function familiesOf(P, at) { const nA = P.B.aisles.length, v = new Float64Array(P.nF * nA), all = new Float64Array(P.nF); for (let s = 0; s < P.nI; s++) if (at[s] >= 0) { v[P.family[s] * nA + P.B.aisle[at[s]]] += P.lines[s]; all[P.family[s]] += P.lines[s]; } return { v, all }; }
  function familyAisles(P, at) { const { v, all } = familiesOf(P, at), nA = P.B.aisles.length; let sum = 0, n = 0; for (let f = 0; f < P.nF; f++) { if (!(all[f] > 0)) continue; let sq = 0; for (let a = 0; a < nA; a++) sq += (v[f * nA + a] / all[f]) ** 2; sum += all[f] / sq; n += all[f]; } return n ? sum / n : 0; }
  function alikePairs(P, at) {
    const seen = new Map(); let n = 0;
    for (let s = 0; s < P.nI; s++) if (P.groups[s] && at[s] >= 0) { const k = P.groups[s] + '|' + P.B.bayKey[at[s]]; n += seen.get(k) || 0; seen.set(k, (seen.get(k) || 0) + 1); }
    return n;
  }

  /* ---------- starting plans ---------- */
  // Seconds from where a picker starts to each slot. In zone picking everyone starts at the front of their own aisles.
  function access(P) { const { B } = P, x0 = a => P.zones ? P.zones.x[P.zones.of[a]] : P.rules.method === 'zones' ? B.aisles[a].x : B.depot.x; return Float64Array.from({ length: P.nS }, (_, l) => (Math.abs(B.aisles[B.aisle[l]].x - x0(B.aisle[l])) * 0.7 + B.y[l]) / SPEED); }
  // Fill an empty building one item at a time. rule 'abc' is the spreadsheet way: fast movers nearest packing, wherever they fit.
  // rule 'smart' also weighs reach and refills, as the starting point for the optimizer.
  function fill(P, rule, lines = rule === 'abc' ? P.move : P.lines) {
    const at = new Int32Array(2 * P.nI).fill(-1), used = new Uint8Array(P.nS), near = access(P);
    const room = P.items.map((_, s) => { const shapes = P.cap[s]; let n = 0; for (let l = 0; l < P.nS; l++) if (shapes[P.B.shape[l]] > 0 && fits(P, s, l)) n++; return n; });
    // items with few places to go choose first, then by velocity
    const order = P.items.map((_, s) => s).sort((a, b) => (room[a] < P.nS * 0.35 ? 0 : 1) - (room[b] < P.nS * 0.35 ? 0 : 1) || lines[b] - lines[a] || a - b);
    for (const s of order) {
      let best = -1, bc = Infinity;
      for (let l = 0; l < P.nS; l++) if (!used[l] && fits(P, s, l)) {
        const c = rule === 'abc' ? near[l] + P.B.slots[l].level * 0.01 : lines[s] * near[l] * 0.25 + own(P, s, l) * lines[s] / Math.max(1e-6, P.lines[s]);
        if (c < bc) { bc = c; best = l; }
      }
      if (best >= 0) { at[s] = best; used[best] = 1; }
    }
    return at;
  }

  // The ABC plan a careful planner makes in a spreadsheet, done two ways: fast movers nearest packing wherever they fit, or
  // each item in the kind of rack its volume calls for and then sorted by sales. `stay` adds a third: the kind of rack it has now.
  // The one with the least work on the orders of P counts, so other plans are not measured against an easy one.
  function abc(P, stay) {
    const { slots } = P.B, near = access(P), of = {}, first = {}; slots.forEach((s, l) => { (of[s.type] = of[s.type] || []).push(l); }); for (const t in of) of[t].sort((a, b) => near[a] + slots[a].level * .01 - near[b] - slots[b].level * .01);
    const every = [...near.keys()].sort((a, b) => near[a] + slots[a].level * .01 - near[b] - slots[b].level * .01), kinds = Object.keys(of).sort((a, b) => TYPES[b].slotD * TYPES[b].slotH - TYPES[a].slotD * TYPES[a].slotH), cap = P.items.map((_, s) => Object.fromEntries(kinds.map(t => { const l = of[t].find(l => fits(P, s, l)); return [t, l == null ? 0 : Math.max(1, P.cap[s][P.B.shape[l]])]; })));
    const big = P.items.map((_, s) => P.units[s] / Math.max(1, ...Object.values(cap[s]))), left = Object.fromEntries(kinds.map(t => [t, of[t].length])), bySales = P.items.map((_, s) => s).sort((a, b) => P.move[b] - P.move[a] || a - b), byCube = [];
    const order = P.items.map((_, s) => s).sort((a, b) => big[b] - big[a] || a - b), take = (s, t) => { byCube[s] = t; left[t]--; }; for (const s of order) { const can = kinds.filter(t => cap[s][t]); if (can.length === 1 && left[can[0]] > 0) take(s, can[0]); } for (const s of order) if (!byCube[s]) { const t = kinds.find(t => left[t] > 0 && cap[s][t]); if (t) take(s, t); }
    const sorted = kind => {
      const at = new Int32Array(2 * P.nI).fill(-1), used = new Uint8Array(P.nS), put = (s, list) => { for (const l of list) if (!used[l] && fits(P, s, l)) { at[s] = l; used[l] = 1; return; } };
      for (const s of bySales) if (of[kind[s]]) put(s, of[kind[s]]); for (const s of bySales) if (at[s] < 0) put(s, every); return at;
    };
    let best = null; for (const at of [fill(P, 'abc'), sorted(byCube), ...(stay ? [sorted(stay)] : [])]) { let lost = 0; for (let s = 0; s < P.nI; s++) if (at[s] < 0) lost++; const total = judge(useZones(P, at), at).total; if (!best || lost < best.lost || lost === best.lost && total < best.total) best = { at, lost, total }; }
    return best;
  }

  // Every item where its number puts it, as in a building nobody ever re-slotted: along the aisles in the order of the item IDs, with the empty slots spread between them.
  function byNumber(P) {
    const read = new Intl.Collator('en', { numeric: true }).compare, list = P.items.map((_, s) => s).sort((a, b) => read(P.items[a].id, P.items[b].id) || a - b), at = new Int32Array(2 * P.nI).fill(-1), used = new Uint8Array(P.nS);
    list.forEach((s, k) => { const from = Math.floor(k * P.nS / P.nI); for (let j = 0; j < P.nS; j++) { const l = (from + j) % P.nS; if (!used[l] && fits(P, s, l)) { at[s] = l; used[l] = 1; return; } } }); return at;
  }

  // Feet one more pick in each slot would add to an ordinary trip. Looks at a few hundred trips and one depth for each bay.
  function extraFeet(P, at) {
    const { B } = P, feet = router(P), n = Math.min(P.trips.length, 240), sum = new Float64Array(B.nBays), rep = new Int32Array(B.nBays).fill(-1); for (let l = 0; l < P.nS; l++) if (rep[B.bayKey[l]] < 0) rep[B.bayKey[l]] = l;
    for (let i = 0; i < n; i++) { const t = P.trips[Math.floor((i + .5) * P.trips.length / n)], base = feet(t, at); for (let k = 0; k < rep.length; k++) if (rep[k] >= 0) sum[k] += feet(t, at, rep[k]) - base; }
    return Float32Array.from(B.bayKey, k => sum[k] / Math.max(1, n));
  }

  /* ---------- the optimizer ---------- */
  // Works through single moves and swaps, always taking the one that saves the most work after paying for itself.
  // Every step is judged on the real trips it changes, so items ordered together drift together without a separate rule.
  // Returns the steps in order: doing the first N of them, in order, is always possible and always the best N found.
  function improve(P, start, opts = {}) {
    const { B, rules } = P, w = rules.weights, at = new Int32Array(2 * P.nI).fill(-1), who = new Int32Array(P.nS).fill(-1), feet = router(P), rnd = random(opts.seed || 7), clock = opts.now || (() => Date.now()), t0 = clock(), limit = opts.ms || 6000;
    at.set(start); const held = new Uint8Array(P.nS);   // slots of an item that has two: they stay as they are
    for (let s = 0; s < P.nI; s++) { if (at[s] >= 0) who[at[s]] = s; const l2 = at[P.nI + s]; if (l2 >= 0) { who[l2] = s; held[l2] = held[at[s]] = 1; } }
    const book = feet.ledger(at), tripFeet = Float64Array.from(P.trips, (_, i) => book.trip(i)), bays = baySharesOf(P, at), wf = waitFactor(P), blocks = bayBlocksOf(P, at), bf = blockFactor(P), blockOf = (s, l) => P.tBlock[s * P.nK + B.kind[l]], Z = P.zones, perFoot = 1 / SPEED / P.walkDays;
    // The trips kept are only a sample of what will be ordered next. So the walk is judged partly on them and partly on what
    // each slot adds to an ordinary trip, which also covers items that are not in any trip kept.
    const trust = 1 - (opts.prior ?? (opts.free ? 0.5 : 0.25)), usual = Float64Array.from({ length: P.nI }, (_, s) => (P.lines[s] - trust * P.seen[s]) / SPEED); let adds = extraFeet(P, at);
    const locked = opts.locked || new Set(), free = !!opts.free, near = access(P);
    // Minutes to move item s to slot l, and whoever is there the other way. Items in `loose` have to be carried anyway, so they are free.
    const loose = opts.loose || new Set(), moveMin = (s, l, t) => ((loose.has(s) ? 0 : 1) + (t >= 0 && !loose.has(t) ? 1 : 0)) * Math.max(rules.moveMin[B.slots[at[s]].type], rules.moveMin[B.slots[l].type]);
    const moveSec = (s, l, t) => free ? 0 : moveMin(s, l, t) * 60 / rules.horizonDays * rules.movePay / 100;
    const mark = new Uint32Array(P.trips.length); let stamp = 0;
    const alikeAt = new Map(); const ak = (s, l) => P.groups[s] + '|' + B.bayKey[l];
    if (rules.separateAlikes) for (let s = 0; s < P.nI; s++) if (P.groups[s] && at[s] >= 0) alikeAt.set(ak(s, at[s]), (alikeAt.get(ak(s, at[s])) || 0) + 1);
    // Families together: every pick costs a few seconds of sorting later for the share of its family that stands in other aisles.
    const nA = B.aisles.length, FS = rules.keepFamilies ? rules.familySec : 0, F = FS ? familiesOf(P, at) : null, grow = (i, a, p) => { const x = F.v[P.family[i] * nA + a]; return ((x + p) ** 2 - x ** 2) / Math.max(1e-9, F.all[P.family[i]]); };
    function apart(s, t, a, b) { const same = t >= 0 && P.family[t] === P.family[s], p = P.lines[s] - (same ? P.lines[t] : 0); return -FS * (grow(s, b, p) + grow(s, a, -p) + (t >= 0 && !same ? grow(t, a, P.lines[t]) + grow(t, b, -P.lines[t]) : 0)); }
    // zone picking: the work in every zone, the feet of every trip in every zone, and both after the change being tried
    const nZ = Z ? Z.n : 0, zl = new Float64Array(nZ), zNew = new Float64Array(nZ), zFeet = new Float64Array(P.trips.length * nZ), zoneAt = l => Z.of[B.aisle[l]]; let zNow = 0;
    if (Z) { P.trips.forEach((_, i) => { book.trip(i); feet.part.forEach((v, z) => { zFeet[i * nZ + z] = v; zl[z] += v * perFoot; }); }); for (let s = 0; s < P.nI; s++) if (at[s] >= 0) zl[zoneAt(at[s])] += handling(P, s, at[s]); zNow = uneven(zl); }
    const tryTrip = i => { const v = book.trip(i) - tripFeet[i]; for (let z = 0; z < nZ; z++) zNew[z] += (feet.part[z] - zFeet[i * nZ + z]) * perFoot; return v; };
    const keepTrip = i => { tripFeet[i] = book.trip(i); for (let z = 0; z < nZ; z++) { const v = feet.part[z]; zl[z] += (v - zFeet[i * nZ + z]) * perFoot; zFeet[i * nZ + z] = v; } };
    const D = { walk: 0, reach: 0, refill: 0, wait: 0, nudge: 0, moves: 0 };
    const possible = (s, l) => { const t = who[l]; return l !== at[s] && !held[l] && !held[at[s]] && fits(P, s, l) && (t < 0 || (!locked.has(t) && fits(P, t, at[s]))); };
    // change in seconds a day if item s goes to slot l and whoever is there takes its place
    function change(s, l) {
      const from = at[s], t = who[l];
      D.reach = reachSec(P, s, l) - reachSec(P, s, from); D.refill = refillSec(P, s, l) - refillSec(P, s, from); D.nudge = packNudge(P, s, l) - packNudge(P, s, from); D.moves = moveSec(s, l, t);
      if (t >= 0) { D.reach += reachSec(P, t, from) - reachSec(P, t, l); D.refill += refillSec(P, t, from) - refillSec(P, t, l); D.nudge += packNudge(P, t, from) - packNudge(P, t, l); }
      if (rules.separateAlikes) for (const [i, a, b] of t >= 0 ? [[s, from, l], [t, l, from]] : [[s, from, l]]) if (P.groups[i] && B.bayKey[a] !== B.bayKey[b]) D.nudge += 0.5 * ((alikeAt.get(ak(i, b)) || 0) - (alikeAt.get(ak(i, a)) || 0) + 1);
      if (FS && B.aisle[from] !== B.aisle[l]) D.nudge += apart(s, t, B.aisle[from], B.aisle[l]);
      const k0 = B.bayKey[from], k1 = B.bayKey[l], dl = P.lines[s] - (t >= 0 ? P.lines[t] : 0);
      if (Z) { zNew.set(zl); const z0 = zoneAt(from), z1 = zoneAt(l); zNew[z0] -= handling(P, s, from); zNew[z1] += handling(P, s, l); if (t >= 0) { zNew[z1] -= handling(P, t, l); zNew[z0] += handling(P, t, from); } } else {
        const b1 = blockOf(s, l) - (t >= 0 ? blockOf(t, l) : 0), b0 = (t >= 0 ? blockOf(t, from) : 0) - blockOf(s, from);
        D.wait = k0 === k1 ? bf * bays[k0] * (b0 + b1) : wf * ((bays[k1] + dl) ** 2 - bays[k1] ** 2 + (bays[k0] - dl) ** 2 - bays[k0] ** 2) + bf * ((bays[k1] + dl) * (blocks[k1] + b1) - bays[k1] * blocks[k1] + (bays[k0] - dl) * (blocks[k0] + b0) - bays[k0] * blocks[k0]);
      }
      let d = 0;
      if (B.aisle[from] !== B.aisle[l] || B.y[from] !== B.y[l]) {
        const { A, Y, spots } = book, a0 = B.aisle[from], y0 = B.y[from], a1 = B.aisle[l], y1 = B.y[l], mine = spots[s], other = t >= 0 ? spots[t] : null; stamp++;
        if (other) for (let j = 1; j < other.length; j += 2) mark[other[j]] = stamp;
        for (let j = 0; j < mine.length; j += 2) { const k = mine[j], i = mine[j + 1]; if (mark[i] === stamp) { mark[i] = 0; continue; } A[k] = a1; Y[k] = y1; d += tryTrip(i); A[k] = a0; Y[k] = y0; }   // both in the trip: nothing changes
        if (other) for (let j = 0; j < other.length; j += 2) { const k = other[j], i = other[j + 1]; if (mark[i] !== stamp) continue; A[k] = a0; Y[k] = y0; d += tryTrip(i); A[k] = a1; Y[k] = y1; }
      }
      D.walk = d * perFoot; if (Z) D.wait = uneven(zNew) - zNow;
      return w.walk * (trust * D.walk + (usual[s] - (t >= 0 ? usual[t] : 0)) * (adds[l] - adds[from])) + w.reach * D.reach + w.refill * D.refill + w.wait * D.wait + D.nudge + D.moves;
    }
    function apply(s, l) {
      const from = at[s], t = who[l], k0 = B.bayKey[from], k1 = B.bayKey[l];
      for (const [i, a, b] of t >= 0 ? [[s, from, l], [t, l, from]] : [[s, from, l]]) {
        if (rules.separateAlikes && P.groups[i]) { alikeAt.set(ak(i, a), alikeAt.get(ak(i, a)) - 1); alikeAt.set(ak(i, b), (alikeAt.get(ak(i, b)) || 0) + 1); }
        if (FS) { F.v[P.family[i] * nA + B.aisle[a]] -= P.lines[i]; F.v[P.family[i] * nA + B.aisle[b]] += P.lines[i]; }
        at[i] = b; who[b] = i;
      }
      if (t < 0) who[from] = -1;
      const dl = P.lines[s] - (t >= 0 ? P.lines[t] : 0); bays[k0] -= dl; bays[k1] += dl; for (const [i, a, b] of t >= 0 ? [[s, from, l], [t, l, from]] : [[s, from, l]]) { blocks[B.bayKey[a]] -= blockOf(i, a); blocks[B.bayKey[b]] += blockOf(i, b); }
      if (Z) for (const [i, a, b] of t >= 0 ? [[s, from, l], [t, l, from]] : [[s, from, l]]) { zl[zoneAt(a)] -= handling(P, i, a); zl[zoneAt(b)] += handling(P, i, b); }
      book.put(s, l); if (t >= 0) book.put(t, from);
      P.tripsOf[s].forEach(keepTrip); if (t >= 0) P.tripsOf[t].forEach(keepTrip); if (Z) zNow = uneven(zl);
    }
    // For each item, a short list of slots that look better on paper, plus a few at random.
    const paper = (s, l) => own(P, s, l) + w.walk * P.lines[s] * near[l] * 0.25;
    const movable = []; for (let s = 0; s < P.nI; s++) if (at[s] >= 0 && !locked.has(s) && P.lines[s] > 0) movable.push(s);
    const okSlots = new Map();   // items that fit the same kinds of slot share one list
    const placesFor = s => { const k = P.ok.subarray(s * P.nK, (s + 1) * P.nK).join(''); let v = okSlots.get(k); if (!v) { v = []; for (let l = 0; l < P.nS; l++) if (fits(P, s, l)) v.push(l); okSlots.set(k, v = Int32Array.from(v)); } return v; };
    function bestFor(s, tries) {
      const list = placesFor(s); let best = 0, bl = -1; if (list.length < 2) return [0, -1];
      const n = Math.min(list.length, tries * 4), step = list.length / n, pool = []; let o = rnd() * step;
      for (let k = 0; k < n; k++, o += step) { const l = list[Math.floor(o) % list.length]; if (!possible(s, l)) continue; const t = who[l]; pool.push([paper(s, l) - paper(s, at[s]) + (t >= 0 ? paper(t, at[s]) - paper(t, l) : 0), l]); }
      pool.sort((a, b) => a[0] - b[0]);
      const keep = Math.ceil(tries * 0.6), cand = pool.slice(0, keep); for (let k = 0; k < tries - keep && pool.length > keep; k++) cand.push(pool[keep + Math.floor(rnd() * (pool.length - keep))]);
      for (const [, l] of cand) { const c = change(s, l); if (c < best) { best = c; bl = l; } }
      return [best, bl];
    }
    const steps = [], ready = new Uint8Array(P.nI), gain = new Float64Array(P.nI), goal = new Int32Array(P.nI).fill(-1), note = (s, [v, l]) => { ready[s] = 1; gain[s] = v; goal[s] = l; }, drop = s => { ready[s] = 0; gain[s] = 0; }, tries = opts.tries || 28, floor = opts.floor || 0.4, take = (s, l) => {
      const c = change(s, l), t = who[l]; steps.push({ item: s, from: at[s], to: l, swap: t, gain: -(D.walk + D.reach + D.refill + D.wait), walk: -D.walk, reach: -D.reach, refill: -D.refill, wait: -D.wait, score: -c, workMin: moveMin(s, l, t) });
      apply(s, l);
    };
    for (const s of movable) { note(s, bestFor(s, tries)); if (clock() - t0 > limit * .5) break; }
    // Busy lanes and shelves can take over the slot beside them. Whoever sits there goes to a free slot.
    const spreadMin = s => 2 * rules.moveMin[B.slots[at[s]].type], paid = min => free ? 0 : min * 60 / rules.horizonDays * rules.movePay / 100, hope = new Map();
    const wish = s => { const l = at[s]; if (at[P.nI + s] >= 0 || TYPES[B.slots[l].type].pallets || rules.secondSlots === false || !fits(P, s, l)) return 0; return w.refill * refillSec(P, s, l) / 2 - paid(spreadMin(s) / 2); };
    const wishAll = () => { hope.clear(); for (let s = 0; s < P.nI; s++) if (at[s] >= 0) { const v = wish(s); if (v > floor) hope.set(s, v); } };
    function widen(s) {   // the best way to give item s a second slot: [gain, slot, where its occupant goes]
      let top = [0, -1, -1]; const v = wish(s) + paid(spreadMin(s) / 2);
      for (const l of B.beside[at[s]]) {
        if (held[l]) continue; const t = who[l]; if (t < 0) { const g = v - paid(spreadMin(s) / 2); if (g > top[0]) top = [g, l, -1]; continue; } if (locked.has(t)) continue;
        const pool = []; for (const e of placesFor(t)) if (who[e] < 0 && !held[e]) pool.push([paper(t, e), e]); pool.sort((a, b) => a[0] - b[0]);
        for (const [, e] of pool.slice(0, 14)) { const g = v - change(t, e) - paid(spreadMin(s) / 2); if (g > top[0]) top = [g, l, e]; }
      }
      return top;
    }
    function takeBeside(s, l, e) {
      const t = who[l], save = refillSec(P, s, at[s]) / 2; let g = { walk: 0, reach: 0, refill: save, wait: 0, min: spreadMin(s) / 2 };
      if (t >= 0) { change(t, e); g = { walk: -D.walk, reach: -D.reach, refill: save - D.refill, wait: -D.wait, min: g.min + Math.max(rules.moveMin[B.slots[l].type], rules.moveMin[B.slots[e].type]) }; apply(t, e); drop(t); }
      { const k = B.bayKey[at[s]], half = blockOf(s, at[s]) / 2; g.wait += bf * bays[k] * half; blocks[k] -= half; }
      at[P.nI + s] = l; who[l] = s; held[l] = held[at[s]] = 1; drop(s); hope.delete(s);
      steps.push({ item: s, from: at[s], to: l, swap: t, swapTo: e, second: true, gain: g.walk + g.reach + g.refill + g.wait, walk: g.walk, reach: g.reach, refill: g.refill, wait: g.wait, score: g.walk + g.reach + g.refill + g.wait, workMin: g.min });
    }
    const moved = new Set(), maxSteps = opts.maxSteps || Infinity; let dry = 0, evals = 0, spare = who.reduce((n, s) => n + (s < 0), 0) - (opts.room || 0); wishAll();   // spare: how many slots second slots may still take
    // Best first. A stored gain can be out of date, so the front runner is checked again before it is taken.
    while (steps.length < maxSteps && clock() - t0 < limit) {
      let top = -1, tv = -floor; for (let s = 0; s < P.nI; s++) if (gain[s] < tv) { tv = gain[s]; top = s; }
      let ws = -1, wv = -tv; for (const [s, v] of hope) if (v > wv && gain[s] >= -floor) { wv = v; ws = s; }   // an item finds its place before it spreads out
      if (ws >= 0 && spare <= 0) { hope.clear(); continue; }
      if (ws >= 0) { const [g, l, e] = widen(ws); if (g > -tv && g > wv * 0.9) { takeBeside(ws, l, e); spare--; continue; } if (g > floor && g < wv) hope.set(ws, g); else hope.delete(ws); continue; }
      if (top < 0) {
        wishAll();
        if (++dry > (opts.rounds || 1)) break;
        for (const s of movable) if (free || !moved.has(s)) { if (clock() - t0 > limit) break; note(s, held[at[s]] ? [0, -1] : bestFor(s, tries * 2)); }
        continue;
      }
      const l = goal[top], v = possible(top, l) ? change(top, l) : 0; evals++;
      if (v > tv * 0.98) { note(top, v < -floor && evals % 3 ? [v, l] : bestFor(top, tries)); continue; }
      const t = who[l]; take(top, l); moved.add(top); for (const i of [top, t]) if (i >= 0) { const v = wish(i); if (v > floor) hope.set(i, v); else hope.delete(i); }
      if (free) note(top, bestFor(top, tries)); else drop(top);   // one planned trip per item; it can still be swapped out of the way
      if (t >= 0 && ready[t]) note(t, bestFor(t, tries));
      if (opts.progress && steps.length % 25 === 0) opts.progress(steps.length);
    }
    const finished = clock() - t0 < limit;
    // An empty building has no move list to keep in order, so the search can also climb out of dead ends: swaps that cost a
    // little are accepted now and then, less and less often, and the best plan seen is kept. Most random swaps are hopeless,
    // so a rough price that looks at no trips turns them away first.
    if (opts.annealMs && movable.length) {
      adds = extraFeet(P, at); const t1 = clock(), best = Int32Array.from(at), diff = new Set(), lists = Array.from({ length: P.nI }, (_, s) => placesFor(s)); let now = 0, low = 0, T = 1;
      for (let n = 0; ; n++) {
        if (n % 256 === 0) { const f = (clock() - t1) / opts.annealMs; if (f >= 1) break; T = 12 * Math.pow(0.02, f); if (opts.progress && n % 16384 === 0) opts.progress(steps.length, f); }
        const s = movable[Math.floor(rnd() * movable.length)], places = lists[s]; if (places.length < 2 || held[at[s]]) continue;
        const l = places[Math.floor(rnd() * places.length)]; if (!possible(s, l)) continue;
        const t = who[l], from = at[s], rough = paper(s, l) - paper(s, from) + (t >= 0 ? paper(t, from) - paper(t, l) : 0); if (rough > 0 && rnd() >= Math.exp(-rough / (2 * T + 1))) continue;
        const c = change(s, l); if (c > 0 && rnd() >= Math.exp(-c / T)) continue;
        diff.add(s); if (who[l] >= 0) diff.add(who[l]); apply(s, l); now += c; if (now < low - .5) { low = now; for (const i of diff) best[i] = at[i]; diff.clear(); }
      }
      return { at: best, steps, ms: clock() - t0, finished };
    }
    return { at, steps, ms: clock() - t0, finished };
  }
  // Where everything sits after the first n steps.
  function after(start, steps, n) { const at = Int32Array.from(start); for (let i = 0; i < Math.min(n, steps.length); i++) { const m = steps[i]; if (m.second) { if (m.swap >= 0) at[m.swap] = m.swapTo; at[at.length / 2 + m.item] = m.to; } else { at[m.item] = m.to; if (m.swap >= 0) at[m.swap] = m.from; } } return at; }

  /* ---------- the day, minute by minute ---------- */
  // Pickers take the next trip, walk the route and pick. Two pickers cannot pick in the same bay at once: the second waits.
  // In zone picking each picker keeps to their own aisles and totes ride a conveyor along the front from zone to zone.
  // Slots run down as they are picked, and trucks refill them from the back of the building. A pick from a slot that has
  // run dry is counted as a short pick. Stock starts part full, and `stock` lists [time, slot, share left] as it changes.
  // Returns each path as [t, x, y, state] points (0 walk, 1 pick, 2 wait, 3 at packing;
  // for trucks 0 drive, 1 refill, 3 parked), the pick log, totes as [from time, x, to time, x], and totals.
  // Options: volume 1.5 runs half as many trips again, taken from the other days; pickers; quiet leaves out the paths.
  function simulate(P, at, day, o = {}) {
    const { B, rules } = P, Z = P.zones, crew = Z ? Z.n : o.pickers || rules.pickers, taken = new Float64Array(B.nBays), closed = new Map(), log = [], belt = [], dx = B.depot.x, dy = B.depot.y;
    const own = P.trips.filter(t => day == null || t.day === day), rest = P.trips.filter(t => day != null && t.day !== day), pool = [...own, ...rest], nTrips = Math.round(own.length * (o.volume || 1)), queue = Array.from({ length: nTrips }, (_, i) => pool[i % pool.length]); let next = 0;
    const people = Array.from({ length: crew }, (_, i) => ({ i, t: Z ? 0 : i * 25, path: [], pts: null, k: 0, walk: 0, pick: 0, wait: 0, blocked: 0, set: 0, lines: 0, end: 0 }));
    const trucks = Array.from({ length: rules.trucks }, (_, i) => { const x = B.width * (i + 1) / (rules.trucks + 1), y = B.length + CROSS + 5; return { t: 0, x, y, busy: 0, n: 0, path: [0, x, y, 3] }; });
    const full = Int32Array.from({ length: P.nI }, (_, s) => at[s] >= 0 ? P.cap[s][B.shape[at[s]]] * (spread(P, at, s) ? 2 : 1) : 0), left = Float64Array.from(full, (c, s) => Math.ceil(c * (.45 + .55 * ((s * 2654435761 >>> 0) / 4294967296)))), backAt = new Float64Array(P.nI).fill(-1);
    // Deep lanes take the next pallet as soon as there is room for it. Everything else is topped up when it runs low.
    const brings = Float64Array.from(full, (c, s) => { const T = at[s] >= 0 && TYPES[B.slots[at[s]].type]; return T && T.pallets > T.visit ? c * T.visit / T.pallets : c; }), low = Float64Array.from(full, (c, s) => brings[s] < c ? c - brings[s] : at[s] >= 0 && TYPES[B.slots[at[s]].type].pallets ? c * .1 : c * .25), top = s => Math.min(full[s], left[s] + brings[s]);
    let shorts = 0; const stock = [], level = (t, s) => { if (!o.quiet && at[s] >= 0) { const f = Math.max(0, left[s] / Math.max(1, full[s])); stock.push([t, at[s], f]); if (spread(P, at, s)) stock.push([t, at[P.nI + s], f]); } }; for (let s = 0; s < P.nI; s++) level(-1, s);
    const put = o.quiet ? () => {} : (p, t, x, y, state) => { p.path.push(t, x, y, state); }, parkX = p => dx + (p.i - (crew - 1) / 2) * 3;
    const refill = (s, now) => {
      if (!trucks.length) { left[s] = top(s); return; }
      const v = trucks.reduce((a, b) => b.t < a.t ? b : a), l = at[s], A = B.aisles[B.aisle[l]], x = A.rear ? A.x + (B.slots[l].side ? 1 : -1) * (A.width / 2 + A.depth + 2.5) : A.x, y = B.y[l], back = B.length + CROSS, t0 = Math.max(now, v.t), DRIVE = 7;
      let t = t0; if (t0 > v.t) v.path.push(t0, v.x, v.y, 3);
      const go = (nx, ny) => { t += (Math.abs(nx - v.x) + Math.abs(ny - v.y)) / DRIVE; v.x = nx; v.y = ny; v.path.push(t, nx, ny, 0); };
      v.path.push(t, v.x, v.y, 0); if (v.x !== x) { go(v.x, back); go(x, back); } go(x, y);
      const end = Math.max(t + 25, t0 + rules.refillMin[B.slots[l].type] * 60); v.path.push(t, x, y, 1, end, x, y, 3); v.busy += end - t0; v.t = end; v.n++; backAt[s] = end; const was = left[s]; left[s] = top(s); level(end, s); left[s] = was;
      if (!A.rear) { const k = B.bayKey[l], list = closed.get(k); if (list) list.push([t, end]); else closed.set(k, [[t, end]]); }
    };
    // One stop on a walk: the pick, if there is one, and the steps to the next stop.
    const stop = p => {
      const a = p.pts[p.k], b = p.pts[p.k + 1];
      if (a.pick) {
        const { s, l, lines, qty } = a.pick, k = B.bayKey[l], late = taken[k] - p.t;
        if (late > 0.01) { put(p, p.t, a.x, a.y, 2); p.wait += late; p.t += late; }
        const work = closed.get(k), shut = work && work.find(([from, to]) => p.t >= from && p.t < to); if (shut) { const d = Math.min(PATIENCE, shut[1] - p.t); put(p, p.t, a.x, a.y, 2); p.wait += d; p.blocked += d; p.t += d; }
        const dur = lines * (rules.pickSec + P.reach[l] * (P.heavy[s] ? 2 : 1)) + qty * rules.unitSec;
        put(p, p.t, a.x, a.y, 1);
        if (backAt[s] >= 0 && backAt[s] <= p.t) { left[s] = top(s); backAt[s] = -1; }
        if (left[s] <= 0) shorts++;
        left[s] = Math.max(0, left[s] - qty); if (left[s] <= low[s] && backAt[s] < 0) refill(s, p.t); level(p.t, s);
        p.t += dur; p.pick += dur; p.lines += lines; taken[k] = p.t; if (!o.quiet) log.push([p.t, l, lines, s]); put(p, p.t, a.x, a.y, 0);
      }
      if (!b) return false;
      const dt = (Math.abs(b.x - a.x) + Math.abs(b.y - a.y)) / SPEED; p.t += dt; p.walk += dt; p.k++; if (dt > 0) put(p, p.t, b.x, b.y, 0); return true;
    };
    let launch = 0;
    if (Z) {
      const front = -CROSS, lanes = people.map(() => []), ride = (t, x0, x1) => { const t1 = t + Math.abs(x1 - x0) / BELT; if (!o.quiet && t1 > t) belt.push([t, x0, t1, x1]); return t1; };
      const send = (tote, t) => {   // to whichever zone it still needs has the shortest line, or home, which lets the next tote start
        if (!tote.stops.length) { ride(t, tote.x, dx); start(t); return; }
        const load = z => lanes[z].length + (people[z].pts ? .9 : 0) + Math.abs(Z.x[z] - tote.x) / 1e4, z = tote.stops.reduce((a, b) => load(b) < load(a) ? b : a), lane = lanes[z]; tote.stops.splice(tote.stops.indexOf(z), 1); tote.due = ride(t, tote.x, Z.x[z]); tote.x = Z.x[z]; let i = lane.length; while (i && lane[i - 1].due > tote.due) i--; lane.splice(i, 0, tote);
      };
      const start = t => { if (next >= nTrips) return; const trip = queue[next++], stops = [...new Set([...trip.items].filter(s => at[s] >= 0).map(s => Z.of[B.aisle[at[s]]]))]; launch += rules.tripSec; send({ trip, stops, x: dx, due: 0 }, t); };
      people.forEach(p => put(p, 0, Z.x[p.i], front, 2)); for (let i = 0; i < 4 * crew; i++) start(i * 8);
      for (;;) {
        let p = null, pt = Infinity; for (const q of people) { const t = q.pts ? q.t : lanes[q.i].length ? Math.max(q.t, lanes[q.i][0].due) : Infinity; if (t < pt) { pt = t; p = q; } }
        if (!p) break;
        if (!p.pts) { const tote = lanes[p.i].shift(); if (pt > p.t) put(p, p.t, Z.x[p.i], front, 2); if (!o.quiet && pt > tote.due) belt.push([tote.due, tote.x - 2.4 * Math.min(5, 1 + lanes[p.i].length), pt, tote.x - 2.4]); p.t = pt; put(p, p.t, Z.x[p.i], front, 1); p.t += rules.passSec; p.set += rules.passSec; p.tote = tote; p.pts = route(P, tote.trip, at, Z, p.i); p.k = 0; put(p, p.t, Z.x[p.i], front, 0); }
        if (!stop(p)) { p.pts = null; p.end = p.t; send(p.tote, p.t); }
      }
      const end = Math.max(...people.map(p => p.end)); for (const p of people) { p.wait = end - p.walk - p.pick - p.set; put(p, p.end, Z.x[p.i], front, 2); put(p, end, Z.x[p.i], front, 3); }
    } else {
      const begin = p => {
        if (next >= nTrips) { p.pts = null; p.end = p.t; put(p, p.t, parkX(p), dy - 3, 3); return; }
        put(p, p.t, dx, dy, 3); p.t += rules.tripSec; p.set += rules.tripSec; p.pts = route(P, queue[next++], at); p.k = 0; put(p, p.t, dx, dy, 0);
      };
      people.forEach(p => { put(p, 0, parkX(p), dy - 3, 3); begin(p); });
      for (;;) { let p = null; for (const q of people) if (q.pts && (!p || q.t < p.t)) p = q; if (!p) break; if (!stop(p)) begin(p); }   // whoever reaches the next stop first goes next
    }
    const sum = k => people.reduce((a, p) => a + p[k], 0), setup = sum('set') + launch, work = sum('walk') + sum('pick') + sum('wait') + setup, end = Math.max(...people.map(p => p.end));
    stock.sort((a, b) => a[0] - b[0]); log.sort((a, b) => a[0] - b[0]); belt.sort((a, b) => a[0] - b[0]);
    return { end, paths: people.map(p => Float32Array.from(p.path)), trucks: trucks.map(v => Float32Array.from(v.path)), picks: Float32Array.from(log.flat()), belt: Float32Array.from(belt.flat()), stock: Float32Array.from(stock.flat()), walk: sum('walk'), pick: sum('pick'), wait: sum('wait'), blocked: sum('blocked'), setup,
      lines: sum('lines'), work, rate: sum('lines') / Math.max(1e-9, work / 3600), trips: nTrips, shorts, refills: trucks.reduce((a, v) => a + v.n, 0), truckHours: trucks.reduce((a, v) => a + v.busy, 0) / 3600, truckEnd: Math.max(0, ...trucks.map(v => v.t)) };
  }

  return { TYPES, KINDS, BUILDING, RULES, GOALS, FAST, palletOf, movement, ROOM, CROSS, SPEED, random, slotsFromSettings, suggest, reRack, building, bayPrices, areaOf, above, reserve, place, capacity, perRefill, problem, fits, reachSec, refillSec, refills, router, route, judge, alikePairs, fill, abc, byNumber, improve, after, simulate, access, extraFeet, zonesFor, useZones };
})();
if (typeof module !== 'undefined') module.exports = PRESLOT;

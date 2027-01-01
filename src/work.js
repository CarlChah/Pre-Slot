/* Saved work: one file with the data and everything set on the page, to continue later or to hand to a colleague.
   A file may be old, cut off or edited, so every value is checked on the way in and replaced by the normal one if it is odd. Text stays text, and the page shows it as text. */
const WORK = (() => {
  const E = typeof PRESLOT !== 'undefined' ? PRESLOT : require('./engine.js');
  const LIMITS = { pickers: [1, 60], trucks: [1, 30], ordersPerTrip: [1, 12], shiftHours: [1, 24], daysYear: [1, 366], horizonDays: [1, 5000], movePay: [10, 500], otherCost: [0, 1e7], rent: [0, 1000], stockDays: [0, 500], wage: [0, 1000], bays: [1, 80], depot: [0, 1], hazmatBays: [0, 80], cross: [0, 79], volume: [10, 1000] };
  const SIZE = { items: [100, 10000], orders: [20, 10000], lines: [1, 60], pickers: [1, 60] };   // of a made-up company
  const ENUMS = { method: ['cart', 'zones'], routing: ['short', 's', 'return'], fastBy: ['picks', 'units', 'pallets'] };
  const num = (v, normal, [lo, hi] = [0, 1e6]) => typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : normal, str = (v, most = 200) => typeof v === 'string' ? v.slice(0, most) : typeof v === 'number' ? String(v) : '';
  const one = (list, v) => typeof v === 'string' && list.includes(v), dated = v => /^\d{4}-\d\d-\d\d$/.test(str(v)) && !isNaN(Date.parse(v)), GOALS = Object.keys(E.GOALS);
  const MEASURES = ['year', 'cost', 'back', 'labor', 'rate', 'walk', 'refills', 'golden', 'wait', 'spend', 'area', 'families', 'lines'];   // of a plan in the table
  // Takes from v what has the shape of the normal values, and the normal values for the rest.
  function like(normal, v, key) {
    if (typeof normal === 'number') return num(v, normal, LIMITS[key]); if (typeof normal === 'boolean') return typeof v === 'boolean' ? v : normal;
    if (typeof normal === 'string') return ENUMS[key] ? ENUMS[key].includes(v) ? v : normal : typeof v === 'string' ? str(v) : normal;
    const o = v && typeof v === 'object' ? v : {}; return Object.fromEntries(Object.keys(normal).map(k => [k, like(normal[k], o[k], k)]));
  }
  function building(v) {
    const { racks, levels, perLevel, ...rest } = E.BUILDING, o = v || {}, list = Array.isArray(o.racks) ? o.racks.filter(t => E.KINDS.includes(t)).slice(0, 200) : []; const b = { racks: list.length ? list : [...racks], levels: like(levels, o.levels), perLevel: like(perLevel, o.perLevel), ...like(rest, o) };
    for (const t of E.KINDS) { b.levels[t] = Math.max(1, Math.min(12, Math.round(b.levels[t]))); b.perLevel[t] = Math.max(1, Math.min(16, Math.round(b.perLevel[t]))); } b.bays = Math.round(b.bays); b.hazmatBays = Math.round(b.hazmatBays); b.cross = Math.round(b.cross); return b;
  }
  function setup(v, nItems) {
    const o = v || {}, item = s => Number.isInteger(s) && s >= 0 && s < nItems, { weights, ...rules } = E.RULES, growth = {}, racks = {};
    for (const [f, g] of Object.entries(o.growth || {})) if (num(g)) growth[f] = num(g, 0, [-100, 500]); for (const [a, t] of Object.entries(o.racks || {})) if (one(E.KINDS, t)) racks[a] = t;
    return { start: o.start === 'empty' ? 'empty' : 'today', goal: one(GOALS, o.goal) ? o.goal : 'balanced', building: building(o.building), racks, rules: { ...like(rules, o.rules), weights: { ...weights } }, growth, volume: num(o.volume, 100, LIMITS.volume), locked: (Array.isArray(o.locked) ? o.locked : []).filter(item), manual: (Array.isArray(o.manual) ? o.manual : []).filter(m => Array.isArray(m) && item(m[0]) && Number.isInteger(m[1]) && m[1] >= 0).map(m => [m[0], m[1]]), n: Number.isInteger(o.n) && o.n >= 0 ? o.n : null, added: num(o.added, 0) };
  }
  function dataOf(v) {
    if (!v || !Array.isArray(v.items) || !v.items.length || !Array.isArray(v.orders)) throw new Error('This file has no items or orders in it.');
    const items = v.items.map((it, i) => { const o = it || {}, size = k => { const x = num(o[k], 0, [0, 1000]); if (!x) throw new Error(`Item ${i + 1} in this file has no size or weight.`); return x; }; return { id: str(o.id) || 'Item ' + (i + 1), name: str(o.name) || str(o.id) || 'Item ' + (i + 1), family: str(o.family) || 'All items', l: size('l'), w: size('w'), h: size('h'), wt: size('wt'), perPallet: Math.floor(num(o.perPallet, 0)), zone: str(o.zone), fragile: !!o.fragile, alike: str(o.alike), slot: str(o.slot), slot2: str(o.slot2) }; });
    const orders = v.orders.map((o, i) => ({ id: str(o && o.id) || String(i + 1), day: o && (dated(o.day) || /^Day \d{3}$/.test(o.day)) ? o.day : 'All orders', lines: (o && Array.isArray(o.lines) ? o.lines : []).filter(l => Array.isArray(l) && Number.isInteger(l[0]) && l[0] >= 0 && l[0] < items.length && num(l[1], 0) > 0).map(l => [l[0], num(l[1], 1)]) })).filter(o => o.lines.length); if (!orders.length) throw new Error('This file has no orders in it.');
    const slots = Array.isArray(v.slots) && v.slots.length ? v.slots.map(s => { const T = s && one(E.KINDS, s.type) && E.TYPES[s.type]; if (!T) throw new Error('A slot in this file has an unknown kind of rack.'); const whole = (k, lo) => Math.max(lo, Math.floor(num(s[k], lo, [0, 5000]))); return { id: str(s.id), type: s.type, aisle: str(s.aisle) || '1', bay: whole('bay', 1), side: s.side ? 1 : 0, level: whole('level', 0), pos: whole('pos', 0), posCount: whole('posCount', 1), w: num(s.w, 20) || 20, d: num(s.d, T.slotD) || T.slotD, h: num(s.h, T.slotH) || T.slotH, base: num(s.base, T.base), z: num(s.z, T.base + T.pickIn), maxW: num(s.maxW, T.maxW) || T.maxW, zone: str(s.zone), ...(str(s.home) ? { home: str(s.home) } : {}) }; }) : null;
    return { name: str(v.name) || 'Saved work', items, orders, slots };
  }
  // What the moves were found to have saved, if it was checked.
  function proofOf(v) {
    const days = v && Array.isArray(v.days) ? v.days.filter(d => d && dated(d.day)).slice(0, 60).map(d => ({ day: d.day, full: d.full !== false, lines: num(d.lines, 0, [0, 1e9]), was: num(d.was, 0, [0, 1e12]), now: num(d.now, 0, [0, 1e12]) })) : [];
    return days.length ? { days, hours: num(v.hours, 0, [-1e9, 1e9]), lines: num(v.lines, 0, [0, 1e9]), promised: num(v.promised, 0, [-1e9, 1e9]), moves: Math.round(num(v.moves, 0, [0, 1e9])), left: Math.round(num(v.left, 0, [0, 1e9])), strange: Math.round(num(v.strange, 0, [0, 1e9])) } : null;
  }
  function pack({ base, sample, size = null, added, setup, saved, crew, done = [], proof = null, shown = null, industry = null }) {
    const { name, items, orders, slots } = base; return JSON.stringify({ app: 'pre-slot', version: 1, saved: new Date().toISOString().slice(0, 10), sample, size, data: { name, items, orders, slots }, added, setup, plans: saved, crew, done, proof, shown, industry }, (k, v) => v === Infinity ? 'never' : v);
  }
  const is = text => /^\s*\{\s*"app"\s*:\s*"pre-slot"/.test(text.slice(0, 200));
  function open(text) {
    let f; try { f = JSON.parse(text); } catch (e) { throw new Error('This saved work is cut off or damaged.'); } if (!f || f.app !== 'pre-slot') throw new Error('This is not work saved from this page.'); if (typeof f.version === 'number' && f.version > 1) throw new Error('This work was saved with a newer version of the page. Load the page again and retry.');
    const base = dataOf(f.data), n = base.items.length, list = v => Array.isArray(v) ? v : [], added = list(f.added).filter(a => a && a.item && Number.isInteger(a.like) && a.like >= 0 && a.like < n && num(a.pct, 0) > 0).slice(0, 200).map(a => { const item = { id: str(a.item.id) || 'NEW', name: str(a.item.name) || 'New item', zone: str(a.item.zone) }; for (const k of ['l', 'w', 'h', 'wt']) if (num(a.item[k], 0)) item[k] = num(a.item[k], 1, [.01, 1000]); if (a.item.perPallet === 0) item.perPallet = 0; return { item, like: a.like, pct: num(a.pct, 100, [1, 1000]) }; });
    const plans = list(f.plans).filter(c => c && c.set && c.m && MEASURES.every(k => c.m[k] === 'never' || typeof c.m[k] === 'number')).slice(0, 12).map(c => ({ name: str(c.name), note: str(c.note, 400), goal: str(c.goal), tried: !!c.tried, set: setup(c.set, n + added.length), m: { ...Object.fromEntries(MEASURES.map(k => [k, c.m[k] === 'never' ? Infinity : num(c.m[k], 0, [-1e12, 1e12])])), frame: num(c.m.frame, 0, [0, 1e12]), apart: num(c.m.apart, 0, [0, 1e9]), spare: num(c.m.spare, 0, [0, 1]) } }));
    const crew = f.crew || {}; const z = f.size, size = z && typeof z === 'object' ? Object.fromEntries(Object.entries(SIZE).map(([k, r]) => [k, Math.round(num(z[k], r[0], r))])) : null; return { industry: ['ecom', 'grocery', 'goods'].includes(f.industry) ? f.industry : null, size, base, sample: ['distributor', 'shop', 'grocer'].includes(f.sample) ? f.sample : f.sample ? 'distributor' : false, added, setup: setup(f.setup, n + added.length), plans, crew: { n: num(crew.n, 2, [1, 50]), h: num(crew.h, 4, [.5, 12]), peak: { more: [25, 50, 75, 100, 150].includes((crew.peak || {}).more) ? crew.peak.more : 100, weeks: Math.round(num((crew.peak || {}).weeks, 6, [1, 26])) } }, done: list(f.done).filter(d => d && num(d.n, 0) > 0).slice(0, 400).map(d => ({ n: Math.round(num(d.n, 1)), hours: num(d.hours, 0), day: num(d.day, 0, [-1e9, 1e9]), h: num(d.h, null, [-1e6, 1e6]), lines: num(d.lines, 0, [0, 1e9]), was: list(d.was).filter(m => Array.isArray(m) && Number.isInteger(m[0]) && m[0] >= 0 && m[0] < n + added.length).map(m => [m[0], str(m[1]), str(m[2])]) })), proof: proofOf(f.proof), shown: f.shown && typeof f.shown === 'object' ? { cur: str(f.shown.cur, 3), metric: f.shown.metric === true } : null, day: dated(f.saved) ? f.saved : '' };
  }
  return { pack, open, is };
})();
if (typeof module !== 'undefined') module.exports = WORK;

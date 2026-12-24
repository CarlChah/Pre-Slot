/* Turns matched sheets into the items, orders and slots the page works with, and writes the upload template. What can be
   repaired is repaired and said so. What cannot is reported with its sheet and row. */
const DATA = (() => {
  const E = typeof PRESLOT !== 'undefined' ? PRESLOT : require('./engine.js'), M = typeof MATCH !== 'undefined' ? MATCH : require('./match.js'), F = typeof FILES !== 'undefined' ? FILES : require('./files.js');
  const { SHEETS, number, filled } = M, text = v => v == null ? '' : String(v).trim(), one = (n, w, many) => `${n.toLocaleString('en-US')} ${n === 1 ? w : many || w + 's'}`;
  // IDs are the same when they only differ in capitals or in zeros at the front, which Excel likes to drop.
  const loose = id => id.toUpperCase().replace(/^(\d+)\.0+$/, '$1').replace(/^0+(?=[0-9A-Z])/, '');
  function finder() { const exact = new Map(), near = new Map(); return { set(id, v) { exact.set(id, v); const k = loose(id); near.set(k, near.has(k) && near.get(k) !== v ? null : v); }, get(id) { return exact.get(id) ?? near.get(loose(id)) ?? null; }, has: id => exact.has(id) }; }
  const middle = (a, f) => { const s = [...a].sort((x, y) => f(x) - f(y)); return s[s.length >> 1]; };
  // Many rows with the same problem become one line.
  function grouped(issues) { const g = new Map(); for (const x of issues) { const k = [x.bad, x.sheet, x.text].join('|'), e = g.get(k); if (e) e.rows.push(x.row); else g.set(k, { bad: !!x.bad, sheet: x.sheet, text: x.text, rows: x.row ? [x.row] : [] }); } return [...g.values()].sort((a, b) => b.bad - a.bad); }
  // Lines on an order that nobody picks from a slot, such as postage. Real exports are full of them.
  const FEE = /^((dot ?com|express|standard|next day|free|flat rate|international) )?(postage|shipping|freight|carriage|delivery|handling)( (and|&|handling|packing|packaging|insurance|costs?|charges?|fees?))*$|^(post|discounts?|coupon|gift (card|voucher|certificate)s?|store credit|sales tax|tax|vat|tip|manual|surcharge|bank charges?|refund|rounding|write.?off|adjust(ments?)?|adjust bad debt|(.{1,24} )?fees?|\w{2,20}fee)$/i, isFee = o => FEE.test(o.name || o.id) || FEE.test(o.id);
  // What an item measures when the files hold no sizes at all, by what is mostly picked.
  const HEAP = 30;   // more items than this under one name is no slot
  const TYPICAL = { case: ['Full cases', 14, 10, 8], box: ['Boxes you can hold in one hand', 9, 6, 4], small: ['Small items', 6, 4, 2] };
  // The filled rows under the titles, each with a reader for its cells. Titles repeated on every printed page are passed over.
  function* rowsOf(m) {
    const { col, rows, titles } = m, idAt = col.id; for (let r = m.head + 1; r < rows.length; r++) { const row = rows[r]; if (!row || !row.some(filled)) continue; if (m.head >= 0 && idAt != null && titles[idAt] && text(row[idAt]) === titles[idAt]) continue; yield [r + 1, m.vary && m.vary.length ? key => col[key] == null ? undefined : key === 'id' ? variant(row, m) : row[col[key]] : key => col[key] == null ? undefined : row[col[key]]]; }
  }
  // Shoes and clothes have one code for all sizes and colors. Every size and color has a slot of its own, so it is an item of its own.
  const plain = v => { const s = text(v), n = Number(s); return s && n === n ? String(n) : s; }, variant = (row, m) => { const id = text(row[m.col.id]); return id && [id, ...m.vary.map(i => plain(row[i])).filter(Boolean)].join('-'); };
  function varied(orders, items) {
    for (const m of [...orders, ...items]) m.vary = []; if (items.length && !items.every(m => m.col.size != null || m.col.color != null)) return '';
    const said = []; for (const key of ['color', 'size']) {
      if (orders.some(m => m.col[key] == null) || items.some(m => m.col[key] == null)) continue; const first = new Map(), more = new Set(); for (const m of orders) for (const [, cell] of rowsOf(m)) { const id = text(cell('id')), v = plain(cell(key)); if (!id || !v) continue; if (!first.has(id)) first.set(id, v); else if (first.get(id) !== v) more.add(id); }
      if (more.size > first.size * .1) { for (const m of [...orders, ...items]) m.vary.push(m.col[key]); said.push(key); }
    }
    return said.join(' and ');
  }
  const NO_ZONE = /^(|-+|0|x|n|no|none|n\/?a|na|null|false|ambient|amb|dry|dry goods|normal|standard|std|general|gen|regular|room temp.*|non.?haz.*|not haz.*)$/i;
  function zoneReader(m) {
    const danger = m.col.zone != null && /haz|danger|\bdg\b/i.test(m.titles[m.col.zone]), names = new Map();
    return v => { const s = text(v); if (NO_ZONE.test(s)) return ''; if (danger || /^(haz|hazmat.*|hazard.*|hmis.*|dangerous.*|flamm?.*)$/i.test(s)) return 'Hazmat'; const k = s.toLowerCase(); if (!names.has(k)) names.set(k, s); return names.get(k); };
  }

  /* ---------- items ---------- */
  // One item can have a row for the each, the case and the pallet. The right one is the unit its order lines are written in.
  const PALLET = /^(pal(let|ette)?s?|plt?|pf|lpn|skid)$/i, unitName = v => text(v).toUpperCase().replace(/\.$/, '');
  function orderedIn(orders) {
    const by = finder(), every = new Map(); for (const m of orders) if (m.col.unit != null) for (const [, cell] of rowsOf(m)) { const id = text(cell('id')), u = unitName(cell('unit')); if (!id || !u) continue; let n = by.get(id); if (!n) by.set(id, n = new Map()); n.set(u, (n.get(u) || 0) + 1); every.set(u, (every.get(u) || 0) + 1); }
    return { by, every };
  }
  function pickUnits(m, told) {   // for every item with rows in several units: the row to use, and what the other units are worth in it
    const rows = new Map(), out = new Map(), names = new Map(); if (m.col.unit == null) return { out, names }; const most = (n, list) => list.filter(r => n && n.get(r.u)).sort((a, b) => n.get(b.u) - n.get(a.u))[0];
    for (const [row, cell] of rowsOf(m)) { const id = loose(text(cell('id'))), u = unitName(cell('unit')); if (!id || !u) continue; const holds = number(cell('holds')) / (number(cell('part')) || 1); if (!rows.has(id)) rows.set(id, []); if (!rows.get(id).some(r => r.u === u)) rows.get(id).push({ row, u, holds: holds > 0 ? holds : 0, id: text(cell('id')) }); }
    for (const [id, list] of rows) {
      if (list.length < 2) continue; const single = list.filter(r => !PALLET.test(r.u)), small = [...(single.length ? single : list)].sort((a, b) => (a.holds || 1e9) - (b.holds || 1e9))[0], use = most(told.by.get(list[0].id), list) || most(told.every, single) || small, pallet = list.find(r => r !== use && PALLET.test(r.u)), worth = new Map(); if (use.holds) for (const r of list) if (r.holds) worth.set(r.u, r.holds / use.holds);
      out.set(id, { row: use.row, u: use.u, worth, perPallet: pallet && pallet.holds > use.holds && use.holds ? Math.floor(pallet.holds / use.holds) : 0 }); names.set(use.u, (names.get(use.u) || 0) + 1);
    }
    return { out, names };
  }
  function readItems(maps, say, orders = []) {
    const several = maps.filter(m => m.col.unit != null), told = several.length ? orderedIn(orders) : null, spare = [], items = [], index = finder(), got = v => v !== '' && v != null && v !== false && v !== 0;
    for (const m of maps) {
      const here = new Set(), zone = zoneReader(m), dim = M.DIM[m.dim] || 1, wt = M.WT[m.wt] || 1, { out: units, names } = told ? pickUnits(m, told) : { out: new Map(), names: new Map() };
      if (units.size) say('Items', 0, `${one(units.size, 'item has', 'items have')} a row for each unit. ${told.every.size ? `The one the orders are written in is used: ${[...names].sort((a, b) => b[1] - a[1]).slice(0, 3).map(n => n[0]).join(', ')}.` : `The orders do not say which one they mean, so ${[...names].sort((a, b) => b[1] - a[1]).slice(0, 3).map(n => n[0]).join(', ')} is used. Add the unit to the order lines if that is wrong.`}`);
      for (const [row, cell] of rowsOf(m)) {
        const id = text(cell('id')); if (!id) { say('Items', row, 'No item ID. The row was skipped.'); continue; } const own = units.size ? units.get(loose(id)) : null; if (own && own.row !== row) { const more = { name: text(cell('name')), family: text(cell('family')), zone: zone(cell('zone')), slot: text(cell('slot')), slot2: text(cell('slot2')) }; if (Object.values(more).some(Boolean)) spare.push([id, more]); continue; }
        const du = M.DIM[M.short(cell('dimUnit'), M.DIM)] || dim, wu = M.WT[M.short(cell('wtUnit'), M.WT)] || wt, side = v => number(v) * (M.unitOf(v, M.DIM) || du), tri = M.three(cell('lwh')), size = tri ? tri.map(x => x * (M.unitOf(cell('lwh'), M.DIM) || du)) : [side(cell('l')), side(cell('w')), side(cell('h'))];
        const raw = tri || [number(cell('l')), number(cell('w')), number(cell('h'))], ok = size.every(x => x > 0), blank = ok && raw[0] === raw[1] && raw[1] === raw[2] && raw[0] <= 1;   // 1 × 1 × 1 is what systems store when nobody measured the item
        const wv = cell('wt'), w = number(wv) * (M.unitOf(wv, M.WT) || wu), per = number(cell('perPallet')), o = { id, name: text(cell('name')), family: text(cell('family')), l: 0, w: 0, h: 0, wt: w > 0 ? w : 0, perPallet: per > 0 ? Math.floor(per) : 0, zone: zone(cell('zone')), fragile: /^(y|yes|true|1|x|j|ja|si|oui)$/i.test(text(cell('fragile'))), alike: text(cell('alike')), slot: text(cell('slot')), slot2: text(cell('slot2')), row }; if (own) { o.perPallet = o.perPallet || own.perPallet; o.worth = own.worth; }
        if (ok && !blank && Math.max(...size) <= 240) [o.l, o.w, o.h] = [Math.max(size[0], size[1]), Math.min(size[0], size[1]), size[2]];
        const at = m === maps[0] && !index.has(id) ? null : index.get(id); if (at == null) { index.set(id, items.length); here.add(id); items.push(o); continue; }
        if (here.has(id)) say('Items', row, 'The item ID appears twice. The first row was used.'); here.add(id); const e = items[at]; for (const k in o) if (!/^(row|[lwh])$/.test(k) && !got(e[k])) e[k] = o[k]; if (!e.l && o.l) [e.l, e.w, e.h] = [o.l, o.w, o.h];
      }
    }
    for (const [id, more] of spare) { const e = items[index.get(id)]; if (e) for (const k in more) if (!got(e[k])) e[k] = more[k]; }   // what only the rows of the other units say
    // Fees and services need no slot. One that has a size or a slot is a real item with an odd name.
    const fees = finder(), kept = items.filter(o => { if (o.l || o.wt || o.slot || !isFee(o)) return true; fees.set(o.id, o.name || o.id); say('Items', o.row, 'This is a fee or a service, not something to store. It was left out.'); return false; }); if (kept.length === items.length || !kept.length) return { items, index, fees: finder() };
    const places = finder(); kept.forEach((o, i) => places.set(o.id, i)); return { items: kept, index: places, fees };
  }
  // Sizes and weights nobody entered come from the family, or from all items.
  function complete(items, say, pick) {
    const vol = i => i.l * i.w * i.h, sized = items.filter(i => i.l), both = sized.filter(i => i.wt), fam = new Map(); for (const i of sized) { if (!fam.has(i.family)) fam.set(i.family, []); fam.get(i.family).push(i); }
    const typical = sized.length ? middle(sized, vol) : { l: pick[1], w: pick[2], h: pick[3] }, dense = both.length ? middle(both, i => i.wt / vol(i)) : null, density = dense ? dense.wt / vol(dense) : 14 / 1728, memo = new Map(), rows = [[], []];
    for (const i of items) {
      if (!i.l) { if (!memo.has(i.family)) { const f = fam.get(i.family); memo.set(i.family, f && f.length > 2 ? middle(f, vol) : typical); } const t = memo.get(i.family); [i.l, i.w, i.h] = [t.l, t.w, t.h]; i.guessed = true; rows[0].push(i.row); }
      if (!i.wt) { i.wt = Math.max(.1, Math.round(vol(i) * density * 10) / 10); rows[1].push(i.row); }
    }
    if (!sized.length && items.length) say('Items', 0, `There are no item sizes, so every item is taken as ${pick.slice(1).join(' × ')} inches. Walking and reach are still right. Refills and what fits where are only rough.`);
    else for (const r of rows[0]) say('Items', r, 'Length, width or height is missing or just 1. The size of a typical item of the same family was used.');
    if (!both.length) { if (sized.length && items.length) say('Items', 0, 'There are no item weights, so they are estimated from the sizes. Check the heavy-item rule before you use it.'); } else for (const r of rows[1]) say('Items', r, 'Weight is missing. It was estimated from the size.');
    return rows[0].length;
  }

  /* ---------- slots ---------- */
  const TYPE = [[/double|2.?deep|two.?deep|drive.?in|push.?back|doppelt|doble/i, 'double'], [/pallet.?(flow|lane|live)|\bpfl?\b|palettes? dynami|palettendurchlauf|paletas din/i, 'lane'], [/case.?rack|deck|hand.?stack|long.?span|weitspann/i, 'deck'], [/flow|lane|gravity|live|\bcfr?\b|dynami|dinami|durchlauf/i, 'flow'], [/\bbins?\b|drawer|tote|small.?part|\bbacs?\b|tiroir|kasten|behalter|cajon|gaveta/i, 'bins'], [/palettenregal|palett?ier/i, 'pallet'], [/shel|stati|clip|regal|rayon|tablette|fachboden|estant/i, 'shelf'], [/pal|plt|rack|floor|full|select/i, 'pallet']];
  const RESERVE = /reserv|over.?stock|buffer|stag|dock|ship|receiv|door|quarant|damag|return|virtual|transit|not.?pick/i;
  // Without a type, the size of a slot tells it, and otherwise how many levels and places a bay has.
  function kindOf(list, crowd = 1) {   // crowd: items to a slot. Pallet racks that hold several are stacked by hand
    const mid = k => { const v = list.map(s => s[k]).filter(x => x > 0).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : 0; }, w = mid('w'), d = mid('d'), h = mid('h');
    if (w && h) return w >= 34 && h >= 40 ? d >= 150 ? 'lane' : d >= 80 ? 'double' : 'pallet' : d >= 60 ? 'flow' : w <= 11 && h <= 14 ? 'bins' : h >= 20 && w >= 20 && d >= 36 ? 'deck' : 'shelf';
    const levels = new Set(list.map(s => s.level)).size, across = Math.max(...list.map(s => s.pos)); return levels <= 2 && across <= 3 ? crowd > 1.5 ? 'deck' : 'pallet' : levels >= 7 || across >= 9 ? 'bins' : 'shelf';
  }
  // Numbers from 1 for levels, places and bays that are written as letters, tens or anything else in order.
  function ranked(values, most) {
    const list = [...new Set(values.filter(filled).map(text))].sort(M.natural), n = list.map(Number), low = Math.min(...n), off = low > 20 ? low - 1 - (low - 1) % 2 : 0; if (n.every(x => Number.isInteger(x) && x >= 1 && x - off <= most) && !(n.length > 1 && n.every(x => x % 10 === 0))) return v => filled(v) ? Number(text(v)) - off : 0;
    const at = new Map(list.map((x, i) => [x, i + 1])); return v => at.get(text(v)) || 0;
  }
  function readSlots(maps, items, index, opt, say) {
    const raw = [], ids = finder(), blank = v => v == null || v === '' || v === 0 || v === -1, used = new Set(items.flatMap(i => [i.slot, i.slot2]).filter(Boolean).map(loose)); let held = 0;
    for (const m of maps) {
      const start = raw.length, zone = zoneReader(m), dim = M.DIM[m.dim] || 1, wt = M.WT[m.wt] || 1, size = v => { const x = number(v) * (M.unitOf(v, M.DIM) || dim); return x > 0 ? Math.round(x * 100) / 100 : 0; };
      for (const [row, cell] of rowsOf(m)) {
        const id = text(cell('id')), item = text(cell('item')), twin = id && ids.has(id) ? ids.get(id) : -1; if (!id || twin >= start) { if (id && item) { const s = index.get(item); if (s != null && !items[s].slot) { items[s].slot = id; held++; } } else say('Slots', row, id ? 'The slot ID appears twice. The first row was used.' : 'No slot ID. The row was skipped.'); continue; }
        if (item) { const s = index.get(item); if (s != null) { if (!items[s].slot) { items[s].slot = id; held++; } used.add(loose(id)); } }
        const base = number(cell('base')) * dim, maxW = number(cell('maxW')) * wt, slot = { id, row, kind: text(cell('type')), aisle: text(cell('aisle')), bay: cell('bay'), side: text(cell('side')), level: cell('level'), pos: cell('pos'), w: size(cell('w')), d: size(cell('d')), h: size(cell('h')), base: base >= 0 ? Math.round(base * 100) / 100 : -1, maxW: maxW > 0 ? Math.round(maxW * 100) / 100 : 0, zone: zone(cell('zone')) };
        if (twin >= 0) { const e = raw[twin]; for (const k in slot) if (blank(e[k])) e[k] = slot[k]; } else { ids.set(id, raw.length); raw.push(slot); }   // what another sheet left open
      }
    }
    let list = raw.filter(s => used.has(loose(s.id)) || !RESERVE.test(s.kind)); if (list.length < raw.length) say('Slots', 0, `${one(raw.length - list.length, 'reserve, dock or staging location')} left out. Nothing is picked there.`);
    return { slots: place(list, items, opt, say, 'Slots'), held };
  }
  // Fills in where each slot stands: from the columns, and from the location code for what the columns do not say.
  function place(list, items, opt, say, sheet) {
    const all = !list.some(s => s.aisle) || !list.some(s => filled(s.bay)), need = all || !list.some(s => filled(s.level)) || !list.some(s => filled(s.pos)), code = need && list.length ? M.codes(list.map(s => s.id)) : null, sided = list.some(s => s.side);
    if (code && opt.roles && opt.roles.length === code.roles.length) code.roles = opt.roles; const spots = code && code.roles.includes('aisle') && code.roles.includes('bay') ? M.places(list.map(s => s.id), code) : null, noAisle = !list.some(s => s.aisle), noBay = !list.some(s => filled(s.bay)); opt.codes = all ? code : null;
    if (all && !spots) { say(sheet, 0, 'Where the slots stand could not be read from their IDs. Match the Aisle and Bay columns, or add them to the sheet.', true); return []; }
    const level = ranked(list.map(s => s.level), 14), pos = ranked(list.map(s => s.pos), 30), bay = ranked(list.map(s => s.bay), sided ? 120 : 240), hasLevel = list.some(s => filled(s.level)), hasPos = list.some(s => filled(s.pos)), out = [];
    // Bay numbers of an aisle without a side: odd ones stand left and even ones right when both are there.
    const odd = !sided && !noBay && (() => { const c = new Map(); for (const s of list) { const b = bay(s.bay); if (!c.has(s.aisle)) c.set(s.aisle, [0, 0]); c.get(s.aisle)[b % 2]++; } return [...c.values()].filter(([a, b]) => Math.min(a, b) > .2 * (a + b)).length > c.size / 2; })(), right = new Set(); if (sided) { const v = [...new Set(list.map(s => s.side.toUpperCase()).filter(Boolean))].sort(M.natural); for (const x of v) if (/^(R|E|2|EVEN|DER|DR|D$)/.test(x) || v.length === 2 && x === v[1] && !/^(L|O|1|G|I)/.test(x)) right.add(x); }
    list.forEach((s, i) => {
      const c = spots && spots[i], a = noAisle ? c && c.aisle : s.aisle, b0 = noBay ? c && c.bay : bay(s.bay); if (!a || !(b0 >= 1)) { say(sheet, s.row || 0, all ? 'The ID is not written like the others. The slot was left out.' : 'Aisle or bay is missing. The slot was left out.'); return; }
      const b = odd ? Math.ceil(b0 / 2) : b0; out.push({ ...s, aisle: String(a), bay: Math.floor(b), side: sided ? right.has(s.side.toUpperCase()) ? 1 : 0 : odd ? b0 % 2 ? 0 : 1 : noBay && c ? c.side - 1 : 0, level: Math.max(1, Math.floor(hasLevel ? level(s.level) : c ? c.level : 1) || 1), pos: Math.max(1, Math.floor(hasPos ? pos(s.pos) : c ? c.pos : 1) || 1) });
    });
    // What kind of rack it is, by the word used for it, or by aisle where there is none.
    const groups = new Map(), taken = new Set(items.flatMap(i => [i.slot, i.slot2]).filter(Boolean).map(loose)), told = new Set(); for (const s of out) { const plain = s.kind.normalize('NFD').replace(/[\u0300-\u036f]/g, ''), t = TYPE.find(([re]) => re.test(plain)); if (t) { s.type = t[1]; continue; } const k = s.kind ? 'w' + s.kind : 'a' + s.aisle; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
    const full = new Map(); for (const i of items) if (i.slot) full.set(loose(i.slot), (full.get(loose(i.slot)) || 0) + 1); for (const [k, g] of groups) { const n = g.map(s => full.get(loose(s.id)) || 0).filter(Boolean), t = kindOf(g, n.length ? n.reduce((a, b) => a + Math.min(b, HEAP), 0) / n.length : 1); for (const s of g) s.type = t; if (k[0] === 'w') say(sheet, 0, `The type "${g[0].kind}" is read as ${E.TYPES[t].name.toLowerCase()}. Write the kind of rack in the Type column if that is wrong.`); else told.add(t); }
    if (told.size) say(sheet, 0, `No rack types are given, so the racks are read as ${[...told].map(t => E.TYPES[t].name.toLowerCase()).join(' and ')} from the slots in them. Add a Type column if that is wrong.`);
    // High levels of pallet racks are reserve, unless items are picked there. So are top levels of any rack without a type where next to nothing is.
    const high = s => s.level > 2 && /pallet|double|lane/.test(s.type), picked = new Set(out.filter(s => high(s) && taken.has(loose(s.id))).map(s => s.level)), tops = new Map(); for (const s of out) if (!s.kind && !high(s)) { const t = tops.get(s.level) || [0, 0]; t[0]++; if (taken.has(loose(s.id))) t[1]++; tops.set(s.level, t); }
    let idle = Infinity; for (const l of [...tops.keys()].sort((a, b) => b - a)) { const [n, used] = tops.get(l), low = [...tops].filter(x => x[0] < l).reduce((a, x) => [a[0] + x[1][0], a[1] + x[1][1]], [0, 0]); if (n < 10 || used > Math.max(1, n * .03) || low[1] < 40 || low[1] < low[0] * .3) break; idle = l; }
    const above = s => !s.kind && !high(s) && s.level >= idle && !taken.has(loose(s.id)), rows = new Map(); for (const s of out) if (!s.kind && !high(s) && !above(s)) { const r = rows.get(s.aisle) || [0, 0]; r[0]++; if (taken.has(loose(s.id))) r[1]++; rows.set(s.aisle, r); }
    // Whole aisles where next to nothing is picked, as long as the others hold everything.
    let quiet = [...rows].filter(([, [n, used]]) => n >= 10 && used <= Math.max(1, n * .03)).map(x => x[0]); const busy = [...rows].filter(x => !quiet.includes(x[0])).reduce((a, x) => [a[0] + x[1][0], a[1] + x[1][1]], [0, 0]), shared = [...full.values()].reduce((a, n) => a + Math.min(n, HEAP) - 1, 0); if (busy[1] < 40 || busy[1] < busy[0] * .3 || busy[0] + shared < items.length * 1.03) quiet = [];
    const lone = new Set(quiet), spare = s => above(s) || !s.kind && !high(s) && lone.has(s.aisle) && !taken.has(loose(s.id)), over = out.filter(spare).length, use = opt.spare === 'use', kept = out.filter(s => (use || !spare(s)) && (!high(s) || picked.has(s.level) || !taken.size)), gone = out.length - kept.length - (use ? 0 : over); if (gone) say(sheet, 0, `${one(gone, 'pallet position')} above the second level left out as reserve, because no item is picked there today.`);
    if (over) { opt.idle = { n: over, where: [idle < Infinity && `from level ${idle} up`, quiet.length && `in ${quiet.length === 1 ? 'aisle' : 'aisles'} ${quiet.length > 8 ? quiet.slice(0, 7).join(', ') + ` and ${quiet.length - 7} more` : quiet.join(', ').replace(/, ([^,]*)$/, ' and $1')}`].filter(Boolean).join(' and ') }; if (!use) say(sheet, 0, `${one(over, 'slot')} left out as reserve, because next to nothing is picked ${opt.idle.where} today. You can change that above.`); }
    if (opt.flip) { const far = new Map(); for (const s of kept) far.set(s.aisle, Math.max(far.get(s.aisle) || 1, s.bay)); const top = Math.max(1, ...far.values()); for (const s of kept) s.bay = top + 1 - s.bay; }
    const most = new Map(), key = s => [s.aisle, s.bay, s.side, s.level].join('|'); for (const s of kept) most.set(key(s), Math.max(most.get(key(s)) || 1, s.pos));
    const slots = kept.map(s => { const T = E.TYPES[s.type], n = most.get(key(s)), base = s.base >= 0 ? s.base : T.base + (s.level - 1) * T.rise; return { id: s.id, type: s.type, aisle: s.aisle, bay: s.bay, side: s.side, level: s.level - 1, pos: s.pos - 1, posCount: n, w: s.w || (T.pallets ? 46 : Math.max(5, Math.min(46, Math.floor(96 / n) - 2))), d: s.d || T.slotD, h: s.h || T.slotH, base, z: base + T.pickIn, maxW: s.maxW || T.maxW, zone: s.zone }; });
    // Aisles stand in the order of the file. A file that is sorted some other way gets them in the order of their names.
    const first = []; let last = null, jumps = 0; const seen = new Set(); for (const s of slots) { if (s.aisle === last) continue; if (seen.has(s.aisle)) jumps++; else first.push(s.aisle); seen.add(s.aisle); last = s.aisle; } if (jumps) { const at = new Map(first.sort(M.natural).map((a, i) => [a, i])); slots.sort((a, b) => at.get(a.aisle) - at.get(b.aisle) || a.bay - b.bay || a.side - b.side || a.level - b.level || a.pos - b.pos); }
    let far = 1; for (const s of slots) far = Math.max(far, s.bay); if (far > 120) say(sheet, 0, 'Bay numbers go above 120. Count bays from 1 in each aisle.', true); if (first.length > 150) say(sheet, 0, `There are ${first.length} aisles. Check which part of the slot ID is the aisle.`, true);
    return slots;
  }

  /* ---------- orders ---------- */
  // Many systems keep the date with the order and the items in another table. This finds the day of an order there.
  function dayBook(heads) {
    const book = finder(); for (const m of heads) for (const [, cell] of rowsOf(m)) { const id = text(cell('order')), d = id && M.dayOf(cell('date'), m.dates); if (d && !book.has(id)) book.set(id, d); }
    return id => book.get(id);
  }
  function readOrders(maps, index, fees, say, heads = [], items = null) {
    let swapped = 0; const dayOfOrder = heads.length ? dayBook(heads) : null; let looked = '', found = null;
    const orders = new Map(), days = new Map(), memo = new Map(), strange = new Set(), example = []; let lines = 0, rows = 0, noDate = 0, unknown = 0, many = 0;
    for (const m of maps) {
      const day = v => { if (!filled(v)) return null; let d = memo.get(v); if (d === undefined) memo.set(v, d = M.dayOf(v, m.dates)); return d; }, whole = m.col.qty == null, dated = m.col.date != null; let id = '', date = null; memo.clear();
      for (const [row, cell] of rowsOf(m)) {
        const item = text(cell('id')), named = text(cell('order')); if (named && named !== id) { id = named; date = null; } const d = dated ? day(cell('date')) : null; if (d) date = d;   // reports often write the order number and date on the first line only
        if (!item) continue; if (fees.get(item) != null) { say('Orders', row, 'This is a fee or a service, such as postage, not something to pick. The line was left out.'); continue; } rows++; const i = index.get(item);
        if (i == null) { unknown++; strange.add(item); if (example.length < 2) example.push(item); say('Orders', row, 'The item is not on the Items sheet. The line was skipped.'); continue; }
        let qty = whole ? 1 : number(cell('qty')); const worth = items && items[i].worth, rate = worth && m.col.unit != null ? worth.get(unitName(cell('unit'))) : 0, other = rate > 0 && rate !== 1; if (other && qty > 0) qty = Math.max(1, Math.round(qty * rate * 10) / 10); if (!(qty > 0)) { say('Orders', row, qty <= 0 ? 'The quantity is zero or negative, as on a return. The line was skipped.' : 'Quantity must be a number above 0. The line was skipped.'); continue; }
        if (!id) { say('Orders', row, 'No order ID. The line was skipped.'); continue; } if (dayOfOrder && !date && looked !== id) { looked = id; found = dayOfOrder(id); } const at = date || dayOfOrder && found || ''; if (!at) noDate++;
        const k = at + '|' + id; let o = orders.get(k); if (!o) orders.set(k, o = { id, day: at, lines: new Map() }); o.lines.set(i, (o.lines.get(i) || 0) + qty); lines++; if (qty >= 10) many++; if (other) swapped++;
      }
    }
    if (swapped) say('Orders', 0, `${one(swapped, 'line is', 'lines are')} in another unit than the item. The quantity was converted.`);
    let list = [...orders.values()];
    if (noDate === lines) for (const o of list) o.day = 'All orders'; else if (noDate) { list = list.filter(o => o.day); say('Orders', 0, `${one(noDate, 'line has', 'lines have')} no usable date and were left out.`); lines -= noDate; }
    // A handful of lines dated months away from all the others is a typing mistake.
    if (noDate < lines) { for (const o of list) days.set(o.day, (days.get(o.day) || 0) + o.lines.size); const d = [...days.keys()].sort(), t = d.map(x => Date.parse(x) / 864e5), far = new Set(), mid = t[t.length >> 1]; let a = d.findIndex(x => x === d[t.length >> 1]), b = a; while (a > 0 && t[a] - t[a - 1] <= 60) a--; while (b < d.length - 1 && t[b + 1] - t[b] <= 60) b++; const off = d.filter((_, i) => i < a || i > b), n = off.reduce((s, x) => s + days.get(x), 0); if (mid && n && n < lines * .02) { off.forEach(x => far.add(x)); list = list.filter(o => !far.has(o.day)); lines -= n; say('Orders', 0, `${one(n, 'line is', 'lines are')} dated months away from the rest, such as ${off[0]}, and were left out.`); } }
    return { orders: list.map(o => ({ ...o, lines: [...o.lines] })), lines, rows, noDate, unknown, many, strange, example };
  }

  /* ---------- all together ---------- */
  const listed = sheets => Array.isArray(sheets) ? sheets : Object.entries(sheets).map(([name, rows]) => ({ name, rows })), match = sheets => listed(sheets).map(M.sheet);
  // maps: one entry per sheet from match(), maybe corrected on the page. opt: { roles, flip } for location codes.
  // Returns { data, issues, summary }. data is null when something that is needed is missing.
  function build(maps, name = 'Your data', opt = {}) {
    opt.idle = null; const issues = [], say = (sheet, row, text, bad) => issues.push({ sheet, row, text, bad }), of = k => maps.filter(m => m.kind === k); let I = of('Items'); const all = of('Orders'), lined = all.some(m => m.col.id != null && m.col.order != null), S = of('Slots'); for (const m of maps) m.header = lined && m.kind === 'Orders' && m.col.id == null && m.col.order != null && m.col.date != null; const heads = all.filter(m => m.header), O = all.filter(m => !m.header).map(m => { m.dated = heads.length > 0 && m.col.date == null; return m; }), end = (data, summary) => { const out = grouped(issues); return { data: out.some(x => x.bad) ? null : data, issues: out, summary, maps, codes: opt.codes || null }; }; opt.codes = null;
    if (!O.length) say('Orders', 0, 'There is no sheet with orders. It needs an order ID and an item ID on every line.', true);
    const kinds = varied(O.filter(m => m.col.id != null), I.filter(m => m.col.id != null)); let flat = false; if (!I.length && O.length) { I = O.map(m => M.also(m, 'Items')).filter(m => m.col.id != null); flat = true; }
    for (const [k, list] of [['Items', I], ['Orders', O], ['Slots', S]]) for (const m of list) for (const [key, title, need] of SHEETS[k].cols) if (need === 1 && m.col[key] == null) say(k, 0, `No column of "${m.name}" is matched to ${title}.`, true);
    if (issues.length) return end(null);
    const quiet = flat ? (s, r, t, b) => { if (!/twice|No item ID|fee or a service/.test(t)) say(s, r, t, b); } : say, { items, index, fees } = readItems(I, quiet, flat ? [] : O); if (flat) say('Items', 0, 'There is no items sheet, so the items come from the order lines.'); if (kinds && items.length) say('Items', 0, `Item IDs are shared by several ${kinds === 'color' ? 'colors' : kinds === 'size' ? 'sizes' : 'colors and sizes'}, so each ${kinds} is an item of its own, such as ${items[0].id}.`);
    if (!items.length) { say('Items', 0, 'There are no usable rows.', true); return end(null); }
    // On order lines a column called Name can be the customer. The name of an item stays the same on all its lines.
    if (flat) for (const m of I) if (m.col.name != null) { const first = new Map(), odd = new Set(); for (const [, cell] of rowsOf(m)) { const i = index.get(text(cell('id'))), n = text(cell('name')); if (i == null || !n) continue; if (!first.has(i)) first.set(i, n); else if (first.get(i) !== n) odd.add(i); } if (odd.size > first.size * .2) for (const it of items) it.name = ''; }
    // A pick history names the slot on every line. Where an item was picked from several, the one used most in the last four weeks counts.
    if (O.some(m => m.col.slot != null) && !items.some(i => i.slot)) {
      const picks = [], uses = items.map(() => new Map()), names = new Set(); let last = ''; for (const m of O) if (m.col.slot != null) for (const [, cell] of rowsOf(m)) { const i = index.get(text(cell('id'))), at = text(cell('slot')); if (i == null || !at) continue; const d = m.col.date != null && M.dayOf(cell('date'), m.dates) || ''; if (d > last) last = d; names.add(at); picks.push([i, at, d]); }
      const from = last ? new Date(Date.parse(last) - 27 * 864e5).toISOString().slice(0, 10) : ''; for (const [i, at, d] of picks) uses[i].set(at, (uses[i].get(at) || 0) + (d >= from ? 1 : 1e-6));
      if (names.size > items.length * .1) { uses.forEach((u, i) => { if (u.size) items[i].slot = [...u].sort((a, b) => b[1] - a[1])[0][0]; }); const roam = uses.filter(u => [...u.values()].filter(n => n >= 1).length > 1).length; say('Slots', 0, `Where the items are today comes from the order lines, by the slot each one was picked from most in the last four weeks.${roam ? ` ${one(roam, 'item was', 'items were')} picked from more than one slot${roam > items.length / 2 ? ', so take today as a rough picture' : ''}.` : ''}`); }   // a handful of names are shops or sites, not slots
    }
    // A name with far more items than a slot holds is a dock, a cart or a place for stock on the move.
    const heaps = () => { const n = new Map(); for (const i of items) if (i.slot) n.set(i.slot, (n.get(i.slot) || 0) + 1); const list = [...n].filter(x => x[1] > HEAP); if (!list.length) return; const off = new Set(list.map(x => x[0])); for (const i of items) if (off.has(i.slot)) i.slot = i.slot2 = ''; say('Slots', 0, `${list.length === 1 ? `${list[0][0]} holds ${list[0][1].toLocaleString('en-US')} items` : `${list.length} locations, such as ${list[0][0]}, hold more than ${HEAP} items each`}. That is more than a slot holds, so it is taken as a place for stock on the move, and those items count as not slotted yet.`); };
    heaps(); let slots = null; if (S.length) { slots = readSlots(S, items, index, opt, say).slots; if (!slots.length && !issues.some(x => x.bad)) say('Slots', 0, 'No usable slots were found.', true); heaps(); }
    // Current slots without a slot list: they are the building on the page, or their codes say where they stand.
    let located = items.filter(i => i.slot).length;
    if (!slots && located) {
      const known = new Set(E.slotsFromSettings(E.BUILDING).map(s => s.id)); if (items.filter(i => known.has(i.slot)).length < located * .8) {
        const seen = new Set(), list = []; for (const i of items) for (const id of [i.slot, i.slot2]) if (id && !seen.has(id)) { seen.add(id); list.push({ id, row: 0, kind: '', aisle: '', side: '', w: 0, d: 0, h: 0, base: -1, maxW: 0, zone: i.zone }); }
        const own = [], made = list.length >= 20 ? place(list, items, opt, (s, r, t, b) => own.push([s, r, t, false]), 'Slots') : [];
        if (made.length > list.length * .6) { slots = made; for (const x of own) say(...x); say('Slots', 0, `The building is drawn from the ${one(made.length, 'location')} on the items. Empty slots are not known. Add a Slots sheet to use them too.`); }
        else { say('Items', 0, 'The current slots do not say where they stand, so the plan starts from an empty building. Add a Slots sheet to compare with today.'); for (const i of items) i.slot = i.slot2 = ''; opt.codes = null; }
      }
    }
    if (slots && slots.length) {
      const at = finder(); for (const s of slots) at.set(s.id, s.id); let gone = 0, odd = ''; located = items.filter(i => i.slot).length; for (const i of items) { for (const k of ['slot', 'slot2']) if (i[k]) { const id = at.get(i[k]); if (id) i[k] = id; else { if (k === 'slot') { gone++; odd = odd || i.slot; } i[k] = ''; } } }
      if (gone && gone === located) { say('Slots', 0, `None of the current slots on the items is on the Slots sheet. An item has "${odd}" and the sheet has "${slots[0].id}". The plan starts from an empty building.`); for (const i of items) i.slot2 = ''; } else if (gone) say('Slots', 0, S.length ? `${one(gone, 'item has a current slot', 'items have a current slot')} that is not on the Slots sheet. ${gone === 1 ? 'It counts' : 'They count'} as not slotted yet.` : `${one(gone, 'item stands', 'items stand')} in a slot that was left out, and ${gone === 1 ? 'counts' : 'count'} as not slotted yet.`);
    }
    // Several items in one slot: each gets a part of it, side by side, so today can be run the way it is.
    let halved = 0; if (slots && slots.length) {
      const per = new Map(); for (const i of items) if (i.slot) { if (!per.has(i.slot)) per.set(i.slot, []); per.get(i.slot).push(i); }
      const many = [...per.values()].filter(l => l.length > 1); halved = many.reduce((n, l) => n + l.length, 0);
      if (halved) {
        for (const i of items) if (i.slot2 && per.has(i.slot2)) i.slot2 = '';
        slots = slots.flatMap(s => { const l = per.get(s.id); if (!l || l.length < 2) return [s]; const k = l.length; return l.map((i, j) => { const id = `${s.id} (${j + 1})`; i.slot = id; return { ...s, id, home: s.id, w: Math.max(1, Math.floor(s.w / k * 2) / 2), pos: s.pos * k + j, posCount: s.posCount * k }; }); });
        say('Slots', 0, `${one(many.length, 'slot holds', 'slots hold')} more than one item today. Each item gets its part of the slot, such as ${many[0][0].slot}, and is moved on its own.`);
      }
      located = items.filter(i => i.slot).length; if (slots.length < items.length * .98) say('Slots', 0, `There are ${slots.length.toLocaleString('en-US')} slots for ${items.length.toLocaleString('en-US')} items, so at least ${one(items.length - slots.length, 'item')} will stay without one.`);
    }
    // Zones only mean something when both sides use them.
    if (items.every(i => i.zone && i.zone === items[0].zone && i.zone !== 'Hazmat') && !(slots && slots.some(s => s.zone))) for (const i of items) i.zone = '';   // a zone everything is in keeps nothing apart
    const mine = new Map(); for (const i of items) if (i.zone) mine.set(i.zone.toLowerCase(), (mine.get(i.zone.toLowerCase()) || 0) + 1);
    if (slots) { for (const s of slots) if (s.zone && !mine.has(s.zone.toLowerCase()) && !/haz|chill|cold|cool|froz|freez|cage|secur/i.test(s.zone)) s.zone = ''; const names = new Map(); for (const i of items) if (i.zone) names.set(i.zone.toLowerCase(), i.zone); for (const s of slots) if (s.zone) s.zone = names.get(s.zone.toLowerCase()) || s.zone; }
    const zones = new Set(slots ? slots.map(s => s.zone) : ['Hazmat']), lost = new Map(); for (const i of items) if (i.zone && !zones.has(i.zone)) { lost.set(i.zone, (lost.get(i.zone) || 0) + 1); i.zone = ''; } for (const [z, n] of lost) say('Items', 0, `No slot has the zone "${z}", so ${one(n, 'item')} with it can go anywhere.${slots ? '' : ' Add a Slots sheet with zones to keep it.'}`);
    // Without sizes the quantities give a hint: hardly anyone picks ten full cases for one order line.
    const found = [], R = readOrders(O, index, fees, (...x) => found.push(x), heads, items), typical = TYPICAL[opt.typical] ? opt.typical : R.many > R.lines * .1 ? 'small' : halved > located * .5 ? 'box' : 'case', guessed = complete(items, flat ? (s, r, t, b) => say(s, 0, t, b) : say, TYPICAL[typical]), bare = items.every(i => i.guessed); if (halved) { const at = new Map(slots.map(s => [s.id, s])); for (const i of items) { const s = at.get(i.slot); if (s && s.home) s.w = Math.max(s.w, Math.ceil(Math.min(i.w, i.l))); } }   // it stands there, so it fits
    for (const x of found) say(...x); for (const i of items) { delete i.row; delete i.worth; i.name = i.name || i.id; i.family = i.family || 'All items'; }
    if (R.unknown > R.rows * .5) { for (let k = issues.length - 1; k >= 0; k--) if (/not on the Items sheet\. The line/.test(issues[k].text)) issues.splice(k, 1); say('Orders', 0, `Only ${Math.round((1 - R.unknown / R.rows) * 100)}% of the order lines have an item from the Items sheet. An order line has "${R.example[0]}" and an item is "${items[0].id}". Check which columns hold the item ID.`, R.unknown > R.rows * .9); }
    // Without dates somebody has to say how many days the orders are from. Every daily and yearly figure hangs on it.
    let undated = 0; if (R.noDate === R.lines && R.lines) {
      const why = heads.length ? `No order in "${heads[0].name}" has the same ID as an order line, so the dates are missing.` : 'There are no usable dates.', n = R.orders.length; undated = n < 40 && !opt.days ? 0 : Math.max(1, Math.min(n, opt.days || 10));
      if (undated) { if (undated > 1) R.orders.forEach((o, k) => { o.day = 'Day ' + String(Math.floor(k * undated / n) + 1).padStart(3, '0'); }); say('Orders', 0, `${why} The orders are spread evenly over ${one(undated, 'working day')}${opt.days ? '' : ', which is only a guess. Set the real number above, because every daily and yearly figure depends on it'}.`); } else say('Orders', 0, why.replace(/\.$/, '') + (heads.length ? ' and all lines count as one day.' : ', so all lines count as one day.'));
    } if (!undated && R.noDate < R.lines && heads.length && O.some(m => m.col.date == null)) say('Orders', 0, `The dates come from "${heads.map(m => m.name).join('" and "')}", by order ID.`);
    if (!R.orders.length && !issues.some(x => x.bad)) say('Orders', 0, 'No usable order lines are left after the checks.', true);
    const days = new Set(R.orders.map(o => o.day)).size; if (days < 4 && R.orders.length) say('Orders', 0, `Only ${one(days, 'day')} of orders. With four or more, the plan is also checked on days it has not seen.`);
    if (items.length > 12000 || (slots || []).length > 20000) say('Items', 0, 'This is a large file. The first plan can take up to a minute.');
    return end({ name: name.replace(/\.\w{2,5}$/, ''), items, orders: R.orders, slots }, { items: items.length, orders: R.orders.length, lines: R.lines, days, slots: slots ? slots.length : 0, located, guessed, typical: bare ? typical : '', undated });
  }
  const check = (sheets, name, opt) => build(match(sheets), name, opt);
  async function readFiles(files) {
    try { const sheets = await F.read(files); if (!sheets.length) throw new Error('No tables were found.'); return check(sheets, files[0].name); } catch (e) { return { data: null, maps: [], issues: [{ bad: true, sheet: e.file || files[0].name, text: e.message || 'The file could not be read.', rows: [] }] }; }
  }
  const titles = k => SHEETS[k].cols.map(c => c[1]), WORD = { 1: 'Yes', 2: 'Recommended', 0: 'Optional' };
  // A workbook in the upload format, filled with the data on the page, so it can be edited and loaded back.
  function workbook(data, slots) {
    const itemRow = it => [it.id, it.name, it.family, it.l, it.w, it.h, it.wt, it.perPallet || '', it.zone, it.fragile ? 'Yes' : '', it.alike, it.slot, it.slot2 || ''];
    return [
      { name: 'Read me', headers: ['Sheet', 'Column', 'Needed?', 'What to put there'], rows: Object.values(SHEETS).flatMap(s => [[s.title, '', s.need ? 'Yes' : 'Optional', s.about], ...s.cols.map(c => ['', c[1], WORD[c[2]], c[4]])]), widths: [12, 22, 14, 84] },
      { name: 'Items', headers: titles('Items'), rows: data.items.map(itemRow) },
      { name: 'Orders', headers: titles('Orders'), rows: data.orders.flatMap(o => o.lines.map(([i, q]) => [o.id, /^\d{4}-/.test(o.day) ? o.day : '', data.items[i].id, q])) },
      { name: 'Slots', headers: titles('Slots'), rows: slots.map(s => [s.id, s.type, s.aisle, s.bay, s.side ? 'R' : 'L', s.level + 1, s.pos + 1, s.w, s.d, s.h, s.base, s.maxW, s.zone]) },
    ];
  }
  // Items that have no sales yet: each comes with the item it should sell like, and how much of that in percent. Its order
  // lines go to other orders of the same days, picked at random, so it does not look as if it is always bought with that item.
  function withNew(data, added) {
    if (!added.length) return data;
    const rnd = E.random(23), items = [...data.items], orders = [...data.orders], byDay = new Map(), mine = new Set();
    orders.forEach((o, i) => { if (!byDay.has(o.day)) byDay.set(o.day, []); byDay.get(o.day).push(i); });
    for (const { item, like, pct } of added) {
      const s = items.push({ ...data.items[like], alike: '', slot: '', slot2: '', ...item }) - 1;
      for (const o of data.orders) for (const [t, qty] of o.lines) {
        if (t !== like) continue; const list = byDay.get(o.day);
        for (let n = Math.floor(pct / 100) + (rnd() < pct / 100 % 1 ? 1 : 0); n > 0; n--) {
          let i = 0; for (let tries = 0; tries < 20; tries++) { i = list[Math.floor(rnd() * list.length)]; if (!orders[i].lines.some(l => l[0] === s)) break; }
          if (!mine.has(i)) { mine.add(i); orders[i] = { ...orders[i], lines: orders[i].lines.map(l => [...l]) }; }
          const again = orders[i].lines.find(l => l[0] === s); if (again) again[1] += qty; else orders[i].lines.push([s, qty]);
        }
      }
    }
    return { ...data, items, orders, added };
  }
  // Newer orders for items that are known already: the days after the last one, without the lines of unknown items. Merged,
  // the newest days take the place of as many old ones, so the plan keeps following what sells now.
  function since(base, fresh) {
    const dated = o => /^\d{4}-\d\d-\d\d$/.test(o.day), find = finder(), strange = new Set(); let left = 0; base.items.forEach((it, s) => find.set(it.id, s));
    if (!fresh.orders.some(dated)) return { problem: 'These orders have no dates, so the days since the moves cannot be told apart.' };
    const last = base.orders.reduce((a, o) => dated(o) && o.day > a ? o.day : a, ''), newer = fresh.orders.filter(o => dated(o) && o.day > last); if (!newer.length) return { problem: `There is no order after ${last} in this file. Bring the days since the moves.` };
    const orders = newer.map(o => { const lines = new Map(); for (const [t, qty] of o.lines) { const s = fresh.items === base.items ? t : find.get(fresh.items[t].id); if (s == null) { left++; strange.add(fresh.items[t].id); } else lines.set(s, (lines.get(s) || 0) + qty); } return { id: o.id, day: o.day, lines: [...lines] }; }).filter(o => o.lines.length);
    if (!orders.length) return { problem: 'None of the items in these orders are on your item list. Check that the item IDs are written the same way.' };
    const days = [...new Set(base.orders.filter(dated).map(o => o.day))].sort(), more = new Set(orders.map(o => o.day)).size, room = Math.max(0, Math.max(days.length, 10) - more), keep = new Set(room ? days.slice(-room) : []);
    return { orders, merged: [...base.orders.filter(o => keep.has(o.day)), ...orders], left, strange: [...strange] };
  }
  return { SHEETS, WORD, TYPICAL, match, build, check, withNew, since, readFiles, workbook, parseCsv: F.parseCsv, dayOf: M.dayOf, number };
})();
if (typeof module !== 'undefined') module.exports = DATA;

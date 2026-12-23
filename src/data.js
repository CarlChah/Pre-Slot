/* Reading, checking and writing files. An upload is one .xlsx workbook with Items, Orders and Slots sheets, or the same
   tables as .csv files. Every problem is reported with its sheet, row and column. */
const DATA = (() => {
  const E = typeof PRESLOT !== 'undefined' ? PRESLOT : require('./engine.js');
  // [key, column title, required, kind, what it means, other names people use]
  const SHEETS = {
    Items: { title: 'Items', need: true, about: 'One row per item you pick.', cols: [
      ['id', 'Item ID', 1, 'text', 'Any code. Must match the Orders sheet.', ['sku', 'item', 'item no', 'item number', 'product', 'product id', 'sku id', 'material']],
      ['name', 'Name', 0, 'text', 'Shown when you point at a slot.', ['description', 'desc', 'item name', 'product name']],
      ['family', 'Family', 0, 'text', 'Product group. Used for the demand outlook.', ['category', 'product family', 'group', 'department']],
      ['l', 'Length (in)', 1, 'num', 'Longest side of the unit you pick, a case or an each. Use (cm) in the title for centimeters.', ['length', 'len', 'l']],
      ['w', 'Width (in)', 1, 'num', '', ['width', 'w']],
      ['h', 'Height (in)', 1, 'num', '', ['height', 'h']],
      ['wt', 'Weight (lb)', 1, 'num', 'Weight of that unit. Use (kg) in the title for kilograms.', ['weight', 'wt', 'unit weight', 'case weight']],
      ['perPallet', 'Units per pallet', 0, 'num', 'Worked out from the size if left empty.', ['cases per pallet', 'pallet qty', 'pallet quantity', 'upp', 'cpp', 'ti hi']],
      ['zone', 'Zone', 0, 'text', 'Hazmat, Chilled and so on. The item only goes in slots with the same zone.', ['storage zone', 'temperature zone', 'hazard']],
      ['fragile', 'Fragile', 0, 'yes', 'Yes for items that crush. They are picked late in the trip.', ['crushable']],
      ['alike', 'Look-alike group', 0, 'text', 'Items with the same group name are kept out of the same bay.', ['lookalike', 'look alike', 'similar group']],
      ['slot', 'Current slot', 0, 'text', 'Where it is today. Needed to compare with today and to get a move list.', ['slot', 'location', 'current location', 'bin', 'pick location', 'slot id']],
      ['slot2', 'Second slot', 0, 'text', 'Only if the item has two slots side by side.', ['slot 2', 'location 2', 'second location', 'overflow slot']],
    ] },
    Orders: { title: 'Orders', need: true, about: 'One row per order line. Two weeks or more works best.', cols: [
      ['order', 'Order ID', 1, 'text', 'Lines with the same order ID ship together.', ['order', 'order no', 'order number', 'sales order']],
      ['date', 'Date', 0, 'date', 'Ship or pick date. Without dates, all lines count as one day.', ['ship date', 'order date', 'pick date', 'day']],
      ['id', 'Item ID', 1, 'text', 'Must be on the Items sheet.', ['sku', 'item', 'item no', 'item number', 'product', 'product id', 'sku id', 'material']],
      ['qty', 'Quantity', 1, 'num', 'In the unit you pick.', ['qty', 'units', 'cases', 'pieces', 'quantity ordered']],
    ] },
    Slots: { title: 'Slots', need: false, about: 'One row per pick slot. Leave it out to use the building you set on the page.', cols: [
      ['id', 'Slot ID', 1, 'text', 'Must match Current slot on the Items sheet.', ['slot', 'location', 'location id', 'bin']],
      ['type', 'Type', 1, 'text', 'pallet, flow or shelf.', ['slot type', 'storage type', 'location type']],
      ['aisle', 'Aisle', 1, 'text', 'Aisles stand side by side in the order they are listed.', []],
      ['bay', 'Bay', 1, 'num', '1 is nearest packing.', ['section']],
      ['side', 'Side', 0, 'text', 'L or R of the aisle.', []],
      ['level', 'Level', 0, 'num', '1 is the lowest.', ['tier', 'shelf']],
      ['pos', 'Position', 0, 'num', 'Place within the bay, counted from the front.', ['pos', 'place']],
      ['w', 'Width (in)', 0, 'num', 'Slot sizes and limits fall back to normal values for the type.', ['width']],
      ['d', 'Depth (in)', 0, 'num', '', ['depth']],
      ['h', 'Height (in)', 0, 'num', '', ['height']],
      ['base', 'Height off floor (in)', 0, 'num', 'Used for reach and heavy-lift rules.', ['elevation', 'shelf height']],
      ['maxW', 'Weight limit (lb)', 0, 'num', '', ['max weight', 'weight limit', 'capacity lb']],
      ['zone', 'Zone', 0, 'text', 'Same names as on the Items sheet.', ['storage zone']],
    ] },
  };
  const plain = s => String(s ?? '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[_\-./#]+/g, ' ').replace(/\s+/g, ' ').trim();
  function parseCsv(text) {
    text = text.replace(/^\uFEFF/, ''); const first = text.split(/\r?\n/, 1)[0], sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0], rows = []; let row = [], v = '', q = false;
    for (let i = 0; i < text.length; i++) { const c = text[i]; if (q) { if (c === '"') { if (text[i + 1] === '"') { v += '"'; i++; } else q = false; } else v += c; } else if (c === '"') q = true; else if (c === sep) { row.push(v); v = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(v); rows.push(row); row = []; v = ''; } else v += c; }
    if (v || row.length) { row.push(v); rows.push(row); } return rows;
  }
  // Reads 1,234.5 and 1.234,5 and 12,5
  const number = v => typeof v === 'number' ? v : v == null || String(v).trim() === '' ? NaN : Number(String(v).trim().replace(/^-?\d{1,3}(\.\d{3})+,\d+$/, m => m.replace(/\./g, '')).replace(/[\s,](?=\d{3}(\D|$))/g, '').replace(',', '.'));
  function dayOf(v) {
    if (v == null || v === '') return null; if (typeof v === 'number' || /^\d{5}(\.\d+)?$/.test(String(v))) { const n = Math.floor(+v); return n > 20000 && n < 80000 ? new Date(Date.UTC(1899, 11, 30) + n * 864e5).toISOString().slice(0, 10) : null; }
    const s = String(v).trim(), iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s); if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
    const us = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(s); if (us) { let [, a, b, y] = us; if (y.length === 2) y = '20' + y; if (+a > 12) [a, b] = [b, a]; return +a > 12 ? null : `${y}-${a.padStart(2, '0')}-${b.padStart(2, '0')}`; }
    const d = new Date(s); return isNaN(d) ? null : d.toISOString().slice(0, 10);
  }
  // Rows of one sheet as objects, with the columns found by title.
  function table(kind, rows, issues) {
    const spec = SHEETS[kind], hr = rows.findIndex(r => r && r.filter(c => String(c ?? '').trim()).length >= 2); if (hr < 0) { issues.push({ bad: true, sheet: kind, text: 'The sheet is empty.' }); return []; }
    const head = rows[hr].map(plain), raw = rows[hr].map(c => String(c ?? '').toLowerCase()), col = {}, scale = {};
    for (const [key, title, need, type, , also] of spec.cols) {
      let i = head.indexOf(plain(title)); if (i < 0) i = head.findIndex(h => also.includes(h));
      if (i < 0) { if (need) issues.push({ bad: true, sheet: kind, text: `Column "${title}" is missing.` }); continue; }
      col[key] = i; if (type === 'num') scale[key] = /\(cm\)/.test(raw[i]) ? 1 / 2.54 : /\(mm\)/.test(raw[i]) ? 1 / 25.4 : /\(kg\)/.test(raw[i]) ? 2.20462 : /\(g\)/.test(raw[i]) ? .00220462 : 1;
    }
    if (issues.some(x => x.bad && x.sheet === kind)) return [];
    const out = [];
    for (let r = hr + 1; r < rows.length; r++) {
      const row = rows[r]; if (!row || !row.some(c => String(c ?? '').trim() !== '')) continue; const o = { row: r + 1 };
      for (const [key, , , type] of spec.cols) { if (col[key] == null) continue; const v = row[col[key]]; o[key] = type === 'num' ? number(v) * scale[key] : type === 'yes' ? /^(y|yes|true|1|x)$/i.test(String(v ?? '').trim()) : type === 'date' ? dayOf(v) : String(v ?? '').trim(); }
      out.push(o);
    }
    if (!out.length) issues.push({ bad: true, sheet: kind, text: 'There are no rows under the titles.' });
    return out;
  }
  // Many rows with the same problem become one line.
  function grouped(issues) { const g = new Map(); for (const x of issues) { const k = [x.bad, x.sheet, x.text].join('|'), e = g.get(k); if (e) e.rows.push(x.row); else g.set(k, { bad: !!x.bad, sheet: x.sheet, text: x.text, rows: x.row ? [x.row] : [] }); } return [...g.values()].sort((a, b) => b.bad - a.bad); }

  // sheets: { name: rows }. Returns { data, issues, summary }; data is null when something required is wrong.
  function check(sheets, name) {
    const issues = [], found = {}; for (const n in sheets) { const p = plain(n); if (/order|line|sale|demand/.test(p)) found.Orders = found.Orders || sheets[n]; else if (/slot|location|bin/.test(p)) found.Slots = found.Slots || sheets[n]; else if (/item|sku|product|material/.test(p)) found.Items = found.Items || sheets[n]; }
    for (const k of ['Items', 'Orders']) if (!found[k]) issues.push({ bad: true, sheet: k, text: `There is no ${k} sheet. Name the sheet, or the .csv file, "${k}".` });
    if (issues.length) return { data: null, issues: grouped(issues) };
    const it = table('Items', found.Items, issues), or = table('Orders', found.Orders, issues), sl = found.Slots ? table('Slots', found.Slots, issues) : null;
    if (issues.some(x => x.bad)) return { data: null, issues: grouped(issues) };
    const say = (sheet, row, text, bad) => issues.push({ sheet, row, text, bad }), items = [], index = new Map();
    for (const r of it) {
      if (!r.id) { say('Items', r.row, 'No item ID. The row was skipped.'); continue; } if (index.has(r.id)) { say('Items', r.row, 'The item ID appears twice. The first row was used.'); continue; }
      if (!(r.l > 0 && r.w > 0 && r.h > 0)) { say('Items', r.row, 'Length, width and height must be numbers above 0. The row was skipped.'); continue; } if (!(r.wt > 0)) { say('Items', r.row, 'Weight must be a number above 0. The row was skipped.'); continue; }
      const [l, w] = [Math.max(r.l, r.w), Math.min(r.l, r.w)]; index.set(r.id, items.length);
      items.push({ id: r.id, name: r.name || r.id, family: r.family || 'All items', l, w, h: r.h, wt: r.wt, perPallet: r.perPallet > 0 ? Math.floor(r.perPallet) : 0, zone: r.zone || '', fragile: !!r.fragile, alike: r.alike || '', slot: r.slot || '', slot2: r.slot2 || '' });
    }
    const orders = new Map(); let lines = 0, noDate = 0;
    for (const r of or) {
      const i = index.get(r.id); if (i == null) { say('Orders', r.row, 'The item is not on the Items sheet. The line was skipped.'); continue; } if (!(r.qty > 0)) { say('Orders', r.row, 'Quantity must be a number above 0. The line was skipped.'); continue; }
      if (!r.order) { say('Orders', r.row, 'No order ID. The line was skipped.'); continue; } if (!r.date) noDate++;
      const day = r.date || 'All orders', k = day + '|' + r.order; if (!orders.has(k)) orders.set(k, { id: r.order, day, lines: new Map() }); const o = orders.get(k); o.lines.set(i, (o.lines.get(i) || 0) + r.qty); lines++;
    }
    if (noDate) say('Orders', 0, noDate === lines ? 'There are no usable dates, so all lines count as one day.' : `${noDate} lines have no usable date and are grouped as one extra day.`);
    let slots = null;
    if (sl) {
      const ids = new Set(); slots = []; const T = E.TYPES;
      for (const r of sl) {
        const type = /pal/i.test(r.type) ? 'pallet' : /flow|lane|gravity|carton/i.test(r.type) ? 'flow' : /shel|bin|rack/i.test(r.type) ? 'shelf' : null;
        if (!r.id || ids.has(r.id)) { say('Slots', r.row, r.id ? 'The slot ID appears twice. The first row was used.' : 'No slot ID. The row was skipped.'); continue; } if (!type) { say('Slots', r.row, 'Type must be pallet, flow or shelf. The row was skipped.'); continue; } if (!r.aisle || !(r.bay >= 1)) { say('Slots', r.row, 'Aisle and bay are needed, with bays counted from 1. The row was skipped.'); continue; }
        const level = r.level >= 1 ? Math.floor(r.level) - 1 : 0, base = r.base >= 0 ? r.base : T[type].base + level * T[type].rise; ids.add(r.id);
        slots.push({ id: r.id, type, aisle: r.aisle, bay: Math.floor(r.bay), side: /^(r|e|2|even)/i.test(r.side || '') ? 1 : 0, level, pos: r.pos >= 1 ? Math.floor(r.pos) - 1 : 0, posCount: 1, w: r.w > 0 ? r.w : type === 'pallet' ? 46 : 30, d: r.d > 0 ? r.d : T[type].slotD, h: r.h > 0 ? r.h : T[type].slotH, base, z: base + T[type].pickIn, maxW: r.maxW > 0 ? r.maxW : T[type].maxW, zone: r.zone || '' });
      }
      const most = new Map(), key = s => [s.aisle, s.bay, s.side, s.level].join('|'); for (const s of slots) most.set(key(s), Math.max(most.get(key(s)) || 1, s.pos + 1)); for (const s of slots) s.posCount = most.get(key(s));
      if (!slots.length) say('Slots', 0, 'No usable slots were found.', true);
      const maxBay = Math.max(1, ...slots.slice(0, 5e4).map(s => s.bay)); if (maxBay > 120) say('Slots', 0, 'Bay numbers go above 120. Count bays from 1 in each aisle.', true);
      const known = items.filter(i => i.slot).length, match = items.filter(i => ids.has(i.slot)).length; if (known && match < known) say('Slots', 0, `${known - match} current slots on the Items sheet are not on the Slots sheet. Those items count as not slotted yet.`);
    }
    if (!items.length || !orders.size) issues.push({ bad: true, sheet: !items.length ? 'Items' : 'Orders', text: 'No usable rows are left after the checks.' });
    const list = [...orders.values()].map(o => ({ ...o, lines: [...o.lines] })), days = new Set(list.map(o => o.day)).size; if (days < 4 && list.length) say('Orders', 0, `Only ${days} ${days === 1 ? 'day' : 'days'} of orders. With four or more, the plan is also checked on days it has not seen.`);
    if (items.length > 12000 || (slots || []).length > 20000) say('Items', 0, 'This is a large file. The first plan can take up to a minute.');
    const out = grouped(issues), bad = out.some(x => x.bad);
    return { data: bad ? null : { name: name.replace(/\.(xlsx|csv)$/i, ''), items, orders: list, slots }, issues: out, summary: { items: items.length, orders: list.length, lines, days, slots: slots ? slots.length : 0, located: items.filter(i => i.slot).length } };
  }
  async function readFiles(files) {
    const sheets = {}; for (const f of files) { if (/\.csv$|\.txt$/i.test(f.name)) sheets[f.name.replace(/\.\w+$/, '')] = parseCsv(await f.text()); else if (/\.xlsx$/i.test(f.name)) Object.assign(sheets, await XLSX_MIN.read(await f.arrayBuffer())); else return { data: null, issues: [{ bad: true, sheet: f.name, text: 'This file type is not supported. Use .xlsx or .csv. Save an older .xls file as .xlsx first.', rows: [] }] }; }
    return check(sheets, files[0].name);
  }
  const titles = k => SHEETS[k].cols.map(c => c[1]);
  // A workbook in the upload format, filled with the data on the page, so it can be edited and loaded back.
  function workbook(data, slots) {
    const itemRow = it => [it.id, it.name, it.family, it.l, it.w, it.h, it.wt, it.perPallet || '', it.zone, it.fragile ? 'Yes' : '', it.alike, it.slot, it.slot2 || ''];
    return [
      { name: 'Read me', headers: ['Sheet', 'Column', 'Needed?', 'What to put there'], rows: Object.values(SHEETS).flatMap(s => [[s.title, '', s.need ? 'Yes' : 'Optional', s.about], ...s.cols.map(c => ['', c[1], c[2] ? 'Yes' : 'Optional', c[4]])]), widths: [12, 22, 11, 84] },
      { name: 'Items', headers: titles('Items'), rows: data.items.map(itemRow) },
      { name: 'Orders', headers: titles('Orders'), rows: data.orders.flatMap(o => o.lines.map(([i, q]) => [o.id, /^\d{4}-/.test(o.day) ? o.day : '', data.items[i].id, q])) },
      { name: 'Slots', headers: titles('Slots'), rows: slots.map(s => [s.id, s.type, s.aisle, s.bay, s.side ? 'R' : 'L', s.level + 1, s.pos + 1, s.w, s.d, s.h, s.base, s.maxW, s.zone]) },
    ];
  }
  return { SHEETS, check, readFiles, workbook, parseCsv, dayOf, number };
})();
if (typeof module !== 'undefined') module.exports = DATA;

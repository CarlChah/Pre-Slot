/* Works out what an uploaded sheet is: where its titles are, which table it holds, which column is which, the units, the
   date order, and how a location code such as A01-12-B2 splits into aisle, bay, level and position. The page shows
   the result and lets people correct it. */
const MATCH = (() => {
  // [key, column title, needed, kind, what it means, other names people use]
  const SHEETS = {
    Items: { title: 'Items', need: true, about: 'One row per item you pick.', cols: [
      ['id', 'Item ID', 1, 'text', 'Any code. Must match the Orders sheet.', ['sku', 'item', 'product id', 'product', 'material', 'part id', 'article id', 'article', 'prtnum', 'matnr', 'segment1', 'upc', 'item id', 'id', 'reference']],
      ['name', 'Name', 0, 'text', 'Shown when you point at a slot.', ['description', 'item name', 'product name', 'maktx', 'lngdsc', 'title', 'lineitem name', 'product title', 'memo']],
      ['family', 'Family', 0, 'text', 'Product group. Used for the demand outlook.', ['category', 'product family', 'group', 'department', 'commodity', 'matkl', 'prtfam', 'class', 'brand']],
      ['l', 'Length (in)', 2, 'num', 'Longest side of the unit you pick, a case or an each. Centimeters and others work too. Estimated if left empty.', ['length', 'l', 'laeng', 'caslen', 'depth']],
      ['w', 'Width (in)', 2, 'num', '', ['width', 'w', 'breit', 'caswid']],
      ['h', 'Height (in)', 2, 'num', '', ['height', 'h', 'hoehe', 'cashgt']],
      ['wt', 'Weight (lb)', 0, 'num', 'Weight of that unit. Kilograms work too. Estimated from the size if left empty.', ['weight', 'gross weight', 'brgew', 'grswgt', 'caswgt', 'mass']],
      ['perPallet', 'Units per pallet', 0, 'num', 'Worked out from the size if left empty.', ['cases per pallet', 'pallet qty', 'upp', 'cpp', 'untpal', 'cases pallet', 'units pallet']],
      ['zone', 'Zone', 0, 'text', 'Hazmat, Chilled and so on. The item only goes in slots with the same zone.', ['storage zone', 'temperature zone', 'temperature class', 'hazard', 'hazard class', 'storage condition', 'hazmat', 'is hazmat', 'hazmat flag', 'dangerous goods']],
      ['fragile', 'Fragile', 0, 'yes', 'Yes for items that crush. They are picked late in the trip.', ['crushable', 'is fragile']],
      ['alike', 'Look-alike group', 0, 'text', 'Items with the same group name are kept out of the same bay.', ['lookalike', 'look alike', 'similar group']],
      ['slot', 'Current slot', 0, 'text', 'Where it is today. Needed to compare with today and to get a move list.', ['slot id', 'slot', 'location id', 'location', 'current location', 'pick location', 'primary location', 'home location', 'bin', 'pick slot', 'lgpla', 'stoloc', 'locator', 'bin location', 'bin id', 'pick bin', 'storage bin', 'default bin', 'storage location', 'shelf location', 'stock location', 'warehouse location', 'default location', 'fixed location', 'active location', 'forward location', 'pick face', 'location article', 'location pick']],
      ['slot2', 'Second slot', 0, 'text', 'Only if the item has two slots side by side.', ['slot 2', 'location 2', 'second location', 'overflow slot', 'overflow location']],
    ], more: [['lwh', 'All three sizes', 0, 'text', '', ['dimensions', 'dims', 'l w h', 'lx wx h', 'lxwxh', 'l x w x h', 'item dimensions', 'case dimensions']], ['dimUnit', 'Size unit', 0, 'text', '', ['dimension uom', 'dim uom', 'dimension unit', 'dim unit', 'meabm', 'length uom', 'size uom', 'size unit']], ['wtUnit', 'Weight unit', 0, 'text', '', ['weight uom', 'weight unit', 'gewei']],
      ['unit', 'Unit of the row', 0, 'text', '', ['unit of measure', 'uom', 'uom code', 'meinh', 'packaging level', 'pack level', 'pack type', 'handling unit type', 'unit']], ['holds', 'Smallest units in it', 0, 'num', '', ['umrez', 'units per uom', 'qty per uom', 'eaches per uom', 'uom qty', 'uom conversion', 'conversion factor', 'conversion rate', 'conversion', 'base qty', 'numerator']], ['part', 'Divided by', 0, 'num', '', ['umren', 'denominator']],
      ['size', 'Size of the item', 0, 'text', '', ['size', 'shoe size', 'garment size', 'size code', 'size name', 'size label', 'variant', 'variant title', 'variant name']], ['color', 'Color of the item', 0, 'text', '', ['color', 'colour', 'color code', 'colour code', 'color name', 'colour name', 'colorway', 'colourway']]] },
    Orders: { title: 'Orders', need: true, about: 'One row per order line. Two weeks or more works best.', cols: [
      ['order', 'Order ID', 1, 'text', 'Lines with the same order ID ship together.', ['order', 'sales order', 'sales order id', 'vbeln', 'ordnum', 'shipment id', 'delivery id', 'delivery', 'transaction id', 'document id', 'invoice id', 'invoice', 'po id', 'receipt id', 'receipt', 'ticket id', 'basket id', 'cart id', 'name', 'source id', 'source order', 'pick id', 'picking id', 'pick list id', 'wave id', 'wave', 'reference']],
      ['date', 'Date', 2, 'date', 'Ship or pick date. Without dates, all lines count as one day.', ['ship date', 'pick date', 'shipped date', 'order date', 'created date', 'created at', 'day', 'wadat', 'vdatu', 'invoice date', 'delivery date', 'timestamp', 'date time', 'transaction date', 'creation date', 'erdat', 'wadat ist', 'qdatu', 'bdatu', 'cmpdte', 'adddte']],
      ['id', 'Item ID', 1, 'text', 'Must be on the Items sheet.', ['sku', 'item', 'product id', 'product', 'material', 'part id', 'article id', 'article', 'prtnum', 'matnr', 'segment1', 'upc', 'lineitem sku', 'stock code', 'reference', 'item name', 'product name', 'product title', 'lineitem name']],
      ['qty', 'Quantity', 2, 'num', 'In the unit you pick. Counted as 1 if there is no such column.', ['qty', 'shipped qty', 'picked qty', 'qty ordered', 'order qty', 'units', 'cases', 'pieces', 'lfimg', 'ordqty', 'shpqty', 'pckqty', 'appqty', 'vsolm', 'vistm', 'lineitem qty', 'eaches']],
    ], more: [['unit', 'Unit of the quantity', 0, 'text', '', ['unit of measure', 'uom', 'uom code', 'vrkme', 'meins', 'meinh', 'pckuom', 'sales unit', 'order uom', 'qty uom', 'sales uom', 'order unit', 'unit']], ['slot', 'Slot it was picked from', 0, 'text', '', ['pick location', 'from location', 'location', 'location id', 'picked from', 'pick slot', 'slot', 'slot id', 'source location', 'pick bin', 'from bin', 'source bin', 'vlpla', 'bin', 'bin id', 'bin location', 'storage bin', 'storage location', 'stoloc', 'srcloc', 'frstol', 'lgpla', 'pick face', 'from slot', 'original location', 'from']], ['size', 'Size of the item', 0, 'text', '', ['size', 'shoe size', 'garment size', 'size code', 'size name', 'size label', 'variant', 'variant title', 'variant name']], ['color', 'Color of the item', 0, 'text', '', ['color', 'colour', 'color code', 'colour code', 'color name', 'colour name', 'colorway', 'colourway']]] },
    Slots: { title: 'Slots', need: false, about: 'One row per pick slot. Leave it out to use the building you set on the page.', cols: [
      ['id', 'Slot ID', 1, 'text', 'Must match Current slot on the Items sheet.', ['slot', 'location id', 'location', 'bin', 'bin id', 'lgpla', 'stoloc', 'locator', 'location barcode', 'pick location', 'bin location', 'storage bin', 'storage location', 'pick face', 'original location', 'source location', 'from location', 'id', 'reference']],
      ['type', 'Type', 0, 'text', 'pallet, double, lane, deck, flow, shelf or bins. Guessed from the slots if left out.', ['slot type', 'storage type', 'location type', 'location class', 'lgtyp', 'rack type', 'equipment type', 'equipment']],
      ['aisle', 'Aisle', 0, 'text', 'Aisles stand side by side in the order they are listed. Read from the slot ID if left out.', ['aisle id', 'row']],
      ['bay', 'Bay', 0, 'num', '1 is nearest packing. Read from the slot ID if left out.', ['bay id', 'section', 'column']],
      ['side', 'Side', 0, 'text', 'L or R of the aisle. Without it, odd bays are taken as left and even ones as right.', []],
      ['level', 'Level', 0, 'num', '1 is the lowest.', ['tier', 'shelf', 'level id']],
      ['pos', 'Position', 0, 'num', 'Place within the bay, counted from the front.', ['place', 'position id']],
      ['w', 'Width (in)', 0, 'num', 'Slot sizes and limits fall back to normal values for the type.', ['width', 'w']],
      ['d', 'Depth (in)', 0, 'num', '', ['depth', 'd', 'length', 'l']],
      ['h', 'Height (in)', 0, 'num', '', ['height', 'h']],
      ['base', 'Height off floor (in)', 0, 'num', 'Used for reach and heavy-lift rules.', ['elevation', 'shelf height', 'height off floor']],
      ['maxW', 'Weight limit (lb)', 0, 'num', '', ['max weight', 'weight limit', 'weight capacity', 'capacity']],
      ['zone', 'Zone', 0, 'text', 'Same names as on the Items sheet.', ['storage zone', 'temperature zone']],
    ], more: [['item', 'Item in it', 0, 'text', '', ['item id', 'sku', 'item', 'product id', 'product', 'material', 'part id', 'assigned item', 'assigned sku', 'prtnum', 'matnr']]] },
  };
  const all = kind => [...SHEETS[kind].cols, ...SHEETS[kind].more];

  /* ---------- titles ---------- */
  const SAME = { nbr: 'id', num: 'id', no: 'id', number: 'id', code: 'id', nr: 'id', ref: 'id', reference: 'id', quantity: 'qty', quantities: 'qty', desc: 'description', descr: 'description', loc: 'location', locn: 'location', locations: 'location', wt: 'weight', wgt: 'weight', weights: 'weight', len: 'length', lgth: 'length', lng: 'length', wid: 'width', wdth: 'width', hgt: 'height', ht: 'height', prod: 'product', products: 'product', cat: 'category', itm: 'item', items: 'item', dt: 'date', pos: 'position', posn: 'position', lvl: 'level', ord: 'order', orders: 'order', mat: 'material', matl: 'material', temp: 'temperature', shipping: 'ship', skus: 'sku', barcode: 'id', brcd: 'id', pal: 'pallet', pallets: 'pallet', plt: 'pallet', cs: 'cases', case: 'cases', unit: 'unit', ea: 'eaches', pcs: 'pieces', pc: 'pieces', pce: 'pieces', piece: 'pieces', avg: '', the: '', of: '', in: '' };
  // The same words in French, German and Spanish, as systems in those languages write them. Accents are gone by now.
  Object.assign(SAME, { n: 'id', numero: 'id', nummer: 'id', codigo: 'id', clave: 'id', de: '', du: '', des: '', la: '', le: '', del: '', der: '', par: '', por: '', pro: '', article: 'article', articles: 'article', artikel: 'article', articulo: 'article', artikelnummer: 'article id', artikelnr: 'article id', materialnummer: 'material id', produit: 'product', producto: 'product', designation: 'description', bezeichnung: 'description', libelle: 'description', descripcion: 'description', artikelbezeichnung: 'description', nom: 'name', nombre: 'name', famille: 'family', familia: 'family', categorie: 'category', categoria: 'category', kategorie: 'category', warengruppe: 'group', groupe: 'group', grupo: 'group', longueur: 'length', lange: 'length', laenge: 'length', largo: 'length', longitud: 'length', profondeur: 'depth', tiefe: 'depth', profundidad: 'depth', largeur: 'width', breite: 'width', ancho: 'width', hauteur: 'height', hohe: 'height', hoehe: 'height', alto: 'height', altura: 'height', poids: 'weight', gewicht: 'weight', peso: 'weight', emplacement: 'location', lagerplatz: 'location', stellplatz: 'location', ubicacion: 'location', commande: 'order', commandes: 'order', auftrag: 'order', bestellung: 'order', pedido: 'order', auftragsnummer: 'order id', auftragsnr: 'order id', bestellnummer: 'order id', bestellnr: 'order id', livraison: 'delivery', lieferung: 'delivery', entrega: 'delivery', lieferdatum: 'delivery date', versanddatum: 'ship date', auftragsdatum: 'order date', bestelldatum: 'order date', expedition: 'ship', expediee: 'ship', envio: 'ship', facture: 'invoice', rechnung: 'invoice', factura: 'invoice', rechnungsnummer: 'invoice id', rechnungsnr: 'invoice id', belegnummer: 'document id', rechnungsdatum: 'invoice date', datum: 'date', fecha: 'date', quantite: 'qty', qte: 'qty', menge: 'qty', cantidad: 'qty', cant: 'qty', stuck: 'pieces', stueck: 'pieces', stk: 'pieces', piezas: 'pieces', unites: 'units', unidades: 'units', einheiten: 'units', palette: 'pallet', palettes: 'pallet', pallette: 'pallet', palet: 'pallet', pale: 'pallet', allee: 'aisle', gang: 'aisle', pasillo: 'aisle', travee: 'bay', niveau: 'level', ebene: 'level', nivel: 'level', cote: 'side', seite: 'side', lado: 'side', zerbrechlich: 'fragile', fragil: 'fragile' });
  const DIM = { mm: 1 / 25.4, millimeter: 1 / 25.4, millimeters: 1 / 25.4, cm: 1 / 2.54, centimeter: 1 / 2.54, centimeters: 1 / 2.54, m: 39.3701, meter: 39.3701, in: 1, inch: 1, inches: 1, '"': 1, ft: 12, feet: 12 }, WT = { g: .00220462, gr: .00220462, gram: .00220462, grams: .00220462, kg: 2.20462, kgs: 2.20462, kilogram: 2.20462, kilograms: 2.20462, lb: 1, lbs: 1, pound: 1, pounds: 1, oz: .0625, ounce: .0625, ounces: .0625 };
  const UNITS = { dim: { in: 'inches', cm: 'centimeters', mm: 'millimeters', ft: 'feet', m: 'meters' }, wt: { lb: 'pounds', kg: 'kilograms', g: 'grams', oz: 'ounces' } };
  const short = (v, table) => { const k = String(v ?? '').toLowerCase().trim().replace(/[.\s]/g, ''), f = table[k]; return f && Object.keys(table === DIM ? UNITS.dim : UNITS.wt).find(u => table[u] === f); };
  const split = s => String(s ?? '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/#/g, ' id ').replace(/[^a-z0-9"]+/g, ' ').trim().split(' ').filter(Boolean);
  // The words of a title without its unit, in one spelling, and the unit.
  function title(s) {
    let w = split(s), unit = null; const inside = /[([]\s*([a-z"]+)\.?\s*[)\]]/i.exec(String(s ?? '')), last = w[w.length - 1];
    if (inside && (DIM[inside[1].toLowerCase()] || WT[inside[1].toLowerCase()])) unit = inside[1].toLowerCase(); else if (w.length > 1 && (DIM[last] || WT[last])) unit = last;
    if (unit) { const i = w.lastIndexOf(unit); if (i > 0) w.splice(i, 1); } else if (inside && w.length > 1) { const cut = split(String(s).replace(/[([].*?[)\]]/g, ' ')); if (cut.length) w = cut; }
    w = w.flatMap(x => (SAME[x] ?? x).split(' ')).filter((x, i, a) => x && x !== a[i - 1]); if (w.length === 1 && w[0] === 'id' && /^\W*ref/i.test(String(s))) w = ['reference']; return { words: w, key: w.join(' '), unit };
  }
  const ALONE = new Set(['item', 'order', 'product', 'slot', 'location', 'material', 'article', 'name', 'day', 'size', 'group', 'class', 'title', 'row', 'column', 'units', 'cases', 'pieces', 'capacity', 'shelf', 'place', 'delivery', 'bin', 'invoice', 'receipt', 'reference', 'from', 'wave', 'color', 'colour', 'variant', 'unit', 'uom', 'conversion', 'numerator', 'denominator', 'umren']);   // too common to count inside a longer title
  const NOT = { qty: /hand|avail|alloc|cancel|back|pallet|max|min|stock|reserv|remain/, date: /due|cancel|expir|birth|request|limit|estimat|deadline|update|modif|print|import|export|load/, id: /order|line|customer|parent|location|slot|qty|unit|ware|vendor|supplier/, l: /slot|lead|shelf/, wt: /limit|max|uom/, name: /customer|vendor|family|ship/, order: /type|line|date|qty|status|priority/, w: /ware/, h: /off/ };
  const known = new Map(); for (const kind in SHEETS) known.set(kind, all(kind).map(([key, name, , , , also]) => [key, [title(name), ...also.map(title)].map(t => t.key).filter((x, i, a) => a.indexOf(x) === i)]));
  function score(t, key, names) {
    if (!t.key) return 0; const i = names.indexOf(t.key); if (i >= 0) return 100 - i * .5; if (NOT[key] && NOT[key].test(t.key)) return 0; let best = 0;
    names.forEach((n, i) => { const a = n.split(' '); if (a.length === 1 && (ALONE.has(n) || n.length < 3)) return; if (a.every(x => t.words.includes(x))) best = Math.max(best, 58 + 7 * a.length - 8 * (t.words.length - a.length) - i * .3); }); return best > 38 ? best : 0;
  }
  // Best partner for every column of one table. A title is used once.
  function pair(kind, titles) {
    const list = []; for (const [key, names] of known.get(kind)) titles.forEach((t, i) => { const v = score(t, key, names); if (v) list.push([v - i * .01, key, i]); });
    const col = {}, sure = {}, used = new Set(); for (const [v, key, i] of list.sort((a, b) => b[0] - a[0])) { if (key in col || used.has(i)) continue; col[key] = i; sure[key] = v > 90 || v > 50 && !list.some(([o, k, j]) => k === key && j !== i && o > v - 10 && o < 90); used.add(i); }   // sure when nothing else comes close
    let points = 0; for (const [key, , need] of all(kind)) points += key in col ? (sure[key] ? 1 : .6) * (need ? 3 : 1) : need && !(kind === 'Items' && /^[lwh]$/.test(key) && ('lwh' in col || 'size' in col)) ? -2.5 : 0;
    const got = k => k in col, enough = kind === 'Items' ? got('id') && (got('l') || got('w') || got('h') || got('lwh') || got('size') || got('wt') || got('slot')) : kind === 'Orders' ? got('id') && (got('order') || got('qty') || got('date')) || got('order') && got('date') : got('id') && (titles.length === 1 || got('type') || got('aisle') || got('bay') || got('level') || got('item'));
    return { col, sure, points, enough };
  }
  const HINT = { Orders: /order|line|sale|demand|pick|ship|history|command|auftr|bestell|pedido/i, Slots: /slot|location|bin|locn|emplacement|lagerpl|ubicacion/i, Items: /item|sku|product|material|arti[ck]|master|produ[ik]t/i };
  const filled = c => c != null && String(c).trim() !== '';
  // Finds the title row and the table. Title rows of a report, blank lines and extra sheets are passed over.
  function sheet({ name, rows }, index) {
    let best = null; const single = rows.length > 3 && rows.every(r => !r || r.length < 2 || !r.slice(1).some(filled)), note = /read ?me|notes?$|instruction|legend/i.test(name);
    for (let r = 0; !note && r < Math.min(rows.length, 25); r++) {
      const row = rows[r]; if (!row || row.filter(filled).length < (single ? 1 : 2)) continue; const titles = Array.from(row, c => typeof c === 'number' || String(c ?? '').length > 60 ? title('') : title(c));
      for (const kind in SHEETS) { const p = pair(kind, titles), points = p.points + (p.enough ? 6 : 0) + (HINT[kind].test(name) ? 2.5 : 0) - r * .01; if ((p.enough || Object.keys(p.col).length > 1) && (!best || points > best.points)) best = { ...p, kind, head: r, points }; }
    }
    const head = best ? best.head : rows.findIndex(r => r && r.filter(filled).length >= 2), titled = best || head >= 0 && rows[head].filter(filled).every(c => typeof c !== 'number' && isNaN(+c)), hint = Object.keys(HINT).find(k => HINT[k].test(name));
    const m = { index, name, rows, head: titled ? head : head - 1, kind: best && best.enough ? best.kind : best && HINT[best.kind].test(name) ? best.kind : head >= 0 && hint && rows.length - head > 3 && !note ? hint : '', col: {}, sure: {}, empty: head < 0 };
    return readTitles(m, m.head);
  }
  // Takes the titles from one row, counted from 0. With -1 there are none.
  function readTitles(m, head) {
    const from = Math.max(0, head), row = head >= 0 && m.rows[head] || []; m.head = head; m.titles = Array.from({ length: Math.min(200, m.rows.slice(from, from + 20).reduce((a, r) => Math.max(a, r ? r.length : 0), 0)) }, (_, i) => filled(row[i]) ? String(row[i]).trim() : '');
    m.col = {}; m.sure = {}; if (m.kind) fill(m); return m;
  }
  // Two columns can both be called an item or a location. The right one tells items apart, the other is a line number or the name of a site.
  function told(m, key) {
    if (m.col[key] == null) return; const names = (known.get(m.kind).find(([k]) => k === key) || [])[1], busy = new Set(Object.keys(m.col).filter(k => k !== key && all(m.kind).some(([x, , need]) => x === k && need)).map(k => m.col[k])), kinds = i => new Set(some({ ...m, col: { x: i } }, 'x', 2000).map(v => String(v).trim())).size;
    const mine = kinds(m.col[key]); let best = m.col[key], most = mine * 5; m.titles.forEach((t, i) => { if (i === m.col[key] || busy.has(i) || score(title(t), key, names) < 80) return; const n = kinds(i); if (n > most) { most = n; best = i; } }); if (best === m.col[key]) return;
    for (const k in m.col) if (m.col[k] === best) { delete m.col[k]; delete m.sure[k]; } m.col[key] = best; m.sure[key] = true;
  }
  function fill(m) {   // columns, units and date order for the table this sheet was given
    const p = pair(m.kind, m.titles.map(title)); m.col = p.col; m.sure = p.sure; for (const key of ['id', 'slot']) told(m, key);
    if (m.kind === 'Items' && m.col.size != null && m.col.lwh == null) { const v = some(m, 'size'); if (v.length && v.filter(three).length > v.length / 2) { m.col.lwh = m.col.size; m.sure.lwh = true; delete m.col.size; delete m.sure.size; } }   // 12 x 8 x 6 measures the item, 9.5 or XL is one of its sizes
    if (m.kind === 'Slots' && m.col.pos != null) { const v = some(m, 'pos'); if (v.length && v.filter(x => /\d\s*[,;]\s*\d/.test(String(x))).length > v.length / 2) { delete m.col.pos; delete m.sure.pos; } }   // coordinates, not a place in the bay
    measure(m);
  }
  // The same sheet read as another table too: one file with everything on the order lines.
  function also(m, kind) { const id = m.col.id, taken = new Set(Object.keys(m.col).filter(k => k !== 'id').map(k => m.col[k])), o = { ...m, kind, col: {}, sure: {}, titles: m.titles.map((t, i) => taken.has(i) ? '' : t) }; fill(o); o.titles = m.titles; for (const k in o.col) if (k !== 'id' && (k in m.col || o.col[k] === id)) delete o.col[k]; o.col.id = id; measure(o); return o; }
  const some = (m, key, n = 400) => { const out = [], i = m.col[key]; if (i == null) return out; const rows = m.rows, step = Math.max(1, Math.floor((rows.length - m.head) / n)); for (let r = m.head + 1; r < rows.length; r += step) { const v = rows[r] && rows[r][i]; if (filled(v)) out.push(v); } return out; };
  function measure(m) {
    if (m.kind === 'Items' || m.kind === 'Slots') {
      const told = (keys, table) => keys.map(k => m.col[k] != null ? short(title(m.titles[m.col[k]]).unit, table) : null).find(Boolean);
      m.dim = told(m.kind === 'Items' ? ['l', 'w', 'h', 'lwh'] : ['w', 'd', 'h'], DIM); m.wt = told(['wt', 'maxW'], WT); m.dimTold = !!m.dim || m.col.dimUnit != null; m.wtTold = !!m.wt || m.col.wtUnit != null;
      if (m.kind === 'Items' && !(m.dimTold && m.wtTold)) guess(m); m.dim = m.dim || 'in'; m.wt = m.wt || 'lb';
    }
    if (m.kind === 'Orders') { const d = order(some(m, 'date', 5000)); m.dates = d.order; m.datesOpen = d.open; m.slashed = d.slashed; }
  }
  // Units that nobody wrote down: the first pair that gives normal sizes and a normal weight for the size.
  function guess(m) {
    const mid = a => { a = a.filter(x => x > 0).sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; }, tri = m.col.lwh != null ? some(m, 'lwh').map(three).filter(Boolean) : null;
    const long = mid(tri ? tri.map(t => Math.max(...t)) : some(m, 'l').map(number)), vol = tri ? mid(tri.map(t => t[0] * t[1] * t[2])) : long * mid(some(m, 'w').map(number)) * mid(some(m, 'h').map(number)), wt = mid(some(m, 'wt').map(number)); if (!long) return;
    for (const [d, w] of [['in', 'lb'], ['cm', 'kg'], ['mm', 'kg'], ['mm', 'g'], ['cm', 'g'], ['in', 'oz'], ['m', 'kg'], ['ft', 'lb'], ['in', 'kg'], ['cm', 'lb']]) {
      if (m.dim && m.dim !== d || m.wt && m.wt !== w) continue; const side = long * DIM[d], dense = wt && vol ? wt * WT[w] / (vol * DIM[d] ** 3 / 1728) : 10;
      if (side >= 2 && side <= 70 && dense >= 2 && dense <= 200) { m.dim = d; m.wt = w; return; }
    }
  }

  /* ---------- cells ---------- */
  // Reads 1,234.5 and 1.234,5 and 12,5 and 12 3/4 and 12.5 in
  function number(v) {
    if (typeof v === 'number') return v; if (v == null) return NaN; let s = String(v).trim(); if (s === '') return NaN; const n = +s; if (n === n) return n;
    const f = /^(\d+)?[\s-]*(\d+)\/(\d+)\b/.exec(s); if (f && +f[3]) return (+f[1] || 0) + f[2] / f[3];
    s = s.replace(/^[^\d.,-]+/, '').replace(/[^\d]+$/, ''); return s ? Number(s.replace(/^-?\d{1,3}(\.\d{3})+,\d+$/, m => m.replace(/\./g, '')).replace(/[\s,'](?=\d{3}(\D|$))/g, '').replace(',', '.')) : NaN;
  }
  const unitOf = (v, table) => { if (typeof v !== 'string') return 0; const u = /[\d.]\s*([a-z"]+)\.?\s*$/i.exec(v); return u && table[u[1].toLowerCase()] || 0; };   // a unit written in the cell itself
  const three = v => { const p = String(v ?? '').toLowerCase().split(/\s*[x×*]\s*/).map(number); return p.length === 3 && p.every(x => x > 0) ? p : null; };
  const MONTH = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }, iso = (y, m, d) => { y = +y; m = +m; d = +d; if (y < 100) y += 2000; return m >= 1 && m <= 12 && d >= 1 && d <= 31 && y > 1970 && y < 2200 ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null; };
  function dayOf(v, first = 'month') {
    if (v == null || v === '') return null; const s = String(v).trim();
    if (/^\d+(\.\d+)?$/.test(s)) { const n = +s; if (n > 20000 && n < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 864e5).toISOString().slice(0, 10); if (/^(19|20)\d{6}$/.test(s)) return iso(s.slice(0, 4), s.slice(4, 6), s.slice(6)); if (/^(19|20)\d{12}$/.test(s)) return iso(s.slice(0, 4), s.slice(4, 6), s.slice(6, 8)); return n > 1e9 && n < 4e9 ? new Date(n * 1000).toISOString().slice(0, 10) : n > 1e12 && n < 4e12 ? new Date(n).toISOString().slice(0, 10) : null; }
    let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s); if (m) return iso(m[1], m[2], m[3]);
    m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/.exec(s); if (m) { const day = first === 'day'; return iso(m[3], day ? m[2] : m[1], day ? m[1] : m[2]) || iso(m[3], day ? m[1] : m[2], day ? m[2] : m[1]); }
    m = /(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3})[a-z]*\.?,?[\s-]+(\d{4}|\d{2})(?!\d)/i.exec(s); if (m && MONTH[m[2].toLowerCase()]) return iso(m[3], MONTH[m[2].toLowerCase()], m[1]);
    m = /([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/i.exec(s); return m && MONTH[m[1].toLowerCase()] ? iso(m[3], MONTH[m[1].toLowerCase()], m[2]) : null;
  }
  // 03/04/2026 can be March or April. A number above 12 anywhere settles it, else the reading that keeps the days closer together.
  function order(values) {
    const seen = new Set(); let a = 0, b = 0; for (const v of values) { if (typeof v === 'number') continue; const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?!\d)/.exec(String(v).trim()); if (!m) continue; seen.add(m[0]); a = Math.max(a, +m[1]); b = Math.max(b, +m[2]); }
    if (!seen.size) return { order: 'month', open: false, slashed: false }; if (a > 12) return { order: 'day', open: false, slashed: true }; if (b > 12) return { order: 'month', open: false, slashed: true };
    const span = f => { const d = [...seen].map(v => Date.parse(dayOf(v, f))); return Math.max(...d) - Math.min(...d); }, x = span('month'), y = span('day'); return { order: y < x ? 'day' : x < y ? 'month' : [...seen][0].includes('.') ? 'day' : 'month', open: true, slashed: true };
  }

  /* ---------- location codes ---------- */
  const ROLES = ['aisle', 'bay', 'level', 'pos', 'side', ''], natural = new Intl.Collator('en', { numeric: true }).compare;
  // Ways to cut a code into parts, plainest first.
  const CUTS = { marks: s => s.split(/[^A-Za-z0-9]+/).filter(Boolean), kinds: s => s.match(/[A-Za-z]+|\d+/g) || [], pairs: s => /^(\d\d){2,4}$/.test(s) ? s.match(/../g) : [] };
  // A block of digits that holds more than one part, such as 010203 in A010203, by how many digits each part has. With two parts before it, the block is the level and the place.
  const BLOCKS = { 2: { 3: [[2, 1]], 4: [[2, 1, 1], [2, 2]], 5: [[2, 1, 2], [2, 2, 1], [3, 1, 1]], 6: [[2, 2, 2], [3, 1, 2], [3, 2, 1]] }, 3: { 3: [[1, 2]], 4: [[2, 2]] } }, sliced = (x, by) => { let at = 0; return by.map(k => x.slice(at, at += k)); };
  // Levels and places count up from one without holes and are few. A number that just runs on has every last digit, so it stays whole.
  function blockOf(list, before) {
    if (new Set(list).size < 12) return null; const few = (v, w) => { const s = [...new Set(v.map(Number))], lo = Math.min(...s), hi = Math.max(...s); return s.length <= 8 && lo <= 1 && hi - lo + 1 === s.length && (w > 1 || s.length > 1); };
    for (const by of (BLOCKS[before] || {})[list[0].length] || []) { const cut = list.map(x => sliced(x, by)), at = i => cut.map(p => p[i]), bays = [...new Set(at(0).map(Number))], from = before === 2 ? 1 : 0; if (from && (bays.length < 3 || bays.length < .4 * (Math.max(...bays) - Math.min(...bays) + 1))) continue; if (by.every((w, i) => i < from || few(at(i), w)) && by.some((w, i) => i >= from && new Set(at(i)).size > 1)) return by; }
    return null;
  }
  function codes(ids) {
    if (ids.length < 4) return null; const sample = ids.length > 3000 ? ids.filter((_, i) => i % Math.ceil(ids.length / 3000) === 0) : ids;
    for (const cut in CUTS) {
      const count = new Map(), parts = sample.map(CUTS[cut]); for (const p of parts) count.set(p.length, (count.get(p.length) || 0) + 1); const [n, k] = [...count].sort((a, b) => b[1] - a[1])[0]; if (n < 2 || k < sample.length * .7) continue; if (cut === 'marks' && n === 2 && parts.filter(p => p.some(x => /[A-Za-z]\d|\d[A-Za-z]/.test(x))).length > sample.length * .7) continue;   // A01-2B has four parts, not two
      if (cut === 'marks' && n < 5 && new Set(parts.map(p => (p[0] || '').replace(/\d+$/, ''))).size > 1 && new Set(parts.map(p => p[0])).size > 60 && parts.filter(p => /^[A-Za-z]+\d+$/.test(p[0] || '')).length > sample.length * .7) continue;   // E09-L3-1: nobody has that many aisles, so E is the aisle and 09 the bay
      let kept = parts.filter(p => p.length === n); const steps = [], many = i => new Set(kept.map(p => p[i])).size; let last = false;
      // The same first part everywhere is the site, when enough is left to say aisle, bay and level.
      let site = 0; while (n - site > 3 && many(site) === 1 && (n - site > 4 || /^[A-Za-z]{2}/.test(kept[0][site]) || kept.filter(p => /^[A-Za-z]+\d+$/.test(p[n - 1])).length > kept.length * .9 || many(site + 2) > 8 && many(site + 2) > many(site + 3))) site++;
      for (let i = 0; i < n; i++) { const v = kept.map(p => p[i]), mixed = v.filter(x => /^[A-Za-z]+\d+$/.test(x)).length > v.length * .9, lead = mixed && new Set(v.map(x => x.replace(/\d+$/, ''))).size === 1; if (mixed && !lead && i === n - 1 && n - site < 4) last = true; steps.push(lead && i ? 'digits' : 'whole'); }
      const ends = [...new Set(kept.map(p => p[n - 1]))], units = [...new Set(ends.map(x => x[1]))].filter(x => x !== '0').sort(); if (!last && n - site === 3 && ends.length > 3 && ends.every(x => /^[1-9][0-6]$/.test(x)) && new Set(ends.map(x => x[0])).size > 1 && units.length > 1 && units.every((x, i) => +x === i + 1)) last = 'tens';   // 11, 12, 21, 22: level 1 and 2, place 1 and 2
      if (!last && cut !== 'pairs') { const wide = (kept.find(p => /^\d{3,6}$/.test(p[n - 1])) || [''])[n - 1] || '', even = kept.filter(p => /^\d+$/.test(p[n - 1]) && p[n - 1].length === wide.length); if (wide && even.length > kept.length * .95) { const own = n > 2 && kept.every(p => /^[A-Za-z]+$/.test(p[n - 2])) && steps.slice(0, n - 2).every((_, i) => many(i) === 1), by = blockOf(even.map(p => p[n - 1]), own ? 2 : n - site); if (by) { last = by; kept = even; if (own) site = n - 2; } } }   // 1A010203: letters right before the block are the aisle, what never changes before them is the site
      const c = { cut, n, steps, last, both: false, roles: [] }, cells = kept.map(p => pieces(c, p)), m = cells[0].length, distinct = Array.from({ length: m }, (_, i) => new Set(cells.map(p => p[i]))), use = distinct.map((d, i) => i >= site && !(d.size === 1 && m > 4) && !(i === 0 && d.size === 1 && m === 4 && /^[A-Za-z]{2}/.test(cells[0][0]))); const hand = distinct.findIndex((d, i) => i > 0 && d.size === 2 && /^(l,r|g,d|lh,rh|left,right)$/i.test([...d].sort(natural).join()) || i > 0 && d.size === 2 && /^d,g$/i.test([...d].sort(natural).join())); if (hand > 0) use[hand] = false;   // left and right
      let left = use.filter(Boolean).length;
      for (let i = 0; left > 4 && i < m; i++) if (use[i]) { use[i] = false; left--; }   // more than four parts: the first ones are the site or the floor
      let r = 0; c.roles = use.map((u, i) => u ? ROLES[r++] : i === hand ? 'side' : ''); if (r < 2) continue; c.samples = distinct.map(d => [...d].sort(natural).slice(0, 4));
      const bay = c.roles.indexOf('bay'), side = new Map(); for (const p of cells) { const v = parseInt(p[bay], 10); if (v >= 0) { const a = p[c.roles.indexOf('aisle')]; if (!side.has(a)) side.set(a, [0, 0]); side.get(a)[v % 2]++; } } const mixed = [...side.values()].filter(([e, o]) => Math.min(e, o) > .2 * (e + o)).length; c.both = hand < 1 && mixed > side.size / 2;
      c.example = sample.find(s => CUTS[cut](s).length === n); return c;
    }
    return null;
  }
  const pieces = (c, p) => { const out = p.map((x, i) => c.steps[i] === 'digits' ? x.replace(/^[A-Za-z]+/, '') : x); if (Array.isArray(c.last)) out.push(...sliced(out.pop(), c.last)); else if (c.last === 'tens') { const x = out.pop(); out.push(x.slice(0, 1), x.slice(1)); } else if (c.last) { const x = /^([A-Za-z]+)(\d+)$/.exec(out[out.length - 1]) || [0, out[out.length - 1], '1']; out.splice(-1, 1, x[1], x[2]); } return out; };
  // Every code as { aisle, bay, side, level, pos }, counted from 1. Codes that do not follow the pattern come back as null.
  function places(ids, c) {
    const raw = ids.map(s => { const p = CUTS[c.cut](String(s)); if (p.length !== c.n || Array.isArray(c.last) && p[c.n - 1].length !== c.last.reduce((a, b) => a + b)) return null; const v = pieces(c, p), o = {}; c.roles.forEach((r, i) => { if (r) o[r] = o[r] == null ? v[i] : o[r] + '-' + v[i]; }); return o.aisle != null && o.bay != null ? o : null; }), rank = {};
    for (const key of ['level', 'pos', 'side']) { const d = [...new Set(raw.filter(Boolean).map(o => o[key]))].sort(natural); rank[key] = new Map(d.map((x, i) => [x, i + 1])); }
    const bays = [...new Set(raw.filter(Boolean).map(o => o.bay))].sort(natural), low = Math.min(...bays.map(Number)), off = low > 20 ? low - 1 - (low - 1) % 2 : 0, byNumber = bays.every(b => /^\d+$/.test(b)) && Math.max(...bays.map(Number)) - off <= (c.both ? 240 : 120) && !bays.every(b => +b % 5 === 0), bay = new Map(bays.map((b, i) => [b, byNumber ? Math.max(1, +b - off) : i + 1]));
    return raw.map(o => { if (!o) return null; let b = bay.get(o.bay), side = o.side == null ? 1 : /^(l|g|lh|left)$/i.test(o.side) ? 1 : /^(r|d|rh|right)$/i.test(o.side) ? 2 : rank.side.get(o.side); if (o.side == null && c.both) { side = b % 2 ? 1 : 2; b = Math.ceil(b / 2); } return { aisle: o.aisle, bay: b, side: Math.min(2, side), level: o.level != null ? rank.level.get(o.level) : 1, pos: o.pos != null ? rank.pos.get(o.pos) : 1 }; });
  }
  return { SHEETS, UNITS, DIM, WT, ROLES, sheet, titled: readTitles, fill, also, some, measure, all, title, short, number, unitOf, three, dayOf, order, codes, places, natural, filled };
})();
if (typeof module !== 'undefined') module.exports = MATCH;

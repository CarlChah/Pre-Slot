/* The "Use my data" dialog: what is needed, reading the files, and a place to check and correct how they were understood. */
let up = null;   // { files: [{ name, maps }], opt, result, wide } while the dialog is open
const NEED = { Orders: ['Needed', 'An order history, two weeks or more. One row per order line.', 'Order ID, Item ID', 'Date, Quantity, and the slot each line was picked from'], Items: ['Recommended', 'Your item list. Without it, sizes are only a guess.', 'Item ID', 'Length, Width, Height, Weight, and Current slot to compare with today'], Slots: ['Optional', 'Your pick slots. Without them you get a building sized for your items, and can change it.', 'Slot ID', 'Type, Aisle, Bay, Level, or IDs like 04-12-B2 that say where they are'] };
// What a manager can send to whoever runs the system. The table and field names are the ones the page recognizes.
const REQUEST = `Subject: Three exports to plan our pick slots

Hello,

I want to find out which products should move closer to packing. For that I need three exports, as Excel or CSV. Please leave the column names as they are in the system.

1. Order lines of the last four weeks, one row per line: order number, item number, quantity picked, its unit (each or case), ship date, and the slot it was picked from if you have it.
2. Item list, one row per item, in the unit we pick: item number, name, product group, length, width, height, weight, hazmat or chilled, and the pick slot it has today.
3. Pick slots, one row per slot: slot code and kind of rack. Also aisle, bay and level if the code does not show them.

If time is short, the order lines alone are enough to start.

Please leave out customer names, addresses and prices. They are not needed.

If we run SAP, these tables have it:
- Order lines: LIPS (VBELN, MATNR, LFIMG, VRKME)
- Ship dates: LIKP (VBELN, WADAT_IST)
- Item sizes: MARM (MATNR, MEINH, UMREZ, UMREN, LAENG, BREIT, HOEHE, MEABM, BRGEW, GEWEI)
- Pick slot of each item: MLGT (MATNR, LGPLA)
- All slots: LAGP (LGTYP, LGPLA)

Thank you`;
function openUpload(work) {
  up = { files: [], opt: {}, result: null, since: work === 'since' };
  if ($('#upload').contains($('#tour'))) document.body.append(ring, $('#tour'));
  const more = k => `<h3 class="how">${k}</h3><table><tr><th>Column</th><th>Needed</th><th>What to put there</th></tr>${DATA.SHEETS[k].cols.map(c => `<tr><td>${c[1]}</td><td>${DATA.WORD[c[2]]}</td><td>${c[4]}</td></tr>`).join('')}</table>`;
  $('#upload').innerHTML = `<button class="x" data-a="close" aria-label="Close">×</button><h2>Use my data</h2><p class="lead">Drop the files your system exports, as Excel or CSV. Column names, units and date order are recognized, and you can correct them before anything is used. Your files are read in this browser and are not sent anywhere.</p>
    <div id="needs"><div class="needs">${Object.entries(NEED).map(([k, [w, about, must, good]]) => `<div><h3>${k}<em class="${w === 'Needed' ? 'must' : ''}">${w}</em></h3><p>${about}</p><dl><dt>Must have</dt><dd>${must}</dd><dt>Better with</dt><dd>${good}</dd></dl></div>`).join('')}</div><details><summary>Every column you can use</summary>${Object.keys(NEED).map(more).join('')}</details><details class="ask-it"><summary>Does someone else have to export them? Send this request</summary><p class="lead">It names the columns, where they are in SAP, and what to leave out. Change what you like, then copy it into an email.</p><textarea id="request" rows="14" aria-label="Request for the files" spellcheck="false">${REQUEST}</textarea><div class="acts"><button class="btn" data-a="copy">Copy the request</button><span role="status" id="copied"></span></div></details></div>
    <div class="drop" id="drop"><p>Drop your files here, one or several</p><div class="acts"><input type="file" class="file" id="file" accept=".xlsx,.xls,.csv,.txt,.tsv,.json" multiple><label class="btn primary" for="file">Choose files</label><button class="btn" data-a="template">Get the template, filled with the sample</button></div></div><div id="report" role="status"></div>`; if (!$('#upload').open) $('#upload').showModal(); $('#upload').scrollTop = 0;
  if (up.since) { $('#needs').innerHTML = '<p class="lead">One row per order line, with the item ID, the order ID and the date. Days the plan was made from may be in it too. They are left out.</p>'; $('#upload h2').textContent = 'Load the orders since the moves'; $('#upload .lead').textContent = 'Drop an order export with the days since the first night. Your items, slots and settings stay as they are.'; $('#drop p').textContent = 'Drop the new orders here'; $('#drop [data-a=template]').hidden = true; }
  if (work === true) { $('#needs').hidden = true; $('#upload h2').textContent = 'Open saved work'; $('#upload .lead').textContent = 'Drop the file you saved from this page. It replaces what is on the page now.'; $('#drop p').textContent = 'Drop your saved work here'; $('#drop label').textContent = 'Choose the file'; $('#drop [data-a=template]').hidden = true; }
}
const later = () => new Promise(r => setTimeout(r, 30)), sheetsOf = () => up.files.flatMap(f => f.maps);
async function take(list) {
  if (!up) return; const el = $('#report'), bad = [], mine = up; el.innerHTML = '<p>Reading…</p>'; await later();
  for (const f of [...list]) { try { if (/\.json$/i.test(f.name) || WORK.is(await f.slice(0, 200).text())) { const text = await f.text(); if (up !== mine) return; openWork(text); return $('#upload').close(); } const sheets = await FILES.read([f]); if (!sheets.length) throw new Error('No tables were found in this file.'); up.files = [...up.files.filter(x => x.name !== f.name), { name: f.name, maps: DATA.match(sheets) }]; up.opt = {}; } catch (e) { bad.push({ bad: true, sheet: f.name, text: e.message || 'The file could not be read.', rows: [] }); } }
  if (up !== mine) return; up.failed = bad; await judge(true);
}
async function judge(first) {   // works everything out again, after new files or a correction
  const maps = sheetsOf(); $('#report').classList.add('busy'); await later(); if (!up) return;
  try { up.result = maps.length ? DATA.build(maps, up.files.length > 1 ? `Your ${up.files.length} files` : up.files[0].name, up.opt) : { data: null, issues: [], maps }; } catch (e) { up.result = { data: null, issues: [{ bad: true, sheet: 'File', text: 'This file could not be understood. Check the columns below.', rows: [] }], maps }; }
  $('#report').classList.remove('busy'); drawReport(first);
}
const sure = m => { const s = DATA.SHEETS[m.kind]; return !m.kind || s.cols.every(([k, , need]) => m.col[k] == null ? !need || m.header || m.dated && k === 'date' || k !== 'id' && need === 2 && m.col.lwh != null : m.sure[k] !== false) && !(m.kind === 'Items' && m.col.l != null && !m.dimTold) && !(m.kind === 'Orders' && m.datesOpen); };
const colName = (m, i) => m.titles[i] || `Column ${i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + i % 26)}`, written = d => { const t = new Date(d + 'T12:00:00Z'); return isNaN(t) ? d : t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }); };
function drawReport(first) {
  const { data, issues, summary: m } = up.result, all = [...(up.failed || []), ...issues], maps = sheetsOf(), used = maps.filter(x => x.kind), asks = maps.filter(x => x.kind && !sure(x)), shown = first ? null : [...document.querySelectorAll('#report details[data-m]')].map(d => [d.dataset.m, d.open]), was = new Map(shown || []);
  $('#needs').hidden = up.files.length > 0; $('#drop').classList.toggle('slim', up.files.length > 0); $('#drop p').textContent = up.files.length ? 'Add another file' : 'Drop your files here, one or several';
  const open = (x, i) => was.has(String(i)) ? was.get(String(i)) : !!x.kind && (!sure(x) || issues.some(q => q.bad && q.sheet === x.kind)) || !used.length;
  $('#report').innerHTML = `${up.files.length ? `<p class="chips">${up.files.map((f, i) => `<span>${esc(f.name)}<button data-a="drop" data-i="${i}" aria-label="Remove ${esc(f.name)}">×</button></span>`).join('')}</p>` : ''}
    ${data && up.since ? sinceReady(data) : data ? `<div class="ready"><p><span class="ok">Ready.</span> ${plural(m.items, 'item')}, ${plural(m.orders, 'order')} with ${plural(m.lines, 'line')} over ${plural(m.days, 'day')}${m.slots ? `, ${plural(m.slots, 'slot')}` : m.located ? ', using the building set on this page' : ', with a building sized for them'}. ${m.located ? `${plural(m.located, 'item has', 'items have')} a current slot, so the plan is compared with today.` : 'No current slots, so the plan starts from an empty building.'}${asks.length ? ' Some columns were matched by a guess or not found. Check them below.' : ''}</p><button class="btn primary" data-a="use">Use this data</button></div>` : up.files.length || up.failed && up.failed.length ? `<p><b>${maps.length ? 'One more thing is needed before this can be used.' : 'This could not be read.'}</b></p>` : ''}
    ${data && !up.since && m.typical ? `<label class="field typical">Your files hold no sizes. ${up.opt.typical ? 'What' : 'Going by the quantities, what'} you mostly pick are <select data-s="typical">${Object.entries(DATA.TYPICAL).map(([k, [name, ...size]]) => `<option value="${k}" ${k === m.typical ? 'selected' : ''}>${name.toLowerCase()}, ${U.size(...size)}</option>`).join('')}</select></label>` : ''}
    ${data && !up.since && m.undated ? `<label class="field typical">Your orders have no dates. They cover <input type="number" min="1" max="400" step="1" value="${m.undated}" data-s="days"> working days</label>` : ''}
    ${data && !up.since && up.opt.idle ? `<label class="field typical">Next to nothing is picked today ${esc(up.opt.idle.where)}. ${up.opt.idle.n === 1 ? 'That slot is' : `Those ${fmt(up.opt.idle.n)} slots are`} <select data-s="spare"><option value="">reserve, so leave them out</option><option value="use" ${up.opt.spare === 'use' ? 'selected' : ''}>free slots for picking</option></select></label>` : ''}
    ${all.length && !(up.since && data) ? `<ul class="issues">${all.slice(0, 16).map(i => `<li class="${i.bad ? 'bad' : ''}"><em>${esc(i.sheet)}</em><span>${esc(i.text)}${i.rows.length ? ` ${i.rows.length > 1 ? 'Rows' : 'Row'} ${i.rows.slice(0, 6).join(', ')}${i.rows.length > 6 ? ` and ${fmt(i.rows.length - 6)} more` : ''}.` : ''}</span></li>`).join('')}</ul>` : ''}
    ${maps.length ? `<h3 class="how">How your ${maps.length > 1 ? 'sheets were' : 'file was'} read</h3>${maps.map((x, i) => sheetPane(x, i, open(x, i))).join('')}` : ''}${up.result.codes ? codePane(up.result.codes) : ''}`;
  if (first) $('#report').scrollIntoView({ block: 'nearest' });
}
function sinceReady(data) {
  const r = DATA.since(S.data, data); if (r.problem) return `<p><b>${esc(r.problem)}</b></p>`; const days = [...new Set(r.orders.map(o => o.day))].sort();
  return `<div class="ready"><p><span class="ok">Ready.</span> ${plural(r.orders.length, 'order')} on ${plural(days.length, 'day')} since, ${written(days[0])} to ${written(days[days.length - 1])}.${r.left ? ` ${plural(r.left, 'line')} for ${plural(r.strange.length, 'item')} that ${r.strange.length === 1 ? 'is' : 'are'} not on your item list ${r.left === 1 ? 'is' : 'are'} left out.` : ''}</p><button class="btn primary" data-a="use">See if it worked</button></div>`;
}
function sheetPane(m, i, open) {
  const spec = m.kind && DATA.SHEETS[m.kind], rows = Math.max(0, m.rows.length - m.head - 1), n = Object.keys(m.col).length, pick = (id, list, v) => `<select data-m="${i}" data-s="${id}">${list.map(([k, t]) => `<option value="${k}" ${String(k) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  const eg = (key, kind) => { const v = MATCH.some(m, key, 3).slice(0, kind === 'date' ? 1 : 3); if (!v.length) return ''; if (kind === 'date') { const d = MATCH.dayOf(v[0], m.dates); return `${esc(String(v[0]).slice(0, 22))} is ${d ? written(d) : 'not a date'}`; } return esc(v.map(x => String(x).slice(0, 26)).join(', ')); };
  const cols = m.titles.map((t, c) => [c, esc(colName(m, c).slice(0, 40))]), line = ([key, title, need, kind]) => { const c = m.col[key], guess = c != null && m.sure[key] === false; return `<label class="${c == null ? need === 1 && !m.header ? 'miss' : 'off' : guess ? 'guess' : ''}"><span>${title.replace(/ \((in|lb)\)/, '')}${need === 1 && c == null && !m.header ? ' <em>needed</em>' : guess ? ' <em>please check</em>' : c == null && need === 2 && !m.header && !(m.dated && key === 'date') && /^(qty|date)$/.test(key) ? ' <em>not found</em>' : ''}</span><select data-m="${i}" data-k="${key}"><option value="">Not in my file</option>${cols.map(([k, t]) => `<option value="${k}" ${k === c ? 'selected' : ''}>${t}</option>`).join('')}</select><small>${c == null ? '' : eg(key, kind)}</small></label>`; };
  const fields = spec ? MATCH.all(m.kind) : [], front = fields.filter(f => m.col[f[0]] != null || f[2] && !m.header && !(m.dated && f[0] === 'date') && !(f[2] === 2 && m.col.lwh != null)), rest = fields.filter(f => !front.includes(f)), taken = new Set(sheetsOf().filter(x => x === m || x.rows === m.rows).flatMap(x => Object.values((m.kind === 'Orders' && !sheetsOf().some(y => y.kind === 'Items') ? MATCH.also(x, 'Items') : x).col).concat(Object.values(x.col)))), unused = m.titles.filter((t, c) => t && !taken.has(c)).slice(0, 12).map(t => t.slice(0, 40));
  return `<details class="sheet" data-m="${i}" ${open ? 'open' : ''}><summary>${esc(m.name)}<span>${m.kind ? `${m.kind}, ${plural(rows, 'row')}, ${plural(n, 'column')} matched` : 'Not used'}</span>${m.kind ? sure(m) ? '<i class="ok">✓</i>' : '<i class="ask">Check</i>' : ''}</summary>
    <div class="bar"><label class="field">This is ${pick('kind', [['Items', 'the item list'], ['Orders', 'the order history'], ['Slots', 'the slot list'], ['', 'not used']], m.kind)}</label>${m.kind ? `<label class="field">Titles are in row <input type="number" min="0" max="50" value="${m.head + 1}" data-m="${i}" data-s="head"></label>` : ''}${m.kind === 'Items' || m.kind === 'Slots' && (m.col.w != null || m.col.h != null) ? `<label class="field">Sizes in ${pick('dim', Object.entries(MATCH.UNITS.dim), m.dim)}</label>` : ''}${m.kind === 'Items' && m.col.wt != null || m.kind === 'Slots' && m.col.maxW != null ? `<label class="field">Weights in ${pick('wt', Object.entries(MATCH.UNITS.wt), m.wt)}</label>` : ''}${m.kind === 'Orders' && m.col.date != null && m.slashed ? `<label class="field">Dates start with the ${pick('dates', [['month', 'month'], ['day', 'day']], m.dates)}</label>` : ''}</div>
    ${spec ? `<div class="match">${front.map(line).join('')}</div>${rest.length ? `<details class="rest"><summary>${plural(rest.length, 'more column')} you can match</summary><div class="match">${rest.map(line).join('')}</div></details>` : ''}${unused.length ? `<p class="hint">In your file but not used: ${unused.map(esc).join(', ')}.</p>` : ''}` : ''}</details>`;
}
// How a location code was cut up. Every part can be given another meaning.
function codePane(c) {
  const NAMES = { aisle: 'Aisle', bay: 'Bay', level: 'Level', pos: 'Position', side: 'Side', '': 'Not used' }, d = up.result.data, a = d && d.slots ? new Set(d.slots.map(s => s.aisle)).size : 0;
  return `<div class="codes"><h3>How your location codes were read</h3><p class="lead">${esc(c.example)} is one of them.${a ? ` This gives ${plural(a, 'aisle')} with up to ${plural(d.slots.reduce((m, s) => Math.max(m, s.bay), 1), 'bay')} on each side.` : ''}${c.both ? ' Odd numbers stand on the left and even ones on the right.' : ''}</p><div class="parts">${c.roles.map((r, i) => `<label><b>${esc(c.samples[i].slice(0, 3).join(', '))}${c.samples[i].length > 3 ? '…' : ''}</b><select data-s="role" data-i="${i}">${Object.entries(NAMES).map(([k, t]) => `<option value="${k}" ${k === r ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`).join('')}<label><span>The lowest bay number is</span><select data-s="flip"><option value="">next to packing</option><option value="1" ${up.opt.flip ? 'selected' : ''}>at the far end</option></select></label></div></div>`;
}
$('#upload').addEventListener('click', e => {
  if (e.target === $('#upload')) return $('#upload').close(); const a = e.target.closest('[data-a]'); if (!a) return; const v = a.dataset.a;
  if (v === 'copy') copyRequest(); if (v === 'close') $('#upload').close(); if (v === 'use' && up.result && up.result.data) { const d = up.result.data, more = up.since, cm = !more && !U.metric && sheetsOf().some(m => m.kind === 'Items' && ['l', 'w', 'h', 'lwh'].some(k => m.col[k] != null) && MATCH.DIM[m.dim] && !['in', 'ft'].includes(m.dim)); $('#upload').close(); if (cm) U.use({ cur: U.cur, metric: true }); if (more) proveIt(d); else useData(d, false); if (cm) toast('Shown in meters and kilograms, like your file. You can change that under Rules and costs.'); }
  if (v === 'drop') { up.files.splice(+a.dataset.i, 1); up.opt = {}; up.failed = []; judge(true); } if (v === 'template') save('pre-slot-template.xlsx', DATA.workbook(SAMPLE.build(), E.slotsFromSettings(E.BUILDING)));
});
async function copyRequest() {   // where the browser does not allow copying, the text is marked so that one key press does it
  const t = $('#request'), said = $('#copied'); let done = false; try { await navigator.clipboard.writeText(t.value); done = true; } catch (e) { t.focus(); t.select(); try { done = document.execCommand('copy'); } catch (e2) { done = false; } }
  said.textContent = done ? 'Copied. Paste it into an email.' : 'The text is marked. Copy it with Ctrl+C or ⌘C.';
}
$('#upload').addEventListener('close', () => { up = null; });   // lets go of large files
$('#upload').addEventListener('change', e => {
  const t = e.target, { m: at, k, s } = t.dataset; if (t.id === 'file') { if (t.files.length) take([...t.files]); t.value = ''; return; } if (!up) return;
  if (s === 'role') { const c = up.result.codes, roles = [...c.roles], i = +t.dataset.i, old = roles.indexOf(t.value); if (old >= 0 && t.value) roles[old] = roles[i]; roles[i] = t.value; up.opt.roles = roles; return judge(); } if (s === 'flip') { up.opt.flip = !!t.value; return judge(); } if (s === 'typical' || s === 'spare') { up.opt[s] = t.value; return judge(); } if (s === 'days') { up.opt.days = Math.max(1, Math.min(400, Math.round(+t.value) || 1)); return judge(); }
  const m = at != null && sheetsOf()[at]; if (!m) return; const tidy = () => { m.sure = Object.fromEntries(Object.keys(m.col).map(x => [x, true])); };
  if (k) { if (t.value === '') delete m.col[k]; else { for (const x in m.col) if (m.col[x] === +t.value) delete m.col[x]; m.col[k] = +t.value; } const { dim, wt } = m; MATCH.measure(m); if (m.set) { m.dim = dim; m.wt = wt; } tidy(); up.opt.roles = null; }
  if (s === 'kind') { m.kind = t.value; m.col = {}; if (m.kind) MATCH.fill(m); up.opt = {}; } if (s === 'head') { MATCH.titled(m, Math.max(0, Math.min(50, +t.value || 0)) - 1); up.opt = {}; }
  if (s === 'dim' || s === 'wt') { m[s] = t.value; m.set = m.dimTold = m.wtTold = true; } if (s === 'dates') { m.dates = t.value; m.datesOpen = false; } judge();
});
for (const ev of ['dragover', 'dragleave', 'drop']) $('#upload').addEventListener(ev, e => { e.preventDefault(); const d = $('#drop'); if (d) d.classList.toggle('over', ev === 'dragover'); if (ev === 'drop' && e.dataTransfer.files.length) take([...e.dataTransfer.files]); });
$('#openUpload').addEventListener('click', openUpload);
// A file dropped anywhere on the page is meant for this dialog.
addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); }); addEventListener('drop', e => { if (!e.dataTransfer.files.length || $('#upload').contains(e.target)) return; e.preventDefault(); if (!up) openUpload(); take([...e.dataTransfer.files]); });

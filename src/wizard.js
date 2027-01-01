/* ---------- the steps before the first run ---------- */
// Nothing is simulated until somebody has gone through these. They use the same controls as the menus on top of the page.
const wiz = { on: false, at: 0, far: 0 };
function suit() { const I = INDUSTRY[S.industry]; S.rules.fastBy = I.fastBy; S.goal = 'balanced'; }
const kindOfCompany = k => Object.keys(INDUSTRY).find(i => INDUSTRY[i].sample === k);
function chooseIndustry(k) {
  const was = S.industry; S.industry = k; if (was !== k) suit();
  if (wiz.on) { if (was !== k && S.sample) { S.data = null; S.sample = false; wiz.far = 1; } return go(1); }
  if (was === k) return closePop(); if (S.sample) return company(INDUSTRY[k].sample); drawPop(); replan(true);
}
const industryIcon = k => `<svg viewBox="0 0 48 40" aria-hidden="true">${{ ecom: '<path d="M7 15l9-5 9 5v11l-9 5-9-5z"/><path d="M7 15l9 5 9-5M16 20v11"/><path d="M30 23l6-3 6 3v7l-6 3-6-3z"/><path d="M30 23l6 3 6-3M36 26v7"/>', grocery: '<path d="M8 32h32M11 32v3M24 32v3M37 32v3"/><path d="M10 21h9v11h-9zM19 21h10v11H19zM29 21h9v11h-9zM14 10h10v11H14zM24 10h10v11H24z"/>', goods: '<path d="M6 35V7M42 35V7M6 20h36M6 33h36"/><path d="M10 11h8v9h-8zM20 13h7v7h-7zM30 10h8v10h-8zM10 25h10v8H10zM23 24h8v9h-8z"/>' }[k]}</svg>`;
const industryCards = () => `<div class="industries">${Object.entries(INDUSTRY).map(([k, I]) => `<button class="choice" data-industry="${k}" aria-pressed="${S.industry === k}">${industryIcon(k)}<b>${I.name}</b><span>${I.about}</span><em>Fast means: ${E.FAST[I.fastBy].name.toLowerCase()}</em><span>${I.how}</span></button>`).join('')}</div>`;
const ask2 = () => S.data ? '' : 'Choose a company or your own files to go on.';
function dataStep() {
  const I = INDUSTRY[S.industry], C = SAMPLE.COMPANIES[I.sample], d = S.data, own = d && !S.sample && !d.real;
  return `<div class="industries two"><button class="choice" data-do="upload" aria-pressed="${!!own}"><b>Use my own data</b><span>One order export is enough: date, order, item and quantity. With the slot of every line it can also show what to move. Nothing leaves your browser.</span></button><button class="choice" data-sample="${I.sample}" aria-pressed="${S.sample === I.sample && !S.size}"><b>Use sample data</b><span>${C.title}, made up. ${C.about}</span></button></div>
    ${d ? `<div class="loaded"><h3>${esc(d.name)}</h3>${facts()}</div><h3>What do you want to plan?</h3><div class="industries two">${POPS.start()}</div>` : ''}
    <details ${S.size || d && d.real ? 'open' : ''}><summary>No file at hand?</summary>${I.sample === 'shop' ? `<button class="choice" data-real aria-pressed="${!!(d && d.real)}"><b>Real orders of a UK gift shop</b><span>2,401 items and 783 orders from a public data set. Its slots are not known, so it plans an empty building.</span></button>` : ''}${sizeForm(S.sample || I.sample)}</details>`;
}
function facts() { const d = S.data, days = new Set(d.orders.map(o => o.day)).size, lines = d.orders.reduce((a, o) => a + o.lines.length, 0), units = d.orders.reduce((a, o) => a + o.lines.reduce((x, l) => x + l[1], 0), 0); return `<dl class="facts">${[['Products', fmt(d.items.length)], ['Orders a day', fmt(d.orders.length / days)], ['Lines in an order', fmt(lines / d.orders.length, 1)], ['Units in a line', fmt(units / lines, 1)], ['Days of orders', fmt(days)]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`; }
const slotsNow = () => S.data.slots ? S.data.slots.length : slotCount(S.building);
const STEPS = [
  { name: 'Industry', title: 'What kind of warehouse is it?', text: 'Pre-Slot works out where every product should sit, so that fast movers are by the doors and people walk less. What counts as fast depends on what you ship, so start here.', body: industryCards, ok: () => !!S.industry, sum: () => INDUSTRY[S.industry].name },
  { name: 'Your data', title: 'Which products and orders?', text: 'Bring your own, or look around with a made-up company like yours.', body: dataStep, ok: () => !!S.data, sum: () => `${S.data.name}, ${S.start === 'today' ? "starting from today's slots" : 'planning an empty building'}` },
  { name: 'Building', title: 'What does the building look like?', text: 'Set the aisles and where the doors and packing are. The drawing follows along.', body: () => POPS.building(), side: true, sum: () => `${plural(slotsNow(), 'slot')} in ${plural(aislesOf().length, 'aisle')}, doors: ${where(S.building.depot).toLowerCase()}` },
  { name: 'Racks', title: 'Which racks do you want to try?', text: 'Keep what you have, or give some aisles another kind of rack. Press 3D above the drawing to see what they look like.', body: () => rackPane(), side: true, three: true, sum: () => { const n = Object.keys(S.racks).length; return n ? `${plural(n, 'aisle')} with new racks` : countOf(kindsNow()).map(([t]) => E.TYPES[t].name.toLowerCase()).join(', ').replace(/^./, c => c.toUpperCase()); } },
  { name: 'Strategy', title: 'What should sit closest to the doors?', text: 'This decides which products count as fast movers and what matters most when two products want the same slot.', body: () => POPS.goal() + '<h3>Rules to keep</h3>' + ruleTicks(), side: true, sum: () => `Fast by ${E.FAST[S.rules.fastBy].name.toLowerCase()}, ${E.GOALS[S.goal].name.toLowerCase()}` },
  { name: 'People', title: 'Who picks, and how?', text: 'The crew works the same orders on both plans, so this sets how long the day is and what an hour costs.', body: () => field('rules.wage', `Labor cost, ${U.mark} an hour`, 1, 200, 1, '', 'money') + POPS.crew(), side: true, sum: () => `${plural(S.rules.pickers, 'picker')}, ${plural(S.rules.ordersPerTrip, 'order')} at a time, ${S.rules.method === 'zones' ? 'in zones' : 'whole building'}, ${U.price(S.rules.wage)} an hour` },
  { name: 'Run', title: 'Ready to run', text: 'Check the setup, then run a full day on both floors. You can change everything again afterwards.', body: runStep, side: true, sum: () => '' },
];
function runStep() { const short = slotsNow() < S.data.items.length; return `<dl class="check2">${STEPS.slice(0, -1).map((s, i) => `<div><dt>${s.name}</dt><dd>${esc(s.sum())}</dd><button class="link" data-step="${i}">Change</button></div>`).join('')}</dl>${short ? `<p class="warn">There are ${fmt(S.data.items.length)} products and only ${fmt(slotsNow())} slots, so some products will have no place.</p>` : ''}<h3>What you get</h3><ul class="says"><li>A heatmap of the floor as it is and as it should be</li><li>The moves worth making, best first, with cost and payback</li><li>A business case to print or open in Excel</li><li>An analysis of your products: ABC segments, categories and how they move</li></ul>`; }
function drawWiz() {
  const s = STEPS[wiz.at], body = $('#wizBody'), side = !!s.side; document.body.classList.toggle('sided', side); $('#wizSteps').innerHTML = STEPS.map((x, i) => `<li><button data-step="${i}" ${i > wiz.far ? 'disabled' : ''} ${i === wiz.at ? 'aria-current="step"' : ''} class="${i < wiz.at ? 'done' : ''}"><i>${i < wiz.at ? '✓' : i + 1}</i>${x.name}</button></li>`).join('');
  $('#wizTitle').textContent = s.title; $('#wizText').textContent = s.text; body.innerHTML = s.body(); drawWizSide();
}
function drawWizSide() {
  const s = STEPS[wiz.at], last = wiz.at === STEPS.length - 1, ok = !s.ok || s.ok(); $('#wizBack').hidden = !wiz.at; $('#wizNext').textContent = last ? 'Run the simulation' : 'Next'; $('#wizNext').disabled = !ok; $('#wizSkip').hidden = last || wiz.at < 2; $('#wizHint').textContent = ok ? '' : wiz.at ? ask2() : 'Choose one to go on.'; if (s.side) drawLook();
}
function go(i) { wiz.at = Math.max(0, Math.min(STEPS.length - 1, i)); wiz.far = Math.max(wiz.far, wiz.at); if (S.data && STEPS[wiz.at].side) preview(); if (wiz.at < 2) setDim('2d'); drawWiz(); scrollTo(0, 0); $('#wizTitle').focus({ preventScroll: true }); }
// From the strategy on, the drawing shows how fast today's slots move, counted the way the reader just chose.
const warm = () => wiz.on && wiz.at > 3 && S.start === 'today' && !!S.data;
function openWiz(at = 0) {
  if (stopNo >= 0) endTour(); closePop(); if (hunting) hunting.end(); if (trying) enough = true; if (busy) hire(); clearTimeout(planTimer); working(null); S.plan = S.look = null; S.item = null; S.placing = null; S.manual = []; S.page = 'sim'; drawCard(); hideTip();
  wiz.on = true; pane = '#wizBody'; document.body.classList.add('wiz'); document.body.classList.remove('data'); $('#wizard').hidden = false; if (S.data) wiz.far = STEPS.length - 1; go(at);
}
function leaveWiz() { if (!wiz.on) return; wiz.on = false; pane = '#pop'; document.body.classList.remove('wiz', 'sided'); $('#wizard').hidden = true; $('#wizBody').innerHTML = ''; setDim('2d'); }
function begin() { if (!S.data) return; leaveWiz(); S.t = 600; S.playing = !matchMedia('(prefers-reduced-motion: reduce)').matches; S.color = 'speed'; drawPlay(); drawSetup(); preview(); drawLegend(); drawPage(); scrollTo(0, 0); working('Working out the plan…'); doPlan(false); }
$('#wizard').addEventListener('click', e => { const b = e.target.closest('[data-step]'); if (b) go(+b.dataset.step); });
$('#wizNext').addEventListener('click', () => { if (wiz.at === STEPS.length - 1) begin(); else go(wiz.at + 1); });
$('#wizBack').addEventListener('click', () => go(wiz.at - 1)); $('#wizSkip').addEventListener('click', () => go(STEPS.length - 1)); $('#openSetup').addEventListener('click', () => openWiz(0));

/* ---------- what the colors mean ---------- */
const COLORBY = { speed: ['Fast and slow movers', 'The darker a slot, the faster its product moves.'], rack: ['Kind of rack', 'Which racks stand where.'], moves: ['What moves', 'Products that change their slot in the new plan.'], reach: ['Reach', 'Which picks are easy and which need a bend or a stretch.'], refill: ['Refills', 'The darker a slot, the more often it has to be filled up.'], family: ['One category', 'Where the products of one category sit.'], steps: ['Where people walk', 'The darker the aisle, the more steps.'] };
const colorPane = () => Object.entries(COLORBY).map(([k, [n, t]]) => `<button class="choice" data-color="${k}" aria-pressed="${S.color === k}"><b>${n}</b><span>${t}</span></button>`).join('');
const moving = s => { const [l, u] = S.plan.perItem[s], by = S.rules.fastBy, v = moved(s, l, u), n = x => fmt(x, x < 10 ? x < 1 ? 2 : 1 : 0); return by === 'picks' ? `${n(l)} picks` : `${n(v)} ${by}, ${n(l)} picks`; };
const classAt = s => { const c = analysis(S.rules.fastBy).rows[s].cls; return c === '-' ? '' : `, segment ${c}`; };
// The share of what moves that sits in the third of the slots closest to the doors.
function nearDoor(i) { const near = nearness(i).v; let all = 0, close = 0; S.plan.perItem.forEach(([l, u], s) => { const at = S.at[i][s]; if (at < 0) return; const v = moved(s, l, u); all += v; if (near[at] < 1 / 3) close += v; }); return all ? close / all : 0; }
function drawLook() {
  const el = $('#look'); if (wiz.on) { const d3 = S.dim === '3d'; el.innerHTML = !S.data ? '' : warm() ? `Your floor today. <b>Darker means faster moving</b>, counted in ${E.FAST[S.rules.fastBy].one}. ${d3 ? 'Drag to turn it.' : 'The doors are at the bottom, so dark squares belong there.'}` : `${d3 ? 'Your pick area in 3D' : 'Your pick area from above'}, colored by the kind of rack. ${d3 ? 'Drag to turn it.' : 'Every square is one slot, and the doors are at the bottom.'}`; return; }
  if (!S.look || !S.plan) { el.textContent = 'Your pick area from above. Every square is one slot.'; return; }
  const by = E.FAST[S.rules.fastBy].one, old = S.start === 'today' ? 'today' : 'in a simple ABC plan', T = {
    speed: () => `<b>Darker means faster moving</b>, counted in ${by}. ${S.dim === '3d' ? 'The doors are at the front, so dark goods belong there' : 'The doors are at the bottom, so dark squares belong there'}. The third of the slots closest to the doors handles <b>${pct(nearDoor(0))}</b> of all ${by} ${old} and <b>${pct(nearDoor(1))}</b> in the new plan.`,
    rack: () => 'Each color is a kind of rack. Switch to 3D to see what they look like.', moves: () => `Blue slots change in the new plan. ${S.plan.free ? '' : `${plural(S.n, 'move')} in all.`}`,
    reach: () => `Green picks are between knee and shoulder. Red ones are heavy and out of easy reach: ${fmt(S.look.today.heavyBad)} picks a day ${old}, ${fmt(S.look.plan.heavyBad)} in the new plan.`, refill: () => `Darker slots are refilled more often: ${fmt(S.look.today.refills)} refills a day ${old}, ${fmt(S.look.plan.refills)} in the new plan.`,
    family: () => 'Blue slots hold the category you choose on the right. Together they are quicker to pick and to put away in a store.', steps: () => 'The darker an aisle gets during the day, the more people walked there.' };
  el.innerHTML = `${S.dim === '3d' ? 'The same floor in 3D. Drag to turn it. ' : 'You are looking down on your pick area. Every square is one slot. '}${T[S.color]()}`;
}

/* ---------- the two pages ---------- */
function drawPage() { const data = S.page === 'data' && !wiz.on; document.body.classList.toggle('data', data); $('#pages').hidden = wiz.on; press('#pages', S.page); if (data) drawAnalytics(); }
$('#pages').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (stopNo >= 0) endTour(); closePop(); S.page = b.dataset.v; drawPage(); scrollTo(0, 0); });

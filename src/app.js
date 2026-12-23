/* The page: setup, live view, results. All the heavy work happens in the worker. */
(() => {
'use strict';
const E = PRESLOT, $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 0) => !isFinite(n) ? '–' : Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }), money = n => (n < 0 ? '−$' : '$') + fmt(Math.abs(n)), pct = v => Math.round(v * 100) + '%', copy = o => JSON.parse(JSON.stringify(o));
const plural = (n, w, many) => `${fmt(n)} ${Math.abs(n) === 1 ? w : many || w + 's'}`;
const SPEEDS = ['#123a70', '#1b5db0', '#338ced', '#84b9f3', '#dcebfd'], REFILLS = ['#4a2410', '#8a3f17', '#e76624', '#f59a68', '#fcd3bb'], REACH = { good: '#00a888', stretch: '#d28e05', heavy: '#eb6263' }, DIM = '#33373c', TODAY = '#d28e05', PLAN = '#338ced';
const START_CLOCK = 7 * 3600;

const S = { data: null, sample: true, start: 'today', building: copy(E.BUILDING), rules: copy(E.RULES), goal: 'balanced', growth: {}, volume: 100, saved: [], busy: null, locked: new Set(), manual: [], n: null, day: null,
  show: 'both', dim: '2d', color: 'speed', tab: 'moves', t: 600, speed: 60, playing: true, plan: null, look: null, B: null, item: null, hover: null, placing: null, q: '' };
if (matchMedia('(prefers-reduced-motion: reduce)').matches) S.playing = false;
if (innerWidth < 700) S.show = 'plan';

/* ---------- worker ---------- */
function helper() {
  const w = new Worker(URL.createObjectURL(new Blob([$('#engine').textContent], { type: 'text/javascript' }))), waiting = new Map(); let seq = 0;
  w.onmessage = e => { const m = e.data, q = waiting.get(m.id); if (!q) return; if (m.progress != null) { if (q.progress) q.progress(m.progress); return; } waiting.delete(m.id); if (m.ok) q.done(m); else q.fail(new Error(m.error)); };
  return { ask: (msg, progress) => new Promise((done, fail) => { const id = ++seq; waiting.set(id, { done, fail, progress }); w.postMessage({ ...msg, id }); }), end: () => { w.terminate(); waiting.clear(); } };
}
let worker = null, sent = null, busy = null;
function hire() { if (worker) worker.end(); sent = null; busy = null; worker = helper(); }
const ask = (msg, progress) => worker.ask(msg, progress);
const planOf = c => ({ cmd: 'plan', building: c.building, rules: { ...c.rules, weights: E.GOALS[c.goal].weights }, start: c.start, growth: c.growth, volume: c.volume, locked: [...c.locked] });
let planTimer = 0;
function replan(keepMoves) { clearTimeout(planTimer); planTimer = setTimeout(() => doPlan(keepMoves), 250); working('Working out the plan…'); }
async function doPlan(keepMoves) {
  if (busy) hire(); const token = busy = {};
  const share = keepMoves && S.plan && S.plan.steps.length ? S.n / S.plan.steps.length : 1, msg = planOf(S); if (sent !== S.data) { msg.data = S.data; sent = S.data; }
  try {
    const p = await ask(msg, k => { if (busy === token) working(`Working out the plan… ${plural(k, 'move')} so far`); }); if (busy !== token) return;
    const n = S.wantN != null ? Math.min(S.wantN, p.steps.length) : Math.round(p.steps.length * share), look = await ask({ cmd: 'look', n, manual: S.manual.filter(m => m[1] < p.slots.length), day: S.day }); if (busy !== token) return; busy = null;
    S.plan = p; S.n = n; S.wantN = null; S.B = E.building(p.slots, S.building.depot); S.lineRank = ranks(p.perItem.map(v => v[0])); S.placing = null; show(look); views.forEach(v => v && v.setBuilding(S.B)); drawSetup(); drawDays(); drawAll(); working(null);
  } catch (err) { if (busy === token) { busy = null; working(null); toast('The plan could not be worked out: ' + err.message); } }
}
let looking = false, again = false;
async function refresh() {
  if (!S.plan || busy) return; if (looking) { again = true; return; } looking = true;
  try { const p = S.plan, r = await ask({ cmd: 'look', n: S.n, manual: S.manual, day: S.day }); if (p === S.plan && !busy) { show(r); drawAll(); } } catch (err) { if (!/terminated/.test(err.message)) console.error(err); }
  looking = false; if (again) { again = false; refresh(); }
}
function show(look) { S.look = look; S.busy = null; S.manual = look.applied; S.day = look.day; S.stamp = (S.stamp || 0) + 1; index(); }
function ranks(v) { const s = v.filter(x => x > 0).sort((a, b) => a - b); return v.map(x => { if (!(x > 0)) return 0; let lo = 0, hi = s.length; while (lo < hi) { const m = lo + hi >> 1; if (s[m] < x) lo = m + 1; else hi = m; } return lo / s.length; }); }
// who sits in each slot, for both plans, and each item's numbers there
function index() {
  const { plan, look } = S, n = plan.slots.length; S.who = [new Int32Array(n).fill(-1), new Int32Array(n).fill(-1)]; const N = S.data.items.length; plan.base.forEach((l, s) => { if (l >= 0) S.who[0][l] = s % N; }); look.at.forEach((l, s) => { if (l >= 0) S.who[1][l] = s % N; });
  const cap = (s, l) => E.capacity(S.data.items[s], { type: plan.slots[l].type, w: plan.slots[l].w, d: plan.slots[l].d, h: plan.slots[l].h, maxW: plan.slots[l].maxW });
  S.facts = [plan.base, look.at].map(at => Array.from(at.subarray(0, N), (l, s) => { if (l < 0) return null; const q = plan.slots[l], c = Math.max(1, cap(s, l)) * (at[N + s] >= 0 ? 2 : 1), u = plan.perItem[s][1], z = q.z, r = S.rules, good = z >= r.goldenLow && z <= r.goldenHigh; return { cap: c, refill: u / (c * (q.type === 'pallet' ? 1 : .75)), good, heavy: S.data.items[s].wt >= r.heavyLb }; }));
}
const second = (at, s) => at[S.data.items.length + s], baseName = () => S.start === 'today' ? 'Today' : 'ABC plan';

/* ---------- live view ---------- */
const c2 = $('#c2'), c3 = $('#c3'), stage = $('#stage'), views = [VIEW2D.create(c2), null];
function sides() {
  const { look, plan } = S; if (!look) return []; const mk = i => { const sim = i ? look.simPlan : look.simToday; let lo = 0, hi = sim.picks.length / 4; while (lo < hi) { const m = lo + hi >> 1; if (sim.picks[m * 4] <= S.t) lo = m + 1; else hi = m; } if (!sim.sum) { let c = 0; sim.sum = [0]; for (let k = 0; k < sim.picks.length / 4; k++) sim.sum.push(c += sim.picks[k * 4 + 2]); sim.hints = []; }
    return { i, key: i + '.' + S.stamp, zones: plan.zones, title: i ? 'New plan' : baseName(), color: i ? PLAN : TODAY, sim, hints: sim.hints, value: S.t >= sim.end ? `All ${fmt(sim.lines)} lines picked by ${clock(sim.end)}` : `${fmt(sim.sum[lo])} of ${fmt(sim.lines)} lines picked` }; };
  return S.show === 'both' ? [mk(0), mk(1)] : [mk(S.show === 'plan' ? 1 : 0)];
}
function slotColor(l, side) {
  const i = side.i, s = S.who[i][l], pl = S.placing; if (pl && i === 1) return l === S.look.at[pl.item] ? '#ffffff' : pl.ok[l] ? '#338ced' : DIM; if (s < 0) return null; const f = S.facts[i][s];
  if (S.color === 'reach') return f.good ? REACH.good : f.heavy ? REACH.heavy : REACH.stretch;
  if (S.color === 'refill') return REFILLS[f.refill > 2 ? 4 : f.refill > 1 ? 3 : f.refill > .5 ? 2 : f.refill > .15 ? 1 : 0];
  if (S.color === 'steps') return '#2f3338';
  if (S.color === 'moves') return S.look.at[s] !== S.plan.base[s] || (i && second(S.look.at, s) === l && second(S.plan.base, s) !== l) ? '#6aabf1' : DIM;
  const r = S.lineRank[s]; return SPEEDS[r > .92 ? 4 : r > .78 ? 3 : r > .55 ? 2 : r > .25 ? 1 : 0];
}
const LEGENDS = {
  speed: `<span>Rarely <i class="ramp" style="width:80px;background:linear-gradient(90deg,${SPEEDS})"></i> often picked</span>`, refill: `<span>Rarely <i class="ramp" style="width:80px;background:linear-gradient(90deg,${REFILLS})"></i> twice a day or more</span>`,
  reach: `<span><i style="background:${REACH.good}"></i>Easy reach</span><span><i style="background:${REACH.stretch}"></i>Bend or stretch</span><span><i style="background:${REACH.heavy}"></i>Heavy, out of reach</span>`, moves: `<span><i style="background:#6aabf1"></i>Moves</span><span><i style="background:${DIM}"></i>Stays</span>`,
  steps: `<span>Few steps <i class="ramp" style="width:80px;background:linear-gradient(90deg,${VIEW2D.HEAT.slice(1)})"></i> many</span>` };
const drawLegend = () => { $('#legend').innerHTML = LEGENDS[S.color] + '<span><i class="dot" style="background:#fff"></i>Picker</span><span><i class="dot" style="background:#dc3c3d"></i>Waiting</span><span><i style="background:#9887ef"></i>Refill truck</span>' + (S.plan && S.plan.zones ? '<span><i style="background:#d2ab78"></i>Tote</span>' : ''); };
const clock = t => { const m = Math.floor((START_CLOCK + t) / 60), h = Math.floor(m / 60) % 24; return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const endTime = () => S.look ? Math.max(S.look.simToday.end, S.look.simPlan.end) + 60 : 1;
let last = 0, visible = true; new IntersectionObserver(e => { visible = e[0].isIntersecting; }).observe(stage);
function frame(now) {
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  if (S.look && visible && !document.hidden) {
    if (S.playing && !S.dragging) { S.t += dt * S.speed; if (S.t >= endTime()) { S.t = endTime(); S.playing = false; drawPlay(); } }
    const v = views[S.dim === '3d' ? 1 : 0]; if (v) v.draw(sides(), S.t, { key: S.color + (S.placing ? 'p' + S.placing.item : ''), color: slotColor, steps: S.color === 'steps', top: S.color === 'steps' ? Math.max(...[S.look.simToday, S.look.simPlan].map(s => VIEW2D.footsteps(S.B, s, s.steps ? s.steps.t : 0).top)) : 1, select: s => marks(s.i) });
    if (S.dim === '3d') drawLabels(); $('#clock').textContent = clock(S.t); if (!S.dragging) $('#time').value = S.t / endTime() * 1000;
  }
  requestAnimationFrame(frame);
}
function drawLabels() { const el = $('#labels'), v = sides(), stack = v.length === 2 && innerWidth < 700, k = v.map(s => s.title + s.value).join() + stack; if (el.dataset.k !== k) { el.dataset.k = k; el.className = stack ? 'stack' : ''; el.innerHTML = v.map(s => `<div><b><i style="background:${s.color}"></i>${s.title}</b><span>${s.value}</span></div>`).join(''); } }
function marks(i) { const out = [], at = i ? S.look.at : S.plan.base; if (S.item != null) for (const l of [at[S.item], second(at, S.item)]) if (l >= 0) out.push([l, '#ffffff']); if (S.hover && S.hover.item >= 0 && S.hover.item !== S.item && at[S.hover.item] >= 0) out.push([at[S.hover.item], '#ecebe8']); return out; }
function setDim(d) {
  if (d === '3d' && !views[1]) { try { views[1] = VIEW3D.create(c3); if (S.B) { c3.hidden = false; views[1].resize(); views[1].setBuilding(S.B); } } catch (e) { toast('This browser cannot show 3D.'); return; } }
  S.dim = d; if (d === '2d') unride(); else if (S.cam === 'ride') setCam('ride'); c2.hidden = d !== '2d'; c3.hidden = d !== '3d'; $('#cams').hidden = $('#labels').hidden = d !== '3d'; views[d === '3d' ? 1 : 0].resize(); press('#dim', d);
}
new ResizeObserver(() => { const v = views[S.dim === '3d' ? 1 : 0]; if (v) v.resize(); }).observe(stage);
const press = (id, v) => document.querySelectorAll(id + ' button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v));
const drawPlay = () => { const b = $('#play'); b.innerHTML = S.playing ? '<svg viewBox="0 0 14 14"><path d="M2 1h3.5v12H2zM8.500 1H12v12H8.500z"/></svg>' : '<svg viewBox="0 0 14 14"><path d="M3 1l10 6-10 6z"/></svg>'; b.setAttribute('aria-label', S.playing ? 'Pause' : 'Play'); };
function spot(e) { if (!S.look) return null; const r = stage.getBoundingClientRect(), v = views[S.dim === '3d' ? 1 : 0], n = S.show === 'both' ? 2 : 1, p = v.pick(e.clientX - r.left, e.clientY - r.top, n); if (!p) return null; const i = n === 2 ? p.side : S.show === 'plan' ? 1 : 0; return { ...p, i, item: p.slot >= 0 ? S.who[i][p.slot] : -1, x: e.clientX - r.left, y: e.clientY - r.top }; }
stage.addEventListener('pointermove', e => {
  if (e.target !== c2 && e.target !== c3 || e.pointerType === 'touch' || (S.dim === '3d' && e.buttons)) return hideTip(); const p = spot(e); S.hover = p; if (!p || p.slot < 0) return hideTip();
  const q = S.plan.slots[p.slot], tip = $('#tip'), s = p.item; tip.innerHTML = s < 0 ? `<b>Empty slot</b>${esc(q.id)} · ${E.TYPES[q.type].short}` : `<b>${esc(S.data.items[s].name)}</b>${esc(q.id)} · ${E.TYPES[q.type].short}<br>${fmt(S.plan.perItem[s][0], 1)} picks and ${fmt(S.facts[p.i][s].refill, 1)} refills a day`;
  tip.hidden = false; const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = Math.min(stage.clientWidth - w - 4, Math.max(4, p.x + 14)) + 'px'; tip.style.top = (p.y + h + 22 > stage.clientHeight ? p.y - h - 10 : p.y + 16) + 'px'; stage.style.cursor = 'pointer';
});
const hideTip = () => { $('#tip').hidden = true; S.hover = null; stage.style.cursor = ''; };
stage.addEventListener('pointerleave', hideTip);
let down = null; stage.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
stage.addEventListener('click', e => {
  if (e.target !== c2 && e.target !== c3) return; if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; const p = spot(e);
  if (S.placing) { if (p && p.slot >= 0 && p.i === 1) { if (S.placing.ok[p.slot]) { S.manual.push([S.placing.item, p.slot]); S.placing = null; refresh(); } else toast('That item cannot go there: size, weight, zone or lift height rules it out, or the item there cannot swap.'); } return; }
  S.item = p && p.item >= 0 ? p.item : null; S.cardLeft = p && p.x > stage.clientWidth / 2; drawCard();
});

/* ---------- the item card ---------- */
function drawCard() {
  const el = $('#card'), s = S.item; el.hidden = s == null; if (s == null) return; const it = S.data.items[s], a = S.plan.base[s], b = S.look.at[s], sl = S.plan.slots, [f0, f1] = [S.facts[0][s], S.facts[1][s]], moved = a !== b, done = S.plan.steps.slice(0, S.n), step = done.filter(m => !m.second && m.item === s || m.swap === s), extra = second(S.look.at, s), grown = done.find(m => m.second && m.item === s);
  const two = (x, y) => moved && x !== y ? `${x} → <b>${y}</b>` : y, own = step.find(m => !m.second && m.item === s), swap = !own && step.length;
  let why = ''; if (S.placing) why = '<p>Click a blue slot in the new plan to put it there.</p>';
  else if (S.manual.some(m => m[0] === s)) why = '<p>You placed this one yourself.</p>';
  else if (own) { const parts = [['walk', S.plan.zones ? 'walking and passing' : 'walking'], ['reach', 'reaching'], ['refill', 'refills'], ['wait', 'waiting']].map(([k, n]) => [own[k], n]).filter(v => Math.abs(v[0]) >= 3).sort((x, y) => Math.abs(y[0]) - Math.abs(x[0])); why = `<p>Move ${S.plan.steps.indexOf(own) + 1} on the list. It saves ${fmt(own.gain / 60, 1)} minutes a day: ${parts.map(([v, n]) => `${fmt(Math.abs(v) / 60, 1)} ${v > 0 ? 'less' : 'more'} ${n}`).join(', ')}.</p>`; }
  else if (swap) why = `<p>Moves to make room for ${esc(S.data.items[step[0].item].name)}.</p>`; else if (!S.plan.free) why = `<p>${S.locked.has(s) ? 'Locked where it is.' : 'Stays where it is. No move for it pays back in time.'}</p>`;
  if (grown && !S.placing) why = (own || swap ? why : '') + `<p>Sells fast enough to fill two slots. The second one saves ${fmt(grown.gain / 60, 1)} minutes a day of refills.</p>`;
  el.className = 'card' + (S.cardLeft ? ' left' : '');
  el.innerHTML = `<button class="x" data-a="close" aria-label="Close">×</button><h2>${esc(it.name)}</h2><p>${esc(it.id)} · ${esc(it.family)}</p><dl><dt>Slot</dt><dd>${a < 0 && b < 0 ? 'None fits' : two(a < 0 ? 'none' : esc(sl[a].id), b < 0 ? 'none' : esc(sl[b].id))}</dd>${extra >= 0 ? `<dt>Second slot</dt><dd><b>${esc(sl[extra].id)}</b></dd>` : ''}${f1 ? `<dt>Type</dt><dd>${two(f0 ? E.TYPES[sl[a].type].short : '', E.TYPES[sl[b].type].short)}</dd><dt>Picks a day</dt><dd>${fmt(S.plan.perItem[s][0], 1)}</dd><dt>Slot holds</dt><dd>${two(f0 ? fmt(f0.cap) : '', fmt(f1.cap))}</dd><dt>Refills a day</dt><dd>${two(f0 ? fmt(f0.refill, 1) : '', fmt(f1.refill, 1))}</dd>` : ''}<dt>Size and weight</dt><dd>${it.l.toFixed(1).replace('.0', '')} × ${it.w.toFixed(1).replace('.0', '')} × ${it.h.toFixed(1).replace('.0', '')} in, ${fmt(it.wt, it.wt % 1 ? 1 : 0)} lb</dd>${it.zone ? `<dt>Zone</dt><dd>${esc(it.zone)}</dd>` : ''}</dl>${why}
    <div class="acts">${S.placing ? '<button class="btn small" data-a="cancel">Cancel</button>' : `${extra >= 0 ? '' : '<button class="btn small" data-a="place">Try another slot</button>'}${S.plan.free ? '' : `<button class="btn small" data-a="lock">${S.locked.has(s) ? 'Unlock' : 'Never move it'}</button>`}${S.manual.some(m => m[0] === s) ? '<button class="btn small" data-a="undo">Undo my change</button>' : ''}`}</div>`;
}
$('#card').addEventListener('click', async e => {
  const a = e.target.closest('[data-a]'); if (!a) return; const s = S.item;
  if (a.dataset.a === 'close') { S.item = null; S.placing = null; drawCard(); } if (a.dataset.a === 'cancel') { S.placing = null; drawCard(); }
  if (a.dataset.a === 'place') { const r = await ask({ cmd: 'ask', item: s, at: S.look.at }); S.placing = { item: s, ok: r.ok }; if (S.show === 'today') setShow('plan'); S.cardLeft = S.show === 'both'; drawCard(); }
  if (a.dataset.a === 'lock') { if (S.locked.has(s)) S.locked.delete(s); else S.locked.add(s); drawCard(); replan(true); } if (a.dataset.a === 'undo') { S.manual = S.manual.filter(m => m[0] !== s); refresh(); }
});

/* ---------- setup ---------- */
const slotCount = b => b.order.reduce((a, t) => a + b.aisles[t] * b.bays * 2 * b.levels[t] * b.perLevel[t], 0);
const SETUP = {
  data: ['Your data', () => S.data.name], start: ['Starting point', () => S.start === 'today' ? "Today's slots" : 'Empty building'], building: ['Building', () => `${S.plan ? S.plan.slots.length.toLocaleString() : fmt(slotCount(S.building))} slots, ${S.plan ? S.B.aisles.length : ''} aisles`],
  goal: ['Goal', () => E.GOALS[S.goal].name], crew: ['Crew and demand', () => `${plural(S.rules.pickers, 'picker')}${S.rules.method === 'zones' ? ' in zones' : ''}${season() !== 'Normal' ? ', ' + season().toLowerCase() : ''}`], rules: ['Rules and costs', () => `$${S.rules.wage} an hour, ${[S.rules.keepHeavyLow, S.rules.separateAlikes, S.rules.heavyFirst, S.rules.secondSlots].filter(Boolean).length} rules on`],
};
let open = null;
function drawSetup() { $('#setup').innerHTML = Object.entries(SETUP).map(([k, [n, v]]) => `<button data-k="${k}" aria-haspopup="dialog" aria-expanded="${open === k}"><span>${n}</span><b>${esc(v())}</b></button>`).join(''); }
$('#setup').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (open === b.dataset.k) return closePop(); open = b.dataset.k; drawSetup(); drawPop(); const f = $('#pop').querySelector('button, input, select'); if (f) f.focus({ preventScroll: true }); });
function closePop() { if (!open) return; const k = open; open = null; $('#pop').hidden = true; drawSetup(); const b = $(`#setup [data-k=${k}]`); if (b && $('#pop').contains(document.activeElement)) b.focus(); }
const slide = (path, label, min, max, step, show, note) => { const v = get(path); return `<label class="row"><span>${label}</span><output>${show(v)}</output><input type="range" data-p="${path}" min="${min}" max="${max}" step="${step}" value="${v}">${note ? `<small>${note}</small>` : ''}</label>`; };
const field = (path, label, min, max, step, note) => `<label class="row"><span>${label}</span><input type="number" data-p="${path}" min="${min}" max="${max}" step="${step}" value="${get(path)}">${note ? `<small>${note}</small>` : ''}</label>`;
const tick = (path, label, note) => `<label class="check"><input type="checkbox" data-p="${path}" ${get(path) ? 'checked' : ''}><span><b>${label}</b>${note}</span></label>`;
const pickOne = (path, list) => list.map(([v, n, note]) => `<button class="choice" data-p="${path}" data-v="${v}" aria-pressed="${String(get(path)) === String(v)}"><b>${n}</b><span>${note}</span></button>`).join('');
const get = path => path.split('.').reduce((o, k) => o[k], S), put = (path, v) => { const ks = path.split('.'), k = ks.pop(); ks.reduce((o, x) => o[x], S)[k] = v; };
const SHOW = {}; const reg = (path, f) => { SHOW[path] = f; return f; };
const POPS = {
  data: () => { const d = S.data, days = new Set(d.orders.map(o => o.day)).size; return `<h3>${esc(d.name)}</h3><p>${plural(d.items.length, 'item')}, ${plural(d.orders.length, 'order')} over ${plural(days, 'day')}${d.slots ? `, ${plural(d.slots.length, 'slot')} from your file` : ''}.</p>${S.sample ? '<p style="margin-top:8px">This is a made-up distributor. Its slots were set by the sales of six months ago, so they have drifted.</p>' : ''}<div class="acts" style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap"><button class="btn primary" data-do="upload">Use my data</button>${S.sample ? '' : '<button class="btn" data-do="sample">Back to the sample</button>'}</div>`; },
  start: () => pickOne('start', [['today', "Today's slots", 'Keep what works and move only what pays back. Gives a ranked move list.'], ['empty', 'Empty building', 'A new site or a full reset. Places every item from scratch and compares with a simple ABC plan: fast movers nearest packing.']]),
  building: () => S.data.slots ? '<h3>Slots from your file</h3><p>The building comes from the Slots sheet you uploaded. Only the packing area can move.</p>' + slide('building.depot', 'Packing area', 0, 1, .05, reg('building.depot', where)) :
    `<p>${S.start === 'today' ? 'Items keep today\'s slot where it still exists. The rest get the best free one.' : 'Try a different mix and see what it does.'}</p><div class="grid4"><span></span><span>Aisles</span><span>Levels</span><span>Per bay</span>${['pallet', 'flow', 'shelf'].map(t => `<span>${E.TYPES[t].name.replace(' position', '').replace(' lane', '').replace(' slot', '')}</span>${[['aisles', t === 'pallet' ? 1 : 0, 14], ['levels', 1, t === 'pallet' ? 2 : 5], ['perLevel', 1, t === 'pallet' ? 2 : 4]].map(([k, a, b]) => `<input type="number" data-p="building.${k}.${t}" min="${a}" max="${b}" value="${S.building[k][t]}" aria-label="${E.TYPES[t].name}: ${k === 'perLevel' ? 'slots per level in a bay' : k}">`).join('')}`).join('')}</div>`
    + slide('building.bays', 'Bays along each aisle', 6, 30, 1, reg('building.bays', v => `${v} (${v * 8} ft)`)) + slide('building.depot', 'Packing area', 0, 1, .05, reg('building.depot', where)) + slide('building.hazmatBays', 'Hazmat bays at the back', 0, 8, 1, reg('building.hazmatBays', v => v)),
  goal: () => '<p>Every goal keeps all limits. It only changes what counts most when two slots compete.</p>' + pickOne('goal', Object.entries(E.GOALS).map(([k, g]) => [k, g.name, g.note])),
  crew: () => slide('rules.pickers', 'Pickers', 1, 30, 1, reg('rules.pickers', v => v)) + slide('rules.trucks', 'Refill trucks', 1, 10, 1, reg('rules.trucks', v => v)) + slide('rules.ordersPerTrip', 'Orders picked together', 1, 12, 1, reg('rules.ordersPerTrip', v => v)) + slide('rules.shiftHours', 'Shift length', 4, 12, .5, reg('rules.shiftHours', v => `${v} h`))
    + '<h3>How orders are picked</h3>' + pickOne('rules.method', [['cart', 'Cart, whole building', 'Each picker walks a few orders from start to finish.'], ['zones', 'Zones, pick and pass', 'Each picker keeps to a few aisles, and totes ride a conveyor from zone to zone. The day lasts as long as the busiest zone, so the plan also evens out the zones.']])
    + '<h3>How they walk</h3>' + pickOne('rules.routing', [['short', 'Shortest way', 'Walk through or turn back, whichever is shorter in each aisle.'], ['s', 'S-shape', 'Walk every aisle end to end.'], ['return', 'In and out', 'Always leave an aisle the way you came in.']])
    + '<h3>Demand outlook</h3><p>Plan for a season, a promotion or growth.</p>' + (S.sample ? `<div class="seg wrap" id="season">${SAMPLE.SEASONS.map(([n]) => `<button data-season="${n}" aria-pressed="${season() === n}">${n}</button>`).join('')}</div>` : '') + slide('volume', 'Order volume', 50, 250, 10, reg('volume', v => sign(v - 100))) + [...new Set(S.data.items.map(i => i.family))].slice(0, 14).map((f, i) => { FAM[i] = f; const v = S.growth[f] || 0; return `<label class="row"><span>${esc(f)}</span><output>${sign(v)}</output><input type="range" data-g="${i}" min="-80" max="200" step="10" value="${v}"></label>`; }).join(''),
  rules: () => tick('rules.keepHeavyLow', 'Keep heavy items low', `Items of ${S.rules.heavyLb} lb or more never go above ${S.rules.heavyMaxIn} in.`) + tick('rules.separateAlikes', 'Keep look-alikes apart', 'Items in the same look-alike group avoid sharing a bay.') + tick('rules.heavyFirst', 'Heavy first, fragile last', 'So orders are packed bottom up along the trip.') + tick('rules.secondSlots', 'Second slots for fast sellers', 'Busy lanes and shelves may take over the slot beside them.')
    + '<h3>Costs</h3>' + field('rules.wage', 'Labor cost, $ an hour', 1, 200, 1) + field('rules.daysYear', 'Working days a year', 1, 366, 1) + field('rules.horizonDays', 'A move must pay back within, days', 5, 1000, 5)
    + '<h3>Time standards</h3>' + field('rules.pickSec', 'Seconds for each line', 1, 120, .5) + field('rules.unitSec', 'Seconds for each unit', 0, 60, .1) + field('rules.reachSec', 'Extra to bend or stretch, seconds', 0, 60, .5) + field('rules.farReachSec', 'Extra for floor or overhead, seconds', 0, 60, .5) + field('rules.tripSec', 'Start and drop-off for each trip, seconds', 0, 900, 5) + (S.rules.method === 'zones' ? field('rules.passSec', 'Take a tote and pass it on, seconds', 0, 120, 1) : '')
    + field('rules.refillMin.pallet', 'Minutes to refill a pallet position', .1, 60, .1) + field('rules.refillMin.flow', 'Minutes to refill a flow lane', .1, 60, .1) + field('rules.refillMin.shelf', 'Minutes to refill a shelf slot', .1, 60, .1)
    + '<h3>Reach</h3>' + field('rules.goldenLow', 'Easy reach from, inches', 0, 80, 1) + field('rules.goldenHigh', 'Easy reach to, inches', 20, 100, 1) + field('rules.heavyLb', 'Heavy means, lb', 5, 200, 1) + '<p style="margin-top:12px"><button class="btn small" data-do="defaults">Back to the normal values</button></p>',
};
// The season on the sliders, by name when it is one of the sample's.
function season() { const g = Object.entries(S.growth).filter(x => x[1]), hit = SAMPLE.SEASONS.find(([, v, f]) => v === S.volume && g.length === Object.keys(f).length && g.every(([k, x]) => f[k] === x)); return hit && (S.sample || hit[0] === 'Normal') ? hit[0] : 'Demand changed'; }
const FAM = [], where = v => v < .2 ? 'Left' : v > .8 ? 'Right' : Math.abs(v - .5) < .06 ? 'Middle' : v < .5 ? 'Left of middle' : 'Right of middle', sign = v => v ? `${v > 0 ? '+' : '−'}${Math.abs(v)}%` : 'as is';
function drawPop() { const p = $('#pop'), b = $(`#setup [data-k=${open}]`); p.innerHTML = POPS[open](); p.setAttribute('aria-label', SETUP[open][0]); p.hidden = false; const r = b.getBoundingClientRect(); p.style.left = Math.max(12, Math.min(innerWidth - p.offsetWidth - 12, r.left)) + 'px'; p.style.top = r.bottom + scrollY + 'px'; }
$('#pop').addEventListener('input', e => {
  const t = e.target; if (t.dataset.g) { S.growth[FAM[t.dataset.g]] = +t.value; t.previousElementSibling.textContent = sign(+t.value); return replan(true); }
  const p = t.dataset.p; if (!p) return; if (t.type === 'checkbox') put(p, t.checked); else { const v = +t.value; if (t.value === '' || !isFinite(v) || v < +t.min || v > +t.max) { t.setAttribute('aria-invalid', 'true'); return; } t.removeAttribute('aria-invalid'); put(p, v); if (SHOW[p] && t.type === 'range') t.previousElementSibling.textContent = SHOW[p](v); }
  replan(true);
});
$('#pop').addEventListener('change', e => { const t = e.target; if (t.type === 'number' && t.getAttribute('aria-invalid')) { t.value = get(t.dataset.p); t.removeAttribute('aria-invalid'); toast(`Use a number from ${t.min} to ${t.max}.`); } });
$('#pop').addEventListener('click', e => {
  const c = e.target.closest('.choice'); if (c) { put(c.dataset.p, c.dataset.v); if (c.dataset.p === 'start') { S.manual = []; S.item = null; S.tab = 'moves'; } const y = $('#pop').scrollTop; drawPop(); $('#pop').scrollTop = y; const again = $(`#pop [data-v="${c.dataset.v}"][data-p="${c.dataset.p}"]`); if (again) again.focus({ preventScroll: true }); return replan(true); }
  const q = e.target.closest('[data-season]'); if (q) { const [, v, f] = SAMPLE.SEASONS.find(x => x[0] === q.dataset.season), y = $('#pop').scrollTop; S.volume = v; S.growth = { ...f }; drawPop(); $('#pop').scrollTop = y; $(`#pop [data-season="${q.dataset.season}"]`).focus({ preventScroll: true }); return replan(true); }
  const d = e.target.closest('[data-do]'); if (!d) return; if (d.dataset.do === 'upload') { closePop(); openUpload(); } if (d.dataset.do === 'sample') { closePop(); useData(SAMPLE.build(), true); } if (d.dataset.do === 'defaults') { S.rules = copy(E.RULES); drawPop(); replan(true); }
});
document.addEventListener('pointerdown', e => { if (open && !e.target.closest('#pop, #setup')) closePop(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#upload').open) { if (open) closePop(); else if (stopNo >= 0) endTour(); else if (S.placing) { S.placing = null; drawCard(); } else if (S.item != null) { S.item = null; drawCard(); } } });
addEventListener('resize', () => { if (open) drawPop(); });

/* ---------- results ---------- */
const HOURS = 3600;
function workOf(n) { let m = 0; for (let i = 0; i < n; i++) m += S.plan.steps[i].workMin; return m / 60; }
function savings() { const { today, plan } = S.look, day = today.cost - plan.cost, work = S.plan.free ? 0 : workOf(S.n) + S.manual.length * .25, cost = work * S.rules.wage; return { day, year: day * S.rules.daysYear, work, cost, days: day > 0 ? cost / day : Infinity }; }
function drawAmount() {
  const el = $('#amount'), p = S.plan, v = savings();
  if (p.free) { el.innerHTML = `<b>${fmt(S.look.plan.placed)} of ${fmt(S.data.items.length)} items placed</b><p class="wide">Compared with a simple ABC plan for the same building. Download the plan for the put-away list.${p.unplaced.length ? ` <span style="color:var(--bad)">${plural(p.unplaced.length, 'item has', 'items have')} no slot that fits.</span>` : ''}</p>`; return; }
  const N = p.steps.length; if (!N) { el.innerHTML = '<b>No move pays back in time</b><p class="wide">Today\'s slots already suit these orders. Allow a longer payback under Rules and costs to see more.</p>'; return; }
  if (!el.querySelector('input') || +el.dataset.n !== N) { el.dataset.n = N; el.innerHTML = `<div><b id="amtN"></b><p id="amtP"></p></div><input type="range" id="amt" min="0" max="${N}" aria-label="Moves to make, best first"><div class="seg" id="amtSet"><button data-v="shift">One shift of work</button><button data-v="half">Best quarter</button><button data-v="all">All that pay back</button></div>`; }
  $('#amt').value = S.n; $('#amtN').textContent = `${S.n === N ? 'All ' : ''}${plural(S.n, 'move')}`; const all = { shift: shiftMoves(), half: Math.round(N / 4), all: N }; document.querySelectorAll('#amtSet button').forEach(b => b.setAttribute('aria-pressed', all[b.dataset.v] === S.n));
  $('#amtP').textContent = S.n ? `${plural(v.work, 'hour')} of work, once, for ${money(v.cost)}. ${v.day > 0 ? `Paid back in ${plural(Math.max(1, Math.ceil(v.days)), 'working day')}.` : 'On the check days this does not pay back.'}` : 'Drag to choose how much to change. The best moves come first.';
}
function shiftMoves() { let m = 0, i = 0; for (; i < S.plan.steps.length; i++) { m += S.plan.steps[i].workMin; if (m > S.rules.shiftHours * 60) break; } return i; }
$('#amount').addEventListener('input', e => { if (e.target.id === 'amt') { S.n = +e.target.value; refresh(); } });
$('#amount').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { S.n = { shift: shiftMoves(), half: Math.round(S.plan.steps.length / 4), all: S.plan.steps.length }[b.dataset.v]; refresh(); } });
function drawTiles() {
  const { today: a, plan: b } = S.look, v = savings(), was = baseName().toLowerCase() === 'today' ? 'today' : 'with ABC', d = (x, y, low, unit = '') => { const c = x ? (y - x) / x : 0; return Math.abs(c) < .005 ? 'no change' : `<span style="display:inline;font-size:inherit" class="${(c < 0) === low ? 'up' : 'down'}">${c < 0 ? '−' : '+'}${fmt(Math.abs(c) * 100, Math.abs(c) < .1 ? 1 : 0)}%</span>${unit}`; };
  const tile = (n, val, sub) => `<div class="tile"><span>${n}</span><b>${val}</b><small>${sub}</small></div>`;
  $('#tiles').innerHTML = tile('Saved a year', money(Math.round(v.year / 100) * 100), v.cost ? `${money(v.cost)} once to move` : S.plan.free ? 'against the ABC plan' : 'no moves yet') + tile('Labor a day', `${fmt(b.total / HOURS, 1)} h`, `${fmt(a.total / HOURS, 1)} h ${was}, ${d(a.total, b.total, true)}`) + tile('Lines per picker hour', fmt(b.rate), `${fmt(a.rate)} ${was}, ${d(a.rate, b.rate, false)}`) + tile('Walking per line', `${fmt(b.walkFeet / b.lines)} ft`, `${fmt(a.walkFeet / a.lines)} ft ${was}, ${d(a.walkFeet, b.walkFeet, true)}`) + tile('Refills a day', fmt(b.refills), `${fmt(a.refills)} ${was}, ${d(a.refills, b.refills, true)}`) + tile('Picks in easy reach', pct(b.golden), `${pct(a.golden)} ${was}`);
}
const TABS = { moves: 'Moves', labor: 'Labor', reach: 'Reach', refills: 'Refills and fit', traffic: 'Aisle traffic', busy: 'Busy days', compare: 'Compare plans', items: 'All items' };
function drawTabs() { $('#tabs').innerHTML = Object.entries(TABS).map(([k, n]) => `<button role="tab" data-v="${k}" aria-selected="${k === S.tab}">${k === 'moves' && S.plan && S.plan.free ? 'Put-away' : k === 'traffic' && S.plan && S.plan.zones ? 'Zone balance' : k === 'compare' && S.saved.length ? `${n} (${S.saved.length})` : n}</button>`).join(''); }
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { S.tab = b.dataset.v; drawTabs(); drawTab(); } });
const slotName = l => l < 0 ? '–' : esc(S.plan.slots[l].id), itemRow = (s, cells) => `<tr class="go" data-s="${s}"><td class="name">${esc(S.data.items[s].name)} <small>${esc(S.data.items[s].id)}</small></td>${cells}</tr>`;
const PANES = {
  moves() {
    const p = S.plan; if (p.free) { const list = [...S.look.at].map((l, s) => [l, s % S.data.items.length]).filter(x => x[0] >= 0).sort((x, y) => x[0] - y[0]); return `<h2>Put-away list, in aisle order</h2><p class="lead">The first 200 of ${fmt(list.length)}. The download has them all.</p><div class="scroll"><table><tr><th>Item</th><th>Slot</th><th>Type</th><th class="num">Picks a day</th><th class="num">Slot holds</th></tr>${list.slice(0, 200).map(([l, s]) => itemRow(s, `<td>${slotName(l)}</td><td>${E.TYPES[p.slots[l].type].short}</td><td class="num">${fmt(p.perItem[s][0], 1)}</td><td class="num">${fmt(S.facts[1][s].cap)}</td>`)).join('')}</table></div>`; }
    const act = p.steps.slice(0, S.n); return `<div class="two"><div><h2>The first moves do the most</h2><p class="lead">${p.unseen ? `Checked on ${plural(p.check.length, 'day')} of orders the plan never saw.` : 'Checked on the same orders the plan was made from.'}</p>${CHARTS.curve()}</div><div><h2>Do them in this order</h2><p class="lead">Each move is possible once the ones above it are done.${S.manual.length ? ` Your own ${plural(S.manual.length, 'change')} come on top.` : ''}</p>${act.length ? `<div class="scroll"><table><tr><th class="num">#</th><th>Item</th><th>From</th><th>To</th><th>Who was there</th><th class="num">Saves, min a day</th></tr>${act.slice(0, 200).map((m, i) => `<tr class="go" data-s="${m.item}"><td class="num">${i + 1}</td><td class="name">${esc(S.data.items[m.item].name)}</td><td>${m.second ? '<small>also takes</small>' : slotName(m.from)}</td><td>${slotName(m.to)}</td><td class="name">${m.swap >= 0 ? esc(S.data.items[m.swap].name) + (m.second ? ` <small>to ${slotName(m.swapTo)}</small>` : '') : '<small>empty slot</small>'}</td><td class="num">${fmt(m.gain / 60, 1)}</td></tr>`).join('')}</table></div>${act.length > 200 ? `<p class="hint">Showing 200 of ${fmt(act.length)}. The download has them all.</p>` : ''}` : '<p class="lead">No moves chosen yet. Drag the slider above.</p>'}</div></div>`;
  },
  labor: () => `<div class="two even"><div><h2>Where the hours go</h2><p class="lead">Hours of work on an average day, picking and refilling together.</p>${CHARTS.pairs([['Picking', 'base'], ['Walking', 'walk'], ['Refilling', 'refill'], ['Bending and stretching', 'reach'], ['Waiting', 'wait'], ...(S.plan.zones ? [['Passing totes on', 'pass']] : [])].map(([n, k]) => [n, S.look.today.sec[k] / HOURS, S.look.plan.sec[k] / HOURS]), v => `${fmt(v, 1)} h`)}</div><div><h2>The simulated day</h2><p class="lead">${plural(S.rules.pickers, 'picker')} and ${plural(S.rules.trucks, 'refill truck')} working the orders of ${dayName(S.day)}.</p>${simTable()}</div></div>`,
  reach: () => { const { today: a, plan: b } = S.look, L = a.lines, M = b.lines; return `<div class="two even"><div><h2>How far people reach</h2><p class="lead">Share of picks by height. Easy reach is ${S.rules.goldenLow} to ${S.rules.goldenHigh} inches off the floor.</p>${CHARTS.pairs([['Easy reach', a.bands.good / L * 100, b.bands.good / M * 100], ['Bend or stretch', a.bands.stretch / L * 100, b.bands.stretch / M * 100], ['Floor or overhead', a.bands.far / L * 100, b.bands.far / M * 100]], v => `${fmt(v)}%`)}</div><div><h2>Heavy items out of easy reach</h2><p class="lead">Picks a day of ${S.rules.heavyLb} lb or more, below or above easy reach: ${fmt(b.heavyBad)} in the new plan, ${fmt(a.heavyBad)} ${S.start === 'today' ? 'today' : 'with ABC'}.</p>${list(1, s => S.facts[1][s] && S.facts[1][s].heavy && !S.facts[1][s].good && S.plan.perItem[s][0] > 0, s => S.plan.perItem[s][0], [['Slot', s => slotName(S.look.at[s])], ['Weight', s => `${fmt(S.data.items[s].wt)} lb`, 1], ['Height', s => `${fmt(S.plan.slots[S.look.at[s]].z)} in`, 1], ['Picks a day', s => fmt(S.plan.perItem[s][0], 1), 1]], 'No heavy item is out of easy reach.')}</div></div>`; },
  refills: () => { const { today: a, plan: b } = S.look, ty = { pallet: 'Pallet', flow: 'Carton flow', shelf: 'Shelf' }; return `<div class="two even"><div><h2>Refills by slot type</h2><p class="lead">Trips a day to restock, from what each slot really holds.</p>${CHARTS.pairs(Object.keys(ty).filter(k => a.linesType[k] || b.linesType[k]).map(k => [ty[k], a.refillType[k], b.refillType[k]]), v => fmt(v))}</div><div><h2>Items refilled more than once a day</h2><p class="lead">${b.wide ? `${plural(b.wide, 'item has', 'items have')} a second slot already. ` : ''}For the pallet items here, ship large orders straight from reserve.</p>${list(1, s => S.facts[1][s] && S.facts[1][s].refill > 1, s => S.facts[1][s].refill, [['Slot', s => slotName(S.look.at[s])], ['Units a day', s => fmt(S.plan.perItem[s][1]), 1], ['Slot holds', s => fmt(S.facts[1][s].cap), 1], ['Refills a day', s => fmt(S.facts[1][s].refill, 1), 1]], 'No item needs more than one refill a day.')}</div></div>`; },
  traffic: () => S.plan.zones ? zonePane() : `<h2>Picks a day in each aisle</h2><p class="lead">Fast movers packed into one aisle save steps until pickers start to queue. In the simulated day they wait ${fmt(S.look.simPlan.wait / 60)} minutes in the new plan, against ${fmt(S.look.simToday.wait / 60)} ${S.start === 'today' ? 'today' : 'with ABC'}.</p>${CHARTS.aisles()}`,
  busy: () => busyPane(),
  compare: () => comparePane(),
  items() { const q = S.q.toLowerCase(), all = S.data.items.map((_, s) => s).filter(s => !q || (S.data.items[s].name + ' ' + S.data.items[s].id + ' ' + S.data.items[s].family).toLowerCase().includes(q) || slotName(S.look.at[s]).toLowerCase().includes(q)).sort((x, y) => S.plan.perItem[y][0] - S.plan.perItem[x][0]); return `<div class="tools"><input type="search" id="q" placeholder="Find an item, family or slot" value="${esc(S.q)}" aria-label="Find an item, family or slot"><span class="hint">${plural(all.length, 'item')}, most picked first</span></div><div class="scroll"><table><tr><th>Item</th><th>Family</th><th class="num">Picks a day</th><th>${baseName()}</th><th>New plan</th><th>Type</th><th class="num">Refills a day</th></tr>${all.slice(0, 200).map(s => itemRow(s, `<td>${esc(S.data.items[s].family)}</td><td class="num">${fmt(S.plan.perItem[s][0], 1)}</td><td>${slotName(S.plan.base[s])}</td><td>${S.look.at[s] === S.plan.base[s] ? '<small>stays</small>' : slotName(S.look.at[s])}</td><td>${S.look.at[s] < 0 ? '–' : E.TYPES[S.plan.slots[S.look.at[s]].type].short}</td><td class="num">${S.facts[1][s] ? fmt(S.facts[1][s].refill, 1) : '–'}</td>`)).join('')}</table></div>`; },
};
const list = (i, keep, by, cols, none) => { const r = S.data.items.map((_, s) => s).filter(keep).sort((a, b) => by(b) - by(a)); return r.length ? `<div class="scroll" style="max-height:230px"><table><tr><th>Item</th>${cols.map(c => `<th class="${c[2] ? 'num' : ''}">${c[0]}</th>`).join('')}</tr>${r.slice(0, 100).map(s => itemRow(s, cols.map(c => `<td class="${c[2] ? 'num' : ''}">${c[1](s)}</td>`).join(''))).join('')}</table></div>` : `<p class="lead">${none}</p>`; };
function simTable() { const a = S.look.simToday, b = S.look.simPlan, rows = [['Last order picked', clock(a.end), clock(b.end)], ['Lines per picker hour', fmt(a.rate), fmt(b.rate)], ['Hours walking', fmt(a.walk / HOURS, 1), fmt(b.walk / HOURS, 1)], S.plan.zones ? ['Hours waiting for totes', fmt(a.wait / HOURS, 1), fmt(b.wait / HOURS, 1)] : ['Minutes waiting for a bay', fmt(a.wait / 60), fmt(b.wait / 60)], ['Refills done', fmt(a.refills), fmt(b.refills)], ['Picks from a slot that had run dry', fmt(a.shorts), fmt(b.shorts)]]; return `<table><tr><th></th><th class="num">${baseName()}</th><th class="num">New plan</th></tr>${rows.map(r => `<tr><td>${r[0]}</td><td class="num">${r[1]}</td><td class="num">${r[2]}</td></tr>`).join('')}</table>`; }
const tipAttr = t => `data-tip="${esc(t)}"`;
const CHARTS = {
  keys: () => `<div class="keys"><span><i style="background:${TODAY}"></i>${baseName()}</span><span><i style="background:${PLAN}"></i>New plan</span></div>`,
  pairs(rows, show) { const W = 620, L = 158, R = 64, h = 42, max = Math.max(1e-9, ...rows.flatMap(r => [r[1], r[2]])), x = v => Math.max(0, v / max * (W - L - R)); return CHARTS.keys() + `<svg class="chart" viewBox="0 0 ${W} ${rows.length * h}" role="img" aria-label="${esc(rows.map(r => `${r[0]}: ${show(r[1])} ${baseName()}, ${show(r[2])} new plan`).join('; '))}">${rows.map((r, i) => { const y = i * h + 6, bar = (v, dy, c) => `<path d="M${L} ${y + dy}h${Math.max(1, x(v) - 3)}q3 0 3 3v7q0 3 -3 3h-${Math.max(1, x(v) - 3)}z" fill="${c}"/><text class="v" x="${L + x(v) + 8}" y="${y + dy + 10.500}">${show(v)}</text>`; return `<g><text x="${L - 10}" y="${y + 19}" text-anchor="end" class="v">${r[0]}</text>${bar(r[1], 0, TODAY)}${bar(r[2], 15, PLAN)}</g>`; }).join('')}</svg>`; },
  curve() {
    const c = S.plan.curve, W = 560, H = 235, L = 44, R = 12, T = 12, B = 34, N = c[c.length - 1].n || 1, val = p => p.saved / HOURS * S.rules.wage, max = Math.max(1, ...c.map(val)) * 1.08, x = n => L + n / N * (W - L - R), y = v => H - B - Math.max(0, v) / max * (H - T - B), step = nice(max / 5);
    const pts = c.map(p => [x(p.n), y(val(p))]), i = c.findIndex(p => p.n >= S.n), a = c[Math.max(0, i - 1)], b = c[i < 0 ? c.length - 1 : i], f = b.n > a.n ? (S.n - a.n) / (b.n - a.n) : 0, now = val(a) + (val(b) - val(a)) * f; let g = ''; for (let v = 0; v <= max; v += step) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(255,255,255,.08)"/><text x="${L - 7}" y="${y(v) + 4}" text-anchor="end">$${fmt(v)}</text>`;
    const xs = nice(N / 4); for (let n = 0; n <= N; n += xs) g += `<text x="${x(n)}" y="${H - B + 17}" text-anchor="middle">${fmt(n)}</text>`;
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Dollars saved a day by number of moves">${g}<text x="${(L + W - R) / 2}" y="${H - 1}" text-anchor="middle">Moves made</text><polyline points="${pts.map(p => p.join()).join(' ')}" fill="none" stroke="${PLAN}" stroke-width="2" stroke-linejoin="round"/><line x1="${x(S.n)}" x2="${x(S.n)}" y1="${T}" y2="${H - B}" stroke="rgba(255,255,255,.3)" stroke-dasharray="3 3"/><circle cx="${x(S.n)}" cy="${y(now)}" r="5" fill="${PLAN}" stroke="#141518" stroke-width="2"/><text class="v" x="${x(S.n) + (S.n > N * .7 ? -9 : 9)}" y="${y(now) + 20}" text-anchor="${S.n > N * .7 ? 'end' : 'start'}">${money(now)} a day</text>${c.map((p, k) => { const x0 = k ? (x(c[k - 1].n) + x(p.n)) / 2 : L, x1 = k < c.length - 1 ? (x(c[k + 1].n) + x(p.n)) / 2 : W - R; return `<rect class="hit" x="${x0}" y="${T}" width="${Math.max(1, x1 - x0)}" height="${H - T - B}" data-n="${p.n}" style="cursor:pointer" ${tipAttr(`${plural(p.n, 'move')}, ${plural(p.hours, 'hour')} of work: saves ${money(val(p))} a day`)}/>`; }).join('')}</svg>`;
  },
  finish(b) {   // when the last order is done, by orders in the day
    const W = 620, H = 235, L = 52, R = 84, T = 12, B = 36, xs = b.rows.map(r => r[0].orders), x0 = xs[0], x1 = xs[xs.length - 1], shift = S.rules.shiftHours * HOURS, all = b.rows.flatMap(r => [r[0].end, r[1].end]), lo = Math.floor(Math.min(...all, shift) / HOURS - .5) * HOURS, hi = Math.ceil(Math.max(...all, shift) / HOURS + .3) * HOURS, x = v => L + (v - x0) / Math.max(1, x1 - x0) * (W - L - R), y = v => H - B - (v - lo) / (hi - lo) * (H - T - B), hr = Math.max(1, Math.ceil((hi - lo) / HOURS / 6)); let g = '';
    for (let v = lo; v <= hi; v += hr * HOURS) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(255,255,255,.08)"/><text x="${L - 7}" y="${y(v) + 4}" text-anchor="end">${clock(v).replace(':00', '')}</text>`; for (const v of xs) g += `<text x="${x(v)}" y="${H - B + 17}" text-anchor="middle">${fmt(v)}</text>`;
    const line = (i, c) => `<polyline points="${b.rows.map(r => `${x(r[i].orders)},${y(r[i].end)}`).join(' ')}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"/>${b.rows.map(r => `<circle cx="${x(r[i].orders)}" cy="${y(r[i].end)}" r="4" fill="${c}" stroke="#141518" stroke-width="2"/>`).join('')}`;
    return CHARTS.keys() + `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="When the last order is picked, by orders in the day">${g}<line x1="${L}" x2="${W - R}" y1="${y(shift)}" y2="${y(shift)}" stroke="#ecebe8" stroke-dasharray="5 4" opacity=".6"/><text class="v" x="${W - R + 8}" y="${y(shift) + 4}">Shift ends</text>${line(0, TODAY)}${line(1, PLAN)}<text x="${(L + W - R) / 2}" y="${H - 2}" text-anchor="middle">Orders in the day, and when the last one is picked</text>${b.rows.map((r, k) => { const a = k ? (x(xs[k - 1]) + x(xs[k])) / 2 : L, z = k < xs.length - 1 ? (x(xs[k + 1]) + x(xs[k])) / 2 : W - R; return `<rect class="hit" x="${a}" y="${T}" width="${Math.max(1, z - a)}" height="${H - T - B}" ${tipAttr(`${fmt(r[0].orders)} orders: done at ${clock(r[0].end)} ${S.start === 'today' ? "with today's slots" : 'with ABC'}, ${clock(r[1].end)} in the new plan`)}/>`; }).join('')}</svg>`;
  },
  aisles() {
    const A = S.B.aisles, a = S.look.today.aisleLines, b = S.look.plan.aisleLines, W = 1100, H = 190, L = 44, B = 40, n = A.length, gw = (W - L) / n, bw = Math.min(26, gw / 2 - 5), max = Math.max(1, ...a, ...b) * 1.05, y = v => H - B - v / max * (H - B - 8), st = nice(max / 3); let g = ''; for (let v = 0; v <= max; v += st) g += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(255,255,255,.08)"/><text x="${L - 7}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
    const bar = (x, v, c) => v > 0 ? `<path d="M${x} ${H - B}V${Math.min(H - B, y(v) + 3)}q0 -3 3 -3h${bw - 6}q3 0 3 3V${H - B}z" fill="${c}"/>` : '';
    return CHARTS.keys() + `<div style="overflow-x:auto"><svg class="chart" style="min-width:640px" viewBox="0 0 ${W} ${H}" role="img" aria-label="Picks a day by aisle, before and after">${g}${A.map((q, i) => { const x = L + gw * (i + .5); return `${bar(x - bw - 1, a[i], TODAY)}${bar(x + 1, b[i], PLAN)}<text x="${x}" y="${H - B + 16}" text-anchor="middle" class="v">${esc(q.name)}</text><text x="${x}" y="${H - B + 32}" text-anchor="middle">${E.TYPES[q.type].short}</text><rect class="hit" x="${x - gw / 2}" y="0" width="${gw}" height="${H - B}" ${tipAttr(`Aisle ${q.name}: ${fmt(a[i])} picks ${S.start === 'today' ? 'today' : 'with ABC'}, ${fmt(b[i])} in the new plan`)}/>`; }).join('')}</svg></div>`;
  },
};
/* ---------- zones, busy days, compare ---------- */
function zonePane() {
  const { today: a, plan: b } = S.look, Z = S.plan.zones, A = S.B.aisles, was = S.start === 'today' ? 'today' : 'with ABC';
  return `<div class="two even"><div><h2>Work in each zone</h2><p class="lead">Hours a day. The day lasts as long as the busiest zone, so an uneven plan leaves people standing.</p>${CHARTS.pairs(Z.first.map((f, z) => [`Zone ${z + 1}, ${Z.last[z] > f ? `aisles ${A[f].name}–${A[Z.last[z]].name}` : `aisle ${A[f].name}`}`, a.zones[z] / HOURS, b.zones[z] / HOURS]), v => `${fmt(v, 1)} h`)}</div>
    <div><h2>The simulated day</h2><p class="lead">People wait ${fmt(S.look.simPlan.wait / HOURS, 1)} hours in the new plan, against ${fmt(S.look.simToday.wait / HOURS, 1)} ${was}. A tote stops at ${fmt(b.stops, 1)} zones on its way.</p>${simTable()}<p class="hint" style="margin-top:10px">Zones are cut so that ${S.start === 'today' ? "today's" : "the ABC plan's"} work is as even as whole aisles allow. Both plans use the same zones.</p></div></div>`;
}
const VOLUMES = [1, 1.25, 1.5, 1.75, 2, 2.5];
async function loadBusy() {   // one short question at a time, so the page can still move
  if (S.busy || !S.look || busy) return; const b = S.busy = { rows: VOLUMES.map(v => ({ v })), most: [] }, plans = [S.plan.base, S.look.at], stale = () => S.busy !== b;
  await new Promise(r => setTimeout(r, 250));
  try {
    for (const i of [0, 1]) { if (stale()) return; b.most[i] = (await ask({ cmd: 'limitOf', at: plans[i] })).orders; }
    for (const r of b.rows) for (const i of [0, 1]) { if (stale()) return; r[i] = await ask({ cmd: 'busy', at: plans[i], volume: r.v }); }
    if (!stale()) { b.done = true; if (S.tab === 'busy') drawTab(); }
  } catch (e) { if (!stale()) S.busy = null; }
}
function busyPane() {
  if (!S.busy) loadBusy(); const b = S.busy; if (!b || !b.done) return '<h2>How busy can a day get?</h2><p class="lead">Running busier days on both plans…</p>';
  const [x, y] = b.most, crew = S.plan.zones ? S.plan.zones.n : S.rules.pickers, was = baseName() === 'Today' ? "today's slots" : 'the ABC plan', need = r => S.plan.zones ? clock(r.end) : r.need == null ? `over ${r.most}` : fmt(r.need), d = x ? (y - x) / x : 0;
  return `<div class="two even"><div><h2>${plural(crew, 'picker')} can finish ${fmt(y)} orders a day in the new plan</h2><p class="lead">With ${was} it is ${fmt(x)}${Math.abs(d) >= .005 ? `, so the plan ${d > 0 ? 'adds' : 'costs'} ${fmt(Math.abs(d) * 100)}% of capacity without adding people` : ''}. The shift is ${S.rules.shiftHours} hours.</p>${CHARTS.finish(b)}</div>
    <div><h2>${S.plan.zones ? 'When the last order is picked' : 'Pickers needed to finish in the shift'}</h2><p class="lead">Busier days are filled with orders from the other check days.</p><table><tr><th>Day</th><th class="num">Orders</th><th class="num">${baseName()}</th><th class="num">New plan</th></tr>${b.rows.map(r => `<tr><td>${r.v === 1 ? dayName(S.plan.check[S.plan.check.length - 1]) : `${fmt((r.v - 1) * 100)}% busier`}</td><td class="num">${fmt(r[0].orders)}</td><td class="num">${need(r[0])}</td><td class="num">${need(r[1])}</td></tr>`).join('')}</table>${S.plan.zones ? '<p class="hint" style="margin-top:10px">A zone plan is made for one crew size. Change the pickers under Crew and demand to plan for another.</p>' : ''}</div></div>`;
}
const MOST = 5, METRICS = [['Saved a year', m => money(Math.round(m.year / 100) * 100), m => m.year], ['One-time cost of the moves', m => m.cost ? money(m.cost) : '–'], ['Labor a day', m => `${fmt(m.labor, 1)} h`, m => -m.labor], ['Lines per picker hour', m => fmt(m.rate), m => m.rate], ['Walking per line', m => `${fmt(m.walk)} ft`, m => -m.walk], ['Refills a day', m => fmt(m.refills), m => -m.refills], ['Picks in easy reach', m => pct(m.golden), m => m.golden], ['Waiting a day', m => `${fmt(m.wait, 1)} h`, m => -m.wait]];
function measure(c, plan, look, n) { const a = look.today, b = look.plan, work = plan.free ? 0 : plan.steps.slice(0, n).reduce((x, m) => x + m.workMin, 0) / 60 + c.manual.length * .25; return { year: (a.cost - b.cost) * c.rules.daysYear, cost: work * c.rules.wage, labor: b.total / HOURS, rate: b.rate, walk: b.walkFeet / b.lines, refills: b.refills, golden: b.golden, wait: b.sec.wait / HOURS, lines: Math.round(b.lines) }; }
const keep = c => ({ start: c.start, goal: c.goal, building: copy(c.building), rules: copy(c.rules), growth: { ...c.growth }, volume: c.volume, locked: [...c.locked], manual: copy(c.manual) });
function describe(c, n, all) { const r = c.rules, g = Object.values(c.growth).some(Boolean); return [c.start === 'today' ? n < all ? `${fmt(n)} moves` : 'Every move that pays' : 'Empty building', `${plural(r.pickers, 'picker')}${r.method === 'zones' ? ' in zones' : ''}`, `${plural(r.ordersPerTrip, 'order')} together`, S.data.slots ? '' : `${fmt(slotCount(c.building))} slots`, c.volume !== 100 || g ? `demand ${c.volume !== 100 ? sign(c.volume - 100) : 'mix changed'}` : ''].filter(Boolean).join(', '); }
const column = () => ({ name: E.GOALS[S.goal].name, note: describe(S, S.n, S.plan.steps.length), set: { ...keep(S), n: S.n }, m: measure(S, S.plan, S.look, S.n) });
let trying = null;
function comparePane() {
  const now = column(), cols = [...S.saved, { ...now, name: 'On screen', goal: now.name, now: true }], mixed = new Set(cols.map(c => JSON.stringify([c.set.volume, Object.entries(c.set.growth).filter(x => x[1]).sort()]))).size > 1, full = S.saved.filter(c => !c.tried).length >= MOST;
  return `<div class="tools"><button class="btn small" data-c="save" ${full ? 'disabled' : ''}>Save the plan on screen</button><button class="btn small" data-c="goals" ${trying ? 'disabled' : ''}>${trying ? trying : 'Try all five goals'}</button><span class="hint">${full ? `You have saved ${MOST} plans. Remove one to save another.` : 'Change the setup and save again to see plans next to each other.'}</span></div>
    <div class="scroll wide"><table class="cmp"><tr><th></th>${cols.map((c, i) => `<th class="num"><b>${esc(c.name)}</b><small>${c.now ? `${esc(c.goal)}. ` : ''}${esc(c.note)}</small>${c.now ? '' : `<span><button class="link" data-c="open" data-i="${i}">Open</button><button class="link" data-c="drop" data-i="${i}">Remove</button></span>`}</th>`).join('')}</tr>
    ${METRICS.map(([n, show, by]) => { const v = by ? cols.map(c => by(c.m)) : [], top = Math.max(...v), best = i => by && cols.length > 1 && v[i] >= top - Math.abs(top) * 1e-9 && show(cols[i].m) !== show(cols[v.indexOf(Math.min(...v))].m); return `<tr><td>${n}</td>${cols.map((c, i) => `<td class="num${best(i) ? ' best' : ''}">${show(c.m)}</td>`).join('')}</tr>`; }).join('')}</table></div>
    <p class="hint" style="margin-top:8px">The best number in each row is in green.${mixed ? ' These plans do not all carry the same orders, so compare the per-line numbers first.' : ''} Savings are against ${cols.some(c => c.set.start !== cols[0].set.start) ? "today's slots, or against the ABC plan for an empty building" : S.start === 'today' ? "today's slots" : 'the ABC plan'}.</p>`;
}
async function tryGoals() {   // on a helper of its own, so the plan on screen stays usable
  const h = helper(), data = S.data, now = keep(S), list = Object.keys(E.GOALS), out = []; let first = true;
  try { for (const goal of list) { trying = `Trying ${out.length + 1} of ${list.length}…`; if (S.tab === 'compare') drawTab(); const c = { ...copy(now), goal, manual: [] }, p = await h.ask({ ...planOf(c), ...(first ? { data } : {}) }); first = false; const l = await h.ask({ cmd: 'look', n: p.steps.length, manual: [] }); if (S.data !== data) return; out.push({ tried: true, name: E.GOALS[goal].name, note: describe(c, p.steps.length, p.steps.length), set: { ...c, n: p.steps.length }, m: measure(c, p, l, p.steps.length) }); } S.saved = [...S.saved.filter(c => !c.tried), ...out]; }
  catch (e) { toast('The goals could not all be worked out: ' + e.message); }
  finally { h.end(); trying = null; drawTabs(); if (S.tab === 'compare' && S.look) drawTab(); }
}
$('#tab').addEventListener('click', e => {
  const b = e.target.closest('[data-c]'); if (!b) return; const i = +b.dataset.i, k = b.dataset.c;
  if (k === 'save') { const c = column(); if (S.saved.some(x => JSON.stringify([x.set, x.m]) === JSON.stringify([c.set, c.m]))) toast('This plan is already in the table.'); else S.saved.push(c); drawTabs(); drawTab(); } if (k === 'drop') { S.saved.splice(i, 1); drawTabs(); drawTab(); } if (k === 'goals') tryGoals();
  if (k === 'open') { const c = copy(S.saved[i].set); Object.assign(S, { start: c.start, goal: c.goal, building: c.building, rules: c.rules, growth: c.growth, volume: c.volume, locked: new Set(c.locked), manual: c.manual, wantN: c.n, item: null }); drawSetup(); replan(false); }
});
const nice = v => { const e = 10 ** Math.floor(Math.log10(Math.max(1e-9, v))), m = v / e; return Math.max(1, (m > 5 ? 10 : m > 2 ? 5 : m > 1 ? 2 : 1) * e); };
const dayName = d => { const t = new Date(d + 'T12:00:00Z'); return isNaN(t) ? d.toLowerCase() : t.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }); };
function drawTab() { if (S.look && S.plan) { const sc = $('#tab .scroll'), y = sc ? sc.scrollTop : 0; $('#tab').innerHTML = PANES[S.tab](); const n = $('#tab .scroll'); if (n) n.scrollTop = y; } }
$('#tab').addEventListener('click', e => { const h = e.target.closest('[data-n]'); if (h) { S.n = +h.dataset.n; return refresh(); } const r = e.target.closest('tr.go'); if (r) { S.item = +r.dataset.s; S.cardLeft = false; drawCard(); const b = stage.getBoundingClientRect(); if (b.top < 0) stage.scrollIntoView({ behavior: 'smooth', block: 'center' }); } });
$('#tab').addEventListener('input', e => { if (e.target.id === 'q') { S.q = e.target.value; drawTab(); const q = $('#q'); q.focus(); q.setSelectionRange(S.q.length, S.q.length); } });
const float = document.createElement('div'); float.className = 'tip'; float.id = 'float'; float.hidden = true; document.body.append(float);
document.addEventListener('pointermove', e => { const t = e.target.closest && e.target.closest('[data-tip]'); float.hidden = !t; if (t) { float.textContent = t.dataset.tip; float.style.left = Math.min(innerWidth - float.offsetWidth - 8, e.clientX + 14) + 'px'; float.style.top = e.clientY - float.offsetHeight - 10 + 'px'; } });
function drawFoot() { const p = S.plan, m = p.notes.find(n => n.kind === 'misfits'), h = p.notes.find(n => n.kind === 'homeless'), two = p.notes.find(n => n.kind === 'apart'); $('#foot').textContent = `${p.unseen ? `Results are measured on ${p.check.map(dayName).join(', ')}, days the plan was not made from.` : 'There are too few days of orders to check the plan on unseen days, so results may look a little better than they will be.'}${m ? ` ${plural(m.n, 'item breaks', 'items break')} a size, weight or zone rule today.` : ''}${h && h.n ? ` ${plural(h.n, 'item')} had no slot in this building and got the best free one.` : ''}${two ? ` ${plural(two.n, 'second slot is', 'second slots are')} not beside the first and ${two.n === 1 ? 'was' : 'were'} left out.` : ''}${p.unplaced.length ? ` ${plural(p.unplaced.length, 'item')} fit no free slot and are left out.` : ''}${p.finished ? '' : ' The search reached its time limit, so a few smaller moves may be missing.'} ${p.zones && S.rules.pickers > p.zones.n ? `There are only ${p.zones.n} aisles, so ${p.zones.n} of the ${S.rules.pickers} pickers have a zone. ` : ''}These are estimates from the time standards under Rules and costs. Your data stays in this browser.`; }
function drawDays() { $('#day').innerHTML = S.plan.days.map(d => `<option value="${esc(d)}" ${d === S.day ? 'selected' : ''}>${esc(dayName(d))}${S.plan.unseen && S.plan.check.includes(d) ? ' (check day)' : ''}</option>`).join(''); }
function drawAll() { drawAmount(); drawTiles(); drawTabs(); drawTab(); drawCard(); drawFoot(); drawLegend(); drawTour(); }
let toastTimer = 0; function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 5200); }
function working(t) { $('#working').hidden = !t; if (t) $('#working').textContent = t; $('#savePlan').disabled = !!t; }

/* ---------- upload and download ---------- */
function useData(d, sample) { S.data = d; S.sample = !!sample; S.locked.clear(); S.manual = []; S.growth = {}; S.volume = 100; S.saved = []; S.wantN = null; S.item = null; S.placing = null; S.day = null; S.plan = null; S.look = null; S.t = 600; S.building = copy(E.BUILDING); S.start = d.items.some(i => i.slot) ? 'today' : 'empty'; drawSetup(); replan(false); }
let checked = null;
function openUpload() {
  const cols = s => `<table><tr><th>Column</th><th>Needed</th><th>What to put there</th></tr>${s.cols.map(c => `<tr><td>${c[1]}</td><td>${c[2] ? 'Yes' : 'Optional'}</td><td>${c[4]}</td></tr>`).join('')}</table>`; checked = null;
  $('#upload').innerHTML = `<button class="x" data-a="close" aria-label="Close">×</button><h2>Use my data</h2><p class="lead">One Excel workbook with these sheets, or the same tables as .csv files picked together. The file is read in this browser and is not sent anywhere.</p>
    ${Object.values(DATA.SHEETS).map(s => `<details><summary>${s.title}<span>${s.need ? 'Needed' : 'Optional'}. ${s.about}</span></summary>${cols(s)}</details>`).join('')}
    <div class="drop" id="drop"><p>Drop your file here</p><div class="acts"><input type="file" class="file" id="file" accept=".xlsx,.csv" multiple><label class="btn primary" for="file">Choose a file</label><button class="btn" data-a="template">Get the template, filled with the sample</button></div></div><div id="report" role="status"></div>`; if (!$('#upload').open) $('#upload').showModal();
}
async function take(files) {
  const el = $('#report'); el.innerHTML = '<p>Reading the file…</p>'; let r; try { r = await DATA.readFiles([...files]); } catch (err) { r = { data: null, issues: [{ bad: true, sheet: files[0].name, text: err.message || 'The file could not be read.', rows: [] }] }; } checked = r.data; const m = r.summary;
  el.innerHTML = `${r.data ? `<p><span class="ok">Ready.</span> ${plural(m.items, 'item')}, ${plural(m.lines, 'order line')} over ${plural(m.days, 'day')}${m.slots ? `, ${plural(m.slots, 'slot')}` : ', using the building set on this page'}. ${m.located ? `${plural(m.located, 'item has', 'items have')} a current slot.` : 'No current slots, so the plan starts from an empty building.'}</p>` : '<p><b>The file needs a fix before it can be used.</b></p>'}${r.issues.length ? `<ul class="issues">${r.issues.slice(0, 14).map(i => `<li class="${i.bad ? 'bad' : ''}"><em>${esc(i.sheet)}</em><span>${esc(i.text)}${i.rows.length ? ` ${i.rows.length > 1 ? 'Rows' : 'Row'} ${i.rows.slice(0, 8).join(', ')}${i.rows.length > 8 ? ` and ${fmt(i.rows.length - 8)} more` : ''}.` : ''}</span></li>`).join('')}</ul>` : ''}${r.data ? '<p style="margin-top:14px"><button class="btn primary" data-a="use">Use this data</button></p>' : ''}`; el.scrollIntoView({ block: 'nearest' });
}
$('#upload').addEventListener('click', e => { const a = e.target.closest('[data-a]'); if (e.target === $('#upload')) return $('#upload').close(); if (!a) return; if (a.dataset.a === 'close') $('#upload').close(); if (a.dataset.a === 'use' && checked) { $('#upload').close(); useData(checked, false); } if (a.dataset.a === 'template') { const d = SAMPLE.build(); save('pre-slot-template.xlsx', DATA.workbook(d, E.slotsFromSettings(E.BUILDING))); } });
$('#upload').addEventListener('change', e => { if (e.target.id === 'file' && e.target.files.length) { take(e.target.files); } });
for (const ev of ['dragover', 'dragleave', 'drop']) $('#upload').addEventListener(ev, e => { e.preventDefault(); const d = $('#drop'); if (d) d.classList.toggle('over', ev === 'dragover'); if (ev === 'drop' && e.dataTransfer.files.length) take(e.dataTransfer.files); });
async function save(name, sheets) {
  const bytes = await XLSX_MIN.write(sheets);
  if (window.claude && window.claude.use) {   // opened inside Claude, where a page hands files over through this
    const dl = await window.claude.use('downloads'); if (!dl) return toast('Downloads are not available in this view.');
    try { await dl.save({ filename: name, data: new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }) }); } catch (e) { toast('The download was not saved.'); } return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function savePlan() {
  const { plan: p, look: k } = S, v = savings(), I = S.data.items, id = l => l < 0 ? '' : p.slots[l].id, r2 = x => Math.round(x * 100) / 100, both = (n, a, b) => [n, r2(a), r2(b)];
  const sheets = [{ name: 'Summary', headers: ['Measure, average day', baseName(), 'New plan'], widths: [38, 16, 16], rows: [both('Labor hours', k.today.total / 3600, k.plan.total / 3600), both('Labor cost, $', k.today.cost, k.plan.cost), both('Lines per picker hour', k.today.rate, k.plan.rate), both('Walking per line, ft', k.today.walkFeet / k.today.lines, k.plan.walkFeet / k.plan.lines), both('Refills', k.today.refills, k.plan.refills), both('Picks in easy reach, %', k.today.golden * 100, k.plan.golden * 100), both('Heavy picks out of easy reach', k.today.heavyBad, k.plan.heavyBad), ['Saved a year, $', '', r2(v.year)], ['One-time cost of the moves, $', '', r2(v.cost)], ['Measured on', '', p.check.join(', ')], ['Goal', '', E.GOALS[S.goal].name], ['Setup', '', describe(S, S.n, p.steps.length)]] }];
  if (!p.free) sheets.push({ name: 'Moves', headers: ['Order', 'Item ID', 'Name', 'From', 'To', 'Item that was there', 'Goes to', 'Saves, min a day', 'Work, min'], widths: [8, 14, 34, 16, 14, 18, 14, 16, 12], rows: [...p.steps.slice(0, S.n).map((m, i) => [i + 1, I[m.item].id, I[m.item].name, m.second ? 'second slot' : id(m.from), id(m.to), m.swap >= 0 ? I[m.swap].id : '', m.swap >= 0 ? id(m.second ? m.swapTo : m.from) : '', r2(m.gain / 60), m.workMin]), ...S.manual.map((m, i) => [S.n + i + 1, I[m[0]].id, I[m[0]].name, 'your change', id(m[1]), '', '', '', ''])] });
  sheets.push({ name: 'Slotting plan', headers: ['Item ID', 'Name', 'Family', baseName() === 'Today' ? 'Slot today' : 'Slot in ABC plan', 'New slot', 'Second slot', 'Type', 'Picks a day', 'Units a day', 'Slot holds', 'Refills a day'], widths: [14, 34, 18, 14, 14, 14, 14, 12, 12, 12, 14], rows: I.map((it, s) => [it.id, it.name, it.family, id(p.base[s]), id(k.at[s]), id(second(k.at, s)), k.at[s] < 0 ? 'No slot fits' : E.TYPES[p.slots[k.at[s]].type].short, r2(p.perItem[s][0]), r2(p.perItem[s][1]), S.facts[1][s] ? S.facts[1][s].cap : '', S.facts[1][s] ? r2(S.facts[1][s].refill) : '']) });
  save('pre-slot-plan.xlsx', sheets);
}
$('#openUpload').addEventListener('click', openUpload); $('#savePlan').addEventListener('click', () => { if (S.look) savePlan(); });

/* ---------- the tour ---------- */
// Six stops that drive the page itself, with the numbers of whatever plan is on it.
let stopNo = -1;
// Riding along is only pleasant at a walking pace, so it slows the clock and puts it back afterwards.
let pace = 0;
function setCam(v) { S.cam = v; press('#cams', v); if (views[1]) views[1].view(v); if (v === 'ride') { if (S.speed > 5) { pace = S.speed; setSpeed(5); } } else unride(); }
function unride() { if (pace) { if (S.speed === 5) setSpeed(pace); pace = 0; } }
const setColor = c => { S.color = c; $('#color').value = c; drawLegend(); }, setSpeed = v => { S.speed = v; $('#speed').value = v; }, setTab = t => { S.tab = t; drawTabs(); drawTab(); }, play = t => { if (t != null) S.t = t; S.playing = true; drawPlay(); };
const TOUR = [
  { go() { setShow(innerWidth < 700 ? 'plan' : 'both'); setDim('2d'); setColor('speed'); setSpeed(60); play(600); }, text: () => ['One building, two plans', `Every square is a slot, and the brighter it is, the more often it is picked. ${plural(S.plan.zones ? S.plan.zones.n : S.rules.pickers, 'picker')} work ${S.show === 'both' ? `the same orders on both sides: ${S.start === 'today' ? "today's slots" : 'a simple ABC plan'} and the new plan.` : `the orders of one day on the new plan. Tap "${baseName()}" to see the same day before.`}`] },
  { go() { setDim('2d'); setColor('steps'); setSpeed(600); play(0); }, text: () => { const a = S.look.today, b = S.look.plan, x = a.walkFeet / a.lines, y = b.walkFeet / b.lines; return ['Watch the footsteps build up', `The floor glows where people walk most. In the new plan a picker walks ${fmt(y)} feet for each line, against ${fmt(x)} ${S.start === 'today' ? 'today' : 'with ABC'}.`]; } },
  { go() { setColor('speed'); setSpeed(60); setDim('3d'); setCam('ride'); play(5400); }, text: () => ['Stand in the aisle', S.show === 'both' ? 'You are walking behind one picker on each plan. They walk, reach and wait for each other while trucks refill the slots.' : 'You are walking behind one picker. People walk, reach and wait for each other while trucks refill the slots.'] },
  { go() { setDim('2d'); setColor('moves'); setSpeed(60); setTab('moves'); if (!S.plan.free) { S.n = shiftMoves(); refresh(); } }, at: '#amount', text: () => { if (S.plan.free) return ['Where everything goes', 'The put-away list below says which slot each item goes in, in aisle order.']; const v = savings(); return ['Start with the moves that matter', `The list is ranked by what each move saves. ${plural(S.n, 'move')}, about one shift of work, ${v.year > 0 ? `already save ${money(Math.round(v.year / 100) * 100)} a year` : 'are a start'}. Drag the slider to do more or less.`]; } },
  { go() { if (!S.plan.free) { S.n = S.plan.steps.length; refresh(); } setColor('speed'); setTab('busy'); }, at: '.panel', text: () => ['See when it breaks', 'This runs busier and busier days on both plans, to find the most orders the crew can finish in a shift and the people a peak needs.'] },
  { go() { setTab('moves'); scrollTo({ top: 0, behavior: 'smooth' }); }, text: () => ['Now try your own', 'Change the building, the goal, the crew or the rules along the top and everything is worked out again. "Use my data" takes an Excel or CSV file, which stays in your browser.'] },
];
function drawTour() {
  const el = $('#tour'); el.hidden = stopNo < 0; document.body.classList.toggle('touring', stopNo >= 0); if (stopNo < 0 || !S.look) return; const [h, p] = TOUR[stopNo].text(), had = el.contains(document.activeElement);
  el.innerHTML = `<button class="x" data-t="end" aria-label="Close the tour">×</button><h2>${h}</h2><p>${p}</p><div><span>${stopNo + 1} of ${TOUR.length}</span>${stopNo ? '<button class="btn small" data-t="back">Back</button>' : ''}<button class="btn small primary" data-t="${stopNo === TOUR.length - 1 ? 'end' : 'next'}">${stopNo === TOUR.length - 1 ? 'Done' : 'Next'}</button></div>`; if (had) el.querySelector('.primary').focus({ preventScroll: true });
}
function goTo(i) { const s = TOUR[i]; if (!s) { stopNo = -1; drawTour(); return; } if (!S.look || busy) return; closePop(); S.item = null; S.placing = null; drawCard(); stopNo = i; s.go(); drawTour(); (s.at ? $(s.at) : $('.live')).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: s.at ? 'start' : 'center' }); }
function endTour() { stopNo = -1; drawTour(); setDim('2d'); setColor('speed'); setSpeed(60); if (S.plan && !S.plan.free && S.n !== S.plan.steps.length) { S.n = S.plan.steps.length; refresh(); } $('#openTour').focus({ preventScroll: true }); }
$('#openTour').addEventListener('click', () => { goTo(0); const b = $('#tour .primary'); if (b) b.focus({ preventScroll: true }); });
$('#tour').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (!b) return; if (b.dataset.t === 'end') endTour(); else goTo(stopNo + (b.dataset.t === 'next' ? 1 : -1)); });

/* ---------- live view controls ---------- */
const seg = (id, f) => $(id).addEventListener('click', e => { const b = e.target.closest('button'); if (b) { press(id, b.dataset.v); f(b.dataset.v); } });
const setShow = v => { S.show = v; press('#show', v); stage.classList.toggle('pair', v === 'both'); }; seg('#show', setShow); seg('#dim', setDim); seg('#cams', setCam); $('#cams button').setAttribute('aria-pressed', 'true');
$('#color').addEventListener('change', e => { S.color = e.target.value; drawLegend(); }); $('#speed').value = S.speed; $('#speed').addEventListener('change', e => { S.speed = +e.target.value; }); $('#day').addEventListener('change', e => { S.day = e.target.value; S.t = 600; refresh(); });
$('#play').addEventListener('click', () => { S.playing = !S.playing; if (S.playing && S.t >= endTime() - 1) S.t = 0; drawPlay(); });
$('#time').addEventListener('input', e => { S.dragging = true; S.t = e.target.value / 1000 * endTime(); }); $('#time').addEventListener('change', () => { S.dragging = false; });

window.PRESLOT_APP = { S, refresh, useData };   // for tests
S.data = SAMPLE.build(); hire(); setShow(S.show); press('#dim', S.dim); drawPlay(); drawLegend(); drawSetup(); drawTabs(); views[0].resize(); requestAnimationFrame(frame); doPlan(false); working('Working out the plan…');
})();

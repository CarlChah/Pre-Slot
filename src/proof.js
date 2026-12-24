/* Did it work? The orders since the moves, picked on the slots from before the first night and on the slots of now. The
   newest orders then take the place of the oldest, so the page also shows what has to move next. */
// The slots every item had before its first move, over all nights: [[item, slot, second slot], ...].
const slotsBefore = done => { const first = new Map(); for (const d of done) for (const m of d.was || []) if (!first.has(m[0])) first.set(m[0], m); return [...first.values()]; };
const canProve = () => S.done.length > 0 && slotsBefore(S.done).length > 0 && S.plan && !S.plan.free && !S.plan.changed;
// Hours a day the nights so far were expected to save, for a day with this many order lines.
const promised = lines => S.done.reduce((a, d) => a + (d.h != null ? d.h : d.day / S.rules.wage) * (d.lines ? lines / d.lines : 1), 0);
async function proveIt(d) {
  if (busy || !canProve()) return; const r = DATA.since(S.data, d); if (r.problem) return toast(r.problem);
  working('Picking the new orders on the old and the new slots…'); let q; try { q = await ask({ cmd: 'proof', orders: r.orders, was: slotsBefore(S.done) }); } catch (e) { working(''); return toast('This could not be worked out: ' + e.message); }
  S.proof = { days: q.days, hours: q.saved / HOURS, lines: q.lines, promised: promised(q.lines), moves: S.done.reduce((a, x) => a + x.n, 0), left: r.left, strange: r.strange.length }; S.done.forEach(x => { delete x.back; }); S.day = null; S.tab = 'decide';
  carryOn({ ...S.base, items: S.data.items, orders: r.merged }, [], [], S.manual);
}
const verdict = p => p.hours <= 0 ? ['Not yet', 'bad'] : p.promised <= 0 || p.hours >= p.promised * .9 ? ['Yes', 'ok'] : p.hours >= p.promised * .5 ? ['Partly', 'half'] : ['Less than planned', 'half'];
const spell = h => Math.abs(h) < 1 ? plural(Math.round(h * 60), 'minute') : `${fmt(h, 1)} hours`;
function proofWords(p) {
  const a = p.days[0].day, b = p.days[p.days.length - 1].day, n = p.days.length;
  return `On ${n > 1 ? `the ${n} days of orders from ${dayName(a)} to ${dayName(b)}` : `the orders of ${dayName(a)}`}, the ${plural(p.moves, 'move')} ${p.hours > 0 ? `saved ${spell(p.hours)} of work a day, ${near100(p.hours * S.rules.wage * S.rules.daysYear)} a year` : `cost ${spell(-p.hours)} of work a day`}. The plan had promised ${spell(p.promised)} for that many order lines.`;
}
function proofPane() {
  const p = S.proof; if (!p) return ''; const [word, kind] = verdict(p);
  return `<div class="two even decide proof"><div><h2>Did it work? <span class="${kind}">${word}</span></h2><p class="lead">${proofWords(p)}</p><p>Worked out from ${S.sample ? 'made-up' : 'the real'} orders, on the slots from before the first night and on the slots of now. The crew's own count is the other half of the proof: compare its lines an hour before and after.${p.left ? ` ${plural(p.left, 'order line')} for ${plural(p.strange, 'item')} not on your item list ${p.left === 1 ? 'was' : 'were'} left out.` : ''}</p><p>The plan below already uses these orders. <button class="link" data-d="proofoff">Hide this</button></p></div>
    <div>${CHARTS.proof(p)}</div></div>`;
}
// Hours saved on each day since, with the promise as a line across.
CHARTS.proof = p => {
  const list = p.days.slice(-20), W = wideOf(620), H = 190, L = 44, R = 96, T = 14, B = 26, v = list.map(d => (d.was - d.now) / HOURS), hi = Math.max(.01, p.promised, ...v) * 1.12, lo = Math.min(0, ...v) * 1.15, y = x => T + (hi - x) / (hi - lo) * (H - T - B), gw = (W - L - R) / list.length, bw = Math.min(30, gw * .62), st = nice((hi - lo) / 4, .05); let g = '';
  for (let x = Math.ceil(lo / st - 1e-9) * st; x <= hi; x += st) g += `<line x1="${L}" x2="${W - R}" y1="${y(x)}" y2="${y(x)}" stroke="rgba(255,255,255,${Math.abs(x) < st / 1e6 ? .3 : .08})"/><text x="${L - 7}" y="${y(x) + 4}" text-anchor="end">${fmt(Math.abs(x) < st / 1e6 ? 0 : x, st < .1 ? 2 : st < 1 ? 1 : 0)} h</text>`;
  const every = Math.ceil(46 / gw), short = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Hours saved on each day since the moves">${g}${list.map((d, i) => { const x = L + gw * (i + .5), a = Math.min(y(0), y(v[i])), h = Math.max(1, Math.abs(y(v[i]) - y(0))), r = Math.min(4, h, bw / 2), up = v[i] >= 0; return `<path d="${up ? `M${x - bw / 2} ${a + h}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}v${h - r}z` : `M${x - bw / 2} ${a}v${h - r}q0 ${r} ${r} ${r}h${bw - 2 * r}q${r} 0 ${r} ${-r}v${-(h - r)}z`}" fill="${PLAN}"/>${i % every ? '' : `<text x="${x}" y="${H - 7}" text-anchor="middle">${short(d.day)}</text>`}<rect class="hit" x="${L + gw * i}" y="${T}" width="${gw}" height="${H - T - B}" ${tipAttr(`${dayName(d.day)}: ${fmt(d.was / HOURS, 1)} hours on the old slots, ${fmt(d.now / HOURS, 1)} on the new ones, ${fmt(d.lines)} order lines`)}/>`; }).join('')}${p.promised > 0 ? `<line x1="${L}" x2="${W - R}" y1="${y(p.promised)}" y2="${y(p.promised)}" stroke="#ecebe8" stroke-dasharray="5 4" opacity=".8"/><text x="${W - R + 8}" y="${y(p.promised) + 4}">Promised</text>` : ''}</svg>`;
};
$('#tab').addEventListener('click', e => { const b = e.target.closest('[data-d]'), k = b && b.dataset.d; if (k === 'since') openUpload('since'); if (k === 'nextweek' && !busy) proveIt({ items: S.data.items, orders: SAMPLE.later(S.data, S.sample, S.size) }); if (k === 'proofoff') { S.proof = null; drawTab(); } });

/* For the floor: move sheets, one for each person and night, the put-away list of a new building, and carrying on the next
   evening once a night's moves are made. */
const nightList = () => { const p = S.plan, steps = p.steps.slice(0, Math.max(S.n, tonightMoves())); let from = 0; return schedule(steps).list.map((k, i) => { const v = { i, steps: steps.slice(from, k.upTo), first: from, upTo: k.upTo, hours: k.min / 60 }; from = k.upTo; return v; }); };
const printed = it => { const id = PDF.can(it.id) ? it.id : '', name = PDF.can(it.name) ? it.name : id || 'Item'; return { name, id: name === id ? '' : id }; };
// One move in words: what to take, from where, where it goes, and what happens to whatever is there now.
function moveWords(m) {
  const I = S.data.items, p = S.plan, id = l => l < 0 ? '' : p.slots[l].id, out = S.out.has(m.item) && !m.second;
  return { item: I[m.item], from: m.second ? 'Reserve' : out ? oldSlot(m.item) : isNew(m.item) && !S.data.items[m.item].slot ? 'New item' : id(m.from), to: id(m.to), there: m.swap >= 0 ? I[m.swap] : null, back: m.swap >= 0 ? id(m.second ? m.swapTo : m.from) : '', second: !!m.second };
}
const oldSlot = s => S.plan.base[s] < 0 ? 'New item' : S.slots[0][S.plan.base[s]].id;
function moveSheets(nights) {
  const doc = PDF.create('Move sheets'), L = 40, R = doc.W - 40, GRAY = '#5c626b', RULE = '#c9cdd2', total = nightList().length, people = S.crewN, X = { box: L, no: L + 50, item: L + 72, from: L + 256, to: L + 336, there: L + 418 };
  for (const night of nights) {
    const { lists } = CASE.share(night.steps, people), who = lists.filter(l => l.length);
    who.forEach((list, p) => {
      let y, page = 0; const end = list[list.length - 1].end, head = () => {
        doc.page(); page++; y = 52; doc.text(L, y, `Night ${night.i + 1} of ${total}, person ${p + 1} of ${who.length}`, { size: 17, bold: true }).text(R, y, page > 1 ? `Page ${page}` : S.data.name + (S.sample ? ', made-up sample' : ''), { size: 9, color: GRAY, align: 'right', max: 190 });
        if (page === 1) { y += 17; doc.text(L, y, `${plural(list.length, 'move')}, about ${hoursOf(end / 60)}. The best come first: if time runs out, stop after any move.`, { size: 10, color: GRAY }); y += 15; doc.text(L, y, 'To swap two items, take both out first. Tick Moved when it is in the slot, and Booked when the system knows.', { size: 10, color: GRAY }); if (S.plan.slots.some(s => s.home)) { y += 15; doc.text(L, y, 'A number in brackets, such as (2), means that several items share the slot.', { size: 10, color: GRAY }); } y += 22; doc.text(L, y, 'Name', { size: 9.5 }).path([[L + 30, y + 2], [L + 210, y + 2]], { color: RULE, thick: .7 }).text(L + 226, y, 'Start', { size: 9.5 }).path([[L + 252, y + 2], [L + 330, y + 2]], { color: RULE, thick: .7 }).text(L + 346, y, 'End', { size: 9.5 }).path([[L + 368, y + 2], [L + 446, y + 2]], { color: RULE, thick: .7 }); }
        y += 22; for (const [x, t] of [[X.item, 'Take'], [X.from, 'From'], [X.to, 'To'], [X.there, 'In the new slot now']]) doc.text(x, y, t, { size: 8.5, color: GRAY }); doc.text(X.box, y, 'Moved', { size: 7, color: GRAY }).text(X.box + 25, y, 'Booked', { size: 7, color: GRAY }); y += 5;
      }; head();
      for (const j of list) {
        const m = moveWords(night.steps[j.i]), it = printed(m.item), note = j.after.length ? `Wait for ${j.after.length > 1 ? 'moves' : 'move'} ${j.after.map(k => night.first + k + 1).join(' and ')}` : '', h = 34 + (note ? 11 : 0); if (y + h > doc.H - 44) head();
        doc.path([[L, y], [R, y]], { color: RULE, thick: .5 }).box(X.box + 3, y + 9, 13, 13, { line: '#4a4f57', thick: .9 }).box(X.box + 28, y + 9, 13, 13, { line: '#4a4f57', thick: .9 }).text(X.no + 14, y + 19, String(night.first + j.i + 1), { size: 9, color: GRAY, align: 'right' });
        doc.text(X.item, y + 14, it.name, { size: 10, bold: true, max: 178 }).text(X.item, y + 26, [it.id, `${U.wt(m.item.wt)} a case`].filter(Boolean).join(', '), { size: 8.5, color: GRAY, max: 178 }).text(X.from, y + 19, m.from, { size: 12, max: 76 }).text(X.to, y + 19, m.to, { size: 12, bold: true, max: 78 });
        if (m.there) { const t = printed(m.there); doc.text(X.there, y + 14, t.name, { size: 9, max: R - X.there }).text(X.there, y + 26, `goes to ${m.back}`, { size: 9, bold: true, max: R - X.there }); } else doc.text(X.there, y + 19, m.second ? 'Empty. A second slot for it' : 'Empty', { size: 9, color: GRAY });
        if (note) doc.text(X.item, y + 38, note, { size: 8.5, bold: true, color: '#a33b12' }); y += h;
      }
      doc.path([[L, y], [R, y]], { color: RULE, thick: .5 });
    });
  }
  return doc;
}
function putAwaySheets() {
  const doc = PDF.create('Put-away list'), L = 40, R = doc.W - 40, GRAY = '#5c626b', RULE = '#c9cdd2', I = S.data.items, list = [...S.look.at].map((l, s) => ({ l, s: s % I.length })).filter(x => x.l >= 0).sort((a, b) => a.l - b.l); let y = 1e9, aisle = null, page = 0;
  const head = q => { doc.page(); page++; y = 50; doc.text(L, y, `Put-away list, aisle ${PDF.can(q.aisle) ? q.aisle : ''}`, { size: 16, bold: true, max: 380 }).text(R, y, `Page ${page}`, { size: 9, color: GRAY, align: 'right' }); y += 20; for (const [x, t] of [[L, 'Done'], [L + 34, 'Slot'], [L + 130, 'Item'], [L + 340, 'ID']]) doc.text(x, y, t, { size: 8.5, color: GRAY }); doc.text(R, y, 'Holds, units', { size: 8.5, color: GRAY, align: 'right' }); y += 5; };
  for (const { l, s } of list) { const q = S.plan.slots[l], it = printed(I[s]); if (q.aisle !== aisle || y + 19 > doc.H - 40) { aisle = q.aisle; head(q); } doc.path([[L, y], [R, y]], { color: RULE, thick: .5 }).box(L + 3, y + 4, 11, 11, { line: '#4a4f57', thick: .8 }).text(L + 34, y + 13.500, q.id, { size: 11, bold: true, max: 92 }).text(L + 130, y + 13, it.name, { size: 9.5, max: 204 }).text(L + 340, y + 13, it.id || it.name, { size: 9.5, color: GRAY, max: 130 }).text(R, y + 13, fmt(S.facts[1][s].cap), { size: 9.5, align: 'right' }); y += 19; }
  return doc;
}
const odd = nights => nights.flatMap(n => n.steps).some(m => !PDF.can(S.data.items[m.item].id) || !PDF.can(S.plan.slots[m.to].id));
async function printNight(i) {
  if (!S.look || busy) return; const list = nightList(), night = list[i]; if (!night) return; if (odd([night])) toast('Some IDs use letters this PDF cannot show. The Excel file has them all.');
  await hand(`pre-slot-night-${i + 1}-moves.pdf`, moveSheets([night]).bytes(), 'application/pdf');
}
/* ---------- one night done ---------- */
// The first night's moves become today's slots, and the plan is made again from there.
function nightDone() {
  const p = S.plan, night = nightList()[0]; if (!night || busy || p.changed || p.free) return; const at = E.after(p.from, p.steps, night.upTo), nI = S.data.items.length, nB = S.base.items.length, id = l => l < 0 ? '' : p.slots[l].id, hit = new Set(night.steps.flatMap(m => m.swap >= 0 ? [m.item, m.swap] : [m.item])), now = (it, s) => hit.has(s) ? { ...it, slot: id(at[s]), slot2: id(at[nI + s]) } : it;
  S.done.push({ n: night.steps.length, hours: night.hours, day: savedAt(night.upTo), h: savedAt(night.upTo) / S.rules.wage, lines: S.look.today.lines, was: [...hit].map(s => [s, id(p.from[s]), id(p.from[nI + s])]), back: { base: S.base, added: S.added, saved: S.saved, manual: S.manual } }); const { base, added } = { base: { ...S.base, items: S.base.items.map(now) }, added: S.added.map((a, k) => ({ ...a, item: now(a.item, nB + k) })) };
  carryOn(base, added, [], S.manual); toast(`${plural(night.steps.length, 'move')} booked. Today now starts from there.`);
}
function carryOn(base, added, saved, manual) { BARE.clear(); S.base = base; S.added = added; S.saved = saved; S.manual = manual; S.wantN = null; S.next = { data: DATA.withNew(base, added), item: null }; drawTabs(); replan(false); }
function undoNight() { const d = S.done[S.done.length - 1]; if (!d || !d.back || busy) return; S.done.pop(); carryOn(d.back.base, d.back.added, d.back.saved, d.back.manual); }
const doneLine = () => { const d = S.done; if (!d.length) return ''; return `<p class="lead"><b class="ok">Done so far:</b> ${plural(d.reduce((a, x) => a + x.n, 0), 'move')} in ${plural(d.length, 'night')}, worth about ${near100(d.reduce((a, x) => a + x.day, 0) * S.rules.daysYear)} a year.${d[d.length - 1].back ? ' <button class="link" data-d="undo">Undo the last night</button>' : ''}</p>${canProve() ? `<p class="lead">${S.proof ? 'Bring the next orders to check again.' : '<b>Did it work?</b> Bring the orders of the days since.'} <button class="link" data-d="since">Load the orders since</button>${S.sample ? ' <button class="link" data-d="nextweek">Try a made-up week</button>' : ''}</p>` : ''}`; };
const nightButtons = i => `<span class="nightacts"><button class="link" data-d="print" data-i="${i}">Print the sheet</button>${i || S.plan.changed ? '' : '<button class="link" data-d="done">Done, carry on from here</button>'}</span>`;
$('#tab').addEventListener('click', e => { const b = e.target.closest('[data-d]'), k = b && b.dataset.d; if (k === 'print') printNight(+b.dataset.i || 0); if (k === 'done') nightDone(); if (k === 'undo') undoNight(); if (k === 'putaway' && S.look && !busy) hand('pre-slot-put-away.pdf', putAwaySheets().bytes(), 'application/pdf'); });

/* "Play the story": about a minute of film made from the plan on the page, for a meeting. Every number in it is read from
   the plan, so it also works with people's own data. Space stops and goes on, the arrows change the scene, Escape leaves. */
let story = null;
const FLY = 1.15, ease = f => f < .5 ? 2 * f * f : 1 - (2 - 2 * f) ** 2 / 2, mix = (a, b, f) => a + (b - a) * f;
const camera = p => { if (views[1] && S.dim === '3d') views[1].pose(p); }, glide = (from, to, f) => camera(Object.fromEntries(Object.keys(from).map(k => [k, mix(from[k], to[k], f)])));
const yearly = sec => sec / HOURS * S.rules.wage * S.rules.daysYear, round100 = v => money(Math.round(v / 100) * 100);
function savedAfter(n) { const c = S.plan.curve, i = c.findIndex(p => p.n >= n); if (i < 0) return c.length ? c[c.length - 1].saved : 0; const b = c[i], a = c[Math.max(0, i - 1)]; return a.saved + (b.saved - a.saved) * (b.n > a.n ? (n - a.n) / (b.n - a.n) : 1); }
// The best stretch of the day to ride along: a picker sets off into an aisle, walks a lot, picks a few times and does not stand
// in line, with nobody else in the way of the camera. Early in the day, when the slots are still full, and between tall racks
// if there are any.
function goodRide(sim, B, need) {
  const list = [], tall = x => { const a = B.aisles.reduce((m, q) => Math.abs(q.x - x) < Math.abs(m.x - x) ? q : m); return a.type === 'pallet' || a.type === 'double'; }; sim.paths.forEach((p, who) => {
    for (let i = 0; i + 7 < p.length; i += 4) {
      if (p[i + 3] || p[i] < 300 || p[i] > Math.max(3600, sim.end * .4) || p[i + 6] - p[i + 2] < 8) continue; const t = p[i]; let score = tall(p[i + 1]) ? 80 : 0, picks = 0, k = i;
      for (; k + 7 < p.length && p[k] < t + need && p[k + 3] !== 3; k += 4) { if (p[k + 3] === 0) score += Math.abs(p[k + 6] - p[k + 2]); else if (p[k + 3] === 2) score -= 12 * (p[k + 4] - p[k]); else if (++picks < 6) score += 12; }
      if (p[k] >= t + need) list.push({ t, who, score });
    }
  });
  const others = ({ t, who }) => { let n = 0; const hints = sim.paths.map(() => ({ i: 0 })); for (let k = 0; k < need; k += 3) { const me = VIEW2D.at(sim.paths[who], t + k, hints[who]); sim.paths.forEach((p, j) => { if (j !== who) { const o = VIEW2D.at(p, t + k, hints[j]); if (Math.abs(o.x - me.x) < 4 && Math.abs(o.y - me.y) < 17) n++; } }); } return n; };
  return list.sort((a, b) => b.score - a.score).slice(0, 24).map(r => ({ ...r, score: r.score - 15 * others(r) })).sort((a, b) => b.score - a.score)[0] || { t: 1500, who: 0 };
}
function scenes() {
  const { today: a, plan: b } = S.look, p = S.plan, N = S.data.items.length, v = savings(), old = p.free ? 'the ABC plan' : 'today', out = [], add = s => out.push(s);
  const by = S.data.items.map((_, s) => s).sort((x, y) => p.perItem[y][0] - p.perItem[x][0]), top = by.slice(0, Math.max(1, Math.round(N / 10))).filter(s => slotAt(0, s)), all = p.perItem.reduce((x, r) => x + r[0], 0), share = top.reduce((x, s) => x + p.perItem[s][0], 0) / Math.max(1e-9, all), spots = new Set(top.map(s => slotAt(0, s).aisle)).size, aisles = S.Bs[0].aisles.length;
  add({ len: 9, go() { setShow('today'); setColor('speed'); S.t = 1800; S.speed = 20; S.playing = true; }, tick: f => glide({ az: -.95, el: .5, zoom: 1, lift: .16 }, { az: -.2, el: .42, zoom: .72, lift: .12 }, ease(f)),
    title: v.day >= 1 ? p.free ? `${fmt(N)} items need a place` : `This floor loses ${money(v.day)} every working day` : `${fmt(N)} items, ${fmt(S.slots[0].length)} slots`, text: `${v.day >= 1 && !p.free ? `${fmt(N)} items, and ${plural(p.steps.length, 'move')} to a better place would pay for ${p.steps.length === 1 ? 'itself' : 'themselves'}. ` : ''}The brighter a box, the more often it is picked. The busiest ${plural(top.length, 'item')} bring ${pct(share)} of the picks. ${p.free ? 'A simple ABC plan puts them' : 'Today they sit'} in ${spots === aisles && aisles > 1 ? `all ${aisles}` : `${spots} of ${aisles}`} aisles.` });
  add({ len: 10, go() { setShow('today'); const r = goodRide(S.look.simToday, S.Bs[0], 66); S.t = r.t; S.speed = 6; S.playing = true; if (views[1] && S.dim === '3d') views[1].view('ride', r.who); },
    title: `Walking is ${pct(a.sec.walk / a.pickSec)} of the picking time`, text: `${fmt(a.walkFeet / a.lines)} feet for every line. Together the crew walks ${fmt(a.walkFeet / 5280)} miles a day. That is ${round100(yearly(a.sec.walk))} of labor a year.` });
  const n = S.n, moving = p.free ? N : n + (p.changed ? p.out.length : 0);
  if (moving && views[1] && S.dim === '3d') {
    // The first night on its own, then the rest. An empty building and new racks are one scene.
    const first = p.free || p.changed ? 0 : tonightMoves(), nights = schedule(p.steps.slice(0, n)).list.length, full = savedAfter(n), scale = full > 0 && v.day > 0 ? v.day / S.rules.wage * HOURS / full : 0;
    const fly = (skip, upTo, count, title, text) => {
      const len = Math.min(17, 7 + count / 20), script = FILM.script({ plan: p, at: S.look.at, n: upTo, items: N, seconds: len, fly: FLY, skip }), outs = p.changed ? script.steps - n : 0; if (!script.steps) return;
      add({ len: Math.max(len, script.end) + 1.6, go() { setShow('plan'); setColor('speed'); S.t = 0; S.playing = false; story.play = FILM.player(script); story.stamp = 0; story.play.go(-1); }, title, text,
        tick(f, t) { const m = story.play; if (m.go(t)) story.stamp++; const w = skip ? .5 + f / 2 : upTo < n ? f / 2 : f; glide({ az: .55, el: .95, zoom: .94, lift: .14 }, { az: -.42, el: .62, zoom: .8, lift: .16 }, ease(w)); const k = skip + Math.max(0, m.landed - outs), saved = yearly(savedAfter(k) * scale); return p.free ? [`${fmt(m.landed)} of ${fmt(script.steps)}`, 'items in their slots'] : scale ? [round100(Math.abs(saved)), `${saved < 0 ? 'more labor' : 'saved'} a year ${k ? `after ${plural(k, 'move')}` : 'before the first move'}`, saved < 0] : [fmt(m.landed), 'moves made']; } });
    };
    if (first && first < n) {
      const one = schedule(p.steps).list[0]; fly(0, first, first, `Tonight: ${plural(first, 'move')}`, `${plural(S.crewN, 'person', 'people')}, about ${hoursOf(one.min / 60 / S.crewN)}. That alone wins back ${portion(savedAfter(first) / Math.max(1e-9, full))} of the loss.`);
      fly(first, n, n - first, `Then ${plural(n - first, 'more', 'more')}, over ${plural(nights - 1, 'night')}`, `The first moves save the most. All of them take ${fmt(v.work)} hours of work, once.`);
    } else fly(0, n, moving, p.free ? 'Every item gets its place' : p.changed ? 'New racks, then the moves' : first ? `Tonight: ${plural(n, 'move')}` : `${plural(n, 'move')}, the best first`, p.free ? 'The busiest come first. Each one goes where walking, reaching and refilling take the least time.' : `The first moves save the most. All of them take ${fmt(v.work)} hours of work, once.`);
  }
  const e0 = S.look.simToday.end, e1 = S.look.simPlan.end, early = Math.round((e0 - e1) / 60);
  add({ len: 15, race: true, go() { setShow(innerWidth < 700 && innerHeight < 560 ? 'plan' : 'both'); setColor('speed'); S.t = 0; S.speed = Math.max(e0, e1) / 13; S.playing = true; }, tick: f => glide({ az: -.42, el: .8, zoom: .86, lift: .2 }, { az: -.28, el: .66, zoom: .76, lift: .2 }, f),
    title: 'Same crew, same orders', text: early > 2 ? `One day on both plans. With the new plan the last order is picked at ${clock(e1)}, ${early < 90 ? plural(early, 'minute') : `${fmt(early / 60, 1)} hours`} earlier.` : `One day on both plans, minute by minute.` });
  const less = 1 - b.total / a.total, tested = p.unseen ? `Measured on ${plural(p.check.length, 'day')} of orders that were not used to make the plan.` : '';
  add({ len: Infinity, last: true, go() { setShow('plan'); S.t = 5400; S.speed = 20; S.playing = true; }, tick: (f, t) => camera({ az: -.42 + t * .03, el: .5, zoom: .82, lift: .26 }),
    title: v.year > 0 ? `${round100(v.year)} a year` : 'No plan beats this one yet', text: v.year > 0 ? `${fmt(less * 100, 1)}% less labor than ${old}.${v.cost ? ` The ${v.racks ? 'racks and moves cost' : 'moves cost'} ${money(v.cost)} once and pay back in ${longTime(v.days)}. Every working day without them costs ${money(v.day)}.` : ''} ${tested}` : `The slots already suit these orders. Try another goal, other racks or a busier season. ${tested}` });
  return out;
}
function startStory() {
  if (story) return; if (!S.look || busy) { S.wantStory = true; return toast('The story starts when the plan is ready.'); } S.wantStory = false; if (live()) endTour(); closePop();
  const { show, dim, cam, color, t, speed, playing } = S; story = { keep: { show, dim, cam, color, t, speed, playing }, i: -1, t: 0, paused: false, focus: document.activeElement }; S.item = null; S.placing = null; drawCard(); hideTip();
  document.body.classList.add('story'); try { if (document.fullscreenEnabled) document.documentElement.requestFullscreen().then(() => { if (story) story.fs = true; }).catch(() => {}); } catch (e) { /* stays a full page */ }
  setDim('3d'); story.list = scenes(); $('#story').hidden = false; $('#story .bars').innerHTML = story.list.map((_, i) => `<button data-i="${i}" aria-label="Scene ${i + 1}"><i></i></button>`).join(''); scene(0); $('#story [data-s=pause]').focus({ preventScroll: true });
}
const calm = matchMedia('(prefers-reduced-motion: reduce)'), rise = t => { const f = calm.matches ? 1 : 1 - (1 - Math.min(1, t / .7)) ** 3, el = $('#story .say'); el.style.opacity = f; el.style.transform = f < 1 ? `translateY(${16 * (1 - f)}px)` : ''; };   // the words come up
function scene(i) {
  const s = story.list[i]; story.i = i; story.t = 0; story.play = null; story.count = ''; story.stamp = 0; s.go(); if (views[1] && S.dim === '3d' && s.tick) views[1].view('film'); if (story.paused) hold(false);
  const box = $('#story'); box.classList.toggle('last', !!s.last); document.body.classList.toggle('race', !!s.race); $('#story h2').textContent = s.title; $('#story p').textContent = s.text; $('#story .count').hidden = true; rise(0); $('#story .end').hidden = !s.last; $('#story [data-s=pause]').hidden = !!s.last; if (s.tick) s.tick(0, 0);
}
function hold(on) { story.paused = on; if (on) { story.was = S.playing; S.playing = false; } else if (story.was) { S.playing = true; story.was = false; } const b = $('#story [data-s=pause]'); b.setAttribute('aria-label', on ? 'Go on' : 'Pause'); b.classList.toggle('on', on); }
function storyTick(dt) {
  const s = story.list[story.i]; if (story.paused) return; story.t += dt; const f = Math.min(1, story.t / s.len), n = s.tick && s.tick(isFinite(s.len) ? f : 0, story.t); rise(story.t); document.querySelectorAll('#story .bars i').forEach((b, i) => { b.style.width = (i < story.i || s.last ? 1 : i > story.i ? 0 : f) * 100 + '%'; });
  if (n) { const k = n.join(); if (k !== story.count) { story.count = k; const c = $('#story .count'); c.hidden = false; c.firstElementChild.textContent = n[0]; c.lastElementChild.textContent = n[1]; c.classList.toggle('low', !!n[2]); } } if (f >= 1 && story.i < story.list.length - 1) scene(story.i + 1);
}
function endStory() {
  if (!story) return; const { keep, focus } = story; story = null; document.body.classList.remove('story', 'race'); $('#story').hidden = true; try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) { /* was a full page */ }
  setShow(keep.show); setColor(keep.color); S.t = keep.t; S.speed = keep.speed; $('#speed').value = keep.speed; S.playing = keep.playing; drawPlay(); setDim(keep.dim); if (views[1]) views[1].view(keep.cam || 'corner'); if (focus && focus.focus) focus.focus({ preventScroll: true });
}
$('#openStory').addEventListener('click', startStory);
$('#story').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) { if (!story.list[story.i].last) hold(!story.paused); return; } if (b.dataset.i) return scene(+b.dataset.i); const k = b.dataset.s; if (k === 'pause') hold(!story.paused); else if (k === 'again') scene(0); else { endStory(); if (k === 'data') openUpload(); else if (k === 'tour') startTour(); else if (k === 'sure' || k === 'decide') { setTab(k); $('.panel').scrollIntoView({ block: 'start' }); } } });
document.addEventListener('keydown', e => { if (!story || e.altKey || e.ctrlKey || e.metaKey) return; const last = story.list.length - 1; if (e.key === 'Escape') endStory(); else if (e.key === 'ArrowRight' || e.key === 'PageDown') scene(Math.min(last, story.i + 1)); else if (e.key === 'ArrowLeft' || e.key === 'PageUp') scene(Math.max(0, story.i - 1)); else if (e.key === ' ' && !story.list[story.i].last) hold(!story.paused); else return; e.preventDefault(); e.stopImmediatePropagation(); }, true);
document.addEventListener('keyup', e => { if (story && e.key === ' ' && !story.list[story.i].last) e.preventDefault(); }, true);   // a button in focus would answer the space bar as well
document.addEventListener('fullscreenchange', () => { if (story && story.fs && !document.fullscreenElement) endStory(); });

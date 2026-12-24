/* The money side of a plan: what it costs and brings, working day by working day, and who carries which box on a night. */
const CASE = (() => {
  // Money in and out. `first` is paid before the first night, each night costs its work, and from the next morning on the
  // moves made so far save `day` dollars a working day (`already` before the first night). `even` is the day from which the plan stays ahead.
  function cash({ first = 0, already = 0, nights, days }) {
    const sum = [-first]; let t = -first, saved = already, even = null;
    for (let d = 1; d <= days; d++) { const k = nights[d - 1]; if (k) { t -= k.cost; saved = k.day; } t += saved; sum.push(t); }
    for (let d = days; d >= 0 && sum[d] >= 0; d--) even = d; return { sum, end: t, even: sum[days] >= 0 ? even : null };
  }
  // The moves of one night, shared out. Every move goes to whoever can begin it first. A move that needs a slot another move
  // clears has to wait for that one, and the list says so when somebody else makes it.
  function share(steps, people) {
    const free = Array(people).fill(0), last = new Map(), lists = Array.from({ length: people }, () => []);
    steps.forEach((m, i) => {
      const slots = [m.from, m.to, m.swapTo].filter(l => l != null && l >= 0), before = slots.map(l => last.get(l)).filter(Boolean), ready = Math.max(0, ...before.map(b => b.end)); let who = 0;
      for (let p = 1; p < people; p++) { const a = Math.max(free[p], ready), b = Math.max(free[who], ready); if (a < b - 1e-9 || a < b + 1e-9 && before.some(x => x.who === p) && !before.some(x => x.who === who)) who = p; }
      const begin = Math.max(free[who], ready), job = { i, who, begin, end: begin + m.workMin, after: [...new Set(before.filter(b => b.who !== who && b.end > free[who] - 1e-9).map(b => b.i))] }; free[who] = job.end; lists[who].push(job); for (const l of slots) last.set(l, job);
    });
    return { lists, end: Math.max(0, ...free) };
  }
  // The people a peak needs on top of the crew, today and with the plan, and what the difference costs over its days.
  // needs: pickers to finish inside the shift, [today, plan]. Nothing to say when a day is too much for any crew.
  function temps({ crew, needs, hours, wage, days }) { if (needs.some(n => n == null)) return null; const extra = needs.map(n => Math.max(0, n - crew)), fewer = extra[0] - extra[1]; return { extra, fewer, cost: fewer * hours * wage * days }; }
  return { cash, share, temps };
})();
if (typeof module !== 'undefined') module.exports = CASE;

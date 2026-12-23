/* Small drawings of racks: an icon for every kind, and the front of one bay with one slot marked. */
const RACKS = (() => {
  const E = PRESLOT, STEEL = '#5b84bd', BEAM = '#d9702a', BOX = '#c49a66', WOOD = '#8a6238';
  const r = (x, y, w, h, c, o = 1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"${o < 1 ? ` opacity="${o}"` : ''}/>`;
  // Seen from the side, with the picker's aisle on the left, except shelves and bins, which are seen from the front.
  const ART = {
    pallet: r(8, 4, 2, 40, STEEL) + r(34, 4, 2, 40, STEEL) + r(8, 18, 28, 2, BEAM) + r(12, 40, 20, 3, WOOD) + r(13, 24, 18, 16, BOX) + r(12, 15, 20, 3, WOOD, .5) + r(13, 5, 18, 10, BOX, .45),
    double: r(4, 4, 2, 40, STEEL) + r(29, 4, 2, 40, STEEL) + r(54, 4, 2, 40, STEEL) + r(4, 18, 52, 2, BEAM) + r(8, 40, 19, 3, WOOD) + r(9, 24, 17, 16, BOX) + r(33, 40, 19, 3, WOOD) + r(34, 24, 17, 16, BOX) + r(8, 15, 19, 3, WOOD, .5) + r(9, 5, 17, 10, BOX, .45) + r(33, 15, 19, 3, WOOD, .5) + r(34, 5, 17, 10, BOX, .45),
    lane: `<path d="M3 43L77 34" stroke="${STEEL}" stroke-width="2.500"/>` + [0, 1, 2, 3].map(i => `<g transform="rotate(-7 ${12 + i * 18} ${40 - i * 2.2})">${r(5 + i * 18, 36 - i * 2.2, 15, 2.5, WOOD)}${r(6 + i * 18, 21 - i * 2.2, 13, 15, BOX)}</g>`).join('') + [8, 20, 32, 44, 56, 68].map(x => `<circle cx="${x}" cy="${44.5 - (x - 3) * .12}" r="1.300" fill="#aeb6c0"/>`).join(''),
    deck: r(6, 4, 2, 40, STEEL) + r(52, 4, 2, 40, STEEL) + [16, 29, 42].map(y => r(6, y, 48, 2, BEAM)).join('') + [[10, 8, 10], [22, 6, 12], [37, 9, 12], [10, 21, 14], [27, 20, 10], [40, 22, 10], [10, 33, 10], [23, 34, 13], [39, 32, 12]].map(([x, y, w]) => r(x, y, w, (y < 16 ? 16 : y < 29 ? 29 : 42) - y, BOX)).join(''),
    flow: r(6, 4, 2, 40, STEEL) + r(54, 2, 2, 42, STEEL) + [14, 27, 40].map(y => `<path d="M6 ${y + 1}L56 ${y - 4}" stroke="#aeb6c0" stroke-width="1.800"/>` + [0, 1, 2, 3].map(i => `<g transform="rotate(-6 ${13 + i * 11} ${y})">${r(9 + i * 11, y - 8.5 - i * 1.1, 9.5, 7.5, BOX)}</g>`).join('')).join(''),
    shelf: r(6, 4, 2, 40, STEEL) + r(52, 4, 2, 40, STEEL) + [13, 23, 33, 43].map(y => r(6, y, 48, 1.6, '#8b939e')).join('') + [[10, 7, 6], [18, 6, 8], [32, 8, 9], [43, 7, 6], [11, 16, 10], [26, 17, 6], [36, 15, 12], [10, 27, 7], [20, 26, 9], [34, 27, 6], [44, 25, 7], [12, 36, 9], [26, 35, 7], [38, 37, 11]].map(([x, y, w]) => r(x, y, w, [13, 23, 33, 43].find(s => s > y) - y, BOX)).join(''),
    bins: r(6, 4, 2, 40, STEEL) + r(52, 4, 2, 40, STEEL) + [0, 1, 2, 3, 4].map(k => [0, 1, 2, 3, 4, 5].map(i => r(9.5 + i * 7.2, 5 + k * 8, 6, 6, i * 3 + k * 5 & 2 ? '#3f7fd0' : '#d6a13a')).join('') + r(6, 11.500 + k * 8, 48, 1.2, '#8b939e')).join(''),
  };
  const icon = type => `<svg viewBox="0 0 ${type === 'lane' ? 80 : 62} 47" aria-hidden="true">${ART[type]}</svg>`;
  // The front of the bay that holds slot l, to scale, with a person next to it. mark: [slot, color] pairs. name(slot) says what is there.
  function front(slots, l, mark, name) {
    const q = slots[l], T = E.TYPES[q.type], bay = slots.map((s, i) => [s, i]).filter(([s]) => s.aisle === q.aisle && s.bay === q.bay && s.side === q.side), top = Math.max(...bay.map(([s]) => s.base + s.h)) + (T.pallets ? 34 : 6), K = 1.9, H = Math.max(76, top) * K, esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), y = v => H - v * K, at = new Map(mark);
    const flip = q.side ? 1 : 0, X = s => (flip ? s.pos : s.posCount - 1 - s.pos) * 96 / s.posCount, levels = [...new Set(bay.map(([s]) => s.base))].sort((a, b) => a - b);   // seen from the aisle, packing is on one side or the other
    const beams = levels.filter(b => b > 6).map(b => r(-3 * K, y(b), 102 * K, 2.5 * K, T.pallets ? BEAM : '#737b86')).join('') + (T.pallets ? r(-3 * K, y(top - 30), 102 * K, 4 * K, BEAM) : '');
    const cells = bay.map(([s, i]) => { const c = at.get(i), high = Math.min(s.h, T.pallets ? 48 : s.h - 1.5) * K, w = 96 / s.posCount * K - 5; return `<g data-tip="${esc(name(i))}">${r(X(s) * K + 2.5, y(s.base) - high, w, high, c || '#3a3f46', 1)}${c ? `<rect x="${X(s) * K + 2.5}" y="${y(s.base) - high}" width="${w}" height="${high}" fill="none" stroke="#fff" stroke-width="1.500"/>` : ''}</g>`; }).join('');
    const p = 104 * K + 14, man = `<g fill="#9a9994"><circle cx="${p + 14}" cy="${y(65)}" r="${4.6 * K}"/><rect x="${p + 14 - 7.5 * K}" y="${y(59)}" width="${15 * K}" height="${27 * K}" rx="7"/><rect x="${p + 14 - 6 * K}" y="${y(33)}" width="${5.2 * K}" height="${33 * K}" rx="3"/><rect x="${p + 14 + .8 * K}" y="${y(33)}" width="${5.2 * K}" height="${33 * K}" rx="3"/></g>`;
    return `<svg class="front" viewBox="${-4 * K} -4 ${128 * K + 20} ${H + 8}" role="img" aria-label="The front of the bay, with the slot marked">${r(-3 * K, 0, 3 * K, H, STEEL)}${r(96 * K, 0, 3 * K, H, STEEL)}${beams}${cells}${man}<path d="M${-4 * K} ${H}H${124 * K + 14}" stroke="#6a717b" stroke-width="2"/></svg>`;
  }
  return { icon, front };
})();

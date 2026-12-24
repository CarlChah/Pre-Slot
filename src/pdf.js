/* A small PDF writer: Helvetica text, lines, boxes and curves on letter paper. Enough for a one-page brief and for lists
   to print. Positions are in points from the top left corner. */
const PDF = (() => {
  const W = 612, H = 792;
  const WIDTHS = [
    '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584',
    '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584',
  ].map(s => s.split(' ').map(Number));
  // The characters these fonts have beyond plain letters, and a stand-in for a few they do not have.
  const EXTRA = { '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '†': 134, '‡': 135, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153, 'š': 154, '›': 155, 'œ': 156, 'ž': 158, 'Ÿ': 159, '−': 150 };
  const LIKE = { ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ı: 'i', '\u2009': ' ', '\u202f': ' ' }, WIDE = { 147: 333, 148: 333, 133: 1000, 137: 1000, 140: 1000, 145: 222, 146: 222, 149: 350, 151: 1000, 153: 1000, 156: 944 };
  function codeOf(ch) {
    const c = ch.codePointAt(0); if (c >= 32 && c < 127 || c >= 160 && c < 256) return c; if (EXTRA[ch]) return EXTRA[ch]; if (c < 32) return 32;
    const plain = LIKE[ch] || ch.normalize('NFD')[0]; return plain !== ch ? codeOf(plain) : /\p{M}/u.test(ch) ? 0 : null;
  }
  const codes = s => [...String(s ?? '')].map(codeOf).filter(c => c !== 0).map(c => c == null ? 63 : c);
  const can = s => [...String(s ?? '')].every(ch => codeOf(ch) != null);   // whether every letter can be printed
  const widthOf = (c, bold) => c < 127 ? WIDTHS[bold ? 1 : 0][c - 32] : WIDE[c] || (c >= 192 ? widthOf(String.fromCharCode(c).normalize('NFD').charCodeAt(0) < 127 ? String.fromCharCode(c).normalize('NFD').charCodeAt(0) : 111, bold) : 556);
  const width = (s, size = 10, bold = false) => codes(s).reduce((a, c) => a + widthOf(c, bold), 0) * size / 1000;
  function cut(s, max, size, bold) { s = String(s ?? ''); if (width(s, size, bold) <= max) return s; const list = [...s]; while (list.length && width(list.join('') + '…', size, bold) > max) list.pop(); return list.join('').trimEnd() + '…'; }
  function wrap(s, max, size = 10, bold = false) {
    const out = []; let line = ''; for (let word of String(s ?? '').split(/\s+/)) { while (width(word, size, bold) > max) { let k = 1; while (width(word.slice(0, k + 1), size, bold) <= max) k++; if (line) { out.push(line); line = ''; } out.push(word.slice(0, k)); word = word.slice(k); } const next = line ? line + ' ' + word : word; if (width(next, size, bold) > max) { out.push(line); line = word; } else line = next; } if (line) out.push(line); return out;
  }
  const rgb = c => [1, 3, 5].map(i => (parseInt(c.slice(i, i + 2), 16) / 255).toFixed(3)).join(' '), n = v => (Math.round(v * 100) / 100).toString();
  const quoted = s => '(' + codes(s).map(c => c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : String.fromCharCode(c)).join('') + ')';
  function create(title) {
    const pages = []; let ops, links; const doc = {
      W, H, width, wrap, cut,
      page() { ops = []; links = []; pages.push({ ops, links }); return doc; },
      count: () => pages.length,
      on(i) { ({ ops, links } = pages[i]); return doc; },   // go back to an earlier page, to number them
      text(x, y, s, { size = 10, bold = false, color = '#1b1d21', align = 'left', max = 0 } = {}) { if (max) s = cut(s, max, size, bold); const w = align === 'left' ? 0 : width(s, size, bold) * (align === 'right' ? 1 : .5); ops.push(`BT /F${bold ? 2 : 1} ${n(size)} Tf ${rgb(color)} rg ${n(x - w)} ${n(H - y)} Td ${quoted(s)} Tj ET`); return doc; },
      para(x, y, s, max, { size = 10, bold = false, color = '#1b1d21', lead = 1.36 } = {}) { for (const l of wrap(s, max, size, bold)) { doc.text(x, y, l, { size, bold, color }); y += size * lead; } return y; },   // the next free line
      box(x, y, w, h, { fill, line, thick = .7 } = {}) { ops.push(`${fill ? rgb(fill) + ' rg ' : ''}${line ? `${rgb(line)} RG ${n(thick)} w ` : ''}${n(x)} ${n(H - y - h)} ${n(w)} ${n(h)} re ${fill && line ? 'B' : fill ? 'f' : 'S'}`); return doc; },
      path(points, { color = '#1b1d21', thick = 1, dash } = {}) { ops.push(`${rgb(color)} RG ${n(thick)} w 1 j [${dash ? dash.join(' ') : ''}] 0 d ${points.map(([x, y], i) => `${n(x)} ${n(H - y)} ${i ? 'l' : 'm'}`).join(' ')} S [] 0 d`); return doc; },
      dot(x, y, r, color) { const k = r * .5523, Y = H - y; ops.push(`${rgb(color)} rg ${n(x + r)} ${n(Y)} m ${n(x + r)} ${n(Y + k)} ${n(x + k)} ${n(Y + r)} ${n(x)} ${n(Y + r)} c ${n(x - k)} ${n(Y + r)} ${n(x - r)} ${n(Y + k)} ${n(x - r)} ${n(Y)} c ${n(x - r)} ${n(Y - k)} ${n(x - k)} ${n(Y - r)} ${n(x)} ${n(Y - r)} c ${n(x + k)} ${n(Y - r)} ${n(x + r)} ${n(Y - k)} ${n(x + r)} ${n(Y)} c f`); return doc; },
      link(x, y, w, h, url) { links.push([x, H - y - h, x + w, H - y, url]); return doc; },
      bytes() {
        const objs = [], put = s => objs.push(s), kids = []; put('<< /Type /Catalog /Pages 2 0 R >>'); put(''); for (const f of ['Helvetica', 'Helvetica-Bold']) put(`<< /Type /Font /Subtype /Type1 /BaseFont /${f} /Encoding /WinAnsiEncoding >>`); put(`<< /Title ${quoted(title)} /Creator (Pre-Slot) >>`);
        for (const p of pages) { const body = p.ops.join('\n'); put(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`); const at = objs.length; put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents ${at} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >>${p.links.length ? ` /Annots [${p.links.map(l => `<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${l.slice(0, 4).map(n).join(' ')}] /A << /S /URI /URI ${quoted(l[4])} >> >>`).join(' ')}]` : ''} >>`); kids.push(`${objs.length} 0 R`); }
        objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
        let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'; const at = objs.map((s, i) => { const k = out.length; out += `${i + 1} 0 obj\n${s}\nendobj\n`; return k; }), xref = out.length; out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(k => String(k).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
        return Uint8Array.from(out, c => c.charCodeAt(0));
      },
    };
    return doc;
  }
  return { create, width, wrap, cut, can };
})();
if (typeof module !== 'undefined') module.exports = PDF;

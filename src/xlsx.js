/* Minimal .xlsx reader and writer (no dependencies). Reader: deflate via DecompressionStream. Writer: deflate via CompressionStream where there is one, else a stored zip. */
const XLSX_MIN = (() => {
  const td = new TextDecoder();
  const u16 = (b, o) => b[o] | (b[o + 1] << 8);
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  const ent = s => s.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, (m, e) => e === 'amp' ? '&' : e === 'lt' ? '<' : e === 'gt' ? '>' : e === 'quot' ? '"' : e === 'apos' ? "'" : e[1] === 'x' ? String.fromCodePoint(parseInt(e.slice(2), 16)) : String.fromCodePoint(parseInt(e.slice(1), 10)));
  async function inflate(bytes) {
    const ds = new DecompressionStream('deflate-raw');
    const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
    return new Uint8Array(buf);
  }
  async function unzip(ab) {
    const b = new Uint8Array(ab); let e = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 70000); i--) if (u32(b, i) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('This file is not a valid .xlsx workbook.');
    const n = u16(b, e + 10); let p = u32(b, e + 16); const files = {};
    for (let k = 0; k < n; k++) {
      if (u32(b, p) !== 0x02014b50) break;
      const method = u16(b, p + 10), csize = u32(b, p + 20), nl = u16(b, p + 28), xl = u16(b, p + 30), cl = u16(b, p + 32), lo = u32(b, p + 42);
      const name = td.decode(b.subarray(p + 46, p + 46 + nl));
      const ds = lo + 30 + u16(b, lo + 26) + u16(b, lo + 28);
      files[name] = { method, data: b.subarray(ds, ds + csize) };
      p += 46 + nl + xl + cl;
    }
    return files;
  }
  // Some systems write every tag with a prefix, as in <x:row>. It is dropped, so one set of patterns reads both.
  async function text(files, name) { const f = files[name]; if (!f) return null; const s = td.decode(f.method === 8 ? await inflate(f.data) : f.data); return /<x:/.test(s.slice(0, 2000)) ? s.replace(/<(\/?)x:/g, '<$1') : s; }
  const colIdx = ref => { let n = 0; for (const ch of ref) { const c = ch.charCodeAt(0); if (c < 65 || c > 90) break; n = n * 26 + (c - 64); } return n - 1; };
  async function read(ab) {
    const files = await unzip(ab);
    const wbx = await text(files, 'xl/workbook.xml'); if (!wbx) throw new Error('Workbook part missing: is this an .xlsx file?');
    const rels = (await text(files, 'xl/_rels/workbook.xml.rels')) || '';
    const relMap = {}; rels.replace(/<Relationship\b[^>]*>/g, m => { const id = /Id="([^"]+)"/.exec(m), t = /Target="([^"]+)"/.exec(m); if (id && t) relMap[id[1]] = t[1]; return ''; });
    const ssx = await text(files, 'xl/sharedStrings.xml'); const ss = [];
    if (ssx) ssx.replace(/<si>([\s\S]*?)<\/si>/g, (m, inner) => { let s = ''; inner.replace(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, (mm, t) => { s += t; return ''; }); ss.push(ent(s)); return ''; });
    const out = {};
    const sheetTags = wbx.match(/<sheet\b[^>]*>/g) || [];
    for (const tag of sheetTags) {
      const name = ent((/\bname="([^"]*)"/.exec(tag) || [])[1] || ''); const rid = (/\b\w+:id="([^"]+)"/.exec(tag) || [])[1];
      let target = relMap[rid] || ''; target = target.replace(/^\/?xl\//, '').replace(/^\//, '');
      const xml = await text(files, 'xl/' + target); if (!xml) continue;
      const rows = [];
      const rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g; let rm;
      while ((rm = rowRe.exec(xml))) {
        const cells = []; const cRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g; let cm;
        while ((cm = cRe.exec(rm[2] || ''))) {
          const attrs = cm[1], body = cm[2] || '';
          const r = (/\br="([A-Z]+)\d+"/.exec(attrs) || [])[1]; const t = (/\bt="([^"]+)"/.exec(attrs) || [])[1] || 'n';
          let v = null;
          if (t === 'inlineStr') { let s = ''; body.replace(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, (mm, x) => { s += x; return ''; }); v = ent(s); }
          else { const vm = /<v>([\s\S]*?)<\/v>/.exec(body); if (vm) { const raw = vm[1]; v = t === 's' ? ss[+raw] : t === 'str' || t === 'e' ? ent(raw) : t === 'b' ? raw === '1' : +raw; } }
          if (v === '' ) v = null;
          cells[r ? colIdx(r) : cells.length] = v;
        }
        const at = (/\br="(\d+)"/.exec(rm[1]) || [])[1]; rows[at ? at - 1 : rows.length] = cells;   // keep Excel's row numbers for the messages
      }
      out[name] = Array.from(rows, r => r || []);
    }
    return out;
  }
  // ---------- writer ----------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  const te = new TextEncoder();
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const colName = i => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  async function deflate(bytes) {
    try { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch (e) { return null; }   // older engines
  }
  async function zip(entries) {
    const parts = [], cds = []; let off = 0;
    for (const { name, data: raw } of entries) {
      const small = await deflate(raw), data = small || raw, method = small ? 8 : 0;
      const nb = te.encode(name), crc = crc32(raw), h = new Uint8Array(30 + nb.length), dv = new DataView(h.buffer);
      dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 0x0800, true); dv.setUint16(8, method, true); dv.setUint32(14, crc, true); dv.setUint32(18, data.length, true); dv.setUint32(22, raw.length, true); dv.setUint16(26, nb.length, true); h.set(nb, 30);
      parts.push(h, data);
      const c = new Uint8Array(46 + nb.length), cv = new DataView(c.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true); cv.setUint16(10, method, true); cv.setUint32(16, crc, true); cv.setUint32(20, data.length, true); cv.setUint32(24, raw.length, true); cv.setUint16(28, nb.length, true); cv.setUint32(42, off, true); c.set(nb, 46);
      cds.push(c); off += h.length + data.length;
    }
    const cdSize = cds.reduce((a, c) => a + c.length, 0), end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true); ev.setUint32(12, cdSize, true); ev.setUint32(16, off, true);
    const all = [...parts, ...cds, end], total = all.reduce((a, p) => a + p.length, 0), outb = new Uint8Array(total); let q = 0;
    for (const p of all) { outb.set(p, q); q += p.length; }
    return outb;
  }
  // The look of a cell: number format, font, fill, and where the text sits. The first six are the plain tables, by number.
  const NUM = { int: 3, dec: 164, pct1: 165, dec2: 4, money: 166, money2: 167, money3: 168, pct: 9 }, FONTS = ['<sz val="10"/>', '<b/><sz val="10"/><color rgb="FFFFFFFF"/>', '<b/><sz val="14"/>', '<sz val="9"/><color rgb="FF5C626B"/>', '<b/><sz val="10"/>', '<sz val="10"/><color rgb="FF0000FF"/>'], FILLS = ['FF1F3A5F', 'FFFFF8DC', 'FFE3ECF8'];
  const LOOKS = (() => {
    const list = [['plain', {}], ['header', { font: 1, fill: 2, wrap: 1, v: 'center' }], ['int0', { num: 3 }], ['dec0', { num: 164 }], ['pct0', { num: 165 }], ['dec20', { num: 4 }], ['title', { font: 2, v: 'center' }], ['note', { font: 3, wrap: 1, v: 'center' }], ['why', { font: 3, wrap: 1, v: 'center', h: 'left', indent: 1 }], ['headIn', { font: 1, fill: 2, v: 'center', h: 'left', indent: 1 }], ['name', { v: 'center' }], ['wrap', { wrap: 1, v: 'top' }], ['bold', { font: 4, wrap: 1, v: 'top' }], ['right', { h: 'right' }], ['head', { font: 1, fill: 2, v: 'center' }], ['headRight', { font: 1, fill: 2, h: 'right', v: 'center', wrap: 1 }], ['headWrap', { font: 1, fill: 2, wrap: 1, v: 'top' }], ['inMoney2', { num: 167, font: 5, fill: 3, v: 'center' }], ['inPct', { num: 9, font: 5, fill: 3, v: 'center' }], ['inInt', { num: 3, font: 5, fill: 3, v: 'center' }]];
    for (const k of ['int', 'dec', 'dec2', 'money', 'money2', 'money3', 'pct']) list.push([k, { num: NUM[k], h: 'right' }], [k + 'On', { num: NUM[k], h: 'right', font: 4, fill: 4 }]); return list;
  })(), LOOK = new Map(LOOKS.map(([k], i) => [k, i]));
  const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="5"><numFmt numFmtId="164" formatCode="0.0"/><numFmt numFmtId="165" formatCode="0.0%"/><numFmt numFmtId="166" formatCode="&quot;$&quot;#,##0;-&quot;$&quot;#,##0"/><numFmt numFmtId="167" formatCode="&quot;$&quot;#,##0.00;-&quot;$&quot;#,##0.00"/><numFmt numFmtId="168" formatCode="&quot;$&quot;0.000"/></numFmts><fonts count="${FONTS.length}">${FONTS.map(f => `<font>${f}<name val="Arial"/></font>`).join('')}</fonts><fills count="${FILLS.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${FILLS.map(c => `<fill><patternFill patternType="solid"><fgColor rgb="${c}"/><bgColor indexed="64"/></patternFill></fill>`).join('')}</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${LOOKS.length}">${LOOKS.map(([, k]) => `<xf numFmtId="${k.num || 0}" fontId="${k.font || 0}" fillId="${k.fill || 0}" borderId="0" xfId="0"${k.num ? ' applyNumberFormat="1"' : ''}${k.font ? ' applyFont="1"' : ''}${k.fill ? ' applyFill="1"' : ''}${k.wrap || k.h || k.v ? ` applyAlignment="1"><alignment${k.h ? ` horizontal="${k.h}"` : ''}${k.v ? ` vertical="${k.v}"` : ''}${k.wrap ? ' wrapText="1"' : ''}${k.indent ? ' indent="1"' : ''}/></xf>` : '/>'}`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  // The money formats are written with a dollar sign. A workbook in other money says so in sheets.sign.
  const inMoney = (xml, sign) => sign ? xml.split('&quot;$&quot;').join(`&quot;${esc(sign)}&quot;`) : xml;
  // A line chart that follows the cells it names.
  function chartXml(c) {
    const words = (t, size, bold) => `<c:tx><c:rich><a:bodyPr/><a:p><a:pPr><a:defRPr sz="${size}" b="${bold}"/></a:pPr><a:r><a:rPr lang="en-US" sz="${size}" b="${bold}"/><a:t>${esc(t)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/>`; let gray = 0;
    const lines = c.lines.map((l, i) => { const line = l.on ? '<a:ln w="31750"><a:solidFill><a:srgbClr val="1B5DB0"/></a:solidFill></a:ln>' : `<a:ln w="19050"><a:solidFill><a:srgbClr val="7B828C"/></a:solidFill><a:prstDash val="${['solid', 'dash', 'sysDot', 'dashDot'][gray++ % 4]}"/></a:ln>`; return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:strRef><c:f>${esc(l.name)}</c:f></c:strRef></c:tx><c:spPr>${line}</c:spPr><c:marker><c:symbol val="none"/></c:marker><c:cat><c:numRef><c:f>${esc(c.cats)}</c:f></c:numRef></c:cat><c:val><c:numRef><c:f>${esc(l.at)}</c:f></c:numRef></c:val><c:smooth val="0"/></c:ser>`; }).join('');
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart><c:title>${words(c.title, 1200, 1)}</c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/><c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${lines}<c:marker val="1"/><c:axId val="1001"/><c:axId val="1002"/></c:lineChart><c:catAx><c:axId val="1001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:title>${words(c.x, 900, 0)}</c:title><c:numFmt formatCode="0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:crossAx val="1002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:tickLblSkip val="6"/><c:noMultiLvlLbl val="0"/></c:catAx><c:valAx><c:axId val="1002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E1E4E8"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="&quot;$&quot;#,##0;-&quot;$&quot;#,##0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="1001"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/></c:valAx></c:plotArea><c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
  }
  /* sheets: a plain table, { name, headers: [...], rows: [[...]], widths: [...], formats: { column: 'int' | 'dec' | 'pct' | 'dec2' } },
     or a laid out one, { name, cells: [[value | { v, f: formula, s: look }]], widths, heights: { row: points }, merges, freeze: rows, chart } */
  async function write(sheets) {
    const FMT = { int: 2, dec: 3, pct: 4, dec2: 5 };
    const entries = [];
    const ct = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'];
    let wbs = '', wrels = '', charts = 0; const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', rels = list => te.encode(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list}</Relationships>`);
    function laid(sh, i, cols) {
      const text = (v, ref, s) => `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`, rows = sh.cells.map((r, ri) => `<row r="${ri + 1}"${sh.heights && sh.heights[ri + 1] ? ` ht="${sh.heights[ri + 1]}" customHeight="1"` : ''}>${r.map((k, ci) => {
        const o = k && typeof k === 'object' ? k : { v: k }, ref = colName(ci) + (ri + 1), s = LOOK.get(o.s) ? ` s="${LOOK.get(o.s)}"` : '', v = o.v == null ? '' : o.v, number = typeof v === 'number' && isFinite(v);
        if (o.f) return `<c r="${ref}"${s}${number ? '' : ' t="str"'}><f>${esc(o.f)}</f><v>${esc(v)}</v></c>`; return v === '' ? s ? `<c r="${ref}"${s}/>` : '' : number ? `<c r="${ref}"${s}><v>${v}</v></c>` : text(v, ref, s); }).join('')}</row>`).join('');
      const c = sh.chart, n = c ? ++charts : 0, lock = sh.freeze ? `<pane ySplit="${sh.freeze}" topLeftCell="A${sh.freeze + 1}" activePane="bottomLeft" state="frozen"/>` : '', spot = (tag, [x, y]) => `<xdr:${tag}><xdr:col>${x}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${y}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:${tag}>`;
      entries.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: te.encode(`${HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"${i === 0 ? ' tabSelected="1"' : ''}>${lock}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="14"/><cols>${cols}</cols><sheetData>${rows}</sheetData>${sh.merges && sh.merges.length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>${c ? '<drawing r:id="rId1"/>' : ''}</worksheet>`) }); if (!c) return;
      ct.push(`<Override PartName="/xl/drawings/drawing${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/><Override PartName="/xl/charts/chart${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`);
      entries.push({ name: `xl/worksheets/_rels/sheet${i + 1}.xml.rels`, data: rels(`<Relationship Id="rId1" Type="${REL}/drawing" Target="../drawings/drawing${n}.xml"/>`) }, { name: `xl/drawings/_rels/drawing${n}.xml.rels`, data: rels(`<Relationship Id="rId1" Type="${REL}/chart" Target="../charts/chart${n}.xml"/>`) }, { name: `xl/charts/chart${n}.xml`, data: te.encode(inMoney(chartXml(c), sheets.sign)) },
        { name: `xl/drawings/drawing${n}.xml`, data: te.encode(`${HEAD}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><xdr:twoCellAnchor>${spot('from', c.from)}${spot('to', c.to)}<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Chart ${n}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="${REL}" r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>`) });
    }
    sheets.forEach((sh, i) => {
      ct.push(`<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
      wbs += `<sheet name="${esc(sh.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`;
      wrels += `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`;
      const cols = (sh.widths || (sh.headers || []).map(h => Math.max(10, Math.min(48, String(h).length + 3)))).map((w, j) => `<col min="${j + 1}" max="${j + 1}" width="${w}" customWidth="1"/>`).join('');
      let rowsXml = '';
      if (sh.cells) { laid(sh, i, cols); return; }
      const all = [sh.headers, ...sh.rows];
      all.forEach((r, ri) => {
        let cx = '';
        r.forEach((v, ci) => {
          if (v === null || v === undefined || v === '') return;
          const ref = colName(ci) + (ri + 1);
          if (ri === 0) { cx += `<c r="${ref}" t="inlineStr" s="1"><is><t>${esc(v)}</t></is></c>`; return; }
          if (typeof v === 'number' && isFinite(v)) { const f = sh.formats && sh.formats[ci]; cx += `<c r="${ref}"${f ? ` s="${FMT[f]}"` : ''}><v>${v}</v></c>`; }
          else cx += `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
        });
        rowsXml += `<row r="${ri + 1}"${ri === 0 ? ' ht="30" customHeight="1"' : ''}>${cx}</row>`;
      });
      const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetViews><sheetView workbookViewId="0"${i === 0 ? ' tabSelected="1"' : ''}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="13"/><cols>${cols}</cols><sheetData>${rowsXml}</sheetData></worksheet>`;
      entries.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: te.encode(xml) });
    });
    ct.push('</Types>');
    entries.unshift(
      { name: '[Content_Types].xml', data: te.encode(ct.join('')) },
      { name: '_rels/.rels', data: te.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>') },
      { name: 'xl/workbook.xml', data: te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${wbs}</sheets>${sheets.some(sh => sh.cells) ? '<calcPr calcId="191029" fullCalcOnLoad="1"/>' : ''}</workbook>`) },
      { name: 'xl/_rels/workbook.xml.rels', data: te.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${wrels}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`) },
      { name: 'xl/styles.xml', data: te.encode(inMoney(STYLES, sheets.sign)) },
    );
    return zip(entries);
  }
  return { read, write };
})();
if (typeof module !== 'undefined') module.exports = XLSX_MIN;

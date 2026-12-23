/* Turns uploaded files into sheets: [{ name, rows }], where every row is a list of cells. Takes .xlsx, .csv, .tsv and .txt,
   and the .xls files that are really a web page or a text file, which many warehouse systems export. */
const FILES = (() => {
  const X = typeof XLSX_MIN !== 'undefined' ? XLSX_MIN : require('./xlsx.js');
  // Text in the encodings Excel and older systems save: UTF-8, UTF-16 and Western Windows.
  function decode(bytes) {
    const by = (enc, fatal) => new TextDecoder(enc, { fatal }).decode(bytes);
    if (bytes[0] === 0xFF && bytes[1] === 0xFE) return by('utf-16le'); if (bytes[0] === 0xFE && bytes[1] === 0xFF) return by('utf-16be');
    let zeros = 0; const n = Math.min(400, bytes.length); for (let i = 1; i < n; i += 2) if (!bytes[i]) zeros++; if (n > 8 && zeros > n * .3) return by('utf-16le');
    try { return by('utf-8', true); } catch (e) { return by('windows-1252'); }
  }
  // The separator that cuts the first lines into the same number of cells most often.
  function separator(text) {
    const lines = text.slice(0, 20000).replace(/"(?:[^"]|"")*"/g, '').split(/\r\n|\n|\r/).filter(l => l.trim()).slice(0, 40); let best = ',', top = 0;
    for (const sep of [',', ';', '\t', '|']) { const count = new Map(); for (const l of lines) { const c = l.split(sep).length - 1; if (c) count.set(c, (count.get(c) || 0) + 1); } for (const [c, k] of count) if (k * Math.min(c, 6) > top) { top = k * Math.min(c, 6); best = sep; } }
    return best;
  }
  function parseCsv(text) {
    text = text.replace(/^\uFEFF/, ''); const told = /^"?sep=(.)"?\r?\n/i.exec(text), sep = told ? told[1] : separator(text), rows = told ? [[]] : []; let row = [], v = '', q = false;
    for (let i = told ? told[0].length : 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { v += '"'; i++; } else q = false; } else v += c; }
      else if (c === '"' && !v.trim()) { q = true; v = ''; }   // a quote in the middle of a cell is an inch mark
      else if (c === sep) { row.push(v); v = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(v); rows.push(row); row = []; v = ''; }
      else v += c;
    }
    if (v || row.length) { row.push(v); rows.push(row); } return rows;
  }
  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  const plainText = s => s.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => e[0] !== '#' ? ENT[e.toLowerCase()] ?? m : String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1))).replace(/\s+/g, ' ').trim();
  function webTables(html, name) {
    return [...html.matchAll(/<table[\s\S]*?<\/table>/gi)].map((t, i) => ({ name: i ? `${name} ${i + 1}` : name, rows: [...t[0].matchAll(/<tr[\s\S]*?(?=<tr|<\/table>)/gi)].map(r => [...r[0].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)(?=<t[dh]\b|<\/t[dh]>|<\/tr>|$)/gi)].map(c => plainText(c[1]))) }));
  }
  async function read(files) {
    const sheets = [];
    for (const f of files) {
      if (/^(~\$|\.)/.test(f.name)) continue;   // Excel's lock files and hidden files
      const name = f.name.replace(/\.\w+$/, ''), buffer = await f.arrayBuffer(), b = new Uint8Array(buffer), fail = text => { const e = new Error(text); e.file = f.name; throw e; };
      if (!b.length) fail('The file is empty.');
      if (b[0] === 0xD0 && b[1] === 0xCF) fail('This is an old .xls file, or a workbook with a password. Open it in Excel and save it as .xlsx, without a password.');
      if (b[0] === 0x50 && b[1] === 0x4B) { let book; try { book = await X.read(buffer); } catch (e) { fail(/workbook/i.test(e.message) ? e.message : 'The workbook could not be read. Open it in Excel and save it again as .xlsx.'); } for (const s in book) sheets.push({ name: s, rows: book[s] }); continue; }
      if (!/\.(csv|txt|tsv|tab|xls|xlsx|html?)$/i.test(f.name) || b[0] === 0x25 && b[1] === 0x50) fail('This file type is not supported. Use .xlsx or .csv.');
      const text = decode(b); if (/^\s*(<!doctype|<html|<table|<meta|<head)/i.test(text)) sheets.push(...webTables(text, name)); else sheets.push({ name, rows: parseCsv(text) });
    }
    return sheets;
  }
  return { read, parseCsv, decode, separator, webTables };
})();
if (typeof module !== 'undefined') module.exports = FILES;

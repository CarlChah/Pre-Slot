/* Opens the built page in a real browser and uses it the way a visitor would: every tab, a file of their own, the
   downloads, saved work, other money and a phone. GitHub runs it in Chrome's, Firefox's and Safari's engine.
     BROWSER=firefox npm run test:browser      (needs the playwright package) */
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert'), pw = require('playwright');
const ROOT = path.join(__dirname, '../..'), name = process.env.BROWSER || 'chromium', WAIT = 120000, faults = [];
const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(path.join(ROOT, 'index.html'))); });

(async () => {
  await new Promise(done => server.listen(0, '127.0.0.1', done)); const url = `http://127.0.0.1:${server.address().port}/`, browser = await pw[name].launch(); let step = 'start';
  const open = async options => {
    const ctx = await browser.newContext({ acceptDownloads: true, ...options }), p = await ctx.newPage(); p.setDefaultTimeout(30000);
    p.on('pageerror', e => faults.push(`${step}: ${e.message}`)); p.on('console', m => { if (m.type() === 'error' && !/favicon/i.test(m.text())) faults.push(`${step}: ${m.text()}`); });
    await p.goto(url); await ready(p); await p.click('#tour .x').catch(() => {}); return p;
  };
  const ready = async p => { await p.waitForTimeout(500); await p.waitForFunction(() => document.querySelector('#working').hidden && !document.querySelector('#savePlan').disabled && document.querySelector('#tiles').innerText.length > 40 && document.querySelector('#tab').innerText.length > 40, null, { timeout: WAIT }); };
  const sound = async (p, what) => { const t = await p.evaluate(() => ({ text: document.body.innerText, over: document.documentElement.scrollWidth - innerWidth })); assert.ok(!/\bNaN\b|undefined|\[object/.test(t.text), `${what}: odd text on the page`); assert.ok(t.over <= 1, `${what}: ${t.over} pixels wider than the screen`); };
  const file = async (p, click) => { const [d] = await Promise.all([p.waitForEvent('download'), click()]); return { name: d.suggestedFilename(), bytes: fs.readFileSync(await d.path()) }; };
  const menu = async (p, k, act) => { await p.click(`#setup [data-k=${k}]`); await act(); if (await p.$eval('#pop', e => !e.hidden)) await p.keyboard.press('Escape'); };
  const tabs = async p => { for (const v of await p.$$eval('#tabs button', l => l.map(b => b.dataset.v))) { step = 'tab ' + v; await p.click(`#tabs [data-v="${v}"]`); await p.waitForFunction(() => document.querySelector('#tab').innerText.length > 100, null, { timeout: 60000 }).catch(() => assert.fail(`${v} is empty`)); await sound(p, v); } await p.click('#tabs [data-v=decide]'); };
  const try_ = async (what, f) => { step = what; const t = Date.now(); try { await f(); console.log(`ok   ${name}: ${what}, ${((Date.now() - t) / 1000).toFixed(1)} s`); } catch (e) { faults.push(`${what}: ${String(e.message).split('\n')[0]}`); console.log(`FAIL ${name}: ${what}\n${e.stack}`); } };

  let p; await try_('opens with a plan', async () => { p = await open({ viewport: { width: 1360, height: 900 } }); await sound(p, 'start'); });
  if (p) {
    await try_('every tab', () => tabs(p));
    await try_('an item on the floor', async () => { await p.click('#tabs [data-v=store]'); await p.click('#tab [data-spot=see]'); assert.equal(await p.$eval('#show [data-v=plan]', e => e.getAttribute('aria-pressed')), 'true'); await sound(p, 'floor'); await p.click('#show [data-v=both]'); });
    await try_('the brief is a PDF', async () => { await p.click('#tabs [data-v=decide]'); const f = await file(p, () => p.click('#tab [data-d=brief]')); assert.match(f.name, /\.pdf$/); assert.equal(f.bytes.subarray(0, 5).toString(), '%PDF-'); });
    await try_('the business case is a workbook', async () => { const f = await file(p, () => p.click('#tab [data-d=case]')); assert.match(f.name, /\.xlsx$/); assert.equal(f.bytes.subarray(0, 2).toString(), 'PK'); });
    await try_('the plan is a workbook', async () => { const f = await file(p, () => p.click('#savePlan')); assert.match(f.name, /\.xlsx$/); assert.equal(f.bytes.subarray(0, 2).toString(), 'PK'); });
    await try_('pounds and meters', async () => { await menu(p, 'rules', async () => { await p.selectOption('#cur', 'GBP'); await p.click('#measures [data-m="1"]'); }); const t = await p.$eval('#tiles', e => e.innerText); assert.match(t, /£[\d,]+/); assert.match(t, /[\d.]+ m\b/); await sound(p, 'pounds'); await p.reload(); await ready(p); assert.match(await p.$eval('#tiles', e => e.innerText), /£[\d,]+/, 'forgotten on the next visit'); });
    await try_('an Excel file of their own', async () => { await p.click('#openUpload'); await p.setInputFiles('#file', path.join(ROOT, 'templates/pre-slot-template.xlsx')); await p.click('#upload [data-a=use]:not([disabled])'); await ready(p); await sound(p, 'own file'); });
    await try_('an empty building', async () => { await menu(p, 'start', () => p.click('#pop [data-v=empty]')); await ready(p); await sound(p, 'empty building'); });
    await try_('saved work opens again', async () => { let f; await menu(p, 'data', async () => { f = await file(p, () => p.click('#pop [data-do=keep]')); }); assert.equal(JSON.parse(f.bytes.toString()).app, 'pre-slot'); await p.click('#openUpload'); await p.setInputFiles('#file', { name: 'work.json', mimeType: 'application/json', buffer: f.bytes }); await ready(p); assert.match(await p.$eval('#setup', e => e.innerText), /Empty building/); assert.match(await p.$eval('#tiles', e => e.innerText), /£/); });
    await try_('the story plays', async () => { await p.click('#openStory'); const n = await p.$$eval('#story .bars button', l => l.length); assert.ok(n > 3); for (let i = 0; i < n; i++) { await p.waitForTimeout(1200); assert.ok(await p.$eval('#story', e => !e.hidden && e.innerText.length > 40)); await p.keyboard.press('ArrowRight'); } await sound(p, 'story'); await p.keyboard.press('Escape'); });
  }
  let q; await try_('a phone', async () => { q = await open({ viewport: { width: 390, height: 844 }, hasTouch: true }); await sound(q, 'phone'); await tabs(q); });
  await browser.close(); server.close();
  for (const f of new Set(faults)) console.log(`::error title=${name}::${f.replace(/[\r\n]+/g, ' ')}`); console.log(faults.length ? `${new Set(faults).size} faults in ${name}` : `All fine in ${name}`); process.exit(faults.length ? 1 : 0);
})();

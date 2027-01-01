// Puts everything into one page, index.html, and writes the upload template.
//   node build.js     (Node 18 or newer, no packages needed)
const fs = require('fs'), path = require('path');
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');
const part = file => read('src/' + file).replace(/\nif \(typeof module[^\n]*\n?/, '\n');   // drop the Node export line
const put = (page, marker, text) => { if (page.split(marker).length !== 2) throw new Error('Expected one marker ' + marker); return page.replace(marker, () => text); };
let page = read('src/page.html');
page = put(page, '/*@@STYLE@@*/', '\n' + read('src/style.css'));
page = put(page, '/*@@ENGINE@@*/', ['engine.js', 'worker.js'].map(part).join('\n'));   // also the worker's code
page = put(page, '/*@@THREE@@*/', read('vendor/three.min.js').trim());
page = put(page, '/*@@APP@@*/', ['sample.js', 'shop.js', 'xlsx.js', 'files.js', 'match.js', 'data.js', 'work.js', 'units.js', 'racks.js', 'film.js', 'pdf.js', 'case.js', 'books.js', 'view2d.js', 'view3d.js', 'analyze.js', 'app.js'].map(part).join('\n'));
page = put(page, '/*@@DECIDE@@*/', ['decide.js', 'sheets.js', 'proof.js'].map(part).join('\n'));
page = put(page, '/*@@WIZARD@@*/', ['wizard.js', 'analytics.js'].map(part).join('\n'));
page = put(page, '/*@@UPLOAD@@*/', part('upload.js'));
page = put(page, '/*@@STORY@@*/', part('story.js'));
page = put(page, '/*@@TOUR@@*/', part('tour.js'));   // shares the page's helpers
fs.writeFileSync(path.join(__dirname, 'index.html'), page);
const E = require('./src/engine.js'), book = require('./src/data.js').workbook(require('./src/sample.js').build(), E.slotsFromSettings(E.BUILDING));
fs.mkdirSync(path.join(__dirname, 'templates'), { recursive: true });
require('./src/xlsx.js').write(book).then(b => fs.writeFileSync(path.join(__dirname, 'templates/pre-slot-template.xlsx'), b));
console.log(`index.html: ${Math.round(page.length / 1024)} KB`);

/* The same two plans in 3D, with one camera for both so they always show the same corner. Feet map to scene units:
   x is across the aisles, y is up, and the front of the building faces the viewer. Needs the THREE global. */
const VIEW3D = (() => {
  const TYPE_HIGH = { pallet: 4, double: 4, lane: 4, deck: 1.6, flow: 1.15, shelf: .95, bins: .7 };   // feet of goods in a full slot
  const ROWS = { pallet: 1, double: 2, lane: 4, deck: 1, flow: 4, shelf: 1, bins: 1 };   // boxes behind each other
  const SUN = [-90, 160, 110];
  /* Keeps the picture moving on slow computers. Every computer starts with the full picture and keeps it, unless the time
     between two frames says that it can't: then the picture gets a little less sharp, one step or several at once, and later
     it tries again whether more is possible. When less detail does not help, the detail was not the problem and it comes back.
     No page code in here, so the tests can run it. steps is a list of { ratio, plain }, best first; set(step) shows one. */
  const SLOW = 24, FINE = 18.6;   // milliseconds a frame: about 42 a second, and about 54
  function pacer(steps, set, start = 0) {
    let level = Math.min(start, steps.length - 1), list = [], total = 0, skip = 2, tried = null, wait = 8000, next = 0, climbed = false, locked = 0, clock = 0, mean = 0;
    const go = l => { level = l; list = []; total = 0; skip = 2; set(steps[l]); }, area = l => steps[l].ratio ** 2 * (steps[l].plain ? .8 : 1);
    return {
      level: () => level, ratio: () => steps[level].ratio, plain: () => !!steps[level].plain, ms: () => mean, tired: () => level === steps.length - 1 && mean > 70,
      reset() { list = []; total = 0; skip = 2; },
      frame(ms) {   // ms since the frame before, only while the picture moves
        if (ms > 1500) return this.reset(); clock += ms; if (skip) { skip--; return; } list.push(ms); total += ms; if (total < 700 || list.length < 4) return;
        const kept = list.sort((a, b) => a - b).slice(0, Math.max(3, Math.round(list.length * .85))); mean = kept.reduce((a, b) => a + b, 0) / kept.length; list = []; total = 0;   // one hiccup does not count
        if (tried) {   // did it help? A screen shows a picture for a whole number of ticks, so a small step may not show yet
          const { from, was } = tried; if (mean > was * .9 && mean < 60) { const l = steps.findIndex((s, i) => i > level && area(i) < area(from) * .3); if (area(level) >= area(from) * .3 && l > 0) return go(l); tried = null; locked = clock + 60000; return go(from); } tried = null;
        }
        if (mean > SLOW) {
          if (climbed) { climbed = false; wait = Math.min(wait * 2, 300000); next = clock + wait; return go(level + 1); } if (level === steps.length - 1 || clock < locked) return; let l = level + 1; while (l < steps.length - 1 && mean * area(l) / area(level) > SLOW) l++;
          tried = { from: level, was: mean }; next = clock + wait; go(l);
        } else { climbed = false; if (level && mean < FINE && clock > next) { climbed = true; next = clock + wait; go(level - 1); } }
      },
    };
  }
  // Whether the pictures are drawn by the processor, because the browser has no graphics card to use.
  function soft() { try { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return true; const x = g.getExtension('WEBGL_debug_renderer_info'), name = x ? String(g.getParameter(x.UNMASKED_RENDERER_WEBGL)) : '', lose = g.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); return /swiftshader|llvmpipe|software|basic render/i.test(name); } catch (e) { return true; } }
  function create(canvas) {
    const weak = soft(), T = THREE, gl = new T.WebGLRenderer({ canvas, antialias: !weak, powerPreference: 'high-performance' }); gl.outputColorSpace = T.SRGBColorSpace; gl.setScissorTest(true);
    const cam = new T.PerspectiveCamera(36, 1, .5, 1500), ride = new T.PerspectiveCamera(58, 1, .5, 900), orbit = new T.OrbitControls(cam, canvas); orbit.enableDamping = true; orbit.dampingFactor = .12; orbit.maxPolarAngle = 1.45; orbit.minDistance = 25; orbit.maxDistance = 600;
    let pair = null, B = null, W = 0, H = 0, worlds = [], lastKey = '', mode = 'corner', lastDraw = 0, lone = false, moved = false, lead = null, stride = 0, drawnT = -1, shown = '', settling = false; const M = new T.Matrix4(), Q = new T.Quaternion(), P = new T.Vector3(), S = new T.Vector3(), C = new T.Color(), ray = new T.Raycaster(), UP = new T.Vector3(0, 1, 0);
    const lambert = (c, o) => new T.MeshLambertMaterial({ color: c, ...o }), box = new T.BoxGeometry(1, 1, 1), ball = new T.SphereGeometry(1, 14, 10), drum = new T.CylinderGeometry(1, 1, 1, 14), disc = new T.CircleGeometry(1, 20), lit = baked(), carton = cartons(), shared = new Set([box, ball, drum, disc, lit]);
    orbit.addEventListener('start', () => { moved = true; }); canvas.addEventListener('webglcontextrestored', () => { shown = ''; });
    // What the page may leave out on a slow computer: sharpness first, then the see-through reserve pallets. Without a graphics
    // card it starts low.
    const full = Math.min(2, window.devicePixelRatio || 1), steps = [{ ratio: full }, ...[1.5, 1.2].filter(x => x < full).map(ratio => ({ ratio })), ...(full > 1 ? [{ ratio: 1 }] : []), { ratio: 1, plain: true }, { ratio: .8, plain: true }];
    const speed = pacer(steps, () => resize(), weak ? steps.length - 1 : 0);
    function resize() { const r = canvas.getBoundingClientRect(), was = W / H; W = r.width; H = r.height; shown = ''; gl.setPixelRatio(speed.ratio()); gl.setSize(W, H, false); if (B && H && !moved && !(Math.abs(W / H - was) <= .02) && (mode === 'corner' || mode === 'top')) view(mode); }   // frames the building again unless someone turned the camera
    // The light never moves and most boxes are never turned, so the light on their six sides is worked out once, here. It is the
    // same light as in world(), and the picture is the same, but the graphics card has less to do for every pixel.
    function baked() {
      const g = box.clone(), n = g.attributes.normal, sun = new T.Vector3(...SUN).normalize(), sky = new T.Color('#ffffff'), ground = new T.Color('#555a62'), out = new Float32Array(n.count * 3);
      for (let i = 0; i < n.count; i++) { const up = n.getY(i) * .5 + .5, on = 1.8 * Math.max(0, n.getX(i) * sun.x + n.getY(i) * sun.y + n.getZ(i) * sun.z); ['r', 'g', 'b'].forEach((k, j) => { out[i * 3 + j] = ((ground[k] + (sky[k] - ground[k]) * up) * 2.2 + on) / Math.PI; }); }
      g.setAttribute('color', new T.BufferAttribute(out, 3)); return g;
    }
    const plain = o => new T.MeshBasicMaterial({ vertexColors: true, ...o });   // goes with the lit box
    // All the signs in one picture on one mesh.
    function signs(list) {   // [text, x, y, z]
      const cols = 8, rows = Math.ceil(list.length / cols), c = document.createElement('canvas'); c.width = cols * 128; c.height = rows * 128; const g = c.getContext('2d'), pos = [], uv = [], idx = [], nml = box.attributes.position, tex = box.attributes.uv; g.fillStyle = '#1d3f73'; g.fillRect(0, 0, c.width, c.height);
      list.forEach(([text, x, y, z], i) => {
        const u = i % cols, v = Math.floor(i / cols); g.save(); g.translate(u * 128, v * 128); g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(5, 5, 118, 118); g.fillStyle = '#fff'; g.font = '600 84px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 69); g.restore();
        const at = pos.length / 3; for (let k = 0; k < nml.count; k++) { pos.push(x + nml.getX(k) * 3.6, y + nml.getY(k) * 3.6, z + nml.getZ(k) * .2); uv.push((u + tex.getX(k)) / cols, 1 - (v + 1 - tex.getY(k)) / rows); } for (const k of box.index.array) idx.push(at + k);
      });
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); geo.setAttribute('uv', new T.BufferAttribute(new Float32Array(uv), 2)); geo.setIndex(idx); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 2; return new T.Mesh(geo, new T.MeshBasicMaterial({ map: t }));
    }
    function cartons() {   // four cartons with tape and a label, tinted by the color of the slot
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); for (const x of [0, 64]) for (const y of [0, 64]) { g.fillStyle = 'rgba(0,0,0,.1)'; g.fillRect(x, y + 28, 64, 8); g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(x + 38, y + 41, 18, 13); g.fillStyle = 'rgba(0,0,0,.55)'; for (let k = 0; k < 5; k++) g.fillRect(x + 40 + k * 3, y + 43, 1.5, 6); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3; g.strokeRect(x, y, 64, 64); } const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
    }
    // People and trucks are skeletons of parts that move together. The parts of all of them are drawn in four calls, one for each
    // shape, whatever the size of the crew.
    function part(parent, geo, color, x, y, z, w, h, d) { const m = new T.Object3D(); m.position.set(x, y, z); m.scale.set(w, h, d); m.userData = { geo, color: new T.Color(color) }; parent.add(m); return m; }
    function crowd(s) {
      const make = (geo, mat, n) => { const m = new T.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.count = 0; m.setColorAt(0, C.set('#fff')); m.instanceMatrix.setUsage(T.DynamicDrawUsage); s.add(m); return m; }; let kinds = null, room = 0;
      return groups => {
        if (!kinds || groups.length > room) { if (kinds) kinds.forEach(m => { s.remove(m); m.material.dispose(); m.dispose(); }); room = groups.length + 4; kinds = new Map([[box, make(box, lambert('#fff'), room * 24)], [drum, make(drum, lambert('#fff'), room * 4)], [ball, make(ball, lambert('#fff'), room * 3)], [disc, make(disc, new T.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .28, depthWrite: false }), room)]]); }
        kinds.forEach(m => { m.count = 0; });
        for (const g of groups) { g.updateMatrixWorld(true); for (const p of g.userData.parts) { if (!p.visible || !p.parent.visible) continue; const m = kinds.get(p.userData.geo), k = m.count++; m.setMatrixAt(k, p.matrixWorld); m.setColorAt(k, p.userData.color); } }
        kinds.forEach(m => { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; });
      };
    }
    const partsOf = g => { const out = []; g.traverse(o => { if (o.userData.geo) out.push(o); }); return out; };
    function mesh(parent, geo, mat, x, y, z, w, h, d) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(w, h, d); parent.add(m); return m; }
    function person(vest) {
      const g = new T.Group(), skin = '#d9a982', dark = '#2c3442', steel = '#c9ced6', body = part(g, drum, vest, 0, 3.6, 0, .72, 1.9, .5), legs = [-.32, .32].map(x => { const hip = new T.Group(); hip.position.set(x, 2.7, 0); part(hip, box, dark, 0, -1.3, 0, .42, 2.6, .5); g.add(hip); return hip; });
      const arms = [-.95, .95].map(x => { const a = new T.Group(); a.position.set(x, 4.4, 0); part(a, box, vest, 0, -.8, 0, .32, 1.7, .36); g.add(a); return a; }); part(g, ball, skin, 0, 5.2, 0, .48, .55, .48); part(g, ball, '#f4f5f7', 0, 5.45, 0, .56, .36, .6);
      const cart = new T.Group(); cart.position.z = 3.5; part(cart, box, steel, 0, .7, 0, 2.3, .25, 4.2); part(cart, box, steel, 0, 2.2, -2, 2.3, .16, .16); for (const x of [-1, 1]) { part(cart, box, steel, x, 1.5, -2, .14, 1.6, .14); part(cart, drum, dark, x * .9, .3, 1.5, .3, .25, .3).rotation.z = 1.57; }
      const load = [0, 1, 2, 3, 4, 5].map(i => part(cart, box, ['#c49a66', '#b3854f', '#d2ab78'][i % 3], i % 2 ? .55 : -.55, 1.35 + (i >> 2) * 1.1, (i % 4 >> 1) * 1.7 - .8, 1, 1, 1.5)); g.add(cart);
      part(g, disc, '#fff', 0, .09, 1.6, 1.7, 3.6, 1).rotation.x = -Math.PI / 2; g.scale.setScalar(1.15); g.userData = { body, legs, arms, load, parts: partsOf(g), calm: body.userData.color.clone(), red: body.userData.color.clone().add(new T.Color('#c01f20')) }; return g;
    }
    function truck() {
      const g = new T.Group(), paint = '#9887ef', dark = '#2a2d33'; part(g, box, paint, 0, 1.7, -.6, 3, 2.4, 3.6); part(g, box, dark, 0, 3.4, -1.6, 2.6, 1.2, 1.3); for (const x of [-1.2, 1.2]) { part(g, box, dark, x, 4.1, -2.1, .16, 5.2, .16); part(g, box, dark, x, 4.1, .9, .16, 5.2, .16); part(g, box, dark, x * .85, 5, 1.6, .25, 9, .3); part(g, box, dark, x * .6, .45, 3.6, .35, .14, 3.8); } part(g, box, dark, 0, 6.7, -.6, 2.7, .16, 3.3); part(g, ball, '#f4f5f7', 0, 5, -.6, .5, .5, .5); part(g, drum, '#2c3442', 0, 3.9, -.6, .6, 1.7, .6);
      const load = new T.Group(); part(load, box, '#a9763f', 0, .75, 3.7, 3.2, .45, 3.4); part(load, box, '#c49a66', 0, 2.6, 3.7, 3, 3.2, 3.2); g.add(load); g.userData = { load, parts: partsOf(g) }; return g;
    }
    // Stock runs down as it is picked: whole layers of a pallet, and the height of what is left on a shelf. Lanes and deep racks
    // hold several boxes, one behind the other, and lose them from the back because the goods roll to the front.
    function clearOut(goods, z) { for (let k = 0; k < z.n; k++) goods.setMatrixAt(z.first + k, M.makeScale(0, 0, 0)); }
    function fillTo(goods, z, f) {
      const n = z.n; for (let k = 0; k < n; k++) { const left = n > 1 ? f * n - k : f, on = k === 0 || left > .02, w = z.w / n, tall = Math.max(n > 1 && k ? .34 : .12, Math.ceil(Math.min(1, left) * 6) / 6) * z.h; goods.setMatrixAt(z.first + k, on ? M.compose(P.set(z.x + z.out * (k - (n - 1) / 2) * w, z.y + tall / 2, z.z), Q.identity(), S.set(w - (n > 1 ? .25 : 0), tall, z.d)) : M.makeScale(0, 0, 0)); }
    }
    // Where the goods of slot l stand, in scene units. F is the footprint of the building.
    function cell(B, F, l) { const q = B.slots[l], a = B.aisles[B.aisle[l]], x = a.x + (q.side ? 1 : -1) * (a.width / 2 + a.depth / 2); return { x: x - B.width / 2, y: q.base / 12 + .1, z: B.length / 2 - (F[l * 4 + 1] + F[l * 4 + 3] / 2), w: a.depth - .5, h: TYPE_HIGH[q.type], d: F[l * 4 + 3] - (q.type === 'bins' ? .2 : .45), out: q.side ? 1 : -1, n: ROWS[q.type] }; }
    function world(B) {
      const zOf = y => B.length / 2 - y, xOf = x => x - B.width / 2;
      const s = new T.Scene(); s.background = new T.Color('#0e0f11'); s.fog = new T.Fog('#0e0f11', 340, 900); s.add(new T.HemisphereLight('#ffffff', '#555a62', 2.2)); const sun = new T.DirectionalLight('#ffffff', 1.8); sun.position.set(...SUN); s.add(sun);
      const L = B.length, far = zOf(L + 34), near = zOf(-34), left = -B.width / 2 - 14, right = -left, mid = (far + near) / 2, set = (m, i, x, y, z, w, h, d) => m.setMatrixAt(i, M.compose(P.set(x, y, z), Q.identity(), S.set(w, h, d)));
      const many = (list, mat, geo = box) => { const m = new T.InstancedMesh(geo, mat, Math.max(1, list.length)); m.count = list.length; list.forEach((v, i) => set(m, i, ...v)); m.frustumCulled = false; s.add(m); return m; };
      // Everything that stands still is one mesh, however many colors it has. what is a list of [boxes, color].
      const still = (what, to = s) => { const n = what.reduce((a, [l]) => a + l.length, 0), m = new T.InstancedMesh(lit, plain(), Math.max(1, n)); m.count = n; m.frustumCulled = false; let i = 0; for (const [l, color] of what) { C.set(color); for (const v of l) { set(m, i, ...v); m.setColorAt(i++, C); } } to.add(m); return m; };
      const runs = B.mid ? [[0, B.mid * 8], [B.mid * 8 + 14, L]] : [[0, L]], along = runs.map(([a, b]) => [zOf((a + b) / 2), b - a]), posts = runs.flatMap(([a, b]) => Array.from({ length: Math.round((b - a) / 8) + 1 }, (_, k) => a + k * 8));   // each run of racks from the front to the back: its middle and length, and where its uprights stand
      const paint = [], ups = [], beams = [], decks = [], goodsUp = [], wood = [], rolls = [], walls = [], doors = [];
      B.aisles.forEach(a => { for (const e of [-1, 1]) for (const [z, d] of along) paint.push([xOf(a.x + e * (a.width / 2 - .25)), .03, z, .22, .05, d]); }); for (const y of [-2, -13, ...B.mid ? [B.midY - 5, B.midY + 5] : []]) paint.push([0, .03, zOf(y), B.width, .05, .22]); paint.push([0, .03, zOf(L + 2), B.width, .05, .22]);
      // walls on the far sides only, so nothing blocks the view; doors for the reserve and inbound at the back
      walls.push([0, 11, far, right - left, 22, .6], [left, 11, mid, .6, 22, near - far], [right, 11, mid, .6, 22, near - far]); const nd = Math.max(3, Math.floor(B.width / 26)); for (let i = 0; i < nd; i++) doors.push([left + (right - left) * (i + .5) / nd, 5, far + .5, 9, 10, .4]);
      const wall = many(walls, lambert('#545b66', { transparent: true, opacity: .35, side: T.DoubleSide, depthWrite: false }));
      // the roof, its steel and a row of lights over each aisle, seen only from inside
      const roof = new T.Group(), steel = [], lamps = []; for (let z = far + 12; z < near; z += 24) steel.push([0, 21, z, right - left, 1.1, .35]);
      B.aisles.forEach(a => { for (let z = near - 14; z > far + 8; z -= 16) lamps.push([xOf(a.x), 20.2, z, .8, .2, 7]); }); still([[[[0, 22.2, mid, right - left, .3, near - far]], '#3d434b'], [steel, '#59616c']], roof); roof.add(many(lamps, new T.MeshBasicMaterial({ color: '#fdf8ea', fog: false }))); s.add(roof);
      const front = still([[[[0, 11, near, right - left, 22, .6]], '#545b66'], [doors.map(([x]) => [x, 5, near - .5, 9, 10, .4]), '#a7afba']]);
      B.aisles.forEach((a, i) => {
        const lv = [...new Set(B.slots.filter(q => q.aisle === a.name).map(q => q.base))].sort((p, q) => p - q), K = PRESLOT.TYPES[a.type], stock = a.type === 'pallet' || a.type === 'double', roll = a.type === 'flow' || a.type === 'lane', top = stock ? 17 : lv[lv.length - 1] / 12 + (K.pallets ? 6.5 : 2);
        for (const side of [-1, 1]) {
          const x = xOf(a.x + side * (a.width / 2 + a.depth / 2)); for (const y of posts) for (const e of a.depth > 6 ? [-1, 0, 1] : [-1, 1]) ups.push([x + e * (a.depth / 2 - .15), top / 2, zOf(y), .25, top, .25]);
          for (const [z, d] of along) { if (stock) for (const h of [6, 12]) for (const e of [-1, 1]) beams.push([x + e * (a.depth / 2 - .15), h, z, .22, .42, d]); else for (const v of lv) { decks.push([x, v / 12, z, a.depth, .1, d]); if (a.type === 'deck' || roll) for (const e of [-1, 1]) beams.push([x + e * (a.depth / 2 - .1), v / 12 - .1, z, .16, .3, d]); if (a.type === 'lane') for (let k = 1; k < 9; k++) rolls.push([x + (k / 9 - .5) * a.depth, v / 12 + .08, z, .16, .16, d]); } }
          if (stock) for (let b = 0; b < B.bays; b++) for (const p of [2, 6]) for (const h of [6.2, 12.2]) for (const e of a.type === 'double' ? [-1, 1] : [0]) if ((b * 7 + p * 3 + i * 5 + Math.round(h) + side + e * 2) % 9 > 1) { const hi = 3.1 + ((b * 5 + p + i) % 4) * .35, xx = x + e * 2.1; const z = zOf(B.starts[b] + p); wood.push([xx, h + .3, z, 3.5, .4, 3.4]); goodsUp.push([xx, h + .5 + hi / 2, z, 3.3, hi, 3.3]); }
        }
      });
      s.add(signs(B.aisles.map(a => [a.name, xOf(a.x), 14.5, zOf(-1.5)])));
      const shade = B.aisles.flatMap(a => [-1, 1].flatMap(e => along.map(([z, d]) => [xOf(a.x + e * (a.width / 2 + a.depth / 2)), .02, z, a.depth + .6, .04, d + .8])));   // under the racks
      const rmat = plain({ color: '#c2a077', map: carton, transparent: true, opacity: .15, depthWrite: false }), wmat = plain({ color: '#8a6238', transparent: true, opacity: .15, depthWrite: false }), high = [many(goodsUp, rmat, lit), many(wood, wmat, lit)];
      // packing: a conveyor with boxes, and benches
      const px = xOf(B.depot.x), pz = zOf(B.depot.y - 6), seven = [-3, -2, -1, 0, 1, 2, 3], five = [-2, -1, 0, 1, 2], pack = i => [px + i * 6 + 1, 3.6, pz, 2.4, 1.5 + (i & 1) * .5, 1.9];
      const packing = [[[[px, 2.6, pz, 44, .3, 2.6]], '#59616b'], [[-4, ...seven, 4].map(i => [px + i * 5.2, 1.3, pz, .3, 2.6, 2.2]), '#444b54'], [seven.filter(i => i % 2).map(pack), '#c49a66'], [seven.filter(i => !(i % 2)).map(pack), '#b3854f'], [five.map(i => [px + i * 9, 2.8, pz + 6, 6, .25, 3]), '#7b8490'], [five.map(i => [px + i * 9, 1.4, pz + 6, 5.4, 2.7, .3]), '#434a53']];
      const cells = VIEW2D.floorCells(B), floor = new T.InstancedMesh(box, new T.MeshBasicMaterial(), cells.length); floor.frustumCulled = false; cells.forEach(([x, y, w, d], c) => { set(floor, c, xOf(x), .05, zOf(y), w, .06, d); floor.setColorAt(c, C.set('#34383e')); }); floor.visible = false; s.add(floor);
      // zone picking: a conveyor along the front, and the totes on it
      const line = new T.Group(), x0 = xOf(B.aisles[0].x) - 6, x1 = xOf(B.aisles[B.aisles.length - 1].x) + 6, legs = []; for (let x = x0 + 2; x < x1; x += 9) legs.push([x, 1.2, zOf(-9.8), .3, 2.4, 1.9]);
      still([[[[(x0 + x1) / 2, 2.4, zOf(-9.8), x1 - x0, .3, 2.2]], '#59616b'], [[-1, 1].map(e => [(x0 + x1) / 2, 2.6, zOf(-9.8) + e * 1.15, x1 - x0, .35, .12]), '#d9702a'], [legs, '#444b54']], line); s.add(line);
      const totes = new T.InstancedMesh(lit, plain({ color: '#3f7fd0' }), 300); totes.frustumCulled = false; totes.count = 0; line.add(totes);
      const goods = new T.InstancedMesh(lit, plain({ map: carton }), B.slots.reduce((a, q) => a + ROWS[q.type], 0)), size = []; goods.frustumCulled = false; let first = 0; const F = VIEW2D.footprint(B);
      B.slots.forEach((q, l) => { size[l] = { ...cell(B, F, l), first }; for (let k = 0; k < size[l].n; k++) goods.setColorAt(first++, C.set('#333')); fillTo(goods, size[l], 1); }); s.add(goods);
      // after the goods, and the floor last, so that nothing is painted that something else covers
      still([[decks, '#6a717b'], [rolls, '#aeb6c0'], [ups, '#2f5f9e'], [beams, '#d9702a'], ...packing, [doors, '#a7afba'], [paint, '#c9a227'], [shade, '#1f2226'], [[[0, -.5, mid, right - left, 1, near - far]], '#34383e']]);
      // the slots just picked from light up; this way of mixing colors is the same as painting white over them, thinner and thinner
      const glow = new T.InstancedMesh(box, new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: 5, blendSrc: 201, blendDst: 203, fog: false }), 14); glow.frustumCulled = false; glow.count = 0; glow.setColorAt(0, C.set('#000')); s.add(glow); const mark = mesh(s, box, new T.MeshBasicMaterial({ color: '#ffffff', wireframe: true }), 0, 0, 0, 1, 1, 1); mark.visible = false;
      s.updateMatrixWorld(true); s.matrixWorldAutoUpdate = false; return { B, xOf, zOf, s, goods, glow, mark, rmat, wmat, high, crew: crowd(s), wall, roof, front, line, totes, floor, size, stock: { key: '', i: 0, t: 0 }, left: new Float32Array(B.slots.length).fill(1), bare: new Uint8Array(B.slots.length), flying: null, walked: -1, people: [], trucks: [], eye: null, look: null, who: 0 };
    }
    function clear() { worlds.filter(Boolean).forEach(w => w.s.traverse(o => { if (o.geometry && !shared.has(o.geometry)) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material) { if (o.material.map && o.material.map !== carton) o.material.map.dispose(); o.material.dispose(); } })); worlds = []; lastKey = ''; }
    const alike = (a, b) => a.slots.length === b.slots.length && a.width === b.width && a.length === b.length && a.mid === b.mid && a.depot.x === b.depot.x && a.aisles.every((q, i) => q.type === b.aisles[i].type);
    function setBuilding(b) { const same = pair && b.every((x, i) => alike(x, pair[i])); pair = b; B = b[0].width > b[1].width ? b[0] : b[1]; if (same) { lastKey = ''; return; } clear(); view(mode); }
    function view(name, who) { moved = false; lead = who ?? null; if (!B) { mode = name; return; }
      mode = name; orbit.minDistance = 25; orbit.enabled = name !== 'ride' && name !== 'film'; worlds.forEach(w => { if (w) w.eye = null; }); if (name === 'ride' || name === 'film') return; const w = W < 700 || lone ? W : W / 2, h = W < 700 && !lone ? H / 2 : H, ax = B.aisles[Math.floor(B.aisles.length / 2)].x - B.width / 2, Z = B.length / 2; cam.aspect = w / h; cam.updateProjectionMatrix();
      if (name === 'aisle') { cam.position.set(ax, 15, Z + 56); orbit.target.set(ax, 5, 0); orbit.update(); return; }
      const { at, d, from } = whole(name === 'top' ? new T.Vector3(0, 1, .001) : new T.Vector3(-.42, .74, 1.02)); cam.position.copy(at).addScaledVector(from, d); orbit.target.copy(at); orbit.update();
    }
    // How far to step back in this direction, and where to look, so that the whole floor is in view and centered.
    function whole(from) {
      from.normalize(); const X = B.width / 2 + 4, Z = B.length / 2, at = new T.Vector3(0, 0, 6), ends = [-X, X].flatMap(x => [[x, 0, Z + 26], [x, 0, -Z - 16], [x, 14, -Z - 16], [x, 12, Z + 4]]), v = new T.Vector3(); let d = 200;
      for (let k = 0; k < 14; k++) { cam.position.copy(at).addScaledVector(from, d); cam.lookAt(at); cam.updateMatrixWorld(); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (const e of ends) { v.set(...e).project(cam); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } const half = d * Math.tan(cam.fov * Math.PI / 360); at.addScaledVector(v.setFromMatrixColumn(cam.matrixWorld, 0), (x0 + x1) / 2 * half * cam.aspect); at.z -= (y0 + y1) / 2 * half / Math.max(.4, from.y); d *= Math.max((x1 - x0) / 1.9, (y1 - y0) / 1.8); }
      cam.far = Math.max(1500, d * 3); orbit.maxDistance = Math.max(600, d * 1.5); cam.updateProjectionMatrix(); return { at, d, from };
    }
    // The story moves the camera itself: az and el are angles, zoom is a share of the distance that shows the whole floor, and
    // lift moves the picture up.
    let asked = null, idle = false, crisp = false, since = 0; const tints = new Map(), tint = c => { let v = tints.get(c); if (!v) tints.set(c, v = new T.Color(c)); return v; };
    function pose(p) { asked = p; if (mode !== 'film') view('film'); }
    function film(aspect) { if (!asked) return; cam.aspect = aspect; cam.updateProjectionMatrix(); const { az, el, zoom, lift = 0 } = asked, { at, d, from } = whole(new T.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))); cam.position.copy(at).addScaledVector(from, d * zoom * (aspect < .8 ? .74 : 1)); cam.lookAt(at); cam.projectionMatrix.elements[9] -= lift; }   // lift makes room for the words below; an upright phone comes closer and lets the sides go
    const near = (path, t, hint) => { const a = VIEW2D.at(path, t, hint), k = Math.min(a.i + 1, path.length / 4 - 1); a.dx = path[k * 4 + 1] - path[a.i * 4 + 1]; a.dy = path[k * 4 + 2] - path[a.i * 4 + 2]; return a; };
    const turn = (from, to, f) => { let d = (to - from) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return from + d * f; };
    function place(g, a, wd) { g.position.set(wd.xOf(a.x), 0, wd.zOf(a.y)); if (Math.abs(a.dx) + Math.abs(a.dy) > .01) { const h = Math.atan2(a.dx, -a.dy); const was = g.rotation.y; g.rotation.y = g.userData.set ? turn(was, h, .3) : h; g.userData.set = true; if (Math.abs(g.rotation.y - was) > .01) settling = true; } }
    // The moves, as boxes that fly from slot to slot in a high arc, or in from the doors at the back.
    const AIR = 900, spots = new Map(); let spotsOf = null;
    function spot(side, l) { if (spotsOf !== pair) { spotsOf = pair; spots.clear(); } const k = side + '.' + l; let v = spots.get(k); if (!v) { const f = 'F' + side; if (!spots.has(f)) spots.set(f, VIEW2D.footprint(pair[side])); spots.set(k, v = cell(pair[side], spots.get(f), l)); } return v; }
    function inTheAir(wd, list) {
      if (!wd.flying) { wd.flying = new T.InstancedMesh(lit, plain({ map: carton }), AIR); wd.flying.frustumCulled = false; wd.flying.setColorAt(0, C.set('#fff')); wd.s.add(wd.flying); } const m = wd.flying, n = m.count = list ? Math.min(AIR, list.length) : 0; m.visible = n > 0;
      for (let i = 0; i < n; i++) {
        const v = list[i], b = spot(1, v.b), a = v.a ? spot(v.a[0], v.a[1]) : { x: b.x * .8, y: 3, z: -B.length / 2 - 34, w: 3, h: 3, d: 3 }, f = v.f < .5 ? 2 * v.f * v.f : 1 - (2 - 2 * v.f) ** 2 / 2, far = Math.hypot(b.x - a.x, b.z - a.z), at = k => a[k] + (b[k] - a[k]) * f, h = at('h');
        m.setMatrixAt(i, M.compose(P.set(at('x'), at('y') + h / 2 + Math.sin(Math.PI * f) * (17 + far * .1), at('z')), Q.identity(), S.set(at('w') * 1.12, h * 1.12, at('d') * 1.12))); m.setColorAt(i, C.set(v.color));
      }
      if (n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    }
    function draw(sides, t, o) {
      if (!B || !W) return; const wall = performance.now(), passed = wall - lastDraw; lastDraw = wall; if (lone !== (sides.length === 1)) { lone = sides.length === 1; if (mode === 'corner' || mode === 'top') view(mode); } for (const s of sides) if (!worlds[s.i]) { worlds[s.i] = world(pair[s.i]); lastKey = ''; }
      const key = o.key + '|' + sides.map(s => s.key).join();
      if (key !== lastKey) { sides.forEach(s => {
        const wd = worlds[s.i], g = wd.goods; let news = false; if (wd.full !== !!o.film) { wd.full = !!o.film; news = true; wd.bare.fill(2); }
        wd.size.forEach((z, l) => { const c = o.color(l, s), none = c ? 0 : 1; if (c) { const C = tint(c); for (let k = 0; k < z.n; k++) g.setColorAt(z.first + k, C); } if (none !== wd.bare[l]) { wd.bare[l] = none; news = true; if (none) clearOut(g, z); else fillTo(g, z, wd.full ? 1 : wd.left[l]); } });
        g.instanceColor.needsUpdate = true; if (news) { g.instanceMatrix.clearUpdateRanges(); g.instanceMatrix.needsUpdate = true; }
      }); lastKey = key; }
      if (mode !== 'ride' && mode !== 'film') orbit.update(); const stack = W < 700 && sides.length === 2, n = sides.length, w = stack ? W : W / n, h = stack ? H / 2 : H, solid = mode === 'ride' || mode === 'aisle' || cam.position.y < 34, lag = Math.min(.5, passed / 1000), inside = mode === 'ride' || cam.position.y < 20 && Math.abs(cam.position.x) < B.width / 2 + 13;
      cam.aspect = ride.aspect = w / h; cam.updateProjectionMatrix(); ride.updateProjectionMatrix(); if (mode === 'film') film(w / h);
      // Nothing moves: the picture that is there is still right.
      const eyes = [...cam.position.toArray().map(x => x.toFixed(2)), ...cam.quaternion.toArray().map(x => x.toFixed(5))].join(), sel = o.select ? sides.map(s => o.select(s).map(x => x[0]).join()).join('/') : '', look = [t, lastKey, mode, lone, stack, eyes, cam.zoom, sel, !!o.film].join('|'); const quiet = look === shown && !settling && !(o.film && o.film.length); if (!quiet) { if (crisp) { crisp = false; resize(); } shown = look; } else { if (!idle) since = wall; idle = true; if (crisp || !speed.level() || wall - since < 350) return; crisp = true; gl.setPixelRatio(full); gl.setSize(W, H, false); }   // a still picture is always sharp, also on a slow computer
      if (quiet) speed.reset(); else if (idle) { idle = false; speed.reset(); } else speed.frame(passed); if (t !== drawnT) stride += Math.min(100, passed) / 110; drawnT = t; settling = false; const tick = stride, plainly = speed.plain() && !solid && !crisp;
      sides.forEach((s, i) => {
        const wd = worlds[s.i], sim = s.sim, { xOf, zOf } = wd; s.hints3 = sim.hints3 || (sim.hints3 = []); wd.roof.visible = inside; wd.front.visible = mode === 'ride'; wd.wall.material.opacity = inside ? 1 : .35; wd.wall.material.depthWrite = inside; wd.rmat.opacity = wd.wmat.opacity = solid ? 1 : .15; if (wd.rmat.depthWrite !== solid) { wd.rmat.depthWrite = wd.wmat.depthWrite = solid; } wd.high.forEach(m => { m.visible = !plainly; });
        const spots = sim.paths.map((p, j) => {
          const g = wd.people[j] || (wd.people[j] = person(j % 2 ? '#e8662a' : '#c6d92f')); const a = near(p, t, s.hints3[j] || (s.hints3[j] = {})), u = g.userData, go = a.state === 0 && Math.abs(a.dx) + Math.abs(a.dy) > .01; place(g, a, wd);
          u.legs.forEach((q, k) => { q.rotation.x = go ? Math.sin(tick + j + k * Math.PI) * .6 : 0; }); u.arms.forEach((q, k) => { q.rotation.x = a.state === 1 ? -1.5 + Math.sin(tick * .7 + k) * .25 : -.7; }); u.body.userData.color = a.state === 2 ? u.red : u.calm; const full = Math.min(6, 1 + a.i % 46 / 8); u.load.forEach((b, k) => { b.visible = a.state !== 3 && k < full; }); return a;
        });
        sim.trucks.forEach((p, j) => { const g = wd.trucks[j] || (wd.trucks[j] = truck()); const a = near(p, t, s.hints3[100 + j] || (s.hints3[100 + j] = {})); place(g, a, wd); g.userData.load.visible = a.state !== 3; }); wd.crew([...wd.people.slice(0, sim.paths.length), ...wd.trucks.slice(0, sim.trucks.length)]);
        wd.floor.visible = !!o.steps; if (o.steps && Math.abs(t - wd.walked) > 20 + (t > sim.end ? 1e9 : 0) || o.steps && wd.walkedKey !== s.key) { const v = VIEW2D.footsteps(wd.B, sim, t).now; for (let c = 0; c < v.length; c++) wd.floor.setColorAt(c, C.set(v[c] < .5 ? '#2a2d32' : VIEW2D.heat(v[c] / o.top))); wd.floor.instanceColor.needsUpdate = true; wd.walked = t; wd.walkedKey = s.key; }
        wd.line.visible = sim.belt.length > 0; if (wd.line.visible) { const on = VIEW2D.totes(sim, t); wd.totes.count = Math.min(300, on.length); for (let j = 0; j < wd.totes.count; j++) wd.totes.setMatrixAt(j, M.compose(P.set(xOf(on[j]), 3.2, zOf(-9.8)), Q.identity(), S.set(1.9, 1.2, 1.4))); wd.totes.instanceMatrix.needsUpdate = true; }
        const st = wd.stock, sk = sim.stock; if (st.key !== s.key || t < st.t) { st.key = s.key; st.i = 0; } let seen = 0; while (st.i < sk.length && sk[st.i] <= t) { const l = sk[st.i + 1]; wd.left[l] = sk[st.i + 2]; if (!wd.bare[l] && !wd.full) { const z = wd.size[l], m = wd.goods.instanceMatrix; fillTo(wd.goods, z, wd.left[l]); if (++seen < 200) m.addUpdateRange(z.first * 16, z.n * 16); else m.clearUpdateRanges(); } st.i += 3; } st.t = t; if (seen) wd.goods.instanceMatrix.needsUpdate = true;
        if (o.film || wd.flying) inTheAir(wd, o.film);
        const pk = sim.picks; let lo = 0, hi = pk.length / 4, used = 0; while (lo < hi) { const m = lo + hi >> 1; if (pk[m * 4] < t) lo = m + 1; else hi = m; }
        for (let j = lo - 1; j >= 0 && pk[j * 4] > t - 40 && used < 14; j--) { const z = wd.size[pk[j * 4 + 1]]; wd.goods.getMatrixAt(z.first, M); M.decompose(P, Q, S); M.compose(P, Q, S.multiplyScalar(1.05)); wd.glow.setMatrixAt(used, M); const f = .8 * (1 - (t - pk[j * 4]) / 40); wd.glow.setColorAt(used++, C.setRGB(f, f, f)); }
        wd.glow.count = used; wd.glow.visible = used > 0; if (used) wd.glow.instanceMatrix.needsUpdate = wd.glow.instanceColor.needsUpdate = true;
        const on = o.select ? o.select(s) : []; wd.mark.visible = on.length > 0; if (on.length) { const z = wd.size[on[0][0]]; wd.mark.position.set(z.x, z.y + z.h / 2, z.z); wd.mark.scale.set(z.w + .3, z.h + .3, z.d + .2); wd.mark.updateMatrixWorld(); }
        let eye = cam;
        if (mode === 'ride' && wd.people.length) {   // behind one picker, turning with them; someone else takes over when they are done
          if (lead != null) { wd.who = lead; lead = null; } if (spots[wd.who] === undefined || spots[wd.who].state === 3 && t > sim.end * .9) { const k = spots.findIndex(a => a.state !== 3); if (k >= 0) wd.who = k; }
          const g = wd.people[wd.who] || wd.people[wd.who = 0], r = g.rotation.y, back = P.set(g.position.x - Math.sin(r) * 13, 9.5, g.position.z - Math.cos(r) * 13), ahead = S.set(g.position.x + Math.sin(r) * 14, 3.6, g.position.z + Math.cos(r) * 14); if (!wd.eye) { wd.eye = back.clone(); wd.look = ahead.clone(); } if (wd.eye.distanceToSquared(back) + wd.look.distanceToSquared(ahead) > .0004) settling = true; wd.eye.lerp(back, 1 - Math.exp(-lag * 5)); wd.look.lerp(ahead, 1 - Math.exp(-lag * 7)); ride.position.copy(wd.eye); ride.lookAt(wd.look); eye = ride;
        }
        const x = stack ? 0 : i * w, y = stack ? (1 - i) * h : 0, pad = i && !stack ? 1 : 0; gl.setViewport(x + pad, y, w - pad, h); gl.setScissor(x + pad, y, w - pad, h); const off = eye === cam ? cam.position.length() : 0; wd.s.fog.near = Math.max(340, off * 1.1); wd.s.fog.far = Math.max(900, off * 2.6); gl.render(wd.s, eye);
      });
    }
    function pick(px, py, on) {   // on: the plans in view, 0 and 1
      const n = on.length;
      const stack = W < 700 && n === 2, w = stack ? W : W / n, h = stack ? H / 2 : H, i = stack ? Math.floor(py / h) : Math.floor(px / w); const wd = worlds[on[i]]; if (!wd || mode === 'ride') return null;
      ray.setFromCamera(new T.Vector2(((px - (stack ? 0 : i * w)) / w) * 2 - 1, 1 - ((py - (stack ? i * h : 0)) / h) * 2), cam); const { origin: a, direction: d } = ray.ray; let best = Infinity, slot = -1;
      wd.size.forEach((z, l) => {   // the first box the line of sight goes into
        if (wd.bare[l]) return; const w = z.w / 2, e = z.d / 2; let t0 = 0, t1 = best; const cutBy = (p, v, lo, hi) => { const a = (lo - p) / v, b = (hi - p) / v; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); };
        cutBy(a.x, d.x, z.x - w, z.x + w); cutBy(a.y, d.y, z.y, z.y + z.h * Math.max(.2, wd.full ? 1 : wd.left[l])); cutBy(a.z, d.z, z.z - e, z.z + e); if (t0 < t1) { best = t0; slot = l; }
      }); return { side: i, slot };
    }
    // Flies to one slot and looks at it from its aisle.
    function see(side, l) {
      const b = pair[side], q = b.slots[l], a = b.aisles[b.aisle[l]], x = a.x - b.width / 2, z = b.length / 2 - b.y[l], out = q.side ? 1 : -1; mode = 'aisle'; orbit.enabled = true;
      cam.position.set(x - out * (a.width / 2 - .6), 6.2, z + 11); orbit.target.set(x + out * (a.width / 2 + 1), Math.max(1.5, q.z / 12), z); orbit.minDistance = 4; orbit.update();
    }
    return { resize, setBuilding, draw, pick, view, see, pose, stats: () => ({ ms: speed.ms(), level: speed.level(), sharp: speed.ratio(), tired: speed.tired(), calls: gl.info.render.calls, triangles: gl.info.render.triangles }) };
  }
  return { create, pacer, soft };
})();
if (typeof module !== 'undefined') module.exports = VIEW3D;

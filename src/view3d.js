/* The same two plans in 3D, with one camera for both so they always show the same corner. Feet map to scene units:
   x is across the aisles, y is up, and the front of the building faces the viewer. Needs the THREE global. */
const VIEW3D = (() => {
  function create(canvas) {
    const T = THREE, gl = new T.WebGLRenderer({ canvas, antialias: true }); gl.outputColorSpace = T.SRGBColorSpace; gl.setScissorTest(true);
    const cam = new T.PerspectiveCamera(36, 1, .5, 1500), ride = new T.PerspectiveCamera(58, 1, .5, 900), orbit = new T.OrbitControls(cam, canvas); orbit.enableDamping = true; orbit.dampingFactor = .12; orbit.maxPolarAngle = 1.45; orbit.minDistance = 25; orbit.maxDistance = 600;
    let B = null, W = 0, H = 0, worlds = [], lastKey = '', mode = 'corner', lastDraw = 0; const M = new T.Matrix4(), Q = new T.Quaternion(), P = new T.Vector3(), S = new T.Vector3(), C = new T.Color(), ray = new T.Raycaster(), UP = new T.Vector3(0, 1, 0);
    const lambert = (c, o) => new T.MeshLambertMaterial({ color: c, ...o }), box = new T.BoxGeometry(1, 1, 1), ball = new T.SphereGeometry(1, 14, 10), drum = new T.CylinderGeometry(1, 1, 1, 14), disc = new T.CircleGeometry(1, 20), shared = new Set([box, ball, drum, disc]);
    const zOf = y => B.length / 2 - y, xOf = x => x - B.width / 2;
    function resize() { const r = canvas.getBoundingClientRect(); W = r.width; H = r.height; gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); gl.setSize(W, H, false); }
    function sign(text, w = 128, h = 128, size = 84) {   // painted text, for aisle signs and floor names
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#1d3f73'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(5, 5, w - 10, h - 10); g.fillStyle = '#fff'; g.font = `600 ${size}px "Barlow Condensed", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 5); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
    }
    function cartons() {   // four cartons with tape and a label, tinted by the color of the slot
      const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128); for (const x of [0, 64]) for (const y of [0, 64]) { g.fillStyle = 'rgba(0,0,0,.1)'; g.fillRect(x, y + 28, 64, 8); g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(x + 38, y + 41, 18, 13); g.fillStyle = 'rgba(0,0,0,.55)'; for (let k = 0; k < 5; k++) g.fillRect(x + 40 + k * 3, y + 43, 1.5, 6); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3; g.strokeRect(x, y, 64, 64); } const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
    }
    function mesh(parent, geo, mat, x, y, z, w, h, d) { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(w, h, d); parent.add(m); return m; }
    function person(vest) {
      const g = new T.Group(), skin = lambert('#d9a982'), dark = lambert('#2c3442'), body = mesh(g, drum, lambert(vest), 0, 3.6, 0, .72, 1.9, .5), legs = [-.32, .32].map(x => { const hip = new T.Group(); hip.position.set(x, 2.7, 0); mesh(hip, box, dark, 0, -1.3, 0, .42, 2.6, .5); g.add(hip); return hip; });
      const arms = [-.95, .95].map(x => { const a = new T.Group(); a.position.set(x, 4.4, 0); mesh(a, box, lambert(vest), 0, -.8, 0, .32, 1.7, .36); g.add(a); return a; }); mesh(g, ball, skin, 0, 5.2, 0, .48, .55, .48); mesh(g, ball, lambert('#f4f5f7'), 0, 5.45, 0, .56, .36, .6);
      const cart = new T.Group(); cart.position.z = 3.5; mesh(cart, box, lambert('#c9ced6'), 0, .7, 0, 2.3, .25, 4.2); mesh(cart, box, lambert('#c9ced6'), 0, 2.2, -2, 2.3, .16, .16); for (const x of [-1, 1]) { mesh(cart, box, lambert('#c9ced6'), x, 1.5, -2, .14, 1.6, .14); mesh(cart, drum, dark, x * .9, .3, 1.5, .3, .25, .3).rotation.z = 1.57; }
      const load = [0, 1, 2, 3, 4, 5].map(i => mesh(cart, box, lambert(['#c49a66', '#b3854f', '#d2ab78'][i % 3]), i % 2 ? .55 : -.55, 1.35 + (i >> 2) * 1.1, (i % 4 >> 1) * 1.7 - .8, 1, 1, 1.5)); g.add(cart);
      const shade = mesh(g, disc, new T.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .28, depthWrite: false }), 0, .09, 1.6, 1.7, 3.6, 1); shade.rotation.x = -Math.PI / 2; g.scale.setScalar(1.15); g.userData = { body, legs, arms, load }; return g;
    }
    function truck() {
      const g = new T.Group(), paint = lambert('#9887ef'), dark = lambert('#2a2d33'); mesh(g, box, paint, 0, 1.7, -.6, 3, 2.4, 3.6); mesh(g, box, dark, 0, 3.4, -1.6, 2.6, 1.2, 1.3); for (const x of [-1.2, 1.2]) { mesh(g, box, dark, x, 4.1, -2.1, .16, 5.2, .16); mesh(g, box, dark, x, 4.1, .9, .16, 5.2, .16); mesh(g, box, dark, x * .85, 5, 1.6, .25, 9, .3); mesh(g, box, dark, x * .6, .45, 3.6, .35, .14, 3.8); } mesh(g, box, dark, 0, 6.7, -.6, 2.7, .16, 3.3); mesh(g, ball, lambert('#f4f5f7'), 0, 5, -.6, .5, .5, .5); mesh(g, drum, lambert('#2c3442'), 0, 3.9, -.6, .6, 1.7, .6);
      const load = new T.Group(); mesh(load, box, lambert('#a9763f'), 0, .75, 3.7, 3.2, .45, 3.4); mesh(load, box, lambert('#c49a66'), 0, 2.6, 3.7, 3, 3.2, 3.2); g.add(load); g.userData = { load }; return g;
    }
    // Stock runs down as it is picked: whole layers of a pallet, and the height of what is left in a lane or shelf.
    function fillTo(goods, [x, y, z, w, h, d], l, f) { const k = Math.max(.12, Math.ceil(f * 6) / 6) * h; goods.setMatrixAt(l, M.compose(P.set(x, y + k / 2, z), Q.identity(), S.set(w, k, d))); }
    function world() {
      const s = new T.Scene(); s.background = new T.Color('#0e0f11'); s.fog = new T.Fog('#0e0f11', 340, 900); s.add(new T.HemisphereLight('#ffffff', '#555a62', 2.2)); const sun = new T.DirectionalLight('#ffffff', 1.8); sun.position.set(-90, 160, 110); s.add(sun);
      const L = B.length, far = zOf(L + 34), near = zOf(-34), left = -B.width / 2 - 14, right = -left, mid = (far + near) / 2, set = (m, i, x, y, z, w, h, d) => m.setMatrixAt(i, M.compose(P.set(x, y, z), Q.identity(), S.set(w, h, d)));
      const many = (list, mat) => { const m = new T.InstancedMesh(box, mat, Math.max(1, list.length)); m.count = list.length; list.forEach((v, i) => set(m, i, ...v)); m.frustumCulled = false; s.add(m); return m; };
      mesh(s, box, lambert('#34383e'), 0, -.5, mid, right - left, 1, near - far);
      const paint = [], ups = [], beams = [], decks = [], goodsUp = [], wood = [], walls = [], doors = [];
      B.aisles.forEach(a => { for (const e of [-1, 1]) paint.push([xOf(a.x + e * (a.width / 2 - .25)), .03, 0, .22, .05, L]); }); for (const y of [-2, -13]) paint.push([0, .03, zOf(y), B.width, .05, .22]); paint.push([0, .03, zOf(L + 2), B.width, .05, .22]);
      many(paint, lambert('#c9a227'));
      // walls on the far sides only, so nothing blocks the view; doors for the reserve and inbound at the back
      walls.push([0, 11, far, right - left, 22, .6], [left, 11, mid, .6, 22, near - far], [right, 11, mid, .6, 22, near - far]); const nd = Math.max(3, Math.floor(B.width / 26)); for (let i = 0; i < nd; i++) doors.push([left + (right - left) * (i + .5) / nd, 5, far + .5, 9, 10, .4]);
      const wall = many(walls, lambert('#545b66', { transparent: true, opacity: .35, side: T.DoubleSide, depthWrite: false })); many(doors, lambert('#a7afba'));
      // the roof, its steel and a row of lights over each aisle, seen only from inside
      const roof = new T.Group(), steel = [], lamps = [], put = (list, mat) => { const m = many(list, mat); roof.add(m); }; mesh(roof, box, lambert('#3d434b'), 0, 22.2, mid, right - left, .3, near - far); for (let z = far + 12; z < near; z += 24) steel.push([0, 21, z, right - left, 1.1, .35]);
      B.aisles.forEach(a => { for (let z = near - 14; z > far + 8; z -= 16) lamps.push([xOf(a.x), 20.2, z, .8, .2, 7]); }); put(steel, lambert('#59616c')); put(lamps, new T.MeshBasicMaterial({ color: '#fdf8ea', fog: false })); s.add(roof); const front = new T.Group(); mesh(front, box, lambert('#545b66'), 0, 11, near, right - left, 22, .6); for (let i = 0; i < nd; i++) mesh(front, box, lambert('#a7afba'), left + (right - left) * (i + .5) / nd, 5, near - .5, 9, 10, .4); s.add(front);
      B.aisles.forEach((a, i) => {
        const lv = [...new Set(B.slots.filter(q => q.aisle === a.name).map(q => q.base))].sort((p, q) => p - q), pallet = a.type === 'pallet', top = pallet ? 17 : lv[lv.length - 1] / 12 + 2;
        for (const side of [-1, 1]) {
          const x = xOf(a.x + side * (a.width / 2 + a.depth / 2)); for (let b = 0; b <= B.bays; b++) for (const e of [-1, 1]) ups.push([x + e * (a.depth / 2 - .15), top / 2, zOf(b * 8), .25, top, .25]);
          if (pallet) for (const h of [6, 12]) for (const e of [-1, 1]) beams.push([x + e * (a.depth / 2 - .15), h, 0, .22, .42, L]); else for (const v of lv) decks.push([x, v / 12, 0, a.depth, .1, L]);
          if (pallet) for (let b = 0; b < B.bays; b++) for (const p of [2, 6]) for (const h of [6.2, 12.2]) if ((b * 7 + p * 3 + i * 5 + Math.round(h) + side) % 9 > 1) { const hi = 3.1 + ((b * 5 + p + i) % 4) * .35; wood.push([x, h + .3, zOf(b * 8 + p), 3.5, .4, 3.4]); goodsUp.push([x, h + .5 + hi / 2, zOf(b * 8 + p), 3.3, hi, 3.3]); }
        }
        const post = mesh(s, box, new T.MeshBasicMaterial({ map: sign(a.name) }), xOf(a.x), 14.5, zOf(-1.5), 3.6, 3.6, .2); post.name = 'sign';
      });
      many(B.aisles.flatMap(a => [-1, 1].map(e => [xOf(a.x + e * (a.width / 2 + a.depth / 2)), .02, 0, a.depth + .6, .04, L + .8])), lambert('#1f2226'));   // the shade under the racks
      many(ups, lambert('#2f5f9e')); many(beams, lambert('#d9702a')); many(decks, lambert('#6a717b')); const rmat = lambert('#c2a077', { map: cartons(), transparent: true, opacity: .15, depthWrite: false }), wmat = lambert('#8a6238', { transparent: true, opacity: .15, depthWrite: false }); many(goodsUp, rmat); many(wood, wmat);
      // packing: a conveyor with boxes, and benches
      const px = xOf(B.depot.x), pz = zOf(B.depot.y - 6); mesh(s, box, lambert('#59616b'), px, 2.6, pz, 44, .3, 2.6); for (let i = -4; i <= 4; i++) mesh(s, box, lambert('#444b54'), px + i * 5.2, 1.3, pz, .3, 2.6, 2.2); for (let i = -3; i <= 3; i++) mesh(s, box, lambert(i % 2 ? '#c49a66' : '#b3854f'), px + i * 6 + 1, 3.6, pz, 2.4, 1.5 + (i & 1) * .5, 1.9); for (let i = -2; i <= 2; i++) { mesh(s, box, lambert('#7b8490'), px + i * 9, 2.8, pz + 6, 6, .25, 3); mesh(s, box, lambert('#434a53'), px + i * 9, 1.4, pz + 6, 5.4, 2.7, .3); }
      const cells = VIEW2D.floorCells(B), floor = new T.InstancedMesh(box, new T.MeshBasicMaterial(), cells.length); floor.frustumCulled = false; cells.forEach(([x, y, w, d], c) => { set(floor, c, xOf(x), .05, zOf(y), w, .06, d); floor.setColorAt(c, C.set('#34383e')); }); floor.visible = false; s.add(floor);
      // zone picking: a conveyor along the front, and the totes on it
      const line = new T.Group(), x0 = xOf(B.aisles[0].x) - 6, x1 = xOf(B.aisles[B.aisles.length - 1].x) + 6; mesh(line, box, lambert('#59616b'), (x0 + x1) / 2, 2.4, zOf(-9.8), x1 - x0, .3, 2.2); for (const e of [-1, 1]) mesh(line, box, lambert('#d9702a'), (x0 + x1) / 2, 2.6, zOf(-9.8) + e * 1.15, x1 - x0, .35, .12); for (let x = x0 + 2; x < x1; x += 9) mesh(line, box, lambert('#444b54'), x, 1.2, zOf(-9.8), .3, 2.4, 1.9); s.add(line);
      const totes = new T.InstancedMesh(box, lambert('#3f7fd0'), 300); totes.frustumCulled = false; totes.count = 0; line.add(totes);
      const goods = new T.InstancedMesh(box, new T.MeshLambertMaterial({ map: cartons() }), B.slots.length), size = []; goods.frustumCulled = false; const F = VIEW2D.footprint(B);
      B.slots.forEach((q, l) => { const a = B.aisles[B.aisle[l]], hi = q.type === 'pallet' ? 4 : q.type === 'flow' ? 1.15 : .95, x = a.x + (q.side ? 1 : -1) * (a.width / 2 + a.depth / 2); size[l] = [xOf(x), q.base / 12 + .1, zOf(F[l * 4 + 1] + F[l * 4 + 3] / 2), a.depth - .5, hi, F[l * 4 + 3] - .45]; fillTo(goods, size[l], l, 1); goods.setColorAt(l, C.set('#333')); }); s.add(goods);
      const glow = Array.from({ length: 14 }, () => { const m = mesh(s, box, new T.MeshBasicMaterial({ color: '#ffffff', transparent: true }), 0, 0, 0, 1, 1, 1); m.visible = false; return m; }), mark = mesh(s, box, new T.MeshBasicMaterial({ color: '#ffffff', wireframe: true }), 0, 0, 0, 1, 1, 1); mark.visible = false;
      return { s, goods, glow, mark, rmat, wmat, wall, roof, front, line, totes, floor, size, stock: { key: '', i: 0, t: 0 }, walked: -1, people: [], trucks: [], eye: null, look: null, who: 0 };
    }
    function clear() { worlds.forEach(w => w.s.traverse(o => { if (o.geometry && !shared.has(o.geometry)) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } })); worlds = []; lastKey = ''; }
    function setBuilding(b) { const same = B && b.slots.length === B.slots.length && b.width === B.width && b.length === B.length && b.depot.x === B.depot.x && b.aisles.every((a, i) => a.type === B.aisles[i].type); B = b; if (same) { lastKey = ''; return; } clear(); view(mode); }
    function view(name) {
      mode = name; orbit.enabled = name !== 'ride'; worlds.forEach(w => { w.eye = null; }); if (name === 'ride') return; const wide = (W < 700 ? W : W / 2) / Math.max(1, W < 700 ? H / 2 : H), d = Math.max(B.width * 1.12 / Math.min(1.5, wide), B.length * 1.3), ax = xOf(B.aisles[Math.floor(B.aisles.length / 2)].x);
      cam.position.set(...(name === 'top' ? [0, d * 1.75, 1] : name === 'aisle' ? [ax, 15, B.length / 2 + 56] : [-d * .42, d * .74, d * 1.02])); orbit.target.set(...(name === 'aisle' ? [ax, 5, 0] : name === 'top' ? [0, 0, 0] : [0, 6, 0])); orbit.update();
    }
    const near = (path, t, hint) => { const a = VIEW2D.at(path, t, hint), k = Math.min(a.i + 1, path.length / 4 - 1); a.dx = path[k * 4 + 1] - path[a.i * 4 + 1]; a.dy = path[k * 4 + 2] - path[a.i * 4 + 2]; return a; };
    const turn = (from, to, f) => { let d = (to - from) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return from + d * f; };
    function place(g, a) { g.position.set(xOf(a.x), 0, zOf(a.y)); if (Math.abs(a.dx) + Math.abs(a.dy) > .01) { const h = Math.atan2(a.dx, -a.dy); g.rotation.y = g.userData.set ? turn(g.rotation.y, h, .3) : h; g.userData.set = true; } }
    function draw(sides, t, o) {
      if (!B || !W) return; while (worlds.length < sides.length) { worlds.push(world()); lastKey = ''; }
      const key = o.key + '|' + sides.map(s => s.key).join();
      if (key !== lastKey) { sides.forEach((s, i) => { const g = worlds[i].goods; for (let l = 0; l < B.slots.length; l++) g.setColorAt(l, C.set(o.color(l, s) || '#24272b')); g.instanceColor.needsUpdate = true; }); lastKey = key; }
      if (mode !== 'ride') orbit.update(); const stack = W < 700 && sides.length === 2, n = sides.length, w = stack ? W : W / n, h = stack ? H / 2 : H, solid = mode === 'ride' || mode === 'aisle' || cam.position.y < 34, wall = performance.now(), lag = Math.min(.5, (wall - lastDraw) / 1000), inside = mode === 'ride' || cam.position.y < 20 && Math.abs(cam.position.x) < B.width / 2 + 13, tick = performance.now() / 110;
      cam.aspect = ride.aspect = w / h; cam.updateProjectionMatrix(); ride.updateProjectionMatrix();
      lastDraw = wall;
      sides.forEach((s, i) => {
        const wd = worlds[i], sim = s.sim; s.hints3 = sim.hints3 || (sim.hints3 = []); wd.roof.visible = inside; wd.front.visible = mode === 'ride'; wd.wall.material.opacity = inside ? 1 : .35; wd.wall.material.depthWrite = inside; wd.rmat.opacity = wd.wmat.opacity = solid ? 1 : .15; if (wd.rmat.depthWrite !== solid) { wd.rmat.depthWrite = wd.wmat.depthWrite = solid; }
        const spots = sim.paths.map((p, j) => {
          const g = wd.people[j] || (wd.people[j] = person(j % 2 ? '#e8662a' : '#c6d92f')); if (!g.parent) wd.s.add(g); const a = near(p, t, s.hints3[j] || (s.hints3[j] = {})), u = g.userData, go = a.state === 0 && Math.abs(a.dx) + Math.abs(a.dy) > .01; place(g, a);
          u.legs.forEach((q, k) => { q.rotation.x = go ? Math.sin(tick + j + k * Math.PI) * .6 : 0; }); u.arms.forEach((q, k) => { q.rotation.x = a.state === 1 ? -1.5 + Math.sin(tick * .7 + k) * .25 : -.7; }); u.body.material.emissive.set(a.state === 2 ? '#c01f20' : '#000000'); const full = Math.min(6, 1 + a.i % 46 / 8); u.load.forEach((b, k) => { b.visible = a.state !== 3 && k < full; }); return a;
        }); wd.people.forEach((g, j) => { g.visible = j < sim.paths.length; });
        sim.trucks.forEach((p, j) => { const g = wd.trucks[j] || (wd.trucks[j] = truck()); if (!g.parent) wd.s.add(g); const a = near(p, t, s.hints3[100 + j] || (s.hints3[100 + j] = {})); place(g, a); g.userData.load.visible = a.state !== 3; }); wd.trucks.forEach((g, j) => { g.visible = j < sim.trucks.length; });
        wd.floor.visible = !!o.steps; if (o.steps && Math.abs(t - wd.walked) > 20 + (t > sim.end ? 1e9 : 0) || o.steps && wd.walkedKey !== s.key) { const v = VIEW2D.footsteps(B, sim, t).now; for (let c = 0; c < v.length; c++) wd.floor.setColorAt(c, C.set(v[c] < .5 ? '#2a2d32' : VIEW2D.heat(v[c] / o.top))); wd.floor.instanceColor.needsUpdate = true; wd.walked = t; wd.walkedKey = s.key; }
        wd.line.visible = sim.belt.length > 0; if (wd.line.visible) { const on = VIEW2D.totes(sim, t); wd.totes.count = Math.min(300, on.length); for (let j = 0; j < wd.totes.count; j++) wd.totes.setMatrixAt(j, M.compose(P.set(xOf(on[j]), 3.2, zOf(-9.8)), Q.identity(), S.set(1.9, 1.2, 1.4))); wd.totes.instanceMatrix.needsUpdate = true; }
        const st = wd.stock, sk = sim.stock; if (st.key !== s.key || t < st.t) { st.key = s.key; st.i = 0; } let seen = 0; while (st.i < sk.length && sk[st.i] <= t) { fillTo(wd.goods, wd.size[sk[st.i + 1]], sk[st.i + 1], sk[st.i + 2]); st.i += 3; seen++; } st.t = t; if (seen) { wd.goods.instanceMatrix.needsUpdate = true; wd.goods.boundingSphere = null; }
        const pk = sim.picks; let lo = 0, hi = pk.length / 4, used = 0; while (lo < hi) { const m = lo + hi >> 1; if (pk[m * 4] < t) lo = m + 1; else hi = m; }
        for (let j = lo - 1; j >= 0 && pk[j * 4] > t - 40 && used < wd.glow.length; j--) { const m = wd.glow[used++]; wd.goods.getMatrixAt(pk[j * 4 + 1], M); M.decompose(m.position, Q, m.scale); m.scale.multiplyScalar(1.05); m.material.opacity = .8 * (1 - (t - pk[j * 4]) / 40); m.visible = true; } for (; used < wd.glow.length; used++) wd.glow[used].visible = false;
        const sel = o.select ? o.select(s) : []; wd.mark.visible = sel.length > 0; if (sel.length) { wd.goods.getMatrixAt(sel[0][0], M); M.decompose(P, Q, S); wd.mark.position.copy(P); wd.mark.scale.copy(S).multiplyScalar(1.12); }
        let eye = cam;
        if (mode === 'ride') {   // behind one picker, turning with them; someone else takes over when they are done
          if (spots[wd.who] === undefined || spots[wd.who].state === 3 && t > sim.end * .9) { const k = spots.findIndex(a => a.state !== 3); if (k >= 0) wd.who = k; }
          const g = wd.people[wd.who], r = g.rotation.y, back = P.set(g.position.x - Math.sin(r) * 13, 9.5, g.position.z - Math.cos(r) * 13), ahead = S.set(g.position.x + Math.sin(r) * 14, 3.6, g.position.z + Math.cos(r) * 14); if (!wd.eye) { wd.eye = back.clone(); wd.look = ahead.clone(); } wd.eye.lerp(back, 1 - Math.exp(-lag * 5)); wd.look.lerp(ahead, 1 - Math.exp(-lag * 7)); ride.position.copy(wd.eye); ride.lookAt(wd.look); eye = ride;
        }
        const x = stack ? 0 : i * w, y = stack ? (1 - i) * h : 0, pad = i && !stack ? 1 : 0; gl.setViewport(x + pad, y, w - pad, h); gl.setScissor(x + pad, y, w - pad, h); gl.render(wd.s, eye);
      });
    }
    function pick(px, py, n) {
      const stack = W < 700 && n === 2, w = stack ? W : W / n, h = stack ? H / 2 : H, i = stack ? Math.floor(py / h) : Math.floor(px / w); if (!worlds[i] || mode === 'ride') return null;
      ray.setFromCamera(new T.Vector2(((px - (stack ? 0 : i * w)) / w) * 2 - 1, 1 - ((py - (stack ? i * h : 0)) / h) * 2), cam); worlds[i].goods.computeBoundingSphere(); const hit = ray.intersectObject(worlds[i].goods)[0]; return { side: i, slot: hit ? hit.instanceId : -1 };
    }
    return { resize, setBuilding, draw, pick, view };
  }
  return { create };
})();

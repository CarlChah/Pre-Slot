/* The same two plans in 3D, with one camera for both so they always show the same corner. Feet map to scene units:
   x is across the aisles, y is up, and the front of the building faces the viewer. Needs the THREE global. */
const VIEW3D = (() => {
  function create(canvas) {
    const T = THREE, gl = new T.WebGLRenderer({ canvas, antialias: true }); gl.outputColorSpace = T.SRGBColorSpace; gl.setScissorTest(true);
    const cam = new T.PerspectiveCamera(36, 1, 1, 1500), orbit = new T.OrbitControls(cam, canvas); orbit.enableDamping = true; orbit.dampingFactor = .12; orbit.maxPolarAngle = 1.45; orbit.minDistance = 25; orbit.maxDistance = 600;
    let B = null, W = 0, H = 0, worlds = [], lastKey = '', home = null; const M = new T.Matrix4(), Q = new T.Quaternion(), P = new T.Vector3(), S = new T.Vector3(), C = new T.Color(), ray = new T.Raycaster(), UP = new T.Vector3(0, 1, 0);
    const lambert = c => new T.MeshLambertMaterial({ color: c }), set = (mesh, i, x, y, z, w, h, d, turn) => { Q.setFromAxisAngle(UP, turn || 0); mesh.setMatrixAt(i, M.compose(P.set(x, y, z), Q, S.set(w, h, d))); };
    const box = new T.BoxGeometry(1, 1, 1);
    function resize() { const r = canvas.getBoundingClientRect(); W = r.width; H = r.height; gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); gl.setSize(W, H, false); }
    const zOf = y => B.length / 2 - y, xOf = x => x - B.width / 2;
    function world() {
      const s = new T.Scene(); s.background = new T.Color('#0e0f11'); s.fog = new T.Fog('#0e0f11', 320, 800);
      s.add(new T.HemisphereLight('#ffffff', '#4b4f56', 2.1)); const sun = new T.DirectionalLight('#ffffff', 1.7); sun.position.set(-90, 160, 110); s.add(sun);
      const add = (geo, mat, x, y, z, w, h, d) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(w, h, d); s.add(m); return m; };
      add(box, lambert('#26292e'), 0, -.5, 4, B.width + 30, 1, B.length + 56);
      B.aisles.forEach(a => add(box, lambert('#30343a'), xOf(a.x), .03, 0, a.width - .8, .06, B.length + 12));
      add(box, lambert('#59616b'), xOf(B.depot.x), 1.5, zOf(B.depot.y - 5), 36, 3, 5);
      for (let i = -2; i <= 2; i++) add(box, lambert('#b98a55'), xOf(B.depot.x) + i * 6.4, 3.8, zOf(B.depot.y - 5), 2.6, 1.6 + (i & 1) * .7, 2.2);
      // racks: uprights at every bay and a shelf or beam under every level
      const ups = [], beams = [], decks = [], reserve = [];
      B.aisles.forEach((a, i) => { const lv = [...new Set(B.slots.filter(q => q.aisle === a.name).map(q => q.base))].sort((p, q) => p - q), top = a.type === 'pallet' ? 15 : lv[lv.length - 1] / 12 + 2;
        for (const side of [-1, 1]) { const x = xOf(a.x + side * (a.width / 2 + a.depth / 2)); for (let b = 0; b <= B.bays; b++) for (const e of [-1, 1]) ups.push([x + e * (a.depth / 2 - .15), top / 2, zOf(b * 8), .25, top, .25]); if (a.type === 'pallet') for (const h of [6, 12.2]) for (const e of [-1, 1]) beams.push([x + e * (a.depth / 2 - .15), h, 0, .22, .4, B.length]); else for (const v of lv) decks.push([x, v / 12, 0, a.depth, .1, B.length]);
          if (a.type === 'pallet') for (let b = 0; b < B.bays; b++) for (const p of [2, 6]) for (const h of [6, 12.2]) if ((b * 7 + p * 3 + i * 5 + (h | 0) + side) % 9 > 1) reserve.push([x, h + 2.4, zOf(b * 8 + p), 3.4, 4.2 + ((b * 5 + p) % 3) * .4 - .6, 3.3]); } });
      const inst = (list, mat) => { const m = new T.InstancedMesh(box, mat, list.length); list.forEach((v, i) => set(m, i, ...v)); m.frustumCulled = false; s.add(m); return m; };
      inst(ups, lambert('#3d5a86')); inst(beams, lambert('#c2661f')); inst(decks, lambert('#5d636b')); if (reserve.length) inst(reserve, new T.MeshLambertMaterial({ color: '#8a9099', transparent: true, opacity: .13, depthWrite: false }));
      // one box of goods per slot
      const goods = new T.InstancedMesh(box, new T.MeshLambertMaterial(), B.slots.length); goods.frustumCulled = false; const F = VIEW2D.footprint(B);
      B.slots.forEach((q, l) => { const a = B.aisles[B.aisle[l]], hi = q.type === 'pallet' ? 4 : q.type === 'flow' ? 1.15 : .95, x = a.x + (q.side ? 1 : -1) * (a.width / 2 + a.depth / 2); set(goods, l, xOf(x), q.base / 12 + hi / 2 + .1, zOf(F[l * 4 + 1] + F[l * 4 + 3] / 2), a.depth - .5, hi, F[l * 4 + 3] - .45); goods.setColorAt(l, C.set('#333')); }); s.add(goods);
      const person = color => { const g = new T.Group(), body = new T.Mesh(new T.CylinderGeometry(.85, 1.05, 3.6, 12), lambert(color)); body.position.y = 2.4; const head = new T.Mesh(new T.SphereGeometry(.75, 14, 10), lambert('#e7c3a1')); head.position.y = 5; const cart = new T.Mesh(box, lambert('#d9dde2')); cart.scale.set(2.2, .4, 4); cart.position.set(0, .8, 3.2); const load = new T.Mesh(box, lambert('#b98a55')); load.position.set(0, 1.6, 3.2); g.add(body, head, cart, load); g.scale.setScalar(1.35); g.userData = { body, load }; s.add(g); return g; };
      const truck = () => { const g = new T.Group(), b = new T.Mesh(box, lambert('#9887ef')); b.scale.set(3.2, 3.6, 4); b.position.y = 2; const m = new T.Mesh(box, lambert('#2f3338')); m.scale.set(2.6, 11, .5); m.position.set(0, 5.6, 2.3); const p = new T.Mesh(box, lambert('#b98a55')); p.scale.set(3, 3, 3); p.position.set(0, 2.2, 4.4); g.add(b, m, p); s.add(g); return g; };
      return { s, goods, people: [], trucks: [], person, truck, mark: (() => { const m = new T.Mesh(box, new T.MeshBasicMaterial({ color: '#ffffff', wireframe: true })); m.visible = false; s.add(m); return m; })() };
    }
    function clear() { worlds.forEach(w => w.s.traverse(o => { if (o.geometry && o.geometry !== box) o.geometry.dispose(); if (o.material) o.material.dispose(); })); worlds = []; lastKey = ''; }
    function setBuilding(b) { clear(); B = b; view('corner'); }
    function view(name) { const wide = (W < 700 ? W : W / 2) / Math.max(1, W < 700 ? H / 2 : H), d = Math.max(B.width * 1.12 / Math.min(1.5, wide), B.length * 1.3); const v = name === 'top' ? [0, d * 1.75, 1] : name === 'aisle' ? [xOf(B.aisles[Math.floor(B.aisles.length / 2)].x), 26, B.length / 2 + 52] : [-d * .42, d * .74, d * 1.02]; cam.position.set(...v); orbit.target.set(name === 'aisle' ? v[0] : 0, name === 'aisle' ? 4 : 0, name === 'corner' ? 6 : 0); home = name; orbit.update(); }
    function draw(sides, t, o) {
      if (!B || !W) return; while (worlds.length < sides.length) { worlds.push(world()); lastKey = ''; }
      const key = o.key + '|' + sides.map(s => s.key).join();
      if (key !== lastKey) { sides.forEach((s, i) => { const g = worlds[i].goods; for (let l = 0; l < B.slots.length; l++) g.setColorAt(l, C.set(o.color(l, s) || '#24272b')); g.instanceColor.needsUpdate = true; }); lastKey = key; }
      orbit.update(); const stack = W < 700 && sides.length === 2, n = sides.length, w = stack ? W : W / n, h = stack ? H / 2 : H; cam.aspect = w / h; cam.updateProjectionMatrix();
      sides.forEach((s, i) => {
        const wd = worlds[i], sim = s.sim; s.hints3 = s.hints3 || [];
        const move = (group, p, j) => { const a = VIEW2D.at(p, t, s.hints3[j] || (s.hints3[j] = {})), k = Math.min(a.i + 1, p.length / 4 - 1), dx = p[k * 4 + 1] - p[a.i * 4 + 1], dy = p[k * 4 + 2] - p[a.i * 4 + 2]; group.position.set(xOf(a.x), 0, zOf(a.y)); if (Math.abs(dx) + Math.abs(dy) > .01) group.rotation.y = Math.atan2(dx, -dy); return a; };
        sim.paths.forEach((p, j) => { const g = wd.people[j] || (wd.people[j] = wd.person('#e8edf2')), a = move(g, p, j); g.userData.body.material.color.set(a.state === 2 ? '#dc3c3d' : '#e8edf2'); g.userData.load.scale.set(1.9, .5 + (a.i % 37) / 26, 3.4); }); wd.people.forEach((g, j) => { g.visible = j < sim.paths.length; });
        sim.trucks.forEach((p, j) => { const g = wd.trucks[j] || (wd.trucks[j] = wd.truck()); move(g, p, 100 + j); }); wd.trucks.forEach((g, j) => { g.visible = j < sim.trucks.length; });
        const sel = o.select ? o.select(s) : []; wd.mark.visible = sel.length > 0; if (sel.length) { wd.goods.getMatrixAt(sel[0][0], M); M.decompose(P, Q, S); wd.mark.position.copy(P); wd.mark.scale.copy(S).multiplyScalar(1.12); }
        const x = stack ? 0 : i * w, y = stack ? (1 - i) * h : 0, pad = i && !stack ? 1 : 0; gl.setViewport(x + pad, y, w - pad, h); gl.setScissor(x + pad, y, w - pad, h); gl.render(wd.s, cam);
      });
    }
    function pick(px, py, n) {
      const stack = W < 700 && n === 2, w = stack ? W : W / n, h = stack ? H / 2 : H, i = stack ? Math.floor(py / h) : Math.floor(px / w); if (!worlds[i]) return null;
      ray.setFromCamera(new T.Vector2(((px - (stack ? 0 : i * w)) / w) * 2 - 1, 1 - ((py - (stack ? i * h : 0)) / h) * 2), cam); worlds[i].goods.computeBoundingSphere(); const hit = ray.intersectObject(worlds[i].goods)[0]; return { side: i, slot: hit ? hit.instanceId : -1 };
    }
    return { resize, setBuilding, draw, pick, view, get home() { return home; } };
  }
  return { create };
})();

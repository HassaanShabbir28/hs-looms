// Generated from renders/furniture.js by scripts/build-studio-assets.mjs. Do not edit here.
export function createBuilder(THREE, M) {
  /* rounded box (same construction as three.js RoundedBoxGeometry) */
  function RoundedBox(w, h, d, segments, radius) {
    const n = segments * 2 + 1, g = new THREE.BoxGeometry(1, 1, 1, n, n, n).toNonIndexed();
    const r = Math.min(w / 2, h / 2, d / 2, radius), pos = g.attributes.position, nor = g.attributes.normal;
    const core = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r), p = new THREE.Vector3(), q = new THREE.Vector3(), half = 0.5 / n;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      q.set(p.x - Math.sign(p.x) * half, p.y - Math.sign(p.y) * half, p.z - Math.sign(p.z) * half).normalize();
      pos.setXYZ(i, core.x * Math.sign(p.x) + q.x * r, core.y * Math.sign(p.y) + q.y * r, core.z * Math.sign(p.z) + q.z * r);
      nor.setXYZ(i, q.x, q.y, q.z);
    }
    return g;
  }
  /* join vertices that share a position so upholstery shades smoothly */
  function mergeVertices(g) {
    const pos = g.attributes.position, seen = new Map(), map = new Uint32Array(pos.count), out = [];
    for (let i = 0; i < pos.count; i++) {
      const k = Math.round(pos.getX(i) * 1e4) + ',' + Math.round(pos.getY(i) * 1e4) + ',' + Math.round(pos.getZ(i) * 1e4);
      if (!seen.has(k)) { seen.set(k, out.length / 3); out.push(pos.getX(i), pos.getY(i), pos.getZ(i)); }
      map[i] = seen.get(k);
    }
    const m = new THREE.BufferGeometry();
    m.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    m.setIndex(Array.from(g.index.array, (i) => map[i]));
    return m;
  }
  const IN = 0.0254;
  const V = THREE.Vector3;

/* texture coordinates in real-world units; wood grain follows the longest side of each part */
function project(geometry, tile, along) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  g.computeBoundingBox();
  const size = g.boundingBox.getSize(new V());
  const long = along ?? (size.x >= size.y && size.x >= size.z ? 0 : size.y >= size.z ? 1 : 2);
  const a = new V(), b = new V(), c = new V(), n = new V(), off = Math.random() * 7;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.subVectors(c, b).cross(a.clone().sub(b)).normalize();
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    const face = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
    const axes = [0, 1, 2].filter((k) => k !== face);
    const u = axes.includes(long) ? long : axes[0], v = axes.find((k) => k !== u);
    [a, b, c].forEach((q, j) => { uv[(i + j) * 2] = q.getComponent(u) / tile + off; uv[(i + j) * 2 + 1] = q.getComponent(v) / tile + off * 0.37; });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/* upholstered volume: rounded edges, gentle crown and faint creases */
function softGeometry(w, h, d, r, puff) {
  let g = new THREE.BoxGeometry(w, h, d, 26, Math.max(8, Math.round((h / w) * 26)), Math.max(8, Math.round((d / w) * 26)));
  g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-5);
  const p = g.attributes.position, v = new V(), inner = new V(), n = new V(), half = new V(w / 2, h / 2, d / 2);
  r = Math.min(r, w / 2.05, h / 2.05, d / 2.05);
  const seed = Math.random() * 10;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // spread vertices toward the edges so the rounding is smooth
    for (let k = 0; k < 3; k++) { const t = v.getComponent(k) / half.getComponent(k); v.setComponent(k, Math.sign(t) * Math.pow(Math.abs(t), 0.7) * half.getComponent(k)); }
    inner.set(THREE.MathUtils.clamp(v.x, -half.x + r, half.x - r), THREE.MathUtils.clamp(v.y, -half.y + r, half.y - r), THREE.MathUtils.clamp(v.z, -half.z + r, half.z - r));
    n.subVectors(v, inner).normalize();
    v.copy(inner).addScaledVector(n, r);
    const fx = Math.max(0, 1 - (v.x / half.x) ** 2), fy = Math.max(0, 1 - (v.y / half.y) ** 2), fz = Math.max(0, 1 - (v.z / half.z) ** 2);
    v.y += n.y * puff * fx * fz;
    v.z += n.z * puff * fx * fy;
    v.x += n.x * puff * 0.4 * fy * fz;
    const crease = (Math.sin(v.x * 23 + seed + v.z * 9) * Math.sin(v.y * 31 + seed * 2 + v.z * 17)) * 0.0016 + Math.sin(v.x * 57 + v.y * 41 + v.z * 49 + seed) * 0.0005;
    v.addScaledVector(n, crease);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

  let G;
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); G.add(m); return m; };
  /* hard part with a small eased edge. y is the centre */
  const box = (w, h, d, x, y, z, mat = M.wood, r = 0.006, along) => add(project(RoundedBox(w, h, d, 3, Math.min(r, w / 2.05, h / 2.05, d / 2.05)), mat.userData.tile, along), mat, x, y, z);
  const soft = (w, h, d, x, y, z, mat = M.fabric, r = 0.05, puff = 0.012) => add(project(softGeometry(w, h, d, r, puff), mat.userData.tile), mat, x, y, z);
  const cyl = (rt, rb, h, x, y, z, mat = M.wood, seg = 48) => add(project(new THREE.CylinderGeometry(rt, rb, h, seg, 1), mat.userData.tile, 1), mat, x, y, z);
  /* tapered leg from the floor to height h, splayed outwards if asked */
  const leg = (x, z, h, top = 0.026, foot = 0.016, mat = M.wood, splay = 0) => {
    const m = cyl(top, foot, h / Math.cos(splay), x, h / 2, z, mat, 32);
    if (splay) { m.rotation.z = Math.sign(x) * splay; m.rotation.x = -Math.sign(z) * splay; }
    return m;
  };
  const sqLeg = (x, z, h, s = 0.065, mat = M.wood) => box(s, h, s, x, h / 2, z, mat, 0.007, 1);
  const four = (w, d, fn) => [-1, 1].forEach((a) => [-1, 1].forEach((b) => fn((a * w) / 2, (b * d) / 2, a, b)));
  const tube = (points, radius, mat) => add(project(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new V(...p)), false, 'catmullrom', 0.08), 160, radius, 8), mat.userData.tile), mat, 0, 0, 0);
  const place = (fn, x = 0, z = 0, turn = 0) => { const keep = G, g = new THREE.Group(); G = g; fn(); G = keep; g.position.set(x, 0, z); g.rotation.y = turn; G.add(g); return g; };
  const knob = (x, y, z) => { const m = cyl(0.012, 0.009, 0.028, x, y, z + 0.012, M.brass, 24); m.rotation.x = Math.PI / 2; };
  const pull = (x, y, z, len, vertical) => { box(vertical ? 0.012 : len, vertical ? len : 0.012, 0.012, x, y, z + 0.026, M.brass, 0.005); [-1, 1].forEach((s) => box(0.01, 0.01, 0.024, x + (vertical ? 0 : (s * len) / 2.6), y + (vertical ? (s * len) / 2.6 : 0), z + 0.012, M.brass, 0.003)); };

  /* ---------- beds ---------- */
  function mattress(mw, ml, y, z, pillows) {
    soft(mw, 0.2, ml, 0, y + 0.1, z, M.linen, 0.06, 0.008);
    if (!pillows) return;
    [-1, 1].forEach((s) => { const p = soft(mw * 0.4, 0.14, 0.38, s * mw * 0.24, y + 0.27, z - ml / 2 + 0.27, M.linen, 0.065, 0.035); p.rotation.x = -0.18; p.rotation.y = s * 0.03; });
    soft(mw + 0.06, 0.035, ml * 0.52, 0, y + 0.205, z + ml * 0.2, M.linen2, 0.016, 0.004);
    soft(mw + 0.08, 0.028, 0.42, 0, y + 0.232, z + ml * 0.29, M.accent, 0.013, 0.004);
  }
  function bed({ W, L, H, style, mw, ml }, props) {
    const back = -L / 2, headT = style === 'wing' || style === 'channel' ? 0.1 : 0.06;
    const upholstered = style === 'wing' || style === 'channel' || style === 'singlestorage';
    const deck = style === 'platform' ? 0.3 : style === 'storage' || style === 'singlestorage' ? 0.36 : 0.33;
    const frontZ = L / 2 - 0.03, railZ = (back + headT + frontZ) / 2, railL = frontZ - back - headT;
    if (upholstered) {
      const rh = style === 'singlestorage' ? 0.27 : 0.27, ry = deck - rh / 2;
      [-1, 1].forEach((s) => soft(0.08, rh, railL, s * (W / 2 - 0.04), ry, railZ, M.fabric, 0.03, 0.004));
      soft(W, rh, 0.08, 0, ry, L / 2 - 0.04, M.fabric, 0.03, 0.004);
      four(W - 0.12, L - 0.14, (x, z) => leg(x, z, deck - rh + 0.01, 0.04, 0.03, M.wood));
      box(W - 0.12, 0.03, railL, 0, deck - 0.07, railZ, M.dark);
      const hh = H - (deck - rh);
      if (style === 'channel') {
        soft(W, hh, 0.07, 0, deck - rh + hh / 2, back + 0.035, M.fabric, 0.03, 0);
        const n = Math.round(W / 0.22), cw = (W - 0.02) / n;
        for (let i = 0; i < n; i++) soft(cw - 0.004, H - deck - 0.01, 0.07, -W / 2 + 0.01 + cw * (i + 0.5), deck + (H - deck) / 2 - 0.005, back + 0.085, M.fabric, 0.034, 0.012);
      } else if (style === 'wing') {
        soft(W - 0.16, hh, 0.1, 0, deck - rh + hh / 2, back + 0.05, M.fabric, 0.045, 0.014);
        [-1, 1].forEach((s) => { soft(0.08, hh, 0.22, s * (W / 2 - 0.04), deck - rh + hh / 2, back + 0.11, M.fabric, 0.036, 0.006); });
        const rows = 4, cols = 7;
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols - (r % 2); c++) {
          const x = (c - (cols - 1 - (r % 2)) / 2) * ((W - 0.36) / (cols - 1)), y = deck + 0.22 + r * ((H - deck - 0.34) / (rows - 1));
          const b = add(project(new THREE.SphereGeometry(0.015, 20, 12), M.fabricDeep.userData.tile), M.fabricDeep, x, y, back + 0.1 + 0.014 * Math.max(0, 1 - (x / (W / 2)) ** 2));
          b.scale.z = 0.55;
        }
      } else soft(W, hh, 0.08, 0, deck - rh + hh / 2, back + 0.04, M.fabric, 0.035, 0.012);
      if (style === 'singlestorage') [-0.45, 0.45].forEach((z) => { box(0.006, 0.19, L * 0.4, W / 2 + 0.001, ry, z * (L / 2), M.fabricDeep, 0.002); pull(0, 0, 0, 0.001); G.children.splice(-3, 3); const h = box(0.016, 0.014, 0.14, W / 2 + 0.014, ry + 0.045, z * (L / 2), M.brass, 0.006); h.name = 'handle'; });
    } else if (style === 'slat' || style === 'single') {
      const r = style === 'single' ? 0.028 : 0.008;
      [-1, 1].forEach((s) => { box(0.07, H, 0.07, s * (W / 2 - 0.035), H / 2, back + 0.035, M.wood, r, 1); box(0.07, deck + 0.16, 0.07, s * (W / 2 - 0.035), (deck + 0.16) / 2, L / 2 - 0.035, M.wood, r, 1); });
      box(W - 0.14, 0.09, 0.045, 0, H - 0.065, back + 0.035, M.wood, r);
      box(W - 0.14, 0.07, 0.045, 0, deck + 0.1, back + 0.035);
      box(W - 0.14, 0.07, 0.045, 0, deck + 0.09, L / 2 - 0.035, M.wood, r);
      if (style === 'slat') { const n = 9; for (let i = 0; i < n; i++) box(0.05, H - deck - 0.2, 0.02, -(W - 0.26) / 2 + (i * (W - 0.26)) / (n - 1), (H + deck) / 2, back + 0.035, M.wood, 0.006, 1); }
      else box(W - 0.14, H - deck - 0.2, 0.022, 0, (H + deck) / 2, back + 0.035, M.wood, 0.006, 0);
      [-1, 1].forEach((s) => box(0.035, 0.15, L - 0.1, s * (W / 2 - 0.04), deck - 0.075, 0, M.wood, 0.007));
      box(W - 0.14, 0.15, 0.035, 0, deck - 0.075, L / 2 - 0.035);
      for (let i = 0; i < 13; i++) box(W - 0.1, 0.018, 0.075, 0, deck - 0.04, -L / 2 + 0.16 + (i * (L - 0.3)) / 12, M.slat);
    } else if (style === 'platform') {
      const p = 0.12;
      box(W, p, L - headT, 0, deck - p / 2, headT / 2, M.wood, 0.008, 2);
      box(W - 0.34, deck - p, L - 0.42, 0, (deck - p) / 2, 0.02, M.dark);
      box(W, H, headT, 0, H / 2, back + headT / 2, M.wood, 0.01, 0);
      box(W - 0.12, 0.006, 0.012, 0, H - 0.09, back + headT + 0.001, M.dark, 0.002);
    } else {
      /* panel and storage beds */
      const post = 0.085;
      [-1, 1].forEach((s) => box(post, H, post, s * (W / 2 - post / 2), H / 2, back + post / 2, M.wood, 0.01, 1));
      box(W - 2 * post, 0.11, 0.06, 0, H - 0.075, back + post / 2, M.wood, 0.012);
      box(W - 2 * post, 0.1, 0.05, 0, deck + 0.05, back + post / 2);
      const n = 3, pw = (W - 2 * post - 0.07 * (n - 1)) / n, ph = H - deck - 0.23;
      for (let i = 0; i < n; i++) { const x = -(W - 2 * post) / 2 + pw / 2 + i * (pw + 0.07); box(pw, ph, 0.022, x, deck + 0.1 + ph / 2, back + post / 2 - 0.006, M.wood, 0.004, 1); if (i < n - 1) box(0.07, ph, 0.05, x + pw / 2 + 0.035, deck + 0.1 + ph / 2, back + post / 2, M.wood, 0.007, 1); }
      const foot = style === 'storage' ? deck + 0.03 : 0.41;
      [-1, 1].forEach((s) => box(post, foot, post, s * (W / 2 - post / 2), foot / 2, L / 2 - post / 2, M.wood, 0.01, 1));
      const rh = style === 'storage' ? 0.28 : 0.18, ry = deck - rh / 2;
      [-1, 1].forEach((s) => box(0.04, rh, L - 2 * post, s * (W / 2 - 0.03), ry, 0, M.wood, 0.007, 2));
      box(W - 2 * post, rh, 0.04, 0, ry, L / 2 - 0.04, M.wood, 0.007, 0);
      box(W - 0.1, 0.02, L - 0.2, 0, deck - 0.06, 0, M.slat);
      if (style === 'storage') [-1, 1].forEach((s) => [-0.46, 0.46].forEach((k) => { const z = k * (L / 2 - 0.06); box(0.018, rh - 0.055, L * 0.39, s * (W / 2 - 0.006), ry, z, M.wood, 0.005, 2); box(0.016, 0.016, 0.16, s * (W / 2 + 0.014), ry + 0.04, z, M.brass, 0.007); }));
    }
    mattress(mw, ml, deck - 0.05, back + headT + ml / 2 + 0.015, props);
  }

  /* ---------- seating ---------- */
  function sofa({ W, D, H, seats, arm = 0.17, armH = 0.62, seatH = 0.45, legH = 0.15, style = 'track', ret = 0, retSide = 1 }) {
    const back = -D / 2, inner = W - 2 * arm, sw = inner / seats, baseH = 0.15;
    const baseY = legH + baseH / 2, cushH = seatH - legH - baseH + 0.02;
    if (style === 'frame') {
      four(W - 0.09, D - 0.09, (x, z) => box(0.065, armH, 0.065, x, armH / 2, z, M.wood, 0.012, 1));
      [-1, 1].forEach((s) => { box(0.09, 0.04, D, s * (W / 2 - 0.045), armH + 0.018, 0, M.wood, 0.012, 2); box(0.035, 0.07, D - 0.14, s * (W / 2 - 0.045), legH + 0.1, 0, M.wood, 0.008, 2); for (let i = 0; i < 4; i++) box(0.02, armH - legH - 0.15, 0.045, s * (W / 2 - 0.045), (armH + legH + 0.12) / 2, -D / 2 + 0.2 + i * ((D - 0.4) / 3), M.wood, 0.006, 1); });
      box(W - 0.14, 0.09, 0.05, 0, legH + 0.1, D / 2 - 0.05); box(W - 0.14, 0.09, 0.05, 0, legH + 0.1, back + 0.05); box(W - 0.14, 0.06, 0.045, 0, H - 0.12, back + 0.045);
      for (let i = 0; i < 15; i++) box(0.035, H - legH - 0.28, 0.018, -(W - 0.3) / 2 + (i * (W - 0.3)) / 14, (H + legH - 0.1) / 2, back + 0.045, M.wood, 0.006, 1);
      box(W - 0.16, 0.02, D - 0.12, 0, legH + 0.14, 0, M.dark);
    } else {
      if (style === 'plinth') box(W - 0.02, 0.1, D - 0.02, 0, 0.05, 0, M.wood, 0.012, 0);
      else if (style === 'low') four(W - 0.2, D - 0.2, (x, z) => cyl(0.03, 0.028, 0.045, x, 0.022, z, M.dark, 24));
      else four(W - 0.14, D - 0.14, (x, z) => leg(x, z, legH, 0.03, 0.017, M.wood, 0.14));
      const bottom = style === 'plinth' ? 0.1 : style === 'low' ? 0.04 : legH, bh = legH + baseH - bottom;
      soft(W - 0.01, bh, D - 0.02, 0, bottom + bh / 2, 0, M.fabric, 0.035, 0.002);
      if (arm > 0.01) {
        [-1, 1].forEach((s) => {
          const ah = armH - bottom;
          soft(arm, ah, D, s * (W / 2 - arm / 2), bottom + ah / 2, 0, M.fabric, Math.min(arm * 0.34, 0.06), 0.006);
          if (style === 'rolled') { const roll = soft(arm + 0.05, 0.15, D + 0.012, s * (W / 2 - arm / 2 + 0.012), armH - 0.045, 0.002, M.fabric, 0.073, 0.003); roll.rotation.z = -s * 0.04; }
          else tube([[s * (W / 2 - arm + 0.022), armH - 0.018, D / 2 - 0.004], [s * (W / 2 - 0.022), armH - 0.018, D / 2 - 0.004]], 0.0035, M.fabricDeep);
        });
        soft(inner + 0.02, H - 0.14 - bottom, 0.17, 0, bottom + (H - 0.14 - bottom) / 2, back + 0.085, M.fabric, 0.05, 0.006);
      } else soft(W, H - 0.1 - bottom, 0.2, 0, bottom + (H - 0.1 - bottom) / 2, back + 0.1, M.fabric, 0.07, 0.008);
    }
    const seatD = D - 0.2;
    for (let i = 0; i < seats; i++) {
      const x = -inner / 2 + sw * (i + 0.5), zc = back + 0.19 + seatD / 2;
      soft(sw - 0.006, cushH, seatD, x, seatH - cushH / 2 + 0.01, zc, M.fabric, 0.045, 0.02);
      const hw = sw / 2 - 0.026, hd = seatD / 2 - 0.022, top = seatH + 0.001;
      tube([[x - hw, top, zc + hd], [x + hw, top, zc + hd]], 0.0032, M.fabricDeep);
      const bh = H - seatH + 0.03;
      const c = soft(sw - 0.014, bh, 0.2, x, seatH + bh / 2 - 0.03, back + 0.255, M.fabric, 0.085, 0.034);
      c.rotation.x = -0.15; c.rotation.z = (i % 2 ? 1 : -1) * 0.006;
    }
    if (ret) {
      /* chaise return on one side */
      const cw = sw, x = retSide * (inner / 2 - cw / 2), len = ret - D, z = D / 2 + len / 2;
      soft(cw + arm - 0.01, legH + baseH - legH, len, x + retSide * (arm / 2), baseY, z - 0.004, M.fabric, 0.035, 0.002);
      soft(cw - 0.006, cushH, len + 0.01, x, seatH - cushH / 2 + 0.01, z - 0.006, M.fabric, 0.045, 0.018);
      soft(arm, armH - legH, len, x + retSide * (cw / 2 + arm / 2), legH + (armH - legH) / 2, z - 0.002, M.fabric, 0.055, 0.006);
      [-1, 1].forEach((s) => leg(x + (s * cw) / 2.4, D / 2 + len - 0.08, legH, 0.03, 0.017));
    }
  }
  function sectional() {
    const u = 35 * IN, h = 30 * IN, d = 38 * IN;
    const module = (backSide, armSide) => {
      four(u - 0.16, d - 0.16, (x, z) => cyl(0.028, 0.026, 0.04, x, 0.02, z, M.dark, 24));
      soft(u - 0.008, 0.24, d - 0.008, 0, 0.16, 0, M.fabric, 0.05, 0.002);
      soft(u - 0.012, 0.15, d - 0.012, 0, 0.345, 0, M.fabric, 0.06, 0.018);
      if (backSide) { soft(u - 0.02, h - 0.28, 0.18, 0, 0.28 + (h - 0.28) / 2, -d / 2 + 0.09, M.fabric, 0.07, 0.014); const c = soft(u - 0.08, 0.36, 0.17, 0, 0.59, -d / 2 + 0.24, M.fabric, 0.075, 0.035); c.rotation.x = -0.16; }
      if (armSide) soft(0.17, h - 0.3, d - 0.2, armSide * (u / 2 - 0.085), 0.28 + (h - 0.3) / 2, 0.09, M.fabric, 0.07, 0.01);
    };
    [-1, 0, 1].forEach((i) => place(() => module(true, i === -1 ? -1 : i === 1 ? 1 : 0), i * u, 0));
    place(() => module(false, 1), u, d);
  }
  function chairWood({ w = 18 * IN, d = 20 * IN, h = 36 * IN, seat = 18 * IN, padded }) {
    four(w - 0.05, d - 0.05, (x, z, a, b) => { if (b > 0) leg(x, z, seat - 0.02, 0.022, 0.015, M.wood, padded ? 0.07 : 0); });
    [-1, 1].forEach((s) => { const x = s * (w / 2 - 0.025); if (padded) leg(x, -(d / 2 - 0.025), seat - 0.02, 0.022, 0.015, M.wood, 0.09); else { box(0.042, seat, 0.042, x, seat / 2, -d / 2 + 0.025, M.wood, 0.008, 1); const u = box(0.038, h - seat + 0.01, 0.036, x, (h + seat) / 2, -d / 2 + 0.005, M.wood, 0.008, 1); u.rotation.x = -0.1; } });
    if (padded) {
      box(w - 0.03, 0.045, d - 0.03, 0, seat - 0.055, 0, M.wood, 0.01);
      soft(w, 0.08, d, 0, seat - 0.012, 0.004, M.fabric, 0.034, 0.014);
      const b = soft(w - 0.01, h - seat - 0.05, 0.075, 0, seat + (h - seat) / 2 + 0.03, -d / 2 + 0.015, M.fabric, 0.036, 0.014); b.rotation.x = -0.11;
    } else {
      [-1, 1].forEach((s) => { box(0.022, 0.05, d - 0.08, s * (w / 2 - 0.03), seat - 0.05, 0, M.wood, 0.005, 2); box(w - 0.09, 0.05, 0.022, 0, seat - 0.05, s * (d / 2 - 0.03), M.wood, 0.005); box(0.018, 0.022, d - 0.09, s * (w / 2 - 0.027), 0.17, 0, M.wood, 0.005, 2); });
      box(w, 0.032, d - 0.02, 0, seat - 0.012, 0.01, M.wood, 0.012, 0);
      curve(w - 0.01, 0.085, 0.022, h - 0.05, -d / 2 - 0.035, 0.03); curve(w - 0.08, 0.04, 0.018, seat + 0.19, -d / 2 - 0.005, 0.022);
      box(0.085, h - seat - 0.27, 0.014, 0, seat + (h - seat + 0.12) / 2, -d / 2 - 0.018, M.wood, 0.004, 1).rotation.x = -0.1;
    }
  }
  /* curved back rail */
  function curve(w, h, t, y, z, bow) {
    const g = new THREE.BoxGeometry(w, h, t, 30, 3, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - bow * (1 - (p.getX(i) / (w / 2)) ** 2));
    g.computeVertexNormals();
    add(project(g, M.wood.userData.tile, 0), M.wood, 0, y, z + bow / 2);
  }
  function caneChair() {
    const w = 25 * IN, d = 28 * IN, h = 31 * IN, seat = 0.36;
    four(w - 0.07, d - 0.09, (x, z, a, b) => leg(x, z, b > 0 ? 0.58 : 0.6, 0.027, 0.018));
    [-1, 1].forEach((s) => { box(0.075, 0.034, d - 0.03, s * (w / 2 - 0.037), 0.595, 0, M.wood, 0.014, 2); box(0.03, 0.065, d - 0.12, s * (w / 2 - 0.035), seat - 0.04, 0, M.wood, 0.007, 2); });
    [-1, 1].forEach((s) => box(w - 0.1, 0.065, 0.03, 0, seat - 0.04, s * (d / 2 - 0.045), M.wood, 0.007));
    soft(w - 0.13, 0.1, d - 0.15, 0, seat + 0.035, 0.015, M.cushion, 0.04, 0.018);
    const g = new THREE.Group(), keep = G; G = g;
    [-1, 1].forEach((s) => box(0.045, 0.42, 0.03, s * (w / 2 - 0.1), 0.19, 0, M.wood, 0.008, 1));
    [0, 0.385].forEach((y) => box(w - 0.2, 0.045, 0.03, 0, y, 0, M.wood, 0.01));
    const cw = w - 0.24;
    for (let x = -cw / 2; x <= cw / 2; x += 0.014) box(0.0055, 0.35, 0.004, x, 0.19, -0.002, M.cane, 0.001, 1);
    for (let y = 0.03; y <= 0.36; y += 0.014) box(cw + 0.01, 0.0055, 0.004, 0, y, 0.002, M.cane, 0.001, 0);
    G = keep; g.position.set(0, seat + 0.07, -d / 2 + 0.11); g.rotation.x = -0.17; G.add(g);
    void h;
  }
  function officeChair() {
    for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5 + 0.3; const m = box(0.31, 0.028, 0.045, Math.cos(a) * 0.15, 0.085, -Math.sin(a) * 0.15, M.metal, 0.012, 0); m.rotation.y = a; const wheel = cyl(0.03, 0.03, 0.035, Math.cos(a) * 0.3, 0.031, -Math.sin(a) * 0.3, M.dark, 28); wheel.rotation.x = Math.PI / 2; cyl(0.01, 0.01, 0.025, Math.cos(a) * 0.3, 0.068, -Math.sin(a) * 0.3, M.metal, 12); }
    cyl(0.032, 0.036, 0.16, 0, 0.17, 0, M.dark); cyl(0.022, 0.022, 0.2, 0, 0.32, 0, M.metal);
    box(0.24, 0.04, 0.2, 0, 0.42, 0, M.dark, 0.012);
    soft(0.52, 0.09, 0.5, 0, 0.48, 0.01, M.fabric, 0.042, 0.016);
    const back = soft(0.46, 0.46, 0.085, 0, 0.82, -0.25, M.fabric, 0.04, 0.018); back.rotation.x = -0.1;
    box(0.07, 0.3, 0.025, 0, 0.55, -0.275, M.dark, 0.008, 1);
    [-1, 1].forEach((s) => { box(0.03, 0.2, 0.035, s * 0.29, 0.56, -0.04, M.metal, 0.01, 1); box(0.09, 0.02, 0.03, s * 0.265, 0.465, -0.04, M.metal, 0.006); soft(0.065, 0.034, 0.28, s * 0.29, 0.675, 0, M.fabricDeep, 0.015, 0.004); });
  }
  function lounge() {
    const unit = () => sofa({ W: 31 * IN, D: 35 * IN, H: 34 * IN, seats: 1, arm: 0.12, armH: 0.55, seatH: 0.41, legH: 0.17 });
    place(unit, -0.18, -0.12);
    place(() => { const w = 24 * IN, d = 18 * IN; four(w - 0.1, d - 0.1, (x, z) => leg(x, z, 0.19, 0.028, 0.016, M.wood, 0.15)); soft(w, 0.14, d, 0, 0.26, 0, M.fabric, 0.035, 0.004); soft(w - 0.01, 0.1, d - 0.01, 0, 0.365, 0, M.fabric, 0.045, 0.02); }, 0.28, 0.72, -0.12);
  }
  function bench({ W }) { const d = 16 * IN, h = 18 * IN; four(W - 0.09, d - 0.09, (x, z) => sqLeg(x, z, h - 0.08, 0.05)); box(W - 0.1, 0.022, d - 0.1, 0, 0.13, 0, M.wood, 0.006, 0); box(W - 0.02, 0.06, d - 0.02, 0, h - 0.1, 0, M.wood, 0.01, 0); soft(W, 0.09, d, 0, h - 0.03, 0, M.fabric, 0.036, 0.016); }
  function stool() { const w = 15 * IN, h = 18 * IN; four(w - 0.08, w - 0.08, (x, z) => sqLeg(x, z, h - 0.035, 0.042)); box(w, 0.038, w, 0, h - 0.019, 0, M.wood, 0.016, 0); [-1, 1].forEach((s) => { box(w - 0.12, 0.028, 0.022, 0, 0.15, s * (w / 2 - 0.04), M.wood, 0.006); box(0.022, 0.028, w - 0.12, s * (w / 2 - 0.04), 0.2, 0, M.wood, 0.006, 2); box(w - 0.12, 0.05, 0.018, 0, h - 0.065, s * (w / 2 - 0.04), M.wood, 0.004); box(0.018, 0.05, w - 0.12, s * (w / 2 - 0.04), h - 0.065, 0, M.wood, 0.004, 2); }); }

  /* ---------- tables ---------- */
  function table({ W, D, H, top = 0.032, legS = 0.07, apron = 0.07, shelf, drawers, taper }) {
    box(W, top, D, 0, H - top / 2, 0, M.wood, 0.01, 0);
    four(W - legS - 0.05, D - legS - 0.04, (x, z) => (taper ? leg(x, z, H - top, legS * 0.5, legS * 0.28, M.wood, 0.08) : sqLeg(x, z, H - top, legS)));
    const ay = H - top - apron / 2, ix = W / 2 - legS / 2 - 0.025, iz = D / 2 - legS / 2 - 0.02;
    [-1, 1].forEach((s) => { box(W - 2 * legS - 0.04, apron, 0.022, 0, ay, s * iz, M.wood, 0.004, 0); box(0.022, apron, D - 2 * legS - 0.03, s * ix, ay, 0, M.wood, 0.004, 2); });
    if (shelf) box(W - 0.12, 0.022, D - 0.1, 0, shelf, 0, M.wood, 0.006, 0);
    if (drawers) { const dw = (W - 2 * legS - 0.1) / drawers; for (let i = 0; i < drawers; i++) { const x = -(dw * drawers) / 2 + dw * (i + 0.5); box(dw - 0.012, apron - 0.016, 0.016, x, ay, iz + 0.018, M.wood, 0.004, 0); pull(x, ay, iz + 0.022, 0.1); } }
  }
  function roundTable() { const r = 15 * IN, h = 16 * IN; cyl(r, r - 0.008, 0.03, 0, h - 0.015, 0, M.wood, 96); const br = 0.22; cyl(br - 0.018, br - 0.018, h - 0.05, 0, (h - 0.05) / 2 + 0.02, 0); for (let i = 0; i < 46; i++) { const a = (i * Math.PI * 2) / 46; cyl(0.0145, 0.0145, h - 0.065, Math.cos(a) * (br - 0.012), (h - 0.065) / 2 + 0.032, Math.sin(a) * (br - 0.012), M.wood, 20); } cyl(br + 0.006, br + 0.006, 0.026, 0, 0.013, 0); }
  function sideTable() { const r = 9 * IN, h = 22 * IN; cyl(r, r - 0.01, 0.026, 0, h - 0.013, 0, M.wood, 72); const rim = add(project(new THREE.TorusGeometry(r - 0.007, 0.007, 16, 96), M.wood.userData.tile), M.wood, 0, h, 0); rim.rotation.x = Math.PI / 2; for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5, m = cyl(0.022, 0.012, h - 0.02, Math.cos(a) * 0.15, (h - 0.03) / 2, Math.sin(a) * 0.15); m.rotation.set(-Math.sin(a) * 0.14, 0, Math.cos(a) * 0.14); } cyl(0.09, 0.09, 0.022, 0, h - 0.04, 0, M.wood, 48); }
  function pedestal() { const r = 21 * IN, h = 30 * IN; cyl(r, r - 0.012, 0.032, 0, h - 0.016, 0, M.wood, 128); cyl(0.24, 0.24, 0.03, 0, h - 0.047, 0); const pts = [[0.001, 0.05], [0.13, 0.05], [0.1, 0.11], [0.075, 0.28], [0.07, 0.45], [0.09, 0.6], [0.13, 0.69], [0.001, 0.69]].map((p) => new THREE.Vector2(...p)); add(project(new THREE.LatheGeometry(pts, 64), M.wood.userData.tile, 1), M.wood, 0, 0, 0); cyl(0.3, 0.32, 0.045, 0, 0.03, 0, M.wood, 72); }
  function diningSet({ seats, padded }) {
    const six = seats === 6, W = (six ? 66 : 48) * IN, D = (six ? 36 : 32) * IN;
    table({ W, D, H: 30 * IN, legS: padded ? 0.065 : 0.075, apron: 0.07, taper: padded });
    const xs = six ? [-0.48, 0, 0.48] : [-0.28, 0.28];
    xs.forEach((x) => { place(() => chairWood({ padded, w: 17 * IN }), x, D / 2 + 0.06, Math.PI); place(() => chairWood({ padded, w: 17 * IN }), x, -D / 2 - 0.06, 0); });
  }

  /* ---------- cabinets ---------- */
  function carcass(W, D, H, y0, t = 0.025) {
    box(W, t, D, 0, y0 + H - t / 2, 0, M.wood, 0.005, 0); box(W, t, D, 0, y0 + t / 2, 0, M.wood, 0.005, 0);
    [-1, 1].forEach((s) => box(t, H - 2 * t, D, s * (W / 2 - t / 2), y0 + H / 2, 0, M.wood, 0.004, 1));
    box(W - 2 * t, H - 2 * t, 0.008, 0, y0 + H / 2, -D / 2 + 0.006, M.wood, 0.002, 1);
  }
  /* a drawer or door front sitting inside the carcass with a shadow gap; framed fronts have a recessed panel */
  function front(x, y, w, h, z, { frame, slats, mirror, handle = 'v', side = 1 } = {}) {
    box(w + 0.004, h + 0.004, 0.006, x, y, z - 0.022, M.gap, 0.001);
    const g = 0.0035; w -= g; h -= g;
    if (mirror) { box(w, h, 0.018, x, y, z - 0.009, M.wood, 0.003, 1); box(w - 0.06, h - 0.06, 0.006, x, y, z + 0.002, M.mirror, 0.001); }
    else if (slats) { box(w, h, 0.008, x, y, z - 0.016, M.dark, 0.001); const n = Math.max(3, Math.round(w / 0.036)); for (let i = 0; i < n; i++) box(w / n - 0.009, h - 0.07, 0.014, x - w / 2 + (w / n) * (i + 0.5), y, z - 0.006, M.wood, 0.004, 1); [-1, 1].forEach((s) => { box(w, 0.035, 0.018, x, y + s * (h / 2 - 0.0175), z - 0.006, M.wood, 0.003, 0); box(0.022, h - 0.07, 0.018, x + s * (w / 2 - 0.011), y, z - 0.006, M.wood, 0.003, 1); }); }
    else if (frame) { const f = Math.min(0.07, w * 0.18); box(w, h, 0.01, x, y, z - 0.013, M.wood, 0.002, 1); [-1, 1].forEach((s) => { box(f, h, 0.018, x + s * (w / 2 - f / 2), y, z - 0.005, M.wood, 0.004, 1); box(w - 2 * f, f, 0.018, x, y + s * (h / 2 - f / 2), z - 0.005, M.wood, 0.004, 0); }); box(w - 2 * f - 0.05, h - 2 * f - 0.05, 0.012, x, y, z - 0.006, M.wood, 0.007, 1); }
    else box(w, h, 0.018, x, y, z - 0.008, M.wood, 0.004, h > w ? 1 : 0);
    if (handle === 'v') pull(x + side * (w / 2 - 0.035), y, z + 0.004, Math.min(0.16, h * 0.35), true);
    else if (handle === 'h') pull(x, y, z + 0.002, Math.min(0.14, w * 0.4));
    else if (handle === 'knob') knob(x + side * (w / 2 - 0.035), y, z + 0.002);
  }
  const feet = (W, D, h, style = 'taper') => four(W - 0.1, D - 0.09, (x, z) => (style === 'block' ? box(0.07, h, 0.07, x, h / 2, z, M.wood, 0.008, 1) : leg(x, z, h, 0.024, 0.015, M.wood, 0.1)));
  function doors(W, D, H, y0, n, opts = {}, t = 0.025) { const w = (W - 2 * t) / n; for (let i = 0; i < n; i++) front(-(W - 2 * t) / 2 + w * (i + 0.5), y0 + H / 2, w, H - 2 * t, D / 2, { ...opts, mirror: opts.mirrorAt === i, side: i % 2 ? -1 : 1 }); }
  function drawerRow(W, D, y, h, n, t = 0.025) { const w = (W - 2 * t) / n; for (let i = 0; i < n; i++) front(-(W - 2 * t) / 2 + w * (i + 0.5), y, w, h, D / 2, { handle: 'h' }); }
  function nightstand() { const W = 22 * IN, D = 17 * IN, H = 24 * IN, f = 0.12, h = H - f; feet(W, D, f); carcass(W, D, h, f); [0.25, 0.75].forEach((k) => drawerRow(W, D, f + 0.025 + (h - 0.05) * k, (h - 0.05) / 2, 1)); }
  function floatingBedside() { const W = 20 * IN, D = 14 * IN, h = 8 * IN, y = 0.4; carcass(W, D, h, y, 0.018); drawerRow(W, D, y + h / 2, h - 0.036, 1, 0.018); box(W - 0.1, 0.03, 0.012, 0, y - 0.05, -D / 2 + 0.006, M.metal, 0.003); }
  function dresser() {
    const W = 42 * IN, D = 18 * IN, H = 30 * IN;
    box(W, 0.028, D, 0, H - 0.014, 0, M.wood, 0.008, 0); four(W - 0.08, D - 0.08, (x, z) => leg(x, z, H - 0.18, 0.028, 0.017, M.wood, 0.06));
    carcass(W - 0.02, D - 0.02, 0.15, H - 0.178, 0.018); drawerRow(W - 0.02, D - 0.02, H - 0.103, 0.114, 3, 0.018);
    const mw = 26 * IN, mh = 36 * IN, y0 = H + 0.05;
    const arch = (w, h) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(w / 2, h - w / 2); s.absarc(0, h - w / 2, w / 2, 0, Math.PI); s.lineTo(-w / 2, 0); return s; };
    const slab = (w, h, t, mat, z, y) => { const g = new THREE.ExtrudeGeometry(arch(w, h), { depth: t, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 64 }); add(project(g, mat.userData.tile, 1), mat, 0, y, z); };
    slab(mw + 0.07, mh + 0.06, 0.022, M.wood, -D / 2 + 0.03, y0 - 0.03); slab(mw, mh - 0.015, 0.004, M.mirror, -D / 2 + 0.058, y0);
    [-1, 1].forEach((s) => box(0.045, 0.09, 0.04, s * mw * 0.3, H + 0.025, -D / 2 + 0.04, M.wood, 0.008, 1));
  }
  function mirrorUnit() {
    const W = 36 * IN, D = 16 * IN, H = 72 * IN, base = 0.42;
    feet(W, D, 0.1); carcass(W, D, base, 0.1); drawerRow(W, D, 0.1 + base / 2, base - 0.05, 2);
    const top = H - 0.1 - base, y0 = 0.1 + base, mw = 20 * IN;
    box(mw, top, 0.03, -W / 2 + mw / 2, y0 + top / 2, -D / 2 + 0.05, M.wood, 0.006, 1); box(18 * IN, top - 0.06, 0.006, -W / 2 + mw / 2, y0 + top / 2, -D / 2 + 0.069, M.mirror, 0.001);
    const sw = W - mw - 0.01, sx = W / 2 - sw / 2;
    box(0.022, top, D * 0.6, W / 2 - 0.011, y0 + top / 2, -D / 2 + D * 0.3, M.wood, 0.004, 1); box(sw, top, 0.008, sx, y0 + top / 2, -D / 2 + 0.006, M.wood, 0.002, 1);
    for (let i = 1; i <= 4; i++) box(sw - 0.022, 0.022, D * 0.6, sx - 0.011, y0 + (top / 4) * i - 0.011, -D / 2 + D * 0.3, M.wood, 0.004, 0);
  }
  function wardrobe() {
    const W = 54 * IN, D = 22 * IN, H = 78 * IN, f = 0.09;
    box(W - 0.05, f, D - 0.06, 0, f / 2, -0.01, M.wood, 0.005, 0); carcass(W, D, H - f, f);
    doors(W, D, H - f - 0.44, f + 0.44, 3, { frame: true }); [0, 1].forEach((i) => drawerRow(W, D, f + 0.025 + 0.105 + i * 0.205, 0.205, 2));
    box(W + 0.03, 0.03, D + 0.03, 0, H + 0.012, 0.006, M.wood, 0.008, 0);
  }
  function sliding() {
    const W = 72 * IN, D = 24 * IN, H = 84 * IN;
    carcass(W, D, H, 0.0, 0.03); const w = (W - 0.06) / 3;
    for (let i = 0; i < 3; i++) { const x = -(W - 0.06) / 2 + w * (i + 0.5), z = D / 2 - (i === 1 ? 0.028 : 0.004);
      box(w + 0.012, H - 0.09, 0.018, x, H / 2, z - 0.012, i === 1 ? M.mirror : M.wood, 0.002, 1);
      [-1, 1].forEach((s) => box(0.018, H - 0.08, 0.026, x + s * (w / 2), H / 2, z - 0.008, M.metal, 0.003, 1)); [-1, 1].forEach((s) => box(w, 0.02, 0.026, x, H / 2 + s * (H / 2 - 0.045), z - 0.008, M.metal, 0.003, 0)); }
    [0.03, H - 0.03].forEach((y) => box(W - 0.06, 0.014, 0.08, 0, y, D / 2 - 0.03, M.metal, 0.002, 0));
  }
  function almari() {
    const W = 42 * IN, D = 22 * IN, H = 76 * IN, f = 0.13, c = 0.1, h = H - f - c;
    box(W + 0.05, 0.05, D + 0.035, 0, f - 0.025, 0.006, M.wood, 0.012, 0); feet(W + 0.04, D + 0.02, f - 0.05, 'block');
    carcass(W, D, h, f); doors(W, D, h - 0.27, f + 0.27, 2, { frame: true }); drawerRow(W, D, f + 0.025 + 0.12, 0.225, 2);
    [-0.25, 0.25].forEach((k) => { const m = cyl(0.01, 0.01, 0.006, k * W, f + 0.2, D / 2 + 0.006, M.brass, 24); m.rotation.x = Math.PI / 2; });
    box(W + 0.02, 0.035, D + 0.015, 0, f + h + 0.018, 0.003, M.wood, 0.006, 0); box(W + 0.07, 0.04, D + 0.045, 0, f + h + 0.055, 0.012, M.wood, 0.016, 0); box(W + 0.11, 0.025, D + 0.07, 0, H - 0.012, 0.02, M.wood, 0.01, 0);
  }
  function sideboard() { const W = 60 * IN, D = 17 * IN, H = 32 * IN, f = 0.14; feet(W, D, f); carcass(W, D, H - f - 0.02, f); drawerRow(W, D, H - 0.115, 0.13, 2); doors(W, D, H - f - 0.17, f, 4, { frame: true, handle: 'knob' }); box(W + 0.025, 0.025, D + 0.02, 0, H - 0.012, 0.004, M.wood, 0.008, 0); }
  function tvUnit({ W }) { const D = 16 * IN, H = 20 * IN, f = 0.13, h = H - f; feet(W, D, f); carcass(W, D, h, f); const inner = W - 0.05, side = inner * 0.3; [-1, 1].forEach((s) => { front(s * (inner / 2 - side / 2), f + h / 2, side, h - 0.05, D / 2, { slats: true, handle: 'knob', side: -s }); box(0.022, h - 0.05, D - 0.02, s * (inner / 2 - side - 0.011), f + h / 2, 0, M.wood, 0.003, 1); }); box(inner - 2 * side - 0.044, 0.018, D - 0.03, 0, f + h / 2, -0.01, M.wood, 0.003, 0); }
  function mediaConsole() { const W = 72 * IN, D = 18 * IN, H = 24 * IN, f = 0.09, h = H - f; feet(W, D, f, 'block'); carcass(W, D, h, f); const inner = W - 0.05, side = inner * 0.3, mid = inner - 2 * side; [-1, 1].forEach((s) => { front(s * (inner / 2 - side / 2), f + h / 2, side, h - 0.05, D / 2, { frame: true, handle: 'knob', side: -s }); box(0.02, h - 0.05, D - 0.02, s * (mid / 2), f + h / 2, 0, M.wood, 0.003, 1); }); for (let i = 0; i < 3; i++) front(0, f + 0.025 + ((h - 0.05) / 3) * (i + 0.5), mid - 0.02, (h - 0.05) / 3, D / 2, { handle: 'h' }); }
  function shoeCabinet() { const W = 32 * IN, D = 14 * IN, H = 36 * IN, f = 0.08; feet(W, D, f); carcass(W, D, H - f - 0.02, f); doors(W, D, H - f - 0.02, f, 2, { slats: true, handle: 'knob' }); box(W + 0.025, 0.025, D + 0.02, 0, H - 0.012, 0.004, M.wood, 0.008, 0); }
  function bookshelf() { const W = 30 * IN, D = 12 * IN, H = 70 * IN; four(W - 0.035, D - 0.035, (x, z) => box(0.035, H, 0.035, x, H / 2, z, M.wood, 0.007, 1)); for (let i = 0; i < 5; i++) box(W, 0.027, D, 0, 0.09 + (i * (H - 0.105)) / 4, 0, M.wood, 0.005, 0); box(W - 0.07, 0.05, 0.012, 0, H - 0.1, -D / 2 + 0.01, M.wood, 0.003, 0); }
  function wallShelves() { [[36, 0.55, -0.1], [30, 0.95, 0.14], [24, 1.35, -0.06]].forEach(([w, y, x]) => box(w * IN, 1.25 * IN, 8 * IN, x, y, 0, M.wood, 0.006, 0)); }

  /* ---------- design catalogue (first listed size of each product) ---------- */
  const b = (W, L, H, style, mw, ml) => (props) => bed({ W: W * IN, L: L * IN, H: H * IN, style, mw: mw * IN, ml: ml * IN }, props);
  const s = (W, D, H, seats, extra = {}) => () => sofa({ W: W * IN, D: D * IN, H: H * IN, seats, ...extra });
  const D = {
    'sheesham-panel-bed': b(78, 84, 46, 'panel', 72, 76), 'channel-upholstered-bed': b(80, 86, 48, 'channel', 72, 77), 'tufted-wingback-bed': b(84, 87, 56, 'wing', 72, 77),
    'four-drawer-storage-bed': b(77, 84, 44, 'storage', 72, 77), 'floating-platform-bed': b(80, 86, 36, 'platform', 72, 77), 'slat-back-wooden-bed': b(59, 80, 40, 'slat', 54, 74),
    'rounded-single-bed': b(40, 82, 36, 'single', 36, 76), 'upholstered-single-storage-bed': b(40, 83, 38, 'singlestorage', 36, 77),
    'two-drawer-bedside-table': nightstand, 'floating-bedside-drawer': floatingBedside, 'arched-mirror-dressing-table': dresser, 'full-mirror-dressing-unit': mirrorUnit,
    'sheesham-bedroom-set': (props) => { b(78, 84, 46, 'panel', 72, 76)(props); [-1, 1].forEach((k) => place(nightstand, k * 1.36, -0.82)); place(dresser, 2.15, 0.35, -0.65); },
    'deep-seat-l-shaped-sofa': s(104, 36, 33, 3, { ret: 74 * IN }), 'modular-sectional-sofa': sectional,
    'tailored-three-seater-sofa': s(84, 34, 33, 3, { arm: 0.127, armH: 0.63, seatH: 0.46, legH: 0.16 }), 'tailored-two-seater-sofa': s(60, 34, 33, 2, { arm: 0.127, armH: 0.63, seatH: 0.46, legH: 0.16 }), 'tailored-armchair': s(33, 34, 33, 1, { arm: 0.127, armH: 0.63, seatH: 0.46, legH: 0.16 }),
    'rolled-arm-sofa-set': () => { const o = { arm: 0.2, armH: 0.64, seatH: 0.48, legH: 0.1, style: 'rolled' }; const plinth = { ...o }; place(s(84, 36, 35, 3, { ...plinth, style: 'rolled' }), 0, -0.55); [-1, 1].forEach((k) => place(s(36, 36, 35, 1, o), k * 1.7, 0.55, -k * 1.05)); },
    'wooden-frame-sofa': s(80, 33, 32, 3, { arm: 0.09, armH: 0.6, seatH: 0.43, legH: 0.12, style: 'frame' }),
    'wooden-coffee-table': () => table({ W: 42 * IN, D: 22 * IN, H: 17 * IN, top: 0.032, legS: 0.064, apron: 0.055, shelf: 6 * IN }),
    'fluted-round-centre-table': roundTable, 'slatted-tv-unit': () => tvUnit({ W: 60 * IN }), 'sheesham-media-console': mediaConsole,
    'two-drawer-console-table': () => table({ W: 48 * IN, D: 14 * IN, H: 31 * IN, top: 0.026, legS: 0.045, apron: 0.11, drawers: 2 }),
    'round-side-table': sideTable, 'sheesham-dining-table': () => table({ W: 66 * IN, D: 36 * IN, H: 30 * IN, top: 0.034, legS: 0.076, apron: 0.075 }),
    'round-pedestal-dining-table': pedestal,
    'wooden-dining-chairs-set-of-two': () => [-1, 1].forEach((k) => place(() => chairWood({}), k * 0.33, 0, -k * 0.22)),
    'upholstered-dining-chairs-set-of-two': () => [-1, 1].forEach((k) => place(() => chairWood({ padded: true, w: 19 * IN, d: 22 * IN, h: 37 * IN, seat: 19 * IN }), k * 0.35, 0, -k * 0.28)),
    'sheesham-dining-set': () => diningSet({ seats: 6 }), 'modern-dining-set': () => diningSet({ seats: 4, padded: true }),
    'lounge-chair-with-ottoman': lounge, 'cane-accent-chair': caneChair, 'upholstered-work-chair': officeChair,
    'two-drawer-study-table': () => table({ W: 42 * IN, D: 22 * IN, H: 30 * IN, top: 0.025, legS: 0.048, apron: 0.1, drawers: 2, taper: true }),
    'hinged-door-wardrobe': wardrobe, 'sliding-door-wardrobe': sliding, 'sheesham-panel-almari': almari, 'four-door-sideboard-cabinet': sideboard,
    'five-tier-open-bookshelf': bookshelf, 'louvred-shoe-cabinet': shoeCabinet, 'wall-shelves-set-of-three': wallShelves,
    'square-wooden-stool': stool, 'padded-entry-bench': () => bench({ W: 42 * IN }),
  };

  /* ---------- styling pieces for room scenes only ---------- */
  function lamp(x, z, y = 0, tall) { const h = tall ? 1.35 : 0.22; cyl(0.1, 0.115, 0.025, x, y + 0.0125, z, M.dark); cyl(0.009, 0.009, h, x, y + h / 2, z, M.brass, 20); const shade = add(project(new THREE.CylinderGeometry(tall ? 0.15 : 0.1, tall ? 0.21 : 0.14, tall ? 0.25 : 0.17, 48, 1, true), 0.3), M.shade, x, y + h + 0.07, z); shade.material.side = THREE.DoubleSide; }
  function vase(x, z, y, k = 1) { const pts = [[0.001, 0], [0.06, 0], [0.085, 0.07], [0.075, 0.16], [0.032, 0.22], [0.04, 0.25]].map(([a, c]) => new THREE.Vector2(a * k, c * k)); add(project(new THREE.LatheGeometry(pts, 48), 0.3), M.ceramic, x, y, z); }
  function plant(x, z, k = 1) { cyl(0.17 * k, 0.13 * k, 0.36 * k, x, 0.18 * k, z, M.ceramic); const leaf = new THREE.Shape(); leaf.moveTo(-0.062 * k, 0); leaf.quadraticCurveTo(-0.012 * k, 0.036 * k, 0.066 * k, 0); leaf.quadraticCurveTo(-0.012 * k, -0.036 * k, -0.062 * k, 0); const leafGeo = new THREE.ExtrudeGeometry(leaf, { depth: 0.0012, bevelEnabled: false, curveSegments: 8 }); leafGeo.rotateX(Math.PI / 2); const lp = leafGeo.attributes.position; for (let q = 0; q < lp.count; q++) lp.setY(q, lp.getY(q) + (lp.getX(q) / (0.066 * k)) ** 2 * -0.012 * k + Math.abs(lp.getZ(q)) * 0.25); leafGeo.computeVertexNormals(); for (let i = 0; i < 260; i++) { const t = i / 260, a = i * 2.4, r = (0.04 + Math.sin(t * Math.PI) * 0.27 * (0.45 + ((i * 37) % 100) / 180)) * k; const m = add(project(leafGeo.clone(), 0.2), M.leaf, x + Math.cos(a) * r, (0.45 + t * 0.75 + Math.sin(i) * 0.05) * k, z + Math.sin(a) * r); m.rotation.set(Math.sin(i * 3) * 0.5, -a, Math.cos(i * 5) * 0.5); } for (let i = 0; i < 5; i++) { const s2 = cyl(0.006, 0.009, 0.7 * k, x + Math.cos(i * 1.3) * 0.04, 0.65 * k, z + Math.sin(i * 1.3) * 0.04, M.dark, 8); s2.rotation.set(Math.sin(i * 2) * 0.18, 0, Math.cos(i * 2) * 0.18); } }
  function books(x, y, z, n) { let at = x; for (let i = 0; i < n; i++) { const t = 0.022 + (i % 3) * 0.009, h = 0.19 + (i % 4) * 0.017; box(t, h, 0.16, at + t / 2, y + h / 2, z, [M.linen2, M.accent, M.dark, M.ceramic, M.cushion][i % 5], 0.002, 1); at += t + 0.002; } }
  function rug(w, d, x, z) { box(w, 0.012, d, x, 0.006, z, M.rug, 0.004, 0); }
  function art(x, y, z, w, h) { box(w, h, 0.03, x, y, z, M.dark, 0.004); box(w - 0.04, h - 0.04, 0.032, x, y, z, M.linen, 0.002); box(w * 0.46, h * 0.52, 0.034, x - w * 0.08, y - h * 0.04, z, M.accent, 0.002); box(w * 0.3, h * 0.28, 0.036, x + w * 0.16, y + h * 0.14, z, M.cushion, 0.002); }

  const ROOMS = {
    'room-living': () => { rug(3.0, 2.1, 0, 0.35); place(D['tailored-three-seater-sofa'], 0, -0.55); place(D['wooden-coffee-table'], 0, 0.6); place(D['cane-accent-chair'], 1.75, 0.45, -1.15); place(D['round-side-table'], -1.38, -0.62); lamp(-1.38, -0.62, 22 * IN); plant(-1.95, -0.75, 1.15); art(0, 1.55, -1.17, 1.1, 0.72); vase(0.2, 0.6, 17 * IN, 0.9); books(-0.35, 6 * IN + 0.012, 0.6, 6); },
    'room-bedroom': () => { rug(3.1, 2.0, 0, 0.55); place(() => D['channel-upholstered-bed'](true), 0, -0.1); [-1, 1].forEach((k) => place(D['two-drawer-bedside-table'], k * 1.38, -0.88)); lamp(-1.38, -0.9, 24 * IN); vase(1.38, -0.88, 24 * IN); art(0, 1.72, -1.17, 1.15, 0.55); plant(2.1, -0.5, 1.05); },
    'room-dining': () => { rug(2.7, 2.2, 0, 0.15); place(D['sheesham-dining-set'], 0.1, 0.3, 0.5); place(D['four-door-sideboard-cabinet'], 0, -0.96); art(0, 1.5, -1.17, 0.9, 0.68); lamp(-0.55, -0.96, 32 * IN); vase(0.5, -0.96, 32 * IN, 1.3); vase(0.1, 0.3, 30 * IN, 1.1); plant(1.75, -0.65, 1.15); },
    'room-study': () => { place(D['two-drawer-study-table'], 0, -0.75); place(D['upholstered-work-chair'], 0.1, -0.1, Math.PI - 0.35); place(D['five-tier-open-bookshelf'], -1.35, -0.95); [0.09, 0.52, 0.95, 1.38].forEach((y, i) => books(-1.62 + (i % 2) * 0.18, y + 0.015, -0.97, 7)); lamp(-0.35, -0.82, 30 * IN); vase(0.38, -0.82, 30 * IN, 0.8); art(0.2, 1.45, -1.17, 0.7, 0.5); plant(1.35, -0.7); },
    'room-storage': () => { rug(2.2, 1.5, 0, 0.1); place(D['hinged-door-wardrobe'], -0.55, -0.85); place(D['padded-entry-bench'], 0.85, -0.3, -0.12); place(D['full-mirror-dressing-unit'], 1.05, -0.95); plant(-1.8, -0.65, 1.1); },
  };

  return function build(name, { props = false } = {}) {
    G = new THREE.Group();
    const root = G;
    (ROOMS[name] || D[name])(props);
    return root;
  };
}

/* In-browser furniture studio. Draws realistic product and room visuals onto placeholder canvases.
   Nothing heavy is downloaded: furniture is built from code, with four small material textures.
   shot(): still image on a canvas (turns in place on hover). mount(): interactive viewer. */
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = matchMedia('(max-width: 749px)').matches;

/* shapes requested by name map onto catalogue designs; product handles are used directly */
const ALIAS = { bed: 'channel-upholstered-bed', wingbed: 'tufted-wingback-bed', woodbed: 'sheesham-panel-bed', storagebed: 'four-drawer-storage-bed', platformbed: 'floating-platform-bed', slatbed: 'slat-back-wooden-bed', singlebed: 'rounded-single-bed', bedroomset: 'sheesham-bedroom-set', nightstand: 'two-drawer-bedside-table', dresser: 'arched-mirror-dressing-table', mirrorunit: 'full-mirror-dressing-unit', sofa: 'tailored-three-seater-sofa', loveseat: 'tailored-two-seater-sofa', armchair: 'tailored-armchair', woodsofa: 'wooden-frame-sofa', sofaset: 'rolled-arm-sofa-set', lsofa: 'deep-seat-l-shaped-sofa', sectional: 'modular-sectional-sofa', lounge: 'lounge-chair-with-ottoman', chair: 'wooden-dining-chairs-set-of-two', chairpair: 'wooden-dining-chairs-set-of-two', padchair: 'upholstered-dining-chairs-set-of-two', padpair: 'upholstered-dining-chairs-set-of-two', canechair: 'cane-accent-chair', officechair: 'upholstered-work-chair', stool: 'square-wooden-stool', bench: 'padded-entry-bench', table: 'wooden-coffee-table', roundtable: 'fluted-round-centre-table', sidetable: 'round-side-table', consoletable: 'two-drawer-console-table', diningtable: 'sheesham-dining-table', pedestal: 'round-pedestal-dining-table', dining: 'sheesham-dining-set', desk: 'two-drawer-study-table', wardrobe: 'hinged-door-wardrobe', sliding: 'sliding-door-wardrobe', almari: 'sheesham-panel-almari', sideboard: 'four-door-sideboard-cabinet', console: 'slatted-tv-unit', shelf: 'five-tier-open-bookshelf', shoecab: 'louvred-shoe-cabinet', wallshelf: 'wall-shelves-set-of-three', room: 'room-living', bedroom: 'room-bedroom', diningroom: 'room-dining', studyroom: 'room-study', storageroom: 'room-storage' };
const UPHOLSTERED = /upholster|tufted|sofa|armchair|lounge|work-chair|bench/;
const LIGHT = /platform|pedestal|study|bookshelf|shoe|single-bed|tv-unit|centre|sliding|modern|floating/;
const WOODS = ['#7d4a26', '#5a3a27', '#8a5a33'];
const LIGHT_WOODS = ['#bb9a70', '#a07a52', '#bb9a70'];
const FABRICS = ['#808f7b', '#52677c', '#3f5548', '#55575a', '#9b8f7c'];

let enginePromise;
const engine = (urls) => (enginePromise ||= load(urls));

async function load(urls) {
  const [T, F] = await Promise.all([import(urls.three), import(urls.furniture)]);
  const picture = (src) => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const [wood, weave, linen, floor] = await Promise.all(['wood', 'weave', 'linen', 'floor'].map((k) => picture(urls.textures[k])));
  return { T, stage: studio(T, F, { wood, weave, linen, floor }) };
}

function studio(T, F, img) {
  /* textures are shared; materials belong to one renderer's studio */
  const toneCache = new Map();
  const tex = (source, srgb) => { const t = new T.Texture(source); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = T.SRGBColorSpace; t.needsUpdate = true; return t; };
  /* recolour a real material photo to the chosen finish, keeping its grain or weave */
  const toned = (name, hex, contrast) => {
    const key = name + hex + contrast;
    if (toneCache.has(key)) return toneCache.get(key);
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img[name], 0, 0, 512, 512);
    const d = x.getImageData(0, 0, 512, 512), p = d.data;
    let mean = 0; for (let i = 0; i < p.length; i += 4) mean += 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; mean /= p.length / 4;
    const n = parseInt(hex.slice(1), 16), rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    for (let i = 0; i < p.length; i += 4) { const k = 1 + ((0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]) / mean - 1) * contrast; p[i] = rgb[0] * k; p[i + 1] = rgb[1] * k; p[i + 2] = rgb[2] * k; }
    x.putImageData(d, 0, 0);
    const t = tex(c, true); toneCache.set(key, t); return t;
  };
  /* soft round shadow where furniture meets the floor */
  const blob = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 8, 64, 64, 64); g.addColorStop(0, 'rgba(24,18,12,.55)'); g.addColorStop(0.55, 'rgba(24,18,12,.22)'); g.addColorStop(1, 'rgba(24,18,12,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return tex(c, true); })();

  /* a studio for one WebGL renderer */
  return function stage(renderer) {
    const cache = new Map();
    const memo = (key, make) => cache.get(key) || (cache.set(key, make()), cache.get(key));
    const surface = (name, hex, { contrast = 1, tile = 1, rough = 0.5, bump = 0.4, ...extra } = {}) => memo(`m:${name}${hex}${contrast}${tile}`, () => {
      const map = toned(name, hex, contrast);
      const m = new T.MeshPhysicalMaterial({ map, bumpMap: map, bumpScale: bump, roughness: rough, ...extra }); m.userData.tile = tile; return m;
    });
    const flat = (hex, rough, extra = {}) => memo(`f:${hex}${rough}`, () => { const m = new T.MeshPhysicalMaterial({ color: hex, roughness: rough, ...extra }); m.userData.tile = 0.4; return m; });
    const materials = (woodHex, fabricHex) => {
      const deep = '#' + new T.Color(fabricHex).multiplyScalar(0.8).getHexString();
      const cloth = (hex) => ({ contrast: 0.9, tile: 0.34, rough: 0.94, bump: 1.4, sheen: 0.45, sheenRoughness: 0.65, sheenColor: new T.Color(hex).lerp(new T.Color('#ffffff'), 0.4) });
      return {
        wood: surface('wood', woodHex, { contrast: 1.05, tile: 0.95, rough: 0.38, bump: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.3 }),
        slat: surface('wood', '#c3a579', { contrast: 0.7, tile: 0.9, rough: 0.65 }),
        fabric: surface('weave', fabricHex, cloth(fabricHex)), fabricDeep: surface('weave', deep, cloth(deep)),
        cushion: surface('linen', '#d5cbb8', cloth('#d5cbb8')),
        linen: surface('linen', '#ece9e2', { contrast: 0.45, tile: 0.3, rough: 0.96, bump: 0.8 }),
        linen2: surface('linen', '#d3cbbd', { contrast: 0.55, tile: 0.3, rough: 0.96, bump: 0.8 }),
        accent: surface('weave', '#6f7465', cloth('#6f7465')),
        rug: surface('linen', '#cbc2b2', { contrast: 1.3, tile: 0.6, rough: 1, bump: 3 }),
        cane: flat('#c79d62', 0.55), brass: flat('#b59257', 0.3, { metalness: 1 }), metal: flat('#9a9c9e', 0.34, { metalness: 1 }), dark: flat('#1c1a17', 0.55), gap: flat('#0c0a09', 0.9),
        mirror: flat('#dfe6e7', 0.04, { metalness: 1 }), ceramic: flat('#d9d2c5', 0.32), leaf: flat('#40582f', 0.62, { side: T.DoubleSide }), shade: flat('#efe4cc', 0.9, { emissive: '#ffd59a', emissiveIntensity: 0.45, side: T.DoubleSide }),
      };
    };

    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.toneMapping = T.NeutralToneMapping;
    const scene = new T.Scene();
    /* soft-box reflections generated in code */
    const lightbox = new T.Scene(); lightbox.background = new T.Color('#8d8a84');
    [[0, 6, 0, 8, 8, 2.2], [-6, 2.5, 3, 4, 5, 3.2], [6, 1.5, 2, 3, 4, 1.3], [0, 2, -7, 10, 3, 0.7], [0, -4, 0, 14, 14, 0.55]].forEach(([x, y, z, w, h, k]) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(1, 0.99, 0.975).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); lightbox.add(m); });
    const pmrem = new T.PMREMGenerator(renderer); scene.environment = pmrem.fromScene(lightbox, 0.04).texture; pmrem.dispose();
    const sun = new T.DirectionalLight('#fffaf3', 1.7); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.012; sun.shadow.radius = 4; scene.add(sun, sun.target);
    const fill = new T.DirectionalLight('#e4ecff', 0.35); fill.position.set(4, 2, 3); scene.add(fill);
    const camera = new T.PerspectiveCamera(24, 1, 0.05, 80);
    let current = '', root, box, size, isRoom = false, reach = 3;

    function room() {
      const g = new T.Group();
      const floorMat = surface('floor', '#a98a6b', { contrast: 1, tile: 1, rough: 0.5, bump: 0.6, clearcoat: 0.2 });
      const geo = new T.PlaneGeometry(14, 10); geo.attributes.uv.array.forEach((v, i, a) => (a[i] = v * (i % 2 ? 4.2 : 6)));
      const floor = new T.Mesh(geo, floorMat); floor.rotation.x = -Math.PI / 2; floor.position.z = 2; floor.receiveShadow = true;
      const wall = new T.Mesh(new T.PlaneGeometry(14, 7), flat('#dcd6ca', 0.96)); wall.position.set(0, 3.4, -1.2); wall.receiveShadow = true;
      const skirt = new T.Mesh(new T.BoxGeometry(14, 0.09, 0.02), flat('#ebe7df', 0.6)); skirt.position.set(0, 0.045, -1.19);
      g.add(floor, wall, skirt); return g;
    }

    return {
      renderer,
      set(name, color) {
        const id = ALIAS[name] || name;
        const key = `${id}|${color || ''}`;
        if (current === key) return;
        current = key;
        if (root) { scene.remove(root); root.traverse((o) => o.geometry?.dispose()); }
        isRoom = id.startsWith('room-');
        const seed = [...id].reduce((n, c) => n + c.charCodeAt(0), 0);
        const upholstered = UPHOLSTERED.test(id) || isRoom;
        const woodHex = color && !upholstered ? color : id === 'room-study' ? '#bb9a70' : (LIGHT.test(id) ? LIGHT_WOODS : WOODS)[seed % 3];
        const fabricHex = color && upholstered ? color : { 'room-living': '#808f7b', 'room-bedroom': '#52677c', 'room-dining': '#3f5548' }[id] || FABRICS[seed % FABRICS.length];
        const model = F.createBuilder(T, materials(woodHex, fabricHex))(id, { props: isRoom });
        model.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
        root = new T.Group();
        model.updateMatrixWorld(true);
        box = new T.Box3().setFromObject(model);
        size = box.getSize(new T.Vector3());
        const c = box.getCenter(new T.Vector3());
        root.add(model);
        if (isRoom) { root.add(room()); scene.background = new T.Color('#dcd6ca'); }
        else {
          model.position.set(-c.x, 0, -c.z);
          const ground = new T.Mesh(new T.PlaneGeometry(40, 40), new T.ShadowMaterial({ opacity: 0.12 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
          const contact = new T.Mesh(new T.PlaneGeometry(size.x * 1.3, Math.max(size.z, size.x * 0.28) * 1.45), new T.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: 0.75, toneMapped: false })); contact.rotation.x = -Math.PI / 2; contact.position.y = 0.002;
          root.add(ground, contact); scene.background = new T.Color('#eceae5');
        }
        scene.add(root);
        reach = isRoom ? 4.5 : Math.max(size.x, size.y, size.z) * 1.7;
        Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: reach * 8 }); sun.shadow.camera.updateProjectionMatrix();
      },
      /* one frame; jx/jy shift the light and sub-pixel offset when frames are averaged */
      render(w, h, angle = 0, view = '', jx = 0, jy = 0) {
        renderer.setSize(w, h, false); camera.aspect = w / h;
        camera.setViewOffset(w, h, jx * 0.9, jy * 0.9, w, h);
        sun.position.set(-1.1 * reach + jx * reach * 0.35, 2.4 * reach, 1.4 * reach + jy * reach * 0.35);
        if (isRoom) {
          renderer.toneMappingExposure = 1.12; camera.fov = 30;
          const d = 5.4 * Math.max(1, Math.min(1.45 / camera.aspect, 1.5));
          root.rotation.y = 0; camera.position.set(0.35, 1.42, d - 0.4); camera.lookAt(0, 0.78, -0.4);
        } else {
          renderer.toneMappingExposure = 0.86; camera.fov = 24; root.rotation.y = angle;
          const t = Math.tan((camera.fov * Math.PI) / 360), wide = Math.hypot(size.x, size.z);
          /* distance ignores the angle, so a turning piece stays the same size inside its box */
          let dist = Math.max(wide / (2 * t * camera.aspect), (size.y + wide * 0.3) / (2 * t)) * 0.98 + wide * 0.4;
          let mid = box.min.y + size.y * 0.5;
          const lift = view === 'front' || view === 'room' ? 0.12 : size.y < 0.7 ? 0.36 : 0.26;
          if (view === 'detail') { dist *= 0.42; mid = size.y * (size.y > 1.4 ? 0.5 : 0.65); }
          camera.position.set(0, mid + dist * lift, dist); camera.lookAt(0, mid, 0);
        }
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);
      },
    };
  };
}

const makeRenderer = (T) => new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });

/* ---------- one finished picture as a file, used to pre-render the store images ---------- */
export async function snapshot(urls, { model, color, view = '', width, height, passes = 8, quality = 0.84 }) {
  const { T, stage } = await engine(urls);
  const s = (shared ||= stage(makeRenderer(T)));
  const out = document.createElement('canvas'); out.width = width; out.height = height;
  const ctx = out.getContext('2d');
  const angle = view === 'front' || view === 'room' ? 0 : view === 'side' ? -Math.PI / 2 : view === 'rear' ? Math.PI : -0.55;
  s.set(model, color);
  for (let i = 0; i < passes; i++) { s.render(width, height, angle, view, ...JITTER[i % JITTER.length]); ctx.globalAlpha = 1 / (i + 1); ctx.drawImage(s.renderer.domElement, 0, 0); }
  return out.toDataURL('image/webp', quality);
}

/* ---------- still images: one shared WebGL context paints many 2D canvases ---------- */
let shared;
const jobs = [];
let busy = false;
const onScreen = (el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && getComputedStyle(el).visibility !== 'hidden'; };
async function pump() {
  if (busy) return;
  busy = true;
  while (jobs.length) {
    let i = jobs.findIndex((j) => onScreen(j.el));
    const [job] = jobs.splice(i < 0 ? 0 : i, 1);
    try { await job.run(); } catch (e) { console.warn(e); }
  }
  busy = false;
}
const queue = (el, run) => { jobs.push({ el, run }); pump(); };
const pause = () => new Promise((r) => setTimeout(r, 16));
const JITTER = [[0, 0], [0.5, -0.33], [-0.5, 0.33], [0.25, 0.55], [-0.25, -0.55], [0.7, 0.1], [-0.7, -0.1], [0.1, -0.75]];

export async function shot(el, urls) {
  const { T, stage } = await engine(urls);
  if (!shared) { try { shared = stage(makeRenderer(T)); } catch { return; } }
  const s = shared;
  const view = el.dataset.view || '';
  const name = el.dataset.model || 'room';
  const base = view === 'front' || view === 'room' ? 0 : view === 'side' ? -Math.PI / 2 : view === 'rear' ? Math.PI : -0.55;
  const canvas = document.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  const still = async () => {
    const dpr = Math.min(devicePixelRatio, 1.4);
    const w = Math.min(1500, Math.round(el.clientWidth * dpr)), h = Math.round(w * (el.clientHeight / el.clientWidth));
    if (!w || !h) { delete el.dataset.init; return; }
    /* averaging a few shifted frames gives soft shadows and clean edges */
    const passes = JITTER.slice(0, w < 200 ? 2 : small ? 3 : 5);
    const work = document.createElement('canvas'); work.width = w; work.height = h;
    const wx = work.getContext('2d');
    s.set(name, el.dataset.color);
    const show = () => { canvas.width = w; canvas.height = h; ctx.drawImage(work, 0, 0); if (!canvas.isConnected) { el.prepend(canvas); el.classList.add('is-rendered'); } };
    for (let i = 0; i < passes.length; i++) {
      s.set(name, el.dataset.color); /* cached unless a hover changed the studio meanwhile */
      s.render(w, h, base, view, ...passes[i]);
      wx.globalAlpha = 1 / (i + 1); wx.drawImage(s.renderer.domElement, 0, 0);
      if (i === 0 || i === passes.length - 1) show();
      await pause();
    }
  };
  queue(el, still);
  const card = el.closest('.hs-card');
  if (card && !reduced && matchMedia('(hover:hover)').matches) {
    let raf = 0, start = 0;
    const spin = (t) => { start ||= t; s.set(name, el.dataset.color); s.render(canvas.width, canvas.height, base + (t - start) / 1100, view); ctx.drawImage(s.renderer.domElement, 0, 0); raf = requestAnimationFrame(spin); };
    card.addEventListener('pointerenter', () => { cancelAnimationFrame(raf); start = 0; if (canvas.isConnected) raf = requestAnimationFrame(spin); });
    card.addEventListener('pointerleave', () => { cancelAnimationFrame(raf); queue(el, still); });
  }
}

/* ---------- interactive viewer ---------- */
export async function mount(el, urls) {
  const { T, stage } = await engine(urls);
  let renderer;
  try { renderer = makeRenderer(T); } catch { return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  el.prepend(renderer.domElement);
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', el.dataset.label || '3D furniture preview');
  const s = stage(renderer);
  let angle = -0.55, drag = null, visible = true, raf = 0, last = 0;
  const draw = () => el.clientWidth && el.clientHeight && s.render(el.clientWidth, el.clientHeight, angle);
  const reload = () => { s.set(el.dataset.model || 'sofa', el.dataset.color); draw(); };
  const loop = (t) => { raf = 0; const dt = Math.min((t - last) / 1000 || 0, 0.05); last = t; if (drag === null && !reduced) angle += dt * 0.24; draw(); run(); };
  const run = () => { if (!raf && visible && !document.hidden && (!reduced || drag !== null)) raf = requestAnimationFrame(loop); };
  el.addEventListener('pointerdown', (e) => { drag = e.clientX; el.setPointerCapture(e.pointerId); run(); });
  el.addEventListener('pointermove', (e) => { if (drag === null) return; angle += (e.clientX - drag) * 0.008; drag = e.clientX; });
  ['pointerup', 'pointercancel'].forEach((n) => el.addEventListener(n, () => { drag = null; run(); }));
  el.addEventListener('hs:color', reload);
  new ResizeObserver(draw).observe(el);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); }).observe(el);
  reload(); el.classList.add('is-ready'); run();
}

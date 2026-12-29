// In-page half of the training-data renderer (render.mjs evaluates it once,
// then calls window.__td). It drives the app's own renderer: every march here
// is the shipped march, with the shipped octree and bindings.
const v = window.__galaxyViewer, app = window.__galaxyRenderer, r = app.resources, d = r.dustVolume, dev = r.device, Q = dev.queue;
const errors = [];
dev.addEventListener('uncapturederror', e => errors.push(e.error.message.slice(0, 400)));
v.setGuiVisible?.(false);
const draw = app.render.bind(app);
app.render = () => v.getState().lastTelemetry; // the page's own loop stays idle
const idle = () => Q.onSubmittedWorkDone();
const TILE = 32; // light-grid cell of the native 3024 x 1890 view, in half-resolution texels
let st = null;
d.velocity = [0, 0, 0]; // no prefetch from wall-clock speed: every bout sees the same tree

const halton = (i, b) => { let f = 1, x = 0; for (let n = i; n > 0; n = Math.floor(n / b)) { f /= b; x += f * (n % b); } return x; };
/** Phase j of an independent average: the renderer's Halton set, shifted by u. */
const phase = (j, u) => [5, 2, 3].map((b, a) => (halton(j + 1, b) + u[a]) % 1);

function camera(pose, w, h, focal) {
  const c = structuredClone(st.camera);
  return Object.assign(c, { mode: 'fly', winding: 1, width: w, height: h, focalLength_mm: undefined, sensorShortMm: undefined, orbitDistance: undefined,
    flyPos: pose.slice(0, 3), flyQuat: pose.slice(3, 7), flyBankRad: 0, flyVel: [0, 0, 0],
    fovYDeg: 360 / Math.PI * Math.atan(h / (2 * focal)) });
}
const frame = cam => draw(st.params, cam, st.obs, false, false, false, undefined, undefined, false, null, true);
const redo = () => { d.lastMarch = ''; r.opticalView = ''; };

async function read(list) { // [texture, bytes per texel, layers]
  const parts = []; let size = 0;
  for (const [t, bpp, layers = 1] of list) {
    const row = Math.ceil(t.width * bpp / 256) * 256;
    parts.push({ t, bpp, layers, row, at: size });
    size += row * t.height * layers;
  }
  const b = dev.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = dev.createCommandEncoder();
  for (const p of parts) e.copyTextureToBuffer({ texture: p.t }, { buffer: b, offset: p.at, bytesPerRow: p.row, rowsPerImage: p.t.height }, [p.t.width, p.t.height, p.layers]);
  Q.submit([e.finish()]);
  await b.mapAsync(GPUMapMode.READ);
  const u = new Uint8Array(b.getMappedRange());
  const out = parts.map(p => {
    const w = p.t.width * p.bpp, o = new Uint8Array(w * p.t.height * p.layers);
    for (let y = 0; y < p.t.height * p.layers; y++) o.set(u.subarray(p.at + y * p.row, p.at + y * p.row + w), y * w);
    return o;
  });
  b.destroy();
  return out;
}

/** Build a galaxy and set the bands. `k` replaces the three band opacities. */
async function setup(galaxy, obs, k) {
  delete r.cachedLut; r.cachedLut = null; r.lastLutKey = '';
  if (window.__tdGalaxy !== JSON.stringify(galaxy)) {
    v.setPreset(galaxy.preset);
    v.setParams({ placements: undefined, ...structuredClone(galaxy.patch) });
    window.__tdGalaxy = JSON.stringify(galaxy);
  }
  // Survey presets that blend filters march twice; the bands themselves do not.
  v.setObs({ surveyPreset: 'custom_bands', halphaNarrowbandWeight: 0, freezeDetectorNoise: true, autoExposure: false, motionBlurStrength: 0,
    redshiftZ: obs.z ?? 0, ...(obs.z ? {} : { distanceMpc: 20 }), bandIds: obs.bands, bandWavelengthsUm: obs.um });
  const s = v.getState();
  st = { params: structuredClone(s.params), obs: structuredClone(s.obs), camera: structuredClone(s.camera) };
  st.obs.exposureProgram = 'Auto';
  if (k) {
    let lut = null;
    Object.defineProperty(r, 'cachedLut', { configurable: true, get: () => lut, set: x => { lut = x && { ...x, kExt: k }; } });
  }
  return st.params;
}
function cells(w) { d.froxel.cells = Math.max(1, Math.ceil(w / 2 / TILE)); }

/** Visit every pose until the tree holds all the bricks they ask for. */
let calm = '';
async function settle(cams) {
  const key = () => `${window.__tdGalaxy}|${d.vt.version}|${JSON.stringify(cams.map(c => [c.flyPos, c.flyQuat, c.fovYDeg, c.width]))}`;
  // The input follows its target along the same path: the tree already holds it.
  if (d.vt?.settled && calm === key()) return { passes: 0, ms: 0 };
  d.layered.on = false;
  frame(cams[0]); await idle();
  await d.whenBuilt();
  const t0 = performance.now();
  for (let pass = 0, last = ''; pass < 40; pass++) {
    for (const c of pass ? [cams[0], cams.at(-1)] : cams.filter((_, i) => i % 4 === 0 || i === cams.length - 1)) { d.eyeAt = -1; frame(c); await idle(); }
    const now = d.vt.version;
    if (d.vt.settled && now === last && (calm = key())) return { passes: pass, ms: performance.now() - t0 };
    last = now;
    await new Promise(f => setTimeout(f, 30));
  }
  throw Error('tree never settled');
}

/** One plain march (no layers): one ray per texel at jitter `jit`, dust filter and step length as given. */
async function march(cam, jit, filter, step) {
  if (d.layered.on || d.layered.active || d.halfW !== cam.width / 2) { d.layered.on = false; redo(); frame(cam); }
  Q.writeBuffer(d.accBufs[0], 0, Float32Array.of(...jit, 1, filter, step));
  redo(); d.eyeAt = -1; frame(cam);
  if (d.accFrames !== 1) throw Error('expected one march, got ' + d.accFrames);
}
const f32 = u => new Float32Array(u.buffer, u.byteOffset, u.byteLength / 4);
async function average(cam, n, u, filter, step) {
  const sum = new Float64Array(cam.width * cam.height);
  for (let j = 0; j < n; j++) {
    await march(cam, phase(j, u), filter, step);
    const a = f32((await read([[d.mean[2], 16]]))[0]);
    for (let i = 0; i < a.length; i++) sum[i] += a[i] / n;
  }
  return Float32Array.from(sum);
}
/** Rays that hit the hang guard since the last call. */
async function caps() { const s = await d.vt.readStats(); d.vt.resetStats(); return s; }

/** The live march, frame by frame, with the live filter behind it. */
async function inputs(cams, frame0, keep) {
  const L = d.layered, F = d.layers, frames = [], hand = [], versions = new Set();
  L.on = true; L.frame = frame0; L.eye = null; F.reset(); L.key = '';
  for (let i = 0; i < cams.length; i++) {
    redo(); d.eyeAt = -1; frame(cams[i]);
    if (!L.active) throw Error('layers are off');
    versions.add(d.vt.version);
    const [t, l, z] = await read([[d.mean[2], 16], [d.layerLight, 16], [F.depth, 8, 2]]);
    frames.push({ t, l, z, cam: Array.from(d.obsNow.subarray(0, 52)) });
    if (keep.includes(i)) hand.push((await read([[d.half[2], 16]]))[0]);
  }
  return { frames, hand, versions: [...versions], settings: { edges: L.edges, pace: L.pace, shear: L.shear, rest: L.rest, ahead: L.ahead, fast: L.fast, filter: L.filter, history: F.settings }, scale: L.scale };
}

async function send(name, arrays) {
  const size = arrays.reduce((s, a) => s + a.byteLength, 0), o = new Uint8Array(size);
  let at = 0;
  for (const a of arrays) { o.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), at); at += a.byteLength; }
  const res = await fetch('/td-write/' + name, { method: 'POST', body: o });
  if (await res.text() !== 'ok') throw Error('write ' + name);
}
const content = () => ({ k: Array.from(d.obsNow.subarray(36, 39)), light: d.obsNow[29], dims: [d.halfW, d.halfH] });
function check() { if (errors.length) throw Error('GPU: ' + errors.splice(0).slice(0, 3).join(' | ')); }

/** Places in the built galaxy a camera may stand by: compact H II complexes and star-forming hubs. */
function places() {
  const sc = d.vt.scene, data = r.currentData;
  const hii = (sc?.prims ?? []).flatMap((list, i) => {
    const m = sc.tree.systems[i];
    return list.filter(p => p.kind === 4).map(p => ({ i, c: p.centre, s: Math.max(...p.rows.map(a => 1 / Math.hypot(...a))), m }));
  }).slice(0, 4000).map(p => {
    // Back from the galaxy's own frame: x = R^T (y - t) / |R|^2, with m the world-to-local matrix by columns.
    const g = [0, 1, 2].map(j => [p.m[j], p.m[j + 4], p.m[j + 8]]), n = g[0].reduce((s, x) => s + x * x, 0);
    const y = p.c.map((x, j) => x - p.m[j + 12]);
    return [...[0, 1, 2].map(k => g.reduce((s, row, j) => s + row[k] * y[j], 0) / n), p.s / Math.sqrt(n)];
  });
  const hubs = (data?.structureCtx?.sfComplexes ?? []).slice(0, 200).map(h => [h.rShock * Math.cos(h.phiShock), h.rShock * Math.sin(h.phiShock), 0, h.radius]);
  return { hii, hubs, systems: sc?.tree.roots.length ?? 0, prims: (sc?.prims ?? []).map(l => l.reduce((o, p) => (o[p.kind] = (o[p.kind] ?? 0) + 1, o), {})) };
}

window.__td = {
  errors, places, setup, content,
  async build(galaxy, obs, k) { await setup(galaxy, obs, k); cells(256); const c = camera([0, -8, 4, 0, 0, 0, 1], 256, 256, 400); const s = await settle([c]); check(); return { ...places(), ...content(), ...s, params: st.params }; },
  /** Coarse picture of a whole view: tau, light and dust depths, one normal march a texel. */
  async wide(name, pose, w, h, focal) {
    cells(w);
    const c = camera(pose, w, h, focal);
    await settle([c]);
    await march(c, [0.5, 0.5, 0.5], 0.12, 1);
    const a = await read([[d.mean[2], 16], [d.mean[0], 16], [d.mean[1], 16]]);
    await send(name, a); check();
    return { ...content(), cam: Array.from(d.obsNow.subarray(0, 52)) };
  },
  /** Exact averages at the given frames: per frame and half, tau_V and light, one after the other. */
  async exact(name, poses, at, w, h, focal, { phases, step, filter, seeds }) {
    cells(w);
    const cams = poses.map(p => camera(p, w, h, focal)), settled = await settle(cams), t0 = performance.now(), out = [];
    d.vtCount = true; await caps();
    for (const [q, i] of at.entries()) for (const half of [0, 1]) out.push(await average(cams[i], phases, seeds[q][half], filter, step));
    const stats = await caps(); d.vtCount = false;
    const ms = performance.now() - t0;
    await march(cams[at[0]], [0.5, 0.5, 0.5], filter, step);
    out.push(f32((await read([[d.mean[2], 16]]))[0]));
    await send(name, out); check();
    return { ...content(), ms, settled, stats, version: d.vt.version };
  },
  /** One exact march at the first target, to compare with the one stored beside the target. */
  async print(name, poses, at, w, h, focal, { step, filter }) {
    cells(w);
    const cams = poses.map(p => camera(p, w, h, focal)); await settle(cams);
    await march(cams[at[0]], [0.5, 0.5, 0.5], filter, step);
    await send(name, await read([[d.mean[2], 16]])); check();
    return content();
  },
  async inputs(name, poses, at, w, h, focal, frame0) {
    cells(w);
    const cams = poses.map(p => camera(p, w, h, focal)); await settle(cams);
    const t0 = performance.now(), x = await inputs(cams, frame0, at), ms = performance.now() - t0;
    await send(name, [...x.frames.flatMap(f => [f.t, f.l, f.z]), ...x.hand]); check();
    return { ...content(), ms, scale: x.scale, settings: x.settings, versions: x.versions, cams: x.frames.map(f => f.cam) };
  },
  /** Any single march, for studies. */
  async single(name, pose, w, h, focal, list) {
    cells(w);
    const c = camera(pose, w, h, focal); await settle([c]);
    const out = [], ms = []; d.vtCount = true; await caps();
    for (const { n, u, filter, step } of list) { const t0 = performance.now(); out.push(await average(c, n, u, filter, step)); ms.push(performance.now() - t0); }
    const stats = await caps(); d.vtCount = false;
    await send(name, out); check();
    return { ...content(), ms, stats };
  },
  /** Layered marches at fine steps, for the many-bands test: tau and source per layer of each phase. */
  async layeredExact(name, pose, w, h, focal, n, u, step) {
    cells(w);
    const c = camera(pose, w, h, focal); await settle([c]);
    const L = d.layered, was = { ...L }, out = [];
    L.on = true; L.pace = [step, step, step, step]; L.fast = 1; L.rest = 1;
    for (let j = 0; j < n; j++) {
      L.frame = j + Math.floor(u * 4000); L.eye = null; d.layers.reset(); redo(); d.eyeAt = -1; frame(c);
      out.push(...await read([[d.mean[2], 16], [d.layerLight, 16]]));
    }
    const scale = L.scale; Object.assign(L, { pace: was.pace, fast: was.fast, rest: was.rest });
    await send(name, out); check();
    return { ...content(), scale };
  },
};

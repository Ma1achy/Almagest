// The table: each row asks the engine's own code for the shaders of one setting. A private name in here that a change renames must be
// renamed here too: the row then fails, it is never passed over.
import { readFile } from 'node:fs/promises';

const F = 'bgra8unorm', HDR = 'rgba16float';
const lens = [64, 128, 256, 512, 1024];

/** The renderer's resources over the writing device, with everything that its start makes. */
async function start({ load, device, thing, settle }) {
  const { PhotometricGalaxyRenderer, RenderResources } = await load('engine/renderer.ts'), { Lease } = await load('engine/gpu/context.ts');
  const { Things } = await load('engine/things.ts'), { Faults } = await load('engine/gpu/faults.ts');
  void PhotometricGalaxyRenderer;
  const d = device(), canvas = { width: 64, height: 64, getContext: () => thing() };
  const lease = new Lease(d, 1, e => { throw e; });
  const owner = { bodies: null, things: new Things(), universe: null, faults: new Faults(), compactSort: false, forceSdr: false, notice() {}, onOpticsReady() {}, workerRestarts: 0 };
  const r = new RenderResources(canvas, RenderResources.createHierarchy(), owner, { detectorFrame: 0 }, lease);
  return { r, d, lease, owner, settle };
}
async function built(t, change = () => {}) {
  const s = await start(t);
  change(s);
  // The look-up tables of the display come over the net: not needed here.
  await Promise.all(s.r.buildResources(s.lease));
  return s;
}
/** The march and all that belongs to a galaxy, over the start. */
async function marched(t, change) {
  const s = await built(t, change), v = s.r.dustVolume;
  v.bind(...Array.from({ length: v.bind.length }, () => t.thing()));
  await v.vt.ready;
  return { ...s, v };
}

export const settings = {
  'the start': built,
  'the bind groups of a frame': async t => {
    const { r, lease } = await built(t), { loadDisplayLut } = await t.load('engine/gpu/display.ts'), away = globalThis.fetch;
    globalThis.fetch = async url => new Response(await readFile(new URL(`../../public/aces/${String(url).split('/').at(-1)}`, import.meta.url)));
    try { r.displayLuts = { srgb: await loadDisplayLut(lease.device, 'srgb', lease, false), 'display-p3': await loadDisplayLut(lease.device, 'display-p3', lease, false) }; } finally { globalThis.fetch = away; }
    r.ensureViewportBuffers(64, 64); r.ensureBindGroups(); if (!r.skyCellsBg) throw Error('Not made');
  },
  'the start, compact sort': t => built(t, s => { s.owner.compactSort = true; }),
  'the march, its kernels and maps': t => marched(t),
  'the march, undivided': async t => { globalThis.__dispatch11 = true; try { await marched(t); } finally { delete globalThis.__dispatch11; } },
  'the march, front of a star system': async t => { const { v } = await marched(t); await v.compileFront(); },
  'the march, pages': async t => { const { v } = await marched(t); v.pagesReady(); },
  'the march, stored flows': async t => { const { v } = await marched(t); Object.defineProperty(v.flows, 'active', { value: true }); await v.prepareFlows(); },
  ...Object.fromEntries([2, 3, 4].flatMap(n => [false, true].map(flow => [`the march, ${n} filter layers${flow ? ', stored flows' : ''}`, async t => {
    const { v } = await marched(t);
    Object.defineProperty(v, 'drawsFlows', { value: flow });
    if (v.layersReady(n) || !v.layerPipes.size) throw Error('Not asked for');
  }]))),
  'the march, carried gas': async t => { const { v } = await marched(t); v.pendingScene = { galaxies: [{ carried: {} }] }; await v.prepareCarried(); },
  ...Object.fromEntries([2, 3, 4].map(n => [`the march, ${n} filter layers, carried gas`, async t => {
    const { v } = await marched(t); Object.defineProperty(v.vt, 'carries', { value: true });
    if (v.layersReady(n) || !v.layerPipes.size) throw Error('Not asked for');
  }])),
  'uneven discs': async t => {
    const { v, d } = await marched(t); Object.defineProperty(v, 'unevenDiscs', { value: [{}] }); if (v.unevenReady()) throw Error('Not asked for');
    const { unevenGasPipe } = await t.load('engine/volume/uneven-gpu.ts'); await unevenGasPipe(d);
  },
  'packets of stored flows': async t => { const { r } = await built(t); r.resolveFlows({ flows: [{}] }); },
  'gas maps': async t => {
    const gas = await t.load('makers/galaxy/physics/dust/gas-compute.ts'); await gas.createGasMapProducer(t.device()).ready;
  },
  'bricks of the tree': async t => { const { VtFill } = await t.load('engine/volume/fill.ts'); await new VtFill(t.device(), t.thing()).ready; },
  'levels of the gas maps': async t => {
    const { VtGasMaps } = await t.load('engine/volume/gas.ts'), { generateProceduralSplats } = await t.load('makers/galaxy/procedural.ts'), { findScenario } = await t.load('makers/galaxy/presets.ts'), { reviveGas } = await t.load('engine/volume/revive.ts');
    const ctx = reviveGas(generateProceduralSplats(findScenario('spiral').params).structureCtx);
    await Promise.race([VtGasMaps.build(t.device(), [{ gas: ctx.gas, ctx }], 64), t.settle()]);
  },
  'the display again, wide range': async t => { const { r, d } = await built(t); r.format = HDR; r.createDisplayPipeline(d); },
  'the picture as light, for film and readbacks': async t => { const { r } = await built(t), late = r.lateBindings(); void late.skyLinearPipe; void late.opticsPipe; },
  'the look, on the spot': async t => { const { r } = await built(t); r.lookPass.compile(); },
  'the telescope': async t => {
    const { TelescopePass } = await t.load('engine/gpu/telescope.ts'), p = new TelescopePass(t.device(), 64, 64).pipes;
    p.brightExtract(); p.deposit();
    for (const packed of [false, true]) {
      p.mergeDeposits(packed);
      for (const s of STAGES) for (const n of /^(rows3|columns|finish3)$/.test(s) ? lens : [256]) p.stageFor(s, n, packed);
      for (const s of ['down2', 'up2']) p.splitFor(s, 0, packed);
      for (const s of ['near2', 'near2Meter']) for (const reach of [1, 2, 3, 4]) p.splitFor(s, reach, packed);
      p.meterFor('pinholeMeter', 256, packed);
      for (const n of lens) p.meterFor('finish3Meter', n, packed);
    }
  },
  'far wings of bright light': async t => { const { wingsPipes } = await t.load('engine/gpu/telescope-wings.ts'), p = wingsPipes(t.device()); p.now(false); p.now(true); },
  film: async t => { const { FilmPass } = await t.load('engine/film/pass.ts'); for (const f of [F, HDR]) await FilmPass.warmup(t.device(), f); },
  'film, on the spot': async t => { const { HalationPass } = await t.load('engine/film/halation-pass.ts'); HalationPass.prepare(t.device()); const { FilmPass } = await t.load('engine/film/pass.ts'); new FilmPass(t.device(), 64, 64, F, { input: t.thing(), result: t.thing() }); },
  'dark matter': async t => {
    const { DarkMatterPass } = await t.load('engine/gpu/dark-matter.ts'), p = new DarkMatterPass(t.device());
for (const f of [F, HDR]) p.pipelines(f);
  },
  'the last picture': async t => { const { LastPicture } = await t.load('engine/gpu/last-picture.ts'), p = new LastPicture({}); for (const format of [F, HDR]) p.copy(t.device(), t.thing(), { format, width: 64, height: 64 }, 'srgb', 'x', true); },
  'worlds, plain': async t => { const { BodyPass } = await t.load('engine/body/pass.ts'), p = new BodyPass(t.device()); await p.compile(); p.made = undefined; void p.pipe; },
  // Rings, a star's surface, a black hole: alone and together.
  ...Object.fromEntries([['ring'], ['star'], ['hole'], ['ring', 'star'], ['ring', 'star', 'hole']].map(parts => [`worlds with ${parts.join(', ')}`, async t => {
    const { BodyPass } = await t.load('engine/body/pass.ts'), p = new BodyPass(t.device());
    p.choose({ frame: { id: 'here' }, spheres: [Object.fromEntries(parts.map(k => [k, {}]))] });
    await p.whole();
    if (!p.sets.size) throw Error('No body trace was built');
    for (const l of p.layers) { l?.ask?.(); if (l?.skyReady) { l.sky = { code: '' }; l.skyReady(); } }
  }])),
  'things on worlds': async t => {
    const { Pipes } = await t.load('engine/surface/pipes.ts'), { KINDS } = await t.load('kinds/index.ts'), p = new Pipes(t.device(), () => {});
    for (const k of KINDS) p.of(k);
    void p.points;   // asked for, so made
  },
  'drawn by hand': async t => {
    const d = t.device(), x = () => t.thing(), at = f => t.load(`engine/drawn/${f}.ts`);
    const { Softener, KeyPart } = await at('key'), { OilPart } = await at('oil'), { PencilPart } = await at('pencil'), { ThingsPart } = await at('things'), { WashPart } = await at('washes'), { DrawnStage } = await at('stage');
    const soft = new Softener(d); new KeyPart(d, soft); new ThingsPart(d, x()); new OilPart(d, x(), F); new WashPart(d, x(), x(), x(), soft, F);
    const pencil = new PencilPart(d, x(), x(), x(), soft, F); for (const s of ['pencil', 'both', 'colour']) pencil.sheet(s);
    DrawnStage.prototype.makeMarks.call({ device: d }, F);
  },
};
/** `stages` of telescope.ts is not given out. The record refuses an entry point that its text does not have. */
const STAGES = ['pinhole', 'columns', 'separate', 'isolateRaster', 'splitReflection', 'reflectPupil', 'decimate', 'upsample', 'rows3', 'finish3', 'restrict2x', 'conv64Rgb', 'brightGather'];

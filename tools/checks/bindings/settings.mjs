// The table: each row asks the engine's own code for the shaders of one setting. A private name in here that a change renames must be
// renamed here too: the row then fails, it is never passed over.

const F = 'bgra8unorm', HDR = 'rgba16float';
export const settings = {
  'the universe': async t => {
    const { flatPipelines } = await t.load('engine/render/debug-picture/bare-draws.gpu.ts');
    await Promise.all(flatPipelines(t.device(), F));
  },
  'gas maps': async t => {
    const gas = await t.load('engine/render/volume/gas/dust.gpu.ts'); await gas.createGasMapBuilder(t.device());
  },
  film: async t => { const { FilmPass } = await t.load('engine/render/film/pass.gpu.ts'); for (const f of [F, HDR]) await FilmPass.warmup(t.device(), f); },
  'film, on the spot': async t => { const { HalationPass } = await t.load('engine/render/film/halation/pass.gpu.ts'); HalationPass.prepare(t.device()); const { FilmPass } = await t.load('engine/render/film/pass.gpu.ts'); new FilmPass(t.device(), 64, 64, F, { input: t.thing(), result: t.thing() }); },
  'drawn by hand': async t => {
    const d = t.device(), x = () => t.thing(), at = f => t.load(`engine/render/drawn/${f}.ts`);
    const { Softener, KeyPart } = await at('key/pass.gpu'), { OilPart } = await at('paint/oil.gpu'), { PencilPart } = await at('paint/pencil.gpu'), { ThingsPart } = await at('marks/things.gpu'), { WashPart } = await at('paint/wash.gpu'), { makeMarks } = await at('paint/pipelines.gpu');
    const soft = new Softener(d); new KeyPart(d, soft); new ThingsPart(d, x()); new OilPart(d, x(), F); new WashPart(d, x(), x(), x(), soft, F);
    const pencil = new PencilPart(d, x(), x(), x(), soft, F); for (const s of ['pencil', 'both', 'colour']) pencil.sheet(s);
    makeMarks(d, F);
  },
};

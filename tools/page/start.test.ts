import { expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { serialize } from 'node:v8';

const now = () => performance.now(), start = now();
const { defaultSessionState } = await import('../../src/session/renderer-session');
const { generateProceduralSplats } = await import('../../src/makers/galaxy/procedural');
const { CameraStarfieldRefiner } = await import('../../src/makers/galaxy/subsystems/camera-starfield');
const { responseTable } = await import('../../src/makers/galaxy/physics/gas/arm-response');
const { reviveGas } = await import('../../src/engine/volume/revive');
const { prepareGasMaps } = await import('../../src/makers/galaxy/physics/dust/gas-maps');
const { vtMidplaneRows } = await import('../../src/engine/volume/gas');
const { hiiScene } = await import('../../src/kinds/nebula/hii-gpu');
const { HII_ROW } = await import('../../src/engine/volume/table-rows');
const { youngFace } = await import('../../src/makers/galaxy/scene/young-map');
const { SS_MAP } = await import('../../src/engine/volume/dust-volume');
const { madeBytes } = await import('../../src/engine/buffers');
const { skyMeans } = await import('./means');
const { SHALLOW, DEEPEST, skyMean } = await import('../../src/session/sky-mean');
const { USUAL_UNIVERSE } = await import('../../src/names/universe');
const { openCatalogue } = await import('../../src/universe/catalogue');
const { SLICE_MS } = await import('../../src/makers/galaxy/slices');
const imported = now();

it('times the first galaxy, keeping its stars, gas and regions unchanged', async () => {
  const { params } = defaultSessionState(1440, 900);
  const unpack = now(); responseTable();
  console.table({ 'modules incl Vitest transforms': imported - start, 'unpack arms': now() - unpack });
  const rows = [];
  for (const p of [params, {...params, enableHiiNebulae: false, smallNebulae: false}]) {
    let last = now();
    const elapsed = () => { const t = now(), ms = t - last; last = t; return Math.round(ms * 10) / 10; };
    const stages: Record<string, number> = {};
    const data = generateProceduralSplats(p, {onShare(s) {
      if (s === .02) stages.gas = elapsed();
      if (s === .03) stages.disc = elapsed();
      if (s === .28) stages.groups = elapsed();
      if (s >= .72 && s < .96 && !('regions' in stages)) stages.regions = elapsed();
      if (s === .96) stages.remnants = elapsed();
    }});
    const finish = elapsed();
    const stars = new CameraStarfieldRefiner(false,0,0).setModel('test', data.structureCtx, data.resolvedStarLum1e6LsunR).baseStars;
    const field = elapsed(), copy = structuredClone({ data, stars }), clone = elapsed();
    const ctx = reviveGas(copy.data.structureCtx), revive = elapsed();
    const prep = prepareGasMaps(ctx.gas!, ctx, 512, 512, true), maps = elapsed();
    const plane = vtMidplaneRows(ctx.gas!, ctx, prep.rows, 512), bounds = elapsed();
    const hii = hiiScene([{ctx, kept: prep.kept}], HII_ROW), light = elapsed();
    const face = youngFace(ctx.young!, SS_MAP, 8, ctx.youngStand), young = elapsed();
    const hash = createHash('sha256');
    for (const a of [data.splats, stars, ctx.young!, plane, prep.params, hii.rows, face.light, face.tall]) hash.update(a);
    hash.update(JSON.stringify(ctx.remnants ?? {}));
    const digest = hash.digest('hex');
    // source: seed 1719 with catalogue sharing in camera-starfield.ts and Spitzer reach in hii-clusters.ts.
    expect(digest).toBe(p === params ? 'b0249ee7811c20041f5f8ed85737b91b90e22f4ee840f58208eff74c04f6310a'
      : '65a4152203f597112bf691b24deb49dc137220b6566cb2cbd3ccce19b1a91e63');
    rows.push({view: p === params ? 'full' : 'coarse', ...stages, finish, field, clone, revive, maps, bounds, light, young, bytes: madeBytes(copy), gzip: gzipSync(serialize(copy), {level:1}).length});
    expect(data.count).toBeGreaterThan(0);
  }
  console.table(rows);
}, 180000);

it('reproduces every unresolved sky row for its own seed and declines other seeds and fractional cuts', async () => {
  const t = performance.now(), table = await skyMeans(), built = performance.now();
  const sky = openCatalogue({ seed: USUAL_UNIVERSE });
  for (let magnitude = SHALLOW; magnitude <= DEEPEST; magnitude++) {
    const expected = await sky.mean({ magnitude });
    const start = performance.now(), row = skyMean(USUAL_UNIVERSE, magnitude, table)!;
    if (magnitude === SHALLOW) console.log('sky rows', { bytes: table.length, gzip: gzipSync(table).length, buildMs: built - t, originalMs: start - built, readMs: performance.now() - start });
    expect(Buffer.from(row.buffer).equals(Buffer.from(expected.buffer))).toBe(true);
    expect(skyMean(7, magnitude, table)).toBeUndefined();
  }
  expect(skyMean(USUAL_UNIVERSE, SHALLOW - 1, table)).toBeUndefined();
  expect(skyMean(USUAL_UNIVERSE, SHALLOW + 0.5, table)).toBeUndefined();
  expect(skyMean(USUAL_UNIVERSE, DEEPEST + 1, table)).toBeUndefined();
  expect(SLICE_MS).toBeLessThan(4);
}, 60000);

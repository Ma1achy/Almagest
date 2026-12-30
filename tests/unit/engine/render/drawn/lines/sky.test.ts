import { describe, it, expect } from 'vitest';
import { whole, bitmapSheets, hash, sheets } from '../art';
import { type DrawingsMeta, makeVariation } from '../../../../../../src/engine/render/drawn/lines/variation';
import { CpuShells } from '../../../../../../src/engine/render/drawn/lines/galaxy/shells';
import { withDefaults } from '../../../../../../src/engine/render/drawn/lines/params';
import { viewDesc } from '../../../../../../src/engine/render/drawn/lines/camera';
import { skyItems, ownCatalogue } from '../../../../../../src/engine/render/drawn/lines/sky/index';
import { type Eye, skyMarks, eyeOf } from '../../../../../../src/engine/render/drawn/lines/sky/marks';
import { packNoise } from '../../../../../../src/engine/render/drawn/lines/noise';
import type { InkLayer } from '../../../../../../src/engine/render/drawn/sheets/layers';
import { CpuStipple } from '../../../../../../src/engine/render/drawn/sheets/marks/cpu-stipple';
import { buildScene } from '../../../../../../src/engine/render/drawn/sheets/scene';
import { defaultCamera, cameraEye, projectPoint3DToScreen } from '../../../../../../src/engine/render/camera/flight/state';
import { drawnUniform } from '../../../../../../src/engine/render/drawn/records';
import { skyChartCamera } from '../../../../../../src/engine/render/drawn/lines/page/camera';
import { findScenario } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import type { ObsState } from '../../../../../../src/makers/cosmos/galaxy/obs';
import { lensAsk } from '../../../../../../src/engine/render/drawn/lines/sky/lens-ask';
import { scenarioState } from '../../../run/config/scenario-state';
import { pageAsk } from '../../../../../../src/engine/render/drawn/lines/page/index';
import { PagePicture } from '../../../../../../src/engine/render/drawn/lines/page/picture';
import { generateProceduralSplats } from '../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { drawnScene } from '../../../../../../src/engine/render/drawn/placement/anchors';
import { FirstSky } from '../../../../../../src/engine/render/drawn/lines/galaxy/scene';

// source: 368ede2b6~1, page flags and three lens scenes with seed 7 from 70°
const PAGE_ON = {
  dustAuto: 1,
  bulgeAuto: 1,
  starsAuto: 1,
  cosmicAuto: 1,
  strokesAuto: 1,
  lineWorld: 1,
  thinAuto: 1,
  armsAuto: 1,
  skyAuto: 1,
  lensAuto: 1,
  skyLit: 1,
  dynAuto: 1,
  orbitAuto: 1,
  discAuto: 1,
  barAuto: 1,
  barEnds: 1,
  typeAuto: 1,
  spiralLit: 1,
  mergerLit: 1,
  popAuto: 1,
  depthAuto: 1,
  lensLock: 2,
  occlAuto: 1,
  coreAuto: 1,
  mergeAuto: 1,
  shellAuto: 1,
  lensField: 1,
  nbody: 1,
  bubbles: 0 };
const OLD_LENSES = [
  [{ bulgeFlat: .85, sersicN: 4, re: 1, lensSrc: 0, lensShear: .02, lensR: 1.3, lensQ: .85, lensCore: .04, lensSize: .05, lensStars: 2500 }, 2662444720, 3216340241],
  [
    { bulgeFlat: .7, sersicN: 4, re: 1, lensSource: 'quasar', lensSrc: .05, lensSrcA: 40, lensShear: .03, lensR: 1.3, lensQ: .7, lensCore: .03, lensSize: .05, lensStars: 2500 },
    3940983227,
    2231769759
  ],
  [{ bulgeFlat: .8, sersicN: 4, re: .6, lensSource: 'drawing', lensSrc: .3, lensSrcA: 50, lensShear: .05, lensR: 1.45, lensSize: .4, lensStars: 4200, field: .5 }, 2113915927, 4099541643],
] as const;
describe('the first engine\'s stars and sky', () => {
  const vectors = Object.fromEntries(['arms', 'whole', 'env', 'companions', 'sstars'].map(n => [n, whole(`vector/${n}`)])),
    meta = {
      ...bitmapSheets(),
      vectors } satisfies DrawingsMeta;
  it(
    'gives the old numbers of the shells\' stars',
    () => { const s = new CpuShells({ seed: 474, shellTime: 68, shellStars: 6000, shellAxis: 28, auto: 1 });
    s.run();
    expect(s.arcs).toHaveLength(7);
    expect(hash([...s.xs])).toBe(4058315770); }
  );
  it('gives the old numbers of its deep field in the old camera', () => {
    const f = Math.fround;
    for (const [seed, field, bulge, incl, az, pa, zoom, dots, at] of [
      [7, .3, .2, 30, 0, 20, 1, 195, 589766968],
      [11, 1, 1, 80, 50, 0, 1, 804, 2285317032],
      [474, .5, .1, 60, 200, 30, 2, 158, 3696730727]
    ] as const) {
      const P = withDefaults({ seed, field, fgstars: .3, bulge, skyAuto: 1, skyLit: 1, depthAuto: 1 }),
        V = makeVariation(P, meta),
        D = viewDesc({ incl, az, pa, winding: 1, zoom }, 0, 0, 0, .075),
        items = skyItems(meta),
        cat = ownCatalogue(P, items.length, { fgstars: 40, companions: 10 }, seed, items.map(q => q.kind));
      const turn = (x: number, y: number, z: number): [number, number, number] => {
        const a = f(f(x * D.cos_az!) - f(y * D.sin_az!)), b = f(f(x * D.sin_az!) + f(y * D.cos_az!));
        return [a, f(f(b * D.cos_i!) - f(z * D.sin_i!)), f(f(b * D.sin_i!) + f(z * D.cos_i!))];
      };
      const eye: Eye = {
        roll: [D.cos_pa!, D.sin_pa!],
        scale: D.scale!,
        wide: 800,
        high: 800,
        persp: true,
        near: p => p.k <= f(.8),
        turn,
        at(x, y, z) {
          const [a, b, c] = turn(x, y, z), depth = f(30 - c), k = f(30 / depth), s = f(D.scale! * k);
          return { q: [f(400 + f(f(f(a * D.cos_pa!) - f(b * D.sin_pa!)) * s)), f(400 + f(f(f(a * D.sin_pa!) + f(b * D.cos_pa!)) * s))], k, depth };
        } };
      const M = skyMarks({
        eye,
        cat,
        items,
        key: seed,
        thin: 1 + 2 * bulge,
        massive: bulge > .5,
        pool: Uint32Array.from([...V.knotPool.slice(0, 24), ...V.dotPool]),
        dotBase: new Float32Array(meta.dots.size.length).fill(1),
        wobble: 0,
        noise: packNoise() });
      expect(M.dots.length / 5).toBe(dots);
      expect(hash(M.rows.flatMap(r => [...r.m, r.x, r.y]))).toBe(at); }
  });
  it('gives the old numbers of its lens pictures: the images of every mark and the field bent round the lens', () => {
    const none = { n: 0, src: [], vec: [] },
      full = {
        ...meta,
        penlines: whole('vector/penlines'),
        fgstars: { count: 40 },
        vectors: {
          ...Object.fromEntries(['rings', 'bars', 'penlines'].map(n => [n, whole(`vector/${n}`)])),
          ...vectors,
          arcs: none,
          shells: none,
          trails: none,
          misc: none } } satisfies DrawingsMeta;
    const flat = (l: readonly InkLayer[]) => hash(l.flatMap(q => q.kind === 'sprites'
      ? q.instances.flatMap(i => [i.x, i.y, i.layer, i.alpha, ...i.m]) : q.kind === 'capsules' ? [...q.caps.subarray(0, 8 * q.count)] : [...q.segs]));
    for (const [ask, lens, field] of OLD_LENSES) {
      const P = withDefaults({ ...PAGE_ON, arms: 0, bulge: 1, lines: 0, knots: 0, sparkle: 0, lensOn: 1, seed: 7, incl: 88, stars: 1, ...ask } as never),
        cam = { incl: 70, az: 12, pa: P.pa, winding: 1 as const, zoom: 1 },
        v = new CpuStipple(buildScene(P, full, { lens: { home: { incl: 88, az: 0, w: 1 } } })).view(cam);
      expect(flat(Object.values(v.lens!.layers).flat())).toBe(lens);
      expect(flat(v.skyLayers)).toBe(field);
    }
  });
  it('takes our lens and our eye, and hangs the picture before the reader', () => {
    for (const [incl, az, pa] of [[40, 30, 0], [70, 200, 25], [0, 0, 0]] as const) { const cam = { ...defaultCamera(900, 600), inclDeg: incl, azDeg: az, paDeg: pa },
      home = Math.hypot(...cameraEye(cam)),
      u = drawnUniform(cam, { mode: 'ink' }, 900, 600, 0, 0, 512),
      { cam: old } = skyChartCamera(u, 900, 600, home),
      D = viewDesc(old, 0, 0, 0),
      eye = eyeOf(u, 900, 600, home);
      for (const v of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const) {
        const a = v[0] * D.cos_az! - v[1] * D.sin_az!,
          b = v[0] * D.sin_az! + v[1] * D.cos_az!,
          y = b * D.cos_i! - v[2] * D.sin_i!,
          q = eye.turn(v[0], v[1], v[2]),
          want = [-a * D.cos_pa! + y * D.sin_pa!, a * D.sin_pa! + y * D.cos_pa!, b * D.sin_i! + v[2] * D.cos_i!];
        want.forEach((x, i) => expect(q[i]).toBeCloseTo(x, 4));
      }
      expect(old.zoom).toBeCloseTo(eye.scale / 84, 5); }
    const obs = { redshiftZ: 0, ...findScenario('einstein_lens').obsPatch } as ObsState;
    expect(lensAsk({ ...obs, enableLensing: false }, false)).toBeUndefined();
    const { params } = scenarioState(800, 800, 'einstein_lens'),
      page = pageAsk(params, { ...obs, drawn: { mode: 'ink' } })!,
      radius = lensAsk(obs, false)!.radius,
      face = { incl: 35, az: 10, pa: 0, winding: 1 as const, zoom: 1 / page.k };
    const p = new PagePicture(page, sheets, [], face).view(face, [0, 0], 1e4),
      r = p.stamps.filter(q => q.sheet === 'dots').map(q => Math.hypot(q.at[0], q.at[1])),
      ring = r.filter(v => Math.abs(v / radius - 1) < .15).length;
    expect(page.P.lensR * page.k).toBeCloseTo(radius, 6);
    expect(ring).toBeGreaterThan(600);
    expect(r.filter(v => v < .7 * radius && v > .4 * radius).length).toBeLessThan(ring / 3);
    expect(p.stamps.concat(p.pens as never).every(q => q.board === true && q.normal.every(v => !v))).toBe(true);
  });
  it('draws a lone star with its glare and nothing of a galaxy, and hangs its deep field on the page', () => {
    const g = generateProceduralSplats(findScenario('star_bright').params),
      s = drawnScene(g, 500, 32, 16, sheets),
      base = s.first!.placed.stamps.filter(q => q.group === 'base');
    expect(base.length).toBeGreaterThan(6000);
    expect(s.strands).toHaveLength(0);
    expect(s.first!.ribbons).toHaveLength(0);
    expect([...s.back!].every(Boolean)).toBe(true);
    expect(s.first!.placed.pens.some(q => q.group === 'base')).toBe(true);
    const cam = { ...defaultCamera(900, 600), inclDeg: 40 },
      home = Math.hypot(...cameraEye(cam)),
      u = drawnUniform(cam, { mode: 'ink' }, 900, 600, 0, 0, 512),
      eye = eyeOf(u, 900, 600, home),
      p = [1.3, -.7, .4] as const,
      [x, y] = projectPoint3DToScreen(cam, ...p)!,
      near = eyeOf(u, 900, 600, 29).at(...p).q;
    expect(near[0] * .75).toBeCloseTo(x, 3);
    expect(near[1] * .75).toBeCloseTo(y, 3);
    expect(home).toBeGreaterThan(30); const q = eye.at(...p).q; expect(Math.hypot(q[0] * .75 - x, q[1] * .75 - y)).toBeLessThan(.1 * Math.hypot(x - 450, y - 300));
    const sky = new FirstSky(findScenario('spiral').params, .35, sheets, []).view(eye);
    expect(sky.stamps.length).toBeGreaterThan(50);
    expect(sky.stamps.concat(sky.pens as never).every(q => q.board === 'page')).toBe(true);
  });
});

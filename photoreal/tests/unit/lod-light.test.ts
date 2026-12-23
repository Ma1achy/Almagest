import { expect, it } from 'vitest';
import { ALL_SCENARIOS } from '../../src/photometric/presets';
import { sunPose } from '../../src/photometric/milky-way';
import { FourArySplatHierarchy } from '../../src/photometric/lod-cache';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { RADIATIVE_SPLAT_3D_FLOATS as F, Word, SplatArchetype, metaArchetype } from '../../src/photometric/generated/abi';
import type { CameraState } from '../../src/rosse-core/camera';

// The march paints the whole galaxy with spectra summed over the weighted
// catalogue (stellar-spectra.wgsl), so refinement and culling may move light
// between records but never change a population's total.
const camera = (o: Partial<CameraState>) => ({
  inclDeg: 40, azDeg: 0, paDeg: 0, winding: 1, zoom: 1, width: 1280, height: 860, baseScale256: 58.327,
  panGal: [0, 0, 0], flyPos: [0, 0, 0], nearClip: 1.5e-4, ...o,
}) as CameraState;
const lum = (a: number) => a > 20 ? a : Math.log1p(Math.exp(a));
function catalogue(id: string) {
  const s = ALL_SCENARIOS.find(x => x.id === id)!;
  const data = generateProceduralSplats(s.params);
  const h = new FourArySplatHierarchy({ maxLevel: 4, childPoolCapacity: 32768, hashCapacity: 32768,
    maxSpawnsPerFrame: 384, rSplitPx: 26, rFadePx: 52, etaSpread: .3 });
  h.setBaseScene(data.splats, data.count, s.params.seed);
  return { data, h, weights: new Float32Array(data.count + h.childPoolCapacity) };
}

it('keeps the light of catalogue records outside the view', () => {
  const { data, h, weights } = catalogue('milky_way');
  const words = new Uint32Array(data.splats.buffer, data.splats.byteOffset);
  const total = (w: (i: number) => number) => {
    let t = 0;
    for (let i = 0; i < data.count; i++) {
      if (metaArchetype(words[i * F + Word.meta]!) >= SplatArchetype.AGN_OUTFLOW + 1) t += w(i) * lum(data.splats[i * F + Word.log_amp]!);
    }
    return t;
  };
  const all = total(() => 1);
  expect(all).toBeGreaterThan(0);
  for (const l of [0, 90, 180]) {
    const { stats } = h.update(camera(sunPose(l, 0, 40)), weights);
    if (l === 180) expect(stats.culledBricks).toBeGreaterThan(50);
    expect(total(i => weights[i]!) / all).toBeCloseTo(1, 6);
  }
});

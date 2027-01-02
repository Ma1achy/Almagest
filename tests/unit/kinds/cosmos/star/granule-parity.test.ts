import { expect, it } from 'vitest';
import { able, runNative } from '../../../helpers/native';
import latticeWgsl from '../../../../../src/core/random/lattice.wgsl?raw';
import noiseWgsl from '../../../../../src/engine/render/shaders/star-noise.wgsl?raw';
import cellsWgsl from '../../../../../src/kinds/cosmos/star/cells.wgsl?raw';
import surfaceWgsl from '../../../../../src/kinds/cosmos/star/sun/surface.wgsl?raw';
import { cellHere, granuleAtClock } from '../../../../../src/kinds/cosmos/star/sampled/granules';
import { evenly } from '../../../../../src/makers/life/star-life/growth/mat';
import { steps } from '../../../../../src/universe/time/clock';

it.skipIf(!able)('matches shipping sun/surface.wgsl sn_granules across 240 directions, clocks and cell widths', () => {
  const radiusM = 6.957e8;
  const cells = { sizeM: 1.35e6, lifeS: 420, contrastShare: 0.15, superSizeM: 3e7 };
  const moment = steps(1850);
  const pts = evenly(240);
  const asks = new Float32Array(pts.length * 4);
  pts.forEach((p, i) => {
    const cellM = i % 3 === 0 ? 1e3 : i % 3 === 1 ? 1e5 : 5e5;
    asks.set([p[0]!, p[1]!, p[2]!, cellM / (2 * radiusM)], 4 * i);
  });
  const probeWgsl = `
${latticeWgsl}
${noiseWgsl}
${cellsWgsl}
@group(0) @binding(0) var<storage, read> sun_poles: array<vec4f>;
@group(0) @binding(1) var<storage, read> asks: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out_gr: array<vec2f>;
var<private> sun: SunRow;
${surfaceWgsl}
@compute @workgroup_size(1)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  sun.gran = ${cells.sizeM / radiusM};
  sun.gran_life = ${cells.lifeS / 3600};
  sun.t = ${1850 / 3600};
  sun.seed = 23.0;
  let a = asks[gid.x];
  out_gr[gid.x] = sn_granules(normalize(a.xyz), a.w);
}
`;
  const out = runNative(probeWgsl, [new Float32Array(4), asks, new Float32Array(pts.length * 2)], pts.length);
  let maxSignalDiff = 0;
  let maxReliefDiff = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const cellM = i % 3 === 0 ? 1e3 : i % 3 === 1 ? 1e5 : 5e5;
    const got = cellHere(cells, radiusM, 23, [p[0]!, p[1]!, p[2]!], moment, cellM);
    maxSignalDiff = Math.max(maxSignalDiff, Math.abs(got.signal - out[2 * i]!));
    maxReliefDiff = Math.max(maxReliefDiff, Math.abs(got.relief - out[2 * i + 1]!));
  }
  expect(maxSignalDiff).toBeLessThan(2e-3);
  expect(maxReliefDiff).toBeLessThan(2e-3);
});

it('attenuates unresolved convective granules smoothly as cell width exceeds granule size', () => {
  const radiusM = 6.957e8;
  const cells = { sizeM: 1.35e6, lifeS: 420, contrastShare: 0.15, superSizeM: 3e7 };
  const dir: [number, number, number] = [0.36, 0.48, 0.8];
  const fine = granuleAtClock(cells, radiusM, 23, dir, 2.2, 1e4);
  const coarse = granuleAtClock(cells, radiusM, 23, dir, 2.2, 2e6);
  const unresolved = granuleAtClock(cells, radiusM, 23, dir, 2.2, 5e7);
  expect(Math.abs(coarse.signal)).toBeLessThan(Math.abs(fine.signal) + 1e-6);
  expect(unresolved.signal).toBe(0);
  expect(unresolved.relief).toBe(0);
});

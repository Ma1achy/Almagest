import { expect, it } from 'vitest';
import { able, runNative } from '../../../helpers/native';
import { add, cross, dot, scale, sub, unit, type Vector3 } from '../../../../../src/core/math/vec';
import phase from '../../../../../src/engine/render/shaders/phase.wgsl?raw';
import shaft from '../../../../../src/engine/render/matter/surface/shaft.wgsl?raw';
import { packSunlight, type LitGround } from '../../../../../src/engine/render/matter/surface/sunlight';
import type { SurfacePass } from '../../../../../src/engine/render/matter/surface/picture.gpu';
import { defaultContactOcclusion } from '../../../../../src/makers/shared/light/sources';

const EQUATOR_M = 6e7, FLATTENING = 0.1, pole: Vector3 = unit([0.3, 0.1, 1]), FAR_M = 7e11, AWAY_M = 1.2e9, SUN_M = 7e8;
const stretch = scale(pole, Math.sqrt(1 / (1 - FLATTENING) - 1)), sun: Vector3 = [FAR_M, 0, 0];

// source: the ray's equation with an ellipsoid of revolution, solved apart from the code
function hides(centre: Vector3, ray: Vector3): boolean {
  const pressed = (v: Vector3) => add(v, pole, dot(v, pole) * (1 / (1 - FLATTENING) - 1)), o = pressed(centre), d = unit(pressed(ray));
  return dot(o, d) > 0 && dot(o, o) - dot(o, d) ** 2 < EQUATOR_M ** 2;
}
function seen(centre: Vector3): number {
  const way = unit(sun), a = unit(cross(way, [0, 0, 1])), b = cross(way, a), wide = SUN_M / FAR_M;
  let open = 0;
  const RAYS = 20000;
  for (let k = 0; k < RAYS; k++) { const r = wide * Math.sqrt((k + 0.5) / RAYS), turn = 2.39996323 * k; if (!hides(centre, unit(add(add(way, a, r * Math.cos(turn)), b, r * Math.sin(turn))))) open++; }
  return open / RAYS;
}
const told = (centre: Vector3, drawn = true) => defaultContactOcclusion.visibility({ observerPositionM: [0, 0, 0], sourceId: 'sun', sourcePositionM: sun, sourceRadiusM: SUN_M, moment: 0n as never,
  occluders: [{ id: 'giant', positionM: centre, radiusM: EQUATOR_M, ...drawn && { stretch } }] }).visibleShare;

it.each([[0, 0], [0, 5.3e7], [0, -5.4e7], [5.9e7, 0], [4e7, 3.9e7], [-4.2e7, 4.1e7]])('hides the sun behind a flattened giant that stands %f and %f m aside', (y, z) => {
  const centre: Vector3 = [AWAY_M, y, z];
  expect(told(centre)).toBeCloseTo(seen(centre), 1);
});

it('lets the sun out over the pole where a ball as wide as the equator would hide it', () => {
  const centre: Vector3 = sub([AWAY_M, 0, 0], scale(pole, 5.75e7));
  expect(seen(centre)).toBeGreaterThan(0.7);
  expect(told(centre)).toBeGreaterThan(0.7);
  expect(told(centre, false)).toBe(0);
});

it.runIf(able)('throws the same shade in the shader as on the page and by rays', () => {
  const disc = { id: 'sun', positionM: sun, radiusM: SUN_M }, places: Vector3[] = [[0, 0], [0, 5.3e7], [0, -5.4e7], [5.9e7, 0], [4e7, 3.9e7], [-4.2e7, 4.1e7]].map(([y, z]) => [AWAY_M, y!, z!]);
  const code = `@group(0) @binding(0) var<storage, read> sunlight: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> answer: array<f32>;
${phase}${shaft}
@compute @workgroup_size(1) fn main() { answer[0] = shaftAt(atmosphere(0u), 0u, vec3f(0.0), vec3f(1.0, 0.0, 0.0), 0.0, 0.0).visible; }`;
  for (const centre of places) {
    const group: LitGround = { batch: { address: '', frame: 0, names: [], firstPage: 0, pages: 0, vertices: 0, ranges: [] }, index: 0, age: 0, rows: [],
      sky: { radiusM: 1, scaleM: 1, angles: 0, lamps: [{ disc, fluxNmgy: [1, 1, 1], air: new Float32Array() }], occluders: [disc, { id: 'giant', positionM: centre, radiusM: EQUATOR_M, stretch }] } };
    const shown = runNative(code, [packSunlight([group], 1, { exposure: 1 } as SurfacePass, Object.assign(() => 0, { inspect() {} })), new Float32Array(1)], 1)[0]!;
    expect(Math.abs(shown - seen(centre)), centre.join(' ')).toBeLessThan(0.03);
    expect(Math.abs(shown - told(centre)), centre.join(' ')).toBeLessThan(0.05);
  }
});

import { expect, it } from 'vitest';
import { able, runNative } from '../../../../helpers/native';
import { valueOf } from '../../../../names/value';
import { materialFrame } from '../../../../../../src/kinds/land/planet/land/page/material';
import { materialRow, NONE } from '../../../../../../src/core/physics/matter/types';
import { substance } from '../../../../../../src/core/physics/matter/substances';
import { surfaceCode } from '../../../../../../src/engine/render/matter/surface/shader';
import { visibleBands, type SurfacePoint } from '../../../../../../src/engine/render/matter/surface/answers';
import type { SurfacePass } from '../../../../../../src/engine/render/matter/surface/picture.gpu';
import { packTriangles } from '../../../../../../src/engine/render/matter/surface/triangles';
import { MatterTable } from '../../../../../../src/engine/render/matter/table';
import type { Vec3 } from '../../../../../../src/core/physics/frames/coordinates';

const full = surfaceCode(materialFrame());
const code = full.slice(full.indexOf('const REC709_LUMA'), full.indexOf('fn apartM')) +
  full.slice(full.indexOf('fn groundReturn'), full.indexOf('@fragment fn surfacePixel')) + `
@group(0) @binding(10) var<storage, read_write> readings: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  var p: SurfaceVertex;
  p.page = NO_ROW;
  p.triangle = id.x;
  p.toEyeM = vec3f(0,0,1);
  let s = sampleVertex(p, NO_ROW, 0.01);
  let at = 5u * id.x;
  readings[at] = rec709_luma(s.scattered);
  readings[at+1u] = transmission;
  readings[at+2u] = s.matter.kelvin;
  readings[at+3u] = s.matter.wet;
  readings[at+4u] = s.scattered.b;
}`;

const up: Vec3 = [0,0,1], dark: Vec3 = [0,0,0];
it.runIf(able)('uses measured weather and transmits either the scene or the known light behind clear ice and glass once', () => {
  const material = new MatterTable();
  const add = Object.assign((row: Parameters<MatterTable['add']>[0]) => material.add(row), { inspect() {} });
  const points: SurfacePoint[] = [];
  for (const id of ['window glass', 'clear ice']) {
    const recipe = materialRow({ sub: [substance(id), NONE, NONE, NONE], thickM: .005, rough: .04 });
    const point: SurfacePoint = { recipe, pointM: dark, normal: up, cause: { own: 1, edge: 0, age: 0, up: 1 },
      weather: { wet: .25, kelvin: 268 }, light: { sun: up, shadow: 0, angularRadiusRad: .005, directNmgy: [1,1,1], skyNmgy: dark } };
    points.push(point, { ...point, light: { ...point.light, surroundings: { up, groundNmgy: dark, behindNmgy: up } } },
      { ...point, waterReturn: up },
      { ...point, waterReturn: up, light: { ...point.light, others: [{ ...point.light, shadow: .5 }] } });
  }
  const { triangles, paths, surrounding } = valueOf(packTriangles([{ first: 0, count: points.length * 3, points }], { exposure: 1 } as SurfacePass, add, Infinity));
  const other = new Uint32Array(1);
  const result = runNative(code, [material.words(visibleBands), other, other, other, triangles, other, paths, surrounding, other, other, new Float32Array(5 * points.length)], points.length);
  for (const at of [0, 20]) {
    expect(result[at+1]).toBeGreaterThan(0);
    expect(result[at+2]).toBe(268);
    expect(result[at+3]).toBeCloseTo(.25);
    expect(result[at+6]).toBe(0);
    expect(result[at+9]).toBeGreaterThan(result[at+4]!);
    expect(result[at+11]).toBe(0);
    expect(result[at+19]).toBeCloseTo(1.5 * result[at+14]!, 5);
    expect(result[at+14]).toBeCloseTo(result[at+9]! / Math.PI, 5);
  }
});

import { expect, it } from 'vitest';
import type { Vec3 } from '../../../../../../../src/core/physics/frames/coordinates';
import { direction } from '../../../../../../../src/core/math/geometry/cube';
import { designNamed } from '../../../../../../../src/session/worlds/design';
import { FlatGround, SIDE } from '../../../../../../../src/session/things/ground';
import { world } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { sitePatch } from '../../../../../../../src/kinds/land/planet/land/page/site';
import { FlatScene } from '../../../../../../../src/engine/render/debug-picture/scene';
import { bounds, key, over, parentOf, picture, reach, type Drawn } from './under';

it('joins every exposed edge to the lowered parent while neighbouring spring pieces are still missing', () => {
  const design = designNamed('kind-spring-air')!;
  const { land, radiusM } = design.scene.spheres.find(s => s.id === design.body)!;
  const source = world(land!, radiusM);
  const view = over(direction(0, -.227, .455), 62, radiusM);
  const ground = new FlatGround(land!, radiusM, () => {}, {
    stop() {},
    ask(job, done) {
      if (job.level > 18 || job.level === 18 && job.i % 2) return;
      done(sitePatch(source, job, SIDE), 0);
    },
  });
  for (let i = 0; i < 24; i++) picture(ground, view);
  const tiles = new Map<string, Drawn>(), feet = new Map<Vec3, Vec3>();
  const out = new FlatScene();
  let triangle = 0;
  out.triangle = (_, a, b, c) => { feet.set((triangle++ % 2 ? b : a) as Vec3, c as Vec3); };
  for (const patch of ground.select(view)) if (patch.slot >= 0) {
    ground.flat(out, 0, patch, view, { add: (_, points) => tiles.set(key(patch.name), { name: patch.name, points }) });
  }
  let checked = 0, missing = 0, largestPx = 0;
  for (const { name, points } of tiles.values()) {
    if (!name.level) continue;
    const parent = tiles.get(key(parentOf(name)))!;
    const [u, v, width] = bounds(name);
    for (const axis of ['i', 'j'] as const) for (const sign of [-1, 1]) {
      const next = tiles.get(key({ ...name, [axis]: name[axis] + sign }));
      const border = sign < 0 ? 0 : SIDE;
      const at = (a: number, b: number) => axis === 'i' ? b * (SIDE + 1) + a : a * (SIDE + 1) + b;
      for (let k = 0; k <= SIDE; k++) {
        checked++;
        const index = at(border, k), p = points[index]!, adjacent = next?.points[at(SIDE - border, k)];
        if (adjacent && p.every((x, i) => x === adjacent[i])) continue;
        if (!next) missing++;
        const foot = feet.get(p) ?? p;
        const below = reach(parent, u + width * (index % (SIDE + 1)) / SIDE, v + width * Math.floor(index / (SIDE + 1)) / SIDE);
        const distanceM = Math.hypot(...p.map((x, i) => x - view.eye[i]! * 1000));
        largestPx = Math.max(largestPx, (Math.hypot(...foot) - below) * view.focalPx / distanceM);
      }
    }
  }
  ground.close();
  expect(checked).toBeGreaterThan(100);
  expect(missing).toBeGreaterThan(0);
  expect(largestPx, 'Close open edges onto their actual parent before drawing a finer neighbour').toBeLessThan(1e-5);
});

it('shades the emitted walls with the facet and the corners of each exposed side, including interior sides', async () => {
  const { runNative } = await import('../../../../../helpers/native');
  const { default: facing } = await import('../../../../../../../src/engine/render/matter/surface/facing.wgsl?raw');
  const { FACETS } = await import('../../../../../../../src/engine/render/matter/surface/soil');
  const shader = `
const FACETS = ${FACETS}u;
const SOIL_SIDE = ${SIDE}u;
struct Page { edges: u32 }
@group(0) @binding(0) var<storage, read> pages: array<Page>;
@group(0) @binding(1) var<storage, read_write> output: array<f32>;
fn facetNodes(page: u32, triangle: u32) -> vec3u { return vec3u(999u); }
${facing}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let face = facing(id.x / (8u * SOIL_SIDE), FACETS + id.x % (8u * SOIL_SIDE));
  output[4u * id.x] = f32(face.facet);
  for (var i = 0u; i < 3u; i++) { output[4u * id.x + 1u + i] = f32(face.nodes[i]); }
}`;
  const masks = Uint32Array.from({ length: 16 }, (_, i) => i);
  const facets = runNative(shader, [masks, new Float32Array(4 * masks.length * 8 * SIDE)], masks.length * 8 * SIDE);
  const { gridFaces } = await import('../../../../../../../src/engine/render/debug-picture/surface/sphere');
  const corners: number[][] = [];
  gridFaces(SIDE, (a, b, c) => corners.push([a, b, c]));
  for (const mask of masks) {
    let at = mask * 8 * SIDE;
    for (let side = 0; side < 4; side++) if (mask & 1 << side) {
      for (let k = 0; k < SIDE; k++) {
        const border = side % 2 ? SIDE : 0, step = side < 2 ? SIDE + 1 : 1;
        const from = side < 2 ? border + k * step : border * (SIDE + 1) + k;
        for (let i = 0; i < 2; i++, at++) {
          expect(corners[facets[4 * at]!]).toEqual(expect.arrayContaining([from, from + step]));
          expect([...facets.subarray(4 * at + 1, 4 * at + 4)]).toEqual([from, from + step, from + i * step]);
        }
      }
    }
  }
});

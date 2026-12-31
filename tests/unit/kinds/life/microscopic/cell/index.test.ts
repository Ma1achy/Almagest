import { expect, it } from 'vitest';
import { OLD, room, seats } from '../../../../../../src/kinds/life/microscopic/cell';
import { runNative, runReference } from '../../../../helpers/native';
import rayStep from '../../../../../../src/core/math/integration/ray-step.wgsl?raw';
import z from '../../../../../../src/kinds/life/microscopic/tissues/geometry.wgsl?raw';
import cell from '../../../../../../src/kinds/life/microscopic/cell.wgsl?raw';
import gold from './index.json';

// source: index.json, the old program (cloud/inner-zoom, draw/crowd.cpp, F 130, seed 1) without fast arithmetic, run on 25 December 2026: every 397th seat, and 300 rays from the old eye.
it('seats the same crowd and its rays meet the same bodies', () => {
  const R = room(130, 1);
  expect([R.mols.length, R.segs.length]).toEqual([gold.mols, gold.segs]);
  gold.seats.forEach((s, i) => { const m = R.mols[397 * i]!; [m.id, ...m.c, m.r].forEach((x, k) => expect(Math.abs(x - s[k]!)).toBeLessThan(1e-7)); });
  const { people, balls, grid, shape } = seats(130, 1);
  const crowd = Float32Array.from([...OLD.eye, 0, ...shape]);
  const directions = Float64Array.from(gold.rays.flatMap(([x, y, z]) => [x!, y!, z!, 0.048]));
  const shader = `${rayStep}
${z}
    ${cell.slice(0, cell.indexOf('const DARK')).replace(/^@group\(0\) @binding\([045]\).*$/gm, '')}
    var<private> crowd: Crowd;
    @group(0) @binding(0) var<storage, read> room: array<vec4f>;
    @group(0) @binding(4) var<storage, read> rays: array<vec4f>;
    @group(0) @binding(5) var<storage, read_write> result: array<f32>;
    @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
      crowd.eye = room[0].xyz;
      crowd.lo = room[1].xyz;
      crowd.cell = room[1].w;
      crowd.n = vec3u(room[2].xyz);
      let ray = rays[id.x];
      let hit = walk(crowd.eye, ray.xyz, ray.w, 1e9);
      let base = 8u * id.x;
      result[base + 6u] = f32(bitcast<i32>(hit.who));
      result[base + 7u] = hit.t;
      if (hit.who == NOBODY) { return; }
      let p = crowd.eye + ray.xyz * hit.t;
      let n = side(hit.who, p, 0.04);
      let colour = skin(hit.who, p);
      for (var k = 0u; k < 3u; k++) {
        result[base + k] = n[k];
        result[base + 3u + k] = colour[k];
      }
    }`;
  const out = runNative(shader, [crowd, people, balls, grid, Float32Array.from(directions), new Float32Array(8 * gold.rays.length)], gold.rays.length);
  const ids = new Int32Array(people.buffer);
  const precise = Float64Array.from(people, (v, i) => i % 20 >= 16 ? ids[i]! : v);
  // source: cell.ts before removal chose the step from the perturbed surface, cell.wgsl from the smooth distance.
  const original = shader.replaceAll('bitcast<vec2i>(people', 'vec2i(people')
    .replace('let near = on_surface(d)', 'let near = on_surface(surface)');
  const ref = runReference(original, [Float64Array.from(crowd), precise, Float64Array.from(balls), grid, directions,
    new Float64Array(8 * gold.rays.length)], gold.rays.length);
  gold.rays.forEach(([, , , who, t, ...n], i) => {
    const at = 8 * i;
    expect(out[at + 6], `body at ray ${i}`).toBe(who);
    expect(ref[at + 6], `reference body at ray ${i}`).toBe(who);
    if (who === -1) return;
    expect(Math.abs(ref[at + 7]! - t!), `distance at ray ${i}`).toBeLessThan(1e-3);
    expect(ref[at]! * n[0]! + ref[at + 1]! * n[1]! + ref[at + 2]! * n[2]!).toBeGreaterThan(0.999);
    expect(out[at]! * n[0]! + out[at + 1]! * n[1]! + out[at + 2]! * n[2]!).toBeGreaterThan(0.999);
  });
  // source: cell.wgsl before the change, ray 7 of index.json.
  expect(out[8 * 7 + 7]).toBeCloseTo(280.3250732421875, 3);
  // source: cell.ts skin at the first hit of index.json, c9c650ceb.
  [0.507976789297614, 0.6073635524210602, 0.5190197629779969].forEach((c, i) => expect(out[3 + i]).toBeCloseTo(c, 5));
});

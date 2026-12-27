import { expect, it } from 'vitest';
import { OLD, room, seats, walk } from '../../../../../src/kinds/small/cell';
import { runNative } from '../../../makers/made/core/native';
import z from '../../../../../src/kinds/small/z.wgsl?raw';
import cell from '../../../../../src/kinds/small/cell.wgsl?raw';
import gold from './index.json';

// cell.json: the old program (cloud/inner-zoom, draw/crowd.cpp, F 130, seed 1) without fast arithmetic, run on 25 December 2026: every 397th seat, and 300 rays from the old eye.
it('seats the same crowd and its rays meet the same bodies', () => {
  const R = room(130, 1);
  expect([R.mols.length, R.segs.length]).toEqual([gold.mols, gold.segs]);
  gold.seats.forEach((s, i) => { const m = R.mols[397 * i]!; [m.id, ...m.c, m.r].forEach((x, k) => expect(Math.abs(x - s[k]!)).toBeLessThan(1e-7)); });
  const points = new Float32Array(4 * gold.rays.length);
  let other = 0;
  gold.rays.forEach(([x, y, z, who, t], i) => {
    const direction = [x!, y!, z!] as const;
    const hit = walk(R, OLD.eye, [...direction], 0.048);
    if ((hit?.who ?? -1) !== who || hit && Math.abs(hit.t - t!) > 1e-3) { other++; return; }
    if (hit) points.set([...OLD.eye.map((e, k) => e + hit.t * direction[k]!), hit.who], 4 * i);
    else points[4 * i + 3] = -1;
  });
  expect(other).toBe(0);

  const { people, balls } = seats(130, 1);
  const shader = `${z}
    ${cell.slice(0, cell.indexOf('struct Met')).replace(/^@group\(0\) @binding\([0345]\).*$/gm, '')}
    ${cell.slice(cell.indexOf('fn side('), cell.indexOf('const DARK'))}
    @group(0) @binding(0) var<storage, read> points: array<vec4f>;
    @group(0) @binding(3) var<storage, read_write> result: array<f32>;
    @compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
      let p = points[id.x];
      if (p.w < 0.0) { return; }
      let n = side(u32(p.w), p.xyz, 0.04);
      let colour = skin(u32(p.w), p.xyz);
      for (var k = 0u; k < 3u; k++) {
        result[6u * id.x + k] = n[k];
        result[6u * id.x + 3u + k] = colour[k];
      }
    }`;
  const out = runNative(shader, [points, people, balls, new Float32Array(6 * gold.rays.length)], gold.rays.length);
  gold.rays.forEach(([, , , who, , ...n], i) => {
    const at = 6 * i;
    if (who !== -1) expect(out[at]! * n[0]! + out[at + 1]! * n[1]! + out[at + 2]! * n[2]!).toBeGreaterThan(0.999);
  });
  // source: cell.ts skin at the first hit of index.json, c9c650ceb.
  [0.507976789297614, 0.6073635524210602, 0.5190197629779969].forEach((c, i) => expect(out[3 + i]).toBeCloseTo(c, 5));
});

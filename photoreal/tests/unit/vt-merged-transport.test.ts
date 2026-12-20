import { expect, test } from 'vitest';
import { VtTree } from '../../src/photometric/volume/tree';
import { VtTwin, type V3, type VtRay } from '../../src/photometric/volume/sample-twin';
import { fineTransport, type Medium } from '../harness/fine-transport';
import { buildFixture } from './vt-fixture';

// Independent support and local coordinates for three rigid discs. Each
// position uses a rotation about x, a world z offset, and a uniform scale.
// Two overlap in depth. The third lies across a transparent gap.
const discs = [
  { z: -1.4, angle: 0.21, scale: 1.2 },
  { z: -1.1, angle: -0.56, scale: 0.75 },
  { z: 1.5, angle: 1.1, scale: 0.9 },
];
function canonical(i: number, [x, y, z]: V3): V3 {
  const d = discs[i]!, c = Math.cos(d.angle), s = Math.sin(d.angle);
  return [x / d.scale, (c * y + s * (z - d.z)) / d.scale, (c * (z - d.z) - s * y) / d.scale];
}
function field(p: V3, systems: readonly number[], local: (i: number, p: V3) => V3): Medium {
  let k = 0, j = 0;
  for (const i of systems) {
    const [x, y, z] = local(i, p);
    const r2 = x * x + y * y;
    if (r2 >= 1 || Math.abs(z) >= 0.4) continue;
    const scale = discs[i]!.scale;
    k += (1 - r2) * Math.exp(-Math.abs(z) / 0.1) * (i + 1) / scale;
    j += (1 - r2) ** 2 * (1 - 6.25 * z * z) / Math.cosh(z / 0.15) ** 2 / scale ** 3;
  }
  return { extinction: [k, 2*k, 0], emission: [j, j, j] };
}

test('rigid subtrees merge dust and sources before integrating foreground attenuation', () => {
  const tree = new VtTree();
  for (const { z, angle, scale } of discs) {
    const c = Math.cos(angle), s = Math.sin(angle);
    tree.addSystem({
      rotation: [1, 0, 0, 0, c, s, 0, -s, c], scale, translation: [0, -s * z / scale, -c * z / scale],
      aabbLo: [-1, -1, -0.4], aabbHi: [1, 1, 0.4], rootLevel: 1, maxLevel: 4,
      kpcPerUnit: 1, tableRow: 0, lightRow: 0,
    });
  }
  const twin = new VtTwin({ ...buildFixture().twin, systems: tree.systemBuffer(), nodes: tree.nodes,
    frame: { pix: [0.001, 1e-7, 0, 0], systems: discs.length } });
  const seen = new Set<number>();
  let overlaps = 0;
  for (const sign of [-1, 1]) for (const y of [-0.25, 0.1, 0.32]) {
    const ray: VtRay = { o: [0.16, y, -4 * sign], d: [0, 0, sign], t0: 0, t1: 8, fp0: 0.001, fpRate: 0, jitter: 0.5 };
    const point = (t: number): V3 => [ray.o[0], y, ray.o[2] + t * sign];
    const cursor = twin.vtBegin(ray);
    let span = twin.vtNext(cursor, true);
    const merged = fineTransport(8, t => {
      while (span.n && t >= span.t1) span = twin.vtNext(cursor, true);
      if (!span.n || t < span.t0) return { extinction: [0, 0, 0], emission: [0, 0, 0] };
      if (span.n === 2) overlaps++;
      for (const i of span.sys) seen.add(i);
      return field(point(t), span.sys, (i, p) => twin.toLocal(i, p));
    }, [], 1 / 2048);
    const brute = fineTransport(8, t => field(point(t), [0, 1, 2], canonical), [], 1 / 2048);
    for (let b = 0; b < 3; b++) {
      expect(merged.tau[b]).toBeCloseTo(brute.tau[b]!, 5);
      expect(merged.light[b]).toBeCloseTo(brute.light[b]!, 5);
    }
  }
  expect(seen).toEqual(new Set([0, 1, 2]));
  expect(overlaps).toBeGreaterThan(0);
  expect(twin.stats.overlapDrop).toBe(0);
});

test('the CPU cursor admits all four coincident rigid systems', () => {
  const tree = new VtTree();
  for (let i = 0; i < 4; i++) {
    tree.addSystem({
      rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0],
      aabbLo: [-1, -1, -1], aabbHi: [1, 1, 1], rootLevel: 1, maxLevel: 4,
      kpcPerUnit: 1, tableRow: 0, lightRow: 0,
    });
  }
  const twin = new VtTwin({ ...buildFixture().twin, systems: tree.systemBuffer(), nodes: tree.nodes,
    frame: { pix: [0.001, 1e-7, 0, 0], systems: 4 } });
  const cursor = twin.vtBegin({ o: [0.1, 0.2, 0.3], d: [0, 0, 1], t0: 0, t1: 1, fp0: 0.001, fpRate: 0, jitter: 0.5 });
  expect(twin.vtNext(cursor, true).sys).toEqual([0, 1, 2, 3]);
  expect(twin.stats.overlapDrop).toBe(0);
});

import { expect, it } from 'vitest';
import { SplatArchetype, withArchetype, Word, RADIATIVE_SPLAT_3D_FLOATS as stride } from '../../src/photometric/generated/abi';
import { packHalf2x16AsU32 } from '../../src/photometric/types';
import { clusterPrims } from '../../src/photometric/volume/cluster';
import { VtPrimKind } from '../../src/photometric/volume/layout';

it('keeps just the compact association, preserves the catalogue index and integrates its rotated chord to one', () => {
  const data = new Float32Array(3 * stride);
  const u = new Uint32Array(data.buffer);
  for (let i = 0; i < 3; i++) {
    const o = stride * i;
    u[o + Word.meta] = withArchetype(0, i === 0 ? SplatArchetype.POINT_STAR : SplatArchetype.HII_NEBULA);
    u[o + Word.spec23] = packHalf2x16AsU32(0, i === 1 ? .1 : 2.85);
    data.set([1, 2, 3], o + Word.scale);
    data.set([0, 0, Math.SQRT1_2, Math.SQRT1_2], o + Word.quat);
  }
  const prims = clusterPrims(data, 3);
  expect(prims).toHaveLength(1);
  const p = prims[0]!;
  expect(p.kind).toBe(VtPrimKind.CLUSTER);
  expect(p.params![1]).toBe(2);
  expect(p.hi[0]).toBeCloseTo(2 * Math.sqrt(30), 5);
  expect(p.hi[1]).toBeCloseTo(Math.sqrt(30), 5);
  const rows = p.rows!;
  const v = Math.hypot(...rows.map(r => r[2]!));
  let sum = 0;
  for (let x = -12; x < 12; x += .125) for (let y = -6; y < 6; y += .125) {
    const q = rows.reduce((s, r) => s + (x*r[0]! + y*r[1]!) ** 2, 0);
    if (q <= 30) sum += p.params![0]! / v * Math.exp(-.5*q) * .125 ** 2;
  }
  expect(sum).toBeCloseTo(1, 5);
});

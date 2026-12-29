import { expect, it } from 'vitest';
import { SplatArchetype, withArchetype, Word, RADIATIVE_SPLAT_3D_FLOATS as stride } from '../../src/photometric/generated/abi';
import { packHalf2x16AsU32 } from '../../src/photometric/types';
import { clusterPrims, placeCluster } from '../../src/photometric/volume/cluster';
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

it('keeps a cluster\'s light whatever the scale of the galaxy it sits in', () => {
  const s = [.02, .03, .05], centre: [number, number, number] = [.4, -.2, .1];
  const q = { kind: VtPrimKind.CLUSTER, centre, rows: s.map((v, k) => [0, 1, 2].map(j => (j === k ? 1 / v : 0))),
    params: [1 / (2 * Math.PI * s[0]! * s[1]! * s[2]!), 7, 0, 0],
    lo: centre.map(x => x - 1) as V, hi: centre.map(x => x + 1) as V };
  type V = [number, number, number];
  const a = .7, rotation = [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
  // Placement scales of the shipped mergers run from 0.70 to 1.30.
  for (const scale of [.696, 1, 1.302]) {
    const place = { rotation, scale, centre: [.3, .5, -.2] as V };
    const p = placeCluster(q, place), lw = 1 / scale;
    const local = (v: number[], o: number[]) => [0, 1, 2].map(j =>
      [0, 1, 2].reduce((t, k) => t + rotation[3 * j + k]! * (v[k]! - o[k]!), 0) / scale);
    // vt_prims_march: val, through the chord's full Gaussian, over rays along world z.
    const dl = local([0, 0, 1], [0, 0, 0]);
    const v = p.rows!.map(r => r[0]! * dl[0]! + r[1]! * dl[1]! + r[2]! * dl[2]!), rate = Math.hypot(...v);
    let flux = 0;
    const h = .004;
    for (let x = -.16; x <= .16; x += h) for (let y = -.2; y <= .2; y += h) {
      const o = local([centre[0] + x, centre[1] + y, 0], place.centre).map((t, j) => t - p.centre[j]!);
      const u = p.rows!.map(r => r[0]! * o[0]! + r[1]! * o[1]! + r[2]! * o[2]!);
      const ts = -(u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!) / rate ** 2;
      const qq = u.reduce((t, w, j) => t + (w + ts * v[j]!) ** 2, 0);
      if (qq <= 30) flux += p.params![0]! * Math.hypot(...dl) * Math.exp(-.5 * qq) / rate * lw * lw * h * h;
    }
    expect(flux, `scale ${scale}`).toBeCloseTo(1, 4);
  }
});

import { expect, it } from 'vitest';
import { findScenario } from '../../../../../../../src/makers/cosmos/galaxy/presets/index';
import { newMapSample, quatToMat3 } from '../../../../../../../src/makers/cosmos/galaxy/scene/deformation';
import { orbitRotationMatrix } from '../../../../../../../src/engine/render/camera/flight/state';
import { SplatArchetype, metaArchetype } from '../../../../../../../src/makers/cosmos/galaxy/types';
import { F, PRESETS, wordsOf, f16, quantile, axes, angleDeg, flowStretch, placed } from './measure';

export function checkStreams() {
  it.each(PRESETS.flatMap((id) => [10, 14].map((t) => [id, t] as const)))(
    'aligns dust with the local stretch of the flow and lines neighbours up into lanes (%s, mTime %d)', (id, mTime) => {
    const angles: number[] = [];
    const pairs: number[] = [];
    for (const { map, canon, out } of placed(mTime, id)) {
      const w = wordsOf(canon);
      const stream: { x: number[]; d: number[]; s: number; e: number }[] = [];
      for (let i = 0; i < canon.count; i++) {
        if (metaArchetype(w[i * F + 3]!) !== SplatArchetype.FRACTAL_DUST) continue;
        const flow = flowStretch(map, canon.splats[i * F]!, canon.splats[i * F + 1]!);
        if (flow.shear < 0.8) continue;
        const ax = axes(out.splats, i);
        angles.push(angleDeg(ax.major, flow.dir));
        stream.push({ x: [out.splats[i * F]!, out.splats[i * F + 1]!, out.splats[i * F + 2]!], d: ax.major, s: ax.s[0]!, e: ax.s[0]! / ax.s[1]! });
      }
      for (let i = 0; i < stream.length; i++) {
        for (let j = i + 1; j < stream.length; j++) {
          const a = stream[i]!, b = stream[j]!;
          if (a.e < 2 || b.e < 2) continue;
          if (Math.hypot(a.x[0]! - b.x[0]!, a.x[1]! - b.x[1]!, a.x[2]! - b.x[2]!) < 0.75 * (a.s + b.s)) pairs.push(angleDeg(a.d, b.d));
        }
      }
    }
    const median = quantile(angles, 0.5);
    const neighbours = quantile(pairs, 0.5);
    console.log(`${id} mTime ${mTime}: ${angles.length} dust packets in stretched flow, median angle to the stretch ${median.toFixed(1)} deg; ` +
      `${pairs.length} neighbour pairs, median crossing angle ${neighbours.toFixed(1)} deg`);
    expect(angles.length).toBeGreaterThan(200);
    expect(median).toBeLessThan(20);
    // source: Random sticks in a plane give 45 degrees, measured needles 43–49 degrees, uncollided folds 43–53 degrees and rounded parallel tails 38.5 degrees.
    expect(pairs.length).toBeGreaterThan(1000);
    expect(neighbours).toBeLessThan(25);
  });

  it.each(PRESETS.filter((id) => id !== 'merger_coalescing').flatMap((id) => [10, 14].map((t) => [id, t] as const)))(
    'draws dust filaments that bend with the flow instead of straight sticks across it (%s, mTime %d)', (id, mTime) => {
      const ratios: number[] = [];
      for (const { map, canon, out } of placed(mTime, id)) {
        const w = wordsOf(canon);
        const c0 = newMapSample(), a = newMapSample();
        for (let i = 0; i < canon.count; i++) {
          if (metaArchetype(w[i * F + 3]!) !== SplatArchetype.FRACTAL_DUST) continue;
          const px = canon.splats[i * F]!, py = canon.splats[i * F + 1]!, pz = canon.splats[i * F + 2]!;
          map.map(px, py, pz, false, c0, false, 'gas', 0);
          if ((c0.relax ?? 0) > 0.05) continue;
          const ax = axes(out.splats, i);
          if (ax.s[0]! < 2 * ax.s[1]!) continue;
          const J = c0.J;
          const jx = [J[0]!, J[3]!, J[6]!], jy = [J[1]!, J[4]!, J[7]!];
          const g11 = jx[0]! ** 2 + jx[1]! ** 2 + jx[2]! ** 2, g22 = jy[0]! ** 2 + jy[1]! ** 2 + jy[2]! ** 2;
          const g12 = jx[0]! * jy[0]! + jx[1]! * jy[1]! + jx[2]! * jy[2]!;
          const r1 = jx[0]! * ax.major[0]! + jx[1]! * ax.major[1]! + jx[2]! * ax.major[2]!;
          const r2 = jy[0]! * ax.major[0]! + jy[1]! * ax.major[1]! + jy[2]! * ax.major[2]!;
          const det = g11 * g22 - g12 * g12;
          if (!(det > 1e-12)) continue;
          let u = [(g22 * r1 - g12 * r2) / det, (g11 * r2 - g12 * r1) / det];
          const img = Math.hypot(...[0, 1, 2].map((k) => jx[k]! * u[0]! + jy[k]! * u[1]!));
          u = u.map((x) => (x * ax.s[0]!) / img);
          let worst = 0;
          for (const sg of [1, -1]) {
            map.map(px + sg * u[0]!, py + sg * u[1]!, pz, false, a, true);
            const d = [0, 1, 2].map((k) => a.x[k]! - out.splats[i * F + k]!);
            const along = d[0]! * ax.major[0]! + d[1]! * ax.major[1]! + d[2]! * ax.major[2]!;
            worst = Math.max(worst, Math.sqrt(Math.max(d[0]! ** 2 + d[1]! ** 2 + d[2]! ** 2 - along * along, 0)));
          }
          ratios.push(worst / ax.s[1]!);
        }
      }
      const p90 = quantile(ratios, 0.9);
      console.log(`${id} mTime ${mTime}: ${ratios.length} elongated packets, flow departure over width p50 ${quantile(ratios, 0.5).toFixed(2)}, p90 ${p90.toFixed(2)}`);
      expect(ratios.length).toBeGreaterThan(500);
      expect(p90).toBeLessThan(0.8);
    });

  function laneCrispness(id: string, mTime: number): number {
    const cam = findScenario(id).camera;
    const Rv = orbitRotationMatrix({ ...cam, winding: 1 } as Parameters<typeof orbitRotationMatrix>[0]);
    const N = 384, half = 9, px = (2 * half) / N;
    const img = new Float64Array(N * N);
    const outs = placed(mTime, id).map((p) => p.out);
    const c = [0, 0, 0];
    let cn = 0;
    for (const b of outs) for (let i = 0; i < b.count; i++, cn++) for (let k = 0; k < 3; k++) c[k] = c[k]! + b.splats[i * F + k]!;
    for (let k = 0; k < 3; k++) c[k] = c[k]! / cn;
    const R = new Float64Array(9);
    for (const b of outs) {
      const w = wordsOf(b);
      for (let i = 0; i < b.count; i++) {
        const o = i * F;
        if (metaArchetype(w[o + 3]!) !== SplatArchetype.FRACTAL_DUST) continue;
        const tau = f16(w[o + 14]! & 0xffff);
        const s = [b.splats[o + 4]!, b.splats[o + 5]!, b.splats[o + 6]!];
        quatToMat3(b.splats[o + 8]!, b.splats[o + 9]!, b.splats[o + 10]!, b.splats[o + 11]!, R);
        const PR = [0, 1].map((a) => [0, 1, 2].map((k) => Rv[a * 3]! * R[k]! + Rv[a * 3 + 1]! * R[3 + k]! + Rv[a * 3 + 2]! * R[6 + k]!));
        const sxx = [0, 1, 2].reduce((acc, k) => acc + PR[0]![k]! ** 2 * s[k]! ** 2, 0);
        const syy = [0, 1, 2].reduce((acc, k) => acc + PR[1]![k]! ** 2 * s[k]! ** 2, 0);
        const sxy = [0, 1, 2].reduce((acc, k) => acc + PR[0]![k]! * PR[1]![k]! * s[k]! ** 2, 0);
        const det = sxx * syy - sxy * sxy;
        if (!(det > 0)) continue;
        const sorted = [...s].sort((x, y) => x - y);
        const amp = (tau * sorted[1]! * sorted[2]!) / Math.sqrt(det);
        const x = [0, 1, 2].map((k) => b.splats[o + k]! - c[k]!);
        const u = Rv[0]! * x[0]! + Rv[1]! * x[1]! + Rv[2]! * x[2]!, v = Rv[3]! * x[0]! + Rv[4]! * x[1]! + Rv[5]! * x[2]!;
        const r = 3 * Math.sqrt(Math.max(sxx, syy));
        const i0 = Math.max(0, Math.floor((u - r + half) / px)), i1 = Math.min(N - 1, Math.ceil((u + r + half) / px));
        const j0 = Math.max(0, Math.floor((v - r + half) / px)), j1 = Math.min(N - 1, Math.ceil((v + r + half) / px));
        for (let j = j0; j <= j1; j++) {
          for (let ii = i0; ii <= i1; ii++) {
            const du = (ii + 0.5) * px - half - u, dv = (j + 0.5) * px - half - v;
            const q = (du * du * syy - 2 * du * dv * sxy + dv * dv * sxx) / det;
            if (q < 18) img[j * N + ii] = img[j * N + ii]! + amp * Math.exp(-0.5 * q);
          }
        }
      }
    }
    const A = img.map((n) => 1 - Math.exp(-n));
    const sg = 4, kr = 12, ker = Array.from({ length: 2 * kr + 1 }, (_, t) => Math.exp(-0.5 * ((t - kr) / sg) ** 2));
    const ks = ker.reduce((a, b) => a + b);
    const tmp = new Float64Array(N * N), B = new Float64Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let a = 0;
      for (let t = -kr; t <= kr; t++) a += ker[t + kr]! * A[j * N + Math.min(N - 1, Math.max(0, i + t))]!;
      tmp[j * N + i] = a / ks;
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let a = 0;
      for (let t = -kr; t <= kr; t++) a += ker[t + kr]! * tmp[Math.min(N - 1, Math.max(0, j + t)) * N + i]!;
      B[j * N + i] = a / ks;
    }
    let hp = 0, tot = 0;
    for (let k = 0; k < N * N; k++) {
      const h = A[k]! - B[k]!;
      if (h > 0) hp += h * h;
      tot += A[k]! ** 2;
    }
    return hp / tot;
  }

  it.each(['antennae_merger', 'merger_parallel_tails', 'merger_minor'])(
    'draws crisp dust filaments, not haze, mid-interaction (%s, mTime 14)', (id) => {
      const crisp = laneCrispness(id, 14);
      console.log(`${id} mTime 14: dust lane high-pass fraction ${crisp.toFixed(4)}`);
      expect(crisp).toBeGreaterThan(0.085);
    });
}

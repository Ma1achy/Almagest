import { VolumeKind } from '../../../../../../src/makers/galaxy/types';
import { describe, expect, it } from 'vitest';
import { findScenario } from '../../../../../../src/makers/galaxy/presets/index';
import { emissionSettings, generateGalaxySplats, generateProceduralSplats } from '../../../../../../src/makers/galaxy/presets/procedural/index';
import {
  collideDust, deformSplatRange, newMapSample, quatToMat3, symEigen3, type DeformationMap,
} from '../../../../../../src/makers/galaxy/scene/deformation';
import { buildGalaxyScene } from '../../../../../../src/makers/galaxy/scene/galaxy-spec';
import { evaluateDynamicalMerger } from '../../../../../../src/makers/galaxy/sim/merger/sim';
import { orbitRotationMatrix } from '../../../../../../src/core/camera/state';
import { RADIATIVE_SPLAT_3D_FLOATS, SplatArchetype, SplatComponent, metaArchetype, metaComponent } from '../../../../../../src/makers/galaxy/types';

// Splats in a merger must follow the flow that carries them, and the timeline must move them
// continuously. Every check here measures the output buffer or the map's own positions, never the
// covariance code under test, so it would catch crossed dust sticks, H II ellipses left in the
// progenitor's orientation, opaque chips and splats that jump between frames.

const F = RADIATIVE_SPLAT_3D_FLOATS;
type Buf = { splats: Float32Array; count: number };

const PRESETS = ['antennae_merger', 'merger_parallel_tails', 'merger_coalescing', 'merger_minor'] as const;
const scenario = (id: string, mTime: number) => ({ ...structuredClone(findScenario(id).params), mTime });
const antennae = (mTime: number) => scenario('antennae_merger', mTime);
const emitScene = (id: string, mTime: number): Buf => {
  const g = generateProceduralSplats(scenario(id, mTime));
  return { splats: g.splats.slice(), count: g.count };
};
const emit = (mTime: number): Buf => emitScene('antennae_merger', mTime);
const softplus = (x: number) => (x > 30 ? x : Math.log1p(Math.exp(x)));
const wordsOf = (b: Buf) => new Uint32Array(b.splats.buffer, b.splats.byteOffset, b.count * F);
const f16 = (h: number): number => {
  const s = h & 0x8000 ? -1 : 1, e = (h >>> 10) & 31, m = h & 1023;
  return e === 0 ? s * 2 ** -14 * m / 1024 : e === 31 ? NaN : s * 2 ** (e - 15) * (1 + m / 1024);
};
const quantile = (a: number[], q: number): number => {
  const b = [...a].sort((x, y) => x - y);
  return b[Math.min(b.length - 1, Math.floor(q * b.length))]!;
};

/** Sorted axes of splat i: major direction and sizes (descending). */
function axes(buf: Float32Array, i: number) {
  const o = i * F;
  const R = quatToMat3(buf[o + 8]!, buf[o + 9]!, buf[o + 10]!, buf[o + 11]!, new Float64Array(9));
  const s = [buf[o + 4]!, buf[o + 5]!, buf[o + 6]!];
  const k = [0, 1, 2].sort((a, b) => s[b]! - s[a]!);
  return { major: [R[k[0]!]!, R[3 + k[0]!]!, R[6 + k[0]!]!], s: k.map((j) => s[j]!) };
}
const angleDeg = (a: number[], b: number[]): number => {
  const c = Math.abs(a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!) /
    (Math.hypot(a[0]!, a[1]!, a[2]!) * Math.hypot(b[0]!, b[1]!, b[2]!));
  return (Math.acos(Math.min(1, c)) * 180) / Math.PI;
};

/** Per persistent splat id: speed and acceleration over three consecutive frames. */
function temporal(p: Buf, c: Buf, n: Buf) {
  const index = (b: Buf) => {
    const w = wordsOf(b);
    const m = new Map<number, number>();
    for (let i = 0; i < b.count; i++) m.set(w[i * F + 15]! * 8 + metaArchetype(w[i * F + 3]!), i);
    return m;
  };
  const P = index(p), C = index(c), N = index(n);
  const speed: number[] = [], acc: number[] = [], amp: number[] = [], turn: number[] = [];
  let missing = 0;
  for (const [id, i] of C) {
    const j = P.get(id), k = N.get(id);
    if (j === undefined || k === undefined) {
      missing++;
      continue;
    }
    let v2 = 0, a2 = 0;
    for (let d = 0; d < 3; d++) {
      v2 += ((n.splats[k * F + d]! - p.splats[j * F + d]!) / 2) ** 2;
      a2 += (n.splats[k * F + d]! - 2 * c.splats[i * F + d]! + p.splats[j * F + d]!) ** 2;
    }
    speed.push(Math.sqrt(v2));
    acc.push(Math.sqrt(a2));
    // Relative change of light (the word holds the inverse softplus of it: near-linear for bright rows).
    const light = (x: number) => x > 20 ? Math.log(x) : Math.log(Math.log1p(Math.exp(x)));
    if (Math.max(n.splats[k * F + 12]!, c.splats[i * F + 12]!) > -12) amp.push(Math.abs(light(n.splats[k * F + 12]!) - light(c.splats[i * F + 12]!)));
    const A = axes(c.splats, i), B = axes(n.splats, k);
    if (A.s[0]! > 1.5 * A.s[1]!) turn.push(angleDeg(A.major, B.major));
  }
  return { missing, speed99: quantile(speed, 0.99), acc99: quantile(acc, 0.99), amp99: quantile(amp, 0.99), turn99: quantile(turn, 0.99) };
}

/**
 * Principal stretch direction of the map at canonical (px, py), from the map's positions alone
 * (central differences), and its in-plane log anisotropy.
 */
function flowStretch(map: DeformationMap, px: number, py: number) {
  const a = newMapSample(), b = newMapSample();
  const h = 0.01;
  const cols: number[][] = [];
  for (const [dx, dy] of [[h, 0], [0, h]] as const) {
    map.map(px + dx, py + dy, 0, false, a, true);
    map.map(px - dx, py - dy, 0, false, b, true);
    cols.push([0, 1, 2].map((k) => (a.x[k]! - b.x[k]!) / (2 * h)));
  }
  const [u, v] = cols as [number[], number[]];
  const g11 = u[0]! ** 2 + u[1]! ** 2 + u[2]! ** 2;
  const g12 = u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!;
  const g22 = v[0]! ** 2 + v[1]! ** 2 + v[2]! ** 2;
  const hh = Math.hypot((g11 - g22) / 2, g12);
  const l1 = (g11 + g22) / 2 + hh, l2 = Math.max((g11 + g22) / 2 - hh, 1e-12);
  // Right singular vector for l1, pushed forward.
  const e = Math.abs(g12) > 1e-12 ? [g12, l1 - g11] : g11 >= g22 ? [1, 0] : [0, 1];
  return { dir: [0, 1, 2].map((k) => e[0]! * u[k]! + e[1]! * v[k]!), shear: 0.5 * Math.log(l1 / l2) };
}

describe('merger flow: splats follow the tidal stream and move continuously', () => {
  it.each([6, 10, 14, 18, 22])('is temporally coherent at mTime %d: persistent ids, no jumps, no blinking', (t) => {
    const r = temporal(emit(t - 0.035), emit(t), emit(t + 0.035));
    console.log(`mTime ${t}: speed99 ${r.speed99.toFixed(3)}, acc99 ${r.acc99.toFixed(3)} per frame, ` +
      `|d log amp|99 ${r.amp99.toFixed(3)}, turn99 ${r.turn99.toFixed(1)} deg`);
    expect(r.missing).toBe(0);
    // One display frame of the playing timeline, in world units (the discs are ~10 across). A splat
    // moves with its material: no packet jumps across the stream between frames, and its velocity
    // is nearly constant. Sampling a torn or phase-mixed pattern moved packets by whole world units.
    expect(r.speed99).toBeLessThan(0.15);
    expect(r.acc99).toBeLessThan(0.1);
    // Light changes continuously (the young populations follow the starburst history).
    expect(r.amp99).toBeLessThan(0.02);
    expect(r.turn99).toBeLessThan(25);
  });

  // The other encounters late in the timeline, where the owner saw the animation break up.
  it.each(PRESETS.slice(1).flatMap((id) => [16, 20, 23].map((t) => [id, t] as const)))(
    'is temporally coherent late in the %s timeline (mTime %d)', (id, t) => {
      const r = temporal(emitScene(id, t - 0.035), emitScene(id, t), emitScene(id, t + 0.035));
      console.log(`${id} mTime ${t}: speed99 ${r.speed99.toFixed(3)}, acc99 ${r.acc99.toFixed(3)}, ` +
        `|d log amp|99 ${r.amp99.toFixed(3)}, turn99 ${r.turn99.toFixed(1)} deg`);
      expect(r.missing).toBe(0);
      expect(r.speed99).toBeLessThan(0.15);
      expect(r.acc99).toBeLessThan(0.1);
      expect(r.amp99).toBeLessThan(0.02);
      expect(r.turn99).toBeLessThan(25);
    });

  /**
   * Canonical and placed buffers of each progenitor, so every packet is known at both ends. Placed
   * as the scene assembles them: each galaxy through its map, then the dust of both collides.
   */
  function placed(mTime: number, id = 'antennae_merger') {
    const params = scenario(id, mTime);
    const scene = buildGalaxyScene(params);
    const parts = scene.galaxies.map(({ spec, map }) => {
      const canon = generateGalaxySplats(spec.params, undefined, emissionSettings(params, scene, spec.params));
      const out = canon.splats.slice();
      const flowDisturbance = new Float32Array(canon.count);
      deformSplatRange(out, new Uint32Array(out.buffer), 0, canon.count, map!, flowDisturbance);
      return { map: map!, canon: { splats: canon.splats, count: canon.count }, out: { splats: out, count: canon.count, flowDisturbance } };
    });
    collideDust(parts.map((p) => p.out));
    return parts;
  }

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
          // Overlapping elongated packets (the ones that read as sticks) must not cross.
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
    // Random orientations would give a median near 60 deg (3D) or 45 deg (in a sheet).
    expect(median).toBeLessThan(20);
    // Lanes rather than lattices: overlapping sticks crossed at random in the sheet would give
    // 45 deg (the emitted needles measured 43-49 deg). Gas streams from different folds of the
    // stellar flow cannot pass through each other (collideDust); without that they crossed at
    // 43-53 deg once aligned, and the previous round's rounding left the parallel-tails pair at 38.5 deg.
    expect(pairs.length).toBeGreaterThan(1000);
    expect(neighbours).toBeLessThan(25);
  });

  it.each(PRESETS.filter((id) => id !== 'merger_coalescing').flatMap((id) => [10, 14].map((t) => [id, t] as const)))(
    'draws dust filaments that bend with the flow instead of straight sticks across it (%s, mTime %d)', (id, mTime) => {
      // Follow the flow's material line from the packet centre to the ends of its long axis (one
      // sigma) and measure how far it leaves the packet's straight axis, over the packet's width.
      // Positions come from the map alone. A fixed 3:1 stretch cap drew straight sticks that left
      // curved lanes by 0.9-1.7 widths (p90) on the previous code.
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
          // The canonical direction whose image is the packet's axis, scaled to its length.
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

  /**
   * Dust absorption 1 - exp(-column) seen from the preset's camera (384 px over 18 world units),
   * and the fraction of its energy in structure finer than a 4 px Gaussian (positive part of the
   * unsharp mask): high for crisp lanes, low for haze.
   */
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
        // Projected covariance P R diag(s^2) R^T P^T and centre.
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
      // Where streams meet, the collisional mean rounded every packet (the orientation spread of a
      // curved lane makes the mean rounder than any packet), and packets emitted standing in the
      // disc could not turn onto the stream: a brown haze. Measured 0.052 (antennae), 0.064 (parallel tails)
      // and 0.053 (minor) on the previous code.
      const crisp = laneCrispness(id, 14);
      console.log(`${id} mTime 14: dust lane high-pass fraction ${crisp.toFixed(4)}`);
      expect(crisp).toBeGreaterThan(0.085);
    });

  it('carries young clusters and H II regions along the stream instead of the progenitor disc', () => {
    const angles: number[] = [];
    for (const { map, canon, out } of placed(10)) {
      const w = wordsOf(canon);
      for (let i = 0; i < canon.count; i++) {
        const arch = metaArchetype(w[i * F + 3]!);
        if (arch !== SplatArchetype.HII_NEBULA && arch !== VolumeKind.CLUSTER) continue;
        const c = axes(canon.splats, i);
        if (c.s[0]! < 1.3 * c.s[1]!) continue;
        // The canonical major axis carried by the flow, from the map's positions alone.
        const px = canon.splats[i * F]!, py = canon.splats[i * F + 1]!, h = 0.01;
        const a = newMapSample(), b = newMapSample();
        map.map(px + h * c.major[0]!, py + h * c.major[1]!, 0, false, a, true);
        map.map(px - h * c.major[0]!, py - h * c.major[1]!, 0, false, b, true);
        const carried = [0, 1, 2].map((k) => a.x[k]! - b.x[k]!);
        if (flowStretch(map, px, py).shear < 0.5) continue;
        const o = axes(out.splats, i);
        angles.push(angleDeg(o.major, carried));
        // Emitted sizes are kept: no shear history for objects younger than the encounter.
        expect(o.s[0]! / o.s[1]!).toBeCloseTo(c.s[0]! / c.s[1]!, 3);
      }
    }
    console.log(`${angles.length} young regions in sheared flow, median angle to the carried axis ${quantile(angles, 0.5).toFixed(2)} deg`);
    expect(angles.length).toBeGreaterThan(30);
    expect(quantile(angles, 0.9)).toBeLessThan(10);
  });

  it.each([10, 18, 24])('conserves dust mass less what the starburst consumed, and bounds compression (mTime %d)', (mTime) => {
    let before = 0, after = 0, tau0 = 0, tau1 = 0;
    // Dust is consumed with the gas it lives in (astration): the gas left over an isolated twin.
    const gas = evaluateDynamicalMerger(antennae(mTime)).gasFraction;
    for (const { map, canon, out } of placed(mTime)) {
      const w0 = wordsOf(canon), w1 = wordsOf(out);
      for (let i = 0; i < canon.count; i++) {
        if (metaArchetype(w0[i * F + 3]!) !== SplatArchetype.FRACTAL_DUST) continue;
        const a = axes(canon.splats, i).s, b = axes(out.splats, i).s;
        const t0 = f16(w0[i * F + 14]! & 0xffff), t1 = f16(w1[i * F + 14]! & 0xffff);
        before += t0 * a[0]! * a[1]! * map.scale * map.scale;
        after += t1 * b[0]! * b[1]!;
        tau0 = Math.max(tau0, t0);
        tau1 = Math.max(tau1, t1);
      }
    }
    console.log(`mTime ${mTime}: dust column integral ${(after / before).toFixed(4)} of emitted (gas left ${gas.toFixed(4)}), ` +
      `peak tau ${tau0.toFixed(2)} -> ${tau1.toFixed(2)}`);
    expect(gas).toBeLessThan(1);
    expect(after / (before * gas)).toBeLessThan(1.0 + 1e-3);
    expect(after / (before * gas)).toBeGreaterThan(0.9);
    expect(tau1).toBeLessThanOrEqual(1.25 * tau0 * 1.001);
  });

  it.each(PRESETS.flatMap((id) => [16, 20, 24].map((t) => [id, t] as const)))(
    'never widens an opaque dust core into a chip (%s, mTime %d)', (id, mTime) => {
      // A packet is opaque out to where its column falls to tau = 1: sqrt(2 ln tau) of its width.
      // Rounding needles, or blending the flow's and the remnant's Jacobians while relaxing, turned
      // thin opaque filaments into opaque blobs: on the previous code this width grew p99 3.8-7.8x
      // (max 8-18x) late in the timeline, the chips seen late in the animation.
      const growth: number[] = [];
      for (const { map, canon, out } of placed(mTime, id)) {
        const w0 = wordsOf(canon), w1 = wordsOf(out);
        for (let i = 0; i < canon.count; i++) {
          if (metaArchetype(w0[i * F + 3]!) !== SplatArchetype.FRACTAL_DUST) continue;
          const t0 = f16(w0[i * F + 14]! & 0xffff), t1 = f16(w1[i * F + 14]! & 0xffff);
          if (t0 <= 1 || t1 <= 1) continue;
          const a = axes(canon.splats, i).s, b = axes(out.splats, i).s;
          // The emitted core is floored at the compression the design allows (tau x 1.25): the
          // width sqrt(2 ln tau) is singular at tau -> 1, where a packet going from tau 1.00 to
          // 1.03 read as 6x growth while its opaque core stayed a quarter of its width.
          growth.push((b[1]! * Math.sqrt(2 * Math.log(t1))) / (map.scale * a[1]! * Math.sqrt(2 * Math.log(Math.max(t0, 1.25)))));
        }
      }
      const p99 = quantile(growth, 0.99), max = quantile(growth, 1);
      console.log(`${id} mTime ${mTime}: ${growth.length} opaque packets, core width growth p99 ${p99.toFixed(2)}, max ${max.toFixed(2)}`);
      expect(p99).toBeLessThan(2.5);
      expect(max).toBeLessThan(4);
    });

  it('settles the remnant: relaxed stars at rest in the remnant frame, gas and dust in a thin central disc', () => {
    const late = evaluateDynamicalMerger(antennae(24));
    // Bound material has phase-mixed into the remnant by the end of the timeline.
    for (const f of late.flows) {
      if (!f) continue;
      let inner = 0, n = 0;
      for (let ir = 0; ir < 8; ir++) for (let ip = 0; ip < f.nPhi; ip++, n++) inner += f.relax![ir * f.nPhi + ip]!;
      expect(inner / n).toBeGreaterThan(0.9);
    }
    // Dust within the remnant lies in a disc: its smallest principal axis is a small fraction of
    // the largest (a debris puff is close to round).
    const g = emit(24);
    const w = wordsOf(g);
    const c = late.core0;
    const pts: number[][] = [];
    for (let i = 0; i < g.count; i++) {
      if (metaArchetype(w[i * F + 3]!) !== SplatArchetype.FRACTAL_DUST) continue;
      const x = [g.splats[i * F]! - c[0], g.splats[i * F + 1]! - c[1], g.splats[i * F + 2]! - c[2]];
      if (Math.hypot(x[0]!, x[1]!, x[2]!) < 1.2) pts.push(x);
    }
    const C = new Float64Array(9);
    for (const x of pts) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a * 3 + b] = C[a * 3 + b]! + x[a]! * x[b]! / pts.length;
    const V = new Float64Array(9), e = new Float64Array(3);
    symEigen3(C, V, e);
    const sorted = [...e].sort((x, y) => x - y);
    const flat = Math.sqrt(sorted[0]! / sorted[2]!);
    console.log(`remnant dust within 1.2: ${pts.length} packets, axis ratio ${flat.toFixed(3)}`);
    expect(pts.length).toBeGreaterThan(500);
    expect(flat).toBeLessThan(0.3);
    // Relaxed stars move slowly with the timeline (only shell stars on their radial orbits).
    const r = temporal(emit(23.9), emit(23.95), emit(24));
    expect(r.speed99).toBeLessThan(0.15);
    expect(r.acc99).toBeLessThan(0.02);
  });

  /**
   * Remnant stars along the final plunge, from the map's positions for a dense exponential-disc
   * sample of each progenitor: counts in bins of the signed distance along the plunge axis, within
   * a cone about it. A shell is a caustic: a local maximum whose outer side falls off sharply.
   */
  function plungeProfile(id: string, mTime: number) {
    const params = scenario(id, mTime);
    const scene = buildGalaxyScene(params);
    const A = scene.dynamics!.plungeAxis;
    const nb = 60, span = 6, prof = new Float64Array(nb);
    const smp = newMapSample();
    const centre = scene.dynamics!.core0;
    for (const { map } of scene.galaxies) {
      for (let i = 0; i < 40000; i++) {
        const u1 = (i * 0.7548776662) % 1, u2 = (i * 0.569840291) % 1;
        // Invert the exponential disc's enclosed fraction (scale length 0.55) by Newton steps.
        let R = 1.4;
        for (let it = 0; it < 30; it++) {
          const x = R / 0.55;
          R = Math.max(R - (1 - (1 + x) * Math.exp(-x) - 0.995 * u1) / ((x * Math.exp(-x)) / 0.55), 1e-4);
        }
        map!.map(R * Math.cos(2 * Math.PI * u2), R * Math.sin(2 * Math.PI * u2), 0, false, smp, false, 'star', (i * 2654435761) >>> 0);
        const x = [0, 1, 2].map((k) => smp.x[k]! - centre[k]!);
        const along = x[0]! * A[0] + x[1]! * A[1] + x[2]! * A[2];
        const perp = Math.sqrt(Math.max(x[0]! ** 2 + x[1]! ** 2 + x[2]! ** 2 - along * along, 0));
        const b = Math.floor(((along + span) / (2 * span)) * nb);
        if (perp <= 0.8 * Math.abs(along) && b >= 0 && b < nb) prof[b]!++;
      }
    }
    const w = (2 * span) / nb, peak = Math.max(...prof), shells: number[] = [];
    for (let b = 2; b < nb - 2; b++) {
      const r = -span + (b + 0.5) * w;
      const v = prof[b]!;
      if (Math.abs(r) < 1 || v < 0.01 * peak || !(v >= prof[b - 1]! && v > prof[b + 1]!)) continue;
      const outside = r > 0 ? Math.min(prof[b + 1]!, prof[b + 2]!) : Math.min(prof[b - 1]!, prof[b - 2]!);
      if (v > 1.6 * outside + 2) shells.push(r);
    }
    return { shells, tCoal: scene.dynamics!.timeSinceCoalescence };
  }

  it('builds interleaved Malin-Carter shells that move outward after coalescence', () => {
    // Stars released on radial orbits along the plunge phase-wrap: the caustics sit on both sides
    // of the remnant and their radii grow with time (Quinn 1984). Before, relaxed stars were placed
    // at their own disc radius in random directions: no shells at all.
    const early = plungeProfile('merger_coalescing', 16);
    const late = plungeProfile('merger_coalescing', 24);
    console.log(`coalescing: shells at ${early.shells.map((r) => r.toFixed(1)).join(', ')} (t since coalescence ${early.tCoal.toFixed(1)}); ` +
      `at ${late.shells.map((r) => r.toFixed(1)).join(', ')} (${late.tCoal.toFixed(1)})`);
    for (const p of [early, late]) {
      expect(p.shells.length).toBeGreaterThanOrEqual(3);
      expect(p.shells.some((r) => r > 0) && p.shells.some((r) => r < 0)).toBe(true);
    }
    const outer = (p: { shells: number[] }) => Math.max(...p.shells.map(Math.abs));
    expect(outer(late)).toBeGreaterThan(outer(early));
    const antennae = plungeProfile('antennae_merger', 24);
    console.log(`antennae remnant: shells at ${antennae.shells.map((r) => r.toFixed(1)).join(', ')}`);
    expect(antennae.shells.length).toBeGreaterThanOrEqual(2);
    // Shells need time after coalescence to wrap: the parallel-tails pair has only just merged at mTime 22.
    const young = plungeProfile('merger_parallel_tails', 22);
    expect(young.tCoal).toBeLessThan(2);
    expect(young.shells.length).toBe(0);
  });

  it('returns tail light to the remnant as the tails disperse (tidal light fraction only)', () => {
    // Light in TIDAL splats from the interaction to the remnant: the tails thin out as they
    // stretch and their bound part falls back. (Surface brightness along a tail does not yet fall
    // towards its tip: the restricted dynamics collect tail material at the turnaround.)
    for (const id of ['antennae_merger', 'merger_parallel_tails']) {
      const tail = (t: number) => {
        const g = emitScene(id, t);
        const w = wordsOf(g);
        let all = 0, tidal = 0;
        for (let i = 0; i < g.count; i++) {
          if (metaArchetype(w[i * F + 3]!) !== VolumeKind.STELLAR) continue;
          const l = softplus(g.splats[i * F + 12]!);
          all += l;
          if (metaComponent(w[i * F + 3]!) === SplatComponent.TIDAL) tidal += l;
        }
        return tidal / all;
      };
      const a = tail(12), b = tail(24);
      console.log(`${id}: tidal light fraction ${a.toFixed(3)} at mTime 12, ${b.toFixed(3)} at mTime 24`);
      expect(b).toBeLessThan(0.8 * a);
    }
  });
});

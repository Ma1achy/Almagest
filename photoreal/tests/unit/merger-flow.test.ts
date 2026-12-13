import { describe, expect, it } from 'vitest';
import { findScenario } from '../../src/photometric/presets';
import { emissionSettings, generateGalaxySplats, generateProceduralSplats } from '../../src/photometric/procedural';
import {
  deformSplatRange, newMapSample, quatToMat3, symEigen3, type DeformationMap,
} from '../../src/photometric/scene/deformation';
import { buildGalaxyScene } from '../../src/photometric/scene/galaxy-spec';
import { evaluateDynamicalMerger } from '../../src/photometric/sim/merger-sim';
import { RADIATIVE_SPLAT_3D_FLOATS, SplatArchetype, metaArchetype } from '../../src/photometric/types';

// Splats in a merger must follow the flow that carries them, and the timeline must move them
// continuously. Every check here measures the output buffer or the map's own positions, never the
// covariance code under test, so it would catch crossed dust sticks, H II ellipses left in the
// progenitor's orientation, opaque chips and splats that jump between frames.

const F = RADIATIVE_SPLAT_3D_FLOATS;
type Buf = { splats: Float32Array; count: number };

const antennae = (mTime: number) => ({ ...structuredClone(findScenario('antennae_merger').params), mTime });
const emit = (mTime: number): Buf => {
  const g = generateProceduralSplats(antennae(mTime));
  return { splats: g.splats.slice(), count: g.count };
};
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
    amp.push(Math.abs(n.splats[k * F + 12]! - c.splats[i * F + 12]!));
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
    expect(r.amp99).toBeLessThan(0.1);
    expect(r.turn99).toBeLessThan(25);
  });

  /** Canonical and placed buffers of each progenitor, so every packet is known at both ends. */
  function placed(mTime: number) {
    const params = antennae(mTime);
    const scene = buildGalaxyScene(params);
    return scene.galaxies.map(({ spec, map }) => {
      const canon = generateGalaxySplats(spec.params, undefined, emissionSettings(params, scene, spec.params));
      const out = canon.splats.slice();
      deformSplatRange(out, new Uint32Array(out.buffer), 0, canon.count, map!);
      return { map: map!, canon: { splats: canon.splats, count: canon.count }, out: { splats: out, count: canon.count } };
    });
  }

  it.each([10, 14])('aligns dust with the local stretch of the flow and lines neighbours up into lanes (mTime %d)', (mTime) => {
    const angles: number[] = [];
    const pairs: number[] = [];
    for (const { map, canon, out } of placed(mTime)) {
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
    console.log(`mTime ${mTime}: ${angles.length} dust packets in stretched flow, median angle to the stretch ${median.toFixed(1)} deg; ` +
      `${pairs.length} neighbour pairs, median crossing angle ${neighbours.toFixed(1)} deg`);
    expect(angles.length).toBeGreaterThan(200);
    // Random orientations would give a median near 60 deg (3D) or 45 deg (in a sheet).
    expect(median).toBeLessThan(20);
    // Lanes rather than lattices: overlapping sticks crossed at random in the sheet would give
    // 45 deg (the emitted needles measured 43-49 deg).
    expect(pairs.length).toBeGreaterThan(1000);
    expect(neighbours).toBeLessThan(35);
  });

  it('carries young clusters and H II regions along the stream instead of the progenitor disc', () => {
    const angles: number[] = [];
    for (const { map, canon, out } of placed(10)) {
      const w = wordsOf(canon);
      for (let i = 0; i < canon.count; i++) {
        const arch = metaArchetype(w[i * F + 3]!);
        if (arch !== SplatArchetype.HII_NEBULA && arch !== SplatArchetype.STAR_CLUSTER) continue;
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

  it.each([10, 18, 24])('conserves dust mass and bounds compression, so no cloud turns into an opaque chip (mTime %d)', (mTime) => {
    let before = 0, after = 0, tau0 = 0, tau1 = 0;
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
    console.log(`mTime ${mTime}: dust column integral ${(after / before).toFixed(4)} of emitted, peak tau ${tau0.toFixed(2)} -> ${tau1.toFixed(2)}`);
    expect(after / before).toBeLessThan(1.0 + 1e-3);
    expect(after / before).toBeGreaterThan(0.9);
    expect(tau1).toBeLessThanOrEqual(1.25 * tau0 * 1.001);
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
    // Relaxed stars do not move with the timeline: the remnant is static in its own frame.
    const r = temporal(emit(23.9), emit(23.95), emit(24));
    expect(r.speed99).toBeLessThan(0.15);
    expect(r.acc99).toBeLessThan(0.02);
  });
});

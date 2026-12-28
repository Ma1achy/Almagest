import { VolumeKind } from '../../../../../../../src/makers/cosmos/galaxy/types';
import { expect, it } from 'vitest';
import { newMapSample, symEigen3 } from '../../../../../../../src/makers/cosmos/galaxy/scene/deformation';
import { buildGalaxyScene } from '../../../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';
import { evaluateDynamicalMerger } from '../../../../../../../src/makers/cosmos/galaxy/sim/merger/sim';
import { SplatArchetype, SplatComponent, metaArchetype, metaComponent } from '../../../../../../../src/makers/cosmos/galaxy/types';
import {
  F,
  PRESETS,
  scenario,
  antennae,
  emitScene,
  emit,
  softplus,
  wordsOf,
  f16,
  quantile,
  axes,
  angleDeg,
  temporal,
  flowStretch,
  placed,
} from './measure';

export function checkRemnants() {
  it('carries young clusters and H II regions along the stream instead of the progenitor disc', () => {
    const angles: number[] = [];
    for (const { map, canon, out } of placed(10)) {
      const w = wordsOf(canon);
      for (let i = 0; i < canon.count; i++) {
        const arch = metaArchetype(w[i * F + 3]!);
        if (arch !== SplatArchetype.HII_NEBULA && arch !== VolumeKind.CLUSTER) continue;
        const c = axes(canon.splats, i);
        if (c.s[0]! < 1.3 * c.s[1]!) continue;
        const px = canon.splats[i * F]!, py = canon.splats[i * F + 1]!, h = 0.01;
        const a = newMapSample(), b = newMapSample();
        map.map(px + h * c.major[0]!, py + h * c.major[1]!, 0, false, a, true);
        map.map(px - h * c.major[0]!, py - h * c.major[1]!, 0, false, b, true);
        const carried = [0, 1, 2].map((k) => a.x[k]! - b.x[k]!);
        if (flowStretch(map, px, py).shear < 0.5) continue;
        const o = axes(out.splats, i);
        angles.push(angleDeg(o.major, carried));
        expect(o.s[0]! / o.s[1]!).toBeCloseTo(c.s[0]! / c.s[1]!, 3);
      }
    }
    console.log(`${angles.length} young regions in sheared flow, median angle to the carried axis ${quantile(angles, 0.5).toFixed(2)} deg`);
    expect(angles.length).toBeGreaterThan(30);
    expect(quantile(angles, 0.9)).toBeLessThan(10);
  });

  it.each([10, 18, 24])('conserves dust mass less what the starburst consumed, and bounds compression (mTime %d)', (mTime) => {
    let before = 0, after = 0, tau0 = 0, tau1 = 0;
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
      // source: Measured late merger filament width growth p99 3.8–7.8× and maximum 8–18× when rounding or blending Jacobians.
      const growth: number[] = [];
      for (const { map, canon, out } of placed(mTime, id)) {
        const w0 = wordsOf(canon), w1 = wordsOf(out);
        for (let i = 0; i < canon.count; i++) {
          if (metaArchetype(w0[i * F + 3]!) !== SplatArchetype.FRACTAL_DUST) continue;
          const t0 = f16(w0[i * F + 14]! & 0xffff), t1 = f16(w1[i * F + 14]! & 0xffff);
          if (t0 <= 1 || t1 <= 1) continue;
          const a = axes(canon.splats, i).s, b = axes(out.splats, i).s;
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
    for (const f of late.flows) {
      if (!f) continue;
      let inner = 0, n = 0;
      for (let ir = 0; ir < 8; ir++) for (let ip = 0; ip < f.nPhi; ip++, n++) inner += f.relax![ir * f.nPhi + ip]!;
      expect(inner / n).toBeGreaterThan(0.9);
    }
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
    const r = temporal(emit(23.9), emit(23.95), emit(24));
    expect(r.speed99).toBeLessThan(0.15);
    expect(r.acc99).toBeLessThan(0.02);
  });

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
    const young = plungeProfile('merger_parallel_tails', 22);
    expect(young.tCoal).toBeLessThan(2);
    expect(young.shells.length).toBe(0);
  });

  it('returns tail light to the remnant as the tails disperse (tidal light fraction only)', () => {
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
}

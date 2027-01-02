import { tidalLight } from '../../scene/tidal-light';
import { expect, it } from 'vitest';
import { newMapSample, symEigen3 } from '../../../../../../../src/makers/cosmos/galaxy/scene/deformation';
import { buildGalaxyScene } from '../../../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';
import { evaluateDynamicalMerger } from '../../../../../../../src/makers/cosmos/galaxy/sim/merger/sim';
import {
  scenario,
  antennae,
  emit,
  temporal,
  meetingAt,
} from './measure';

export function checkRemnants() {
  const dustMsun = (field: ReturnType<typeof meetingAt>['grid']) =>
    [...field.cells.values()].reduce((sum, cell) => sum + cell.dustMassMsun, 0);
  it.each([10, 18, 24])('conserves dust mass less what the starburst consumed (mTime %d)', mTime => {
    const baseline = meetingAt('antennae_merger', 0).grid;
    const { grid, scene } = meetingAt('antennae_merger', mTime);
    const gas = scene.dynamics!.gasFraction;
    const retained = dustMsun(grid) / (dustMsun(baseline) * gas);
    expect(gas).toBeLessThan(1);
    expect(retained).toBeLessThan(1.0 + 1e-3);
    expect(retained).toBeGreaterThan(0.9);
  });

  it('settles the remnant: relaxed stars at rest in the remnant frame, settled dust in a thin central disc', () => {
    const late = evaluateDynamicalMerger(antennae(24));
    for (const f of late.flows) {
      if (!f) continue;
      let inner = 0, n = 0;
      for (let ir = 0; ir < 8; ir++) for (let ip = 0; ip < f.nPhi; ip++, n++) inner += f.relax![ir * f.nPhi + ip]!;
      expect(inner / n).toBeGreaterThan(0.9);
    }
    const { grid, kpcPerUnit } = meetingAt('antennae_merger', 24);
    const covariance = new Float64Array(9), settled = new Float64Array(9);
    let dustMsun = 0, settledDustMsun = 0, occupied = 0;
    for (const [key, cell] of grid.cells) {
      if (!(cell.dustMassMsun > 0)) continue;
      const offset = key.split('/').map((x, i) => (Number(x) + .5) * grid.cellKpc / kpcPerUnit - late.core0[i]!);
      if (Math.hypot(...offset) >= 1.2) continue;
      occupied++;
      dustMsun += cell.dustMassMsun;
      const isSettled = cell.relaxSum > .9 * cell.weight;
      if (isSettled) settledDustMsun += cell.dustMassMsun;
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
        const moment = cell.dustMassMsun * offset[a]! * offset[b]!;
        covariance[a * 3 + b]! += moment;
        if (isSettled) settled[a * 3 + b]! += moment;
      }
    }
    const axisRatio = (moments: Float64Array) => {
      const eigenvalues = new Float64Array(3);
      symEigen3(moments, new Float64Array(9), eigenvalues);
      eigenvalues.sort();
      return Math.sqrt(eigenvalues[0]! / eigenvalues[2]!);
    };
    expect(occupied).toBeGreaterThan(500);
    expect(settledDustMsun).toBeGreaterThan(dustMsun / 2);
    expect(axisRatio(settled)).toBeLessThan(0.3);
    expect(axisRatio(settled)).toBeLessThan(axisRatio(covariance));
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
        const light = tidalLight(buildGalaxyScene(scenario(id, t)));
        return light.tidal / light.all;
      };
      const a = tail(12), b = tail(24);
      console.log(`${id}: tidal light fraction ${a.toFixed(3)} at mTime 12, ${b.toFixed(3)} at mTime 24`);
      expect(b).toBeLessThan(0.8 * a);
    }
  });
}

/**
 * `mergerLit` (ADR 0131): mergers by the literature, measured on the CPU twin. A minor satellite
 * keeps its stars on its first infall; tidal tails are thin; tidal dwarfs are bluer; and Toomre's
 * prograde/retrograde contrast holds with the flag on.
 */
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Params } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { CpuMerger } from '../../src/fallback/merger';
import { MERGER_SLOTS, runMergerSprites } from '../../src/fallback/kernels/merger-sprites';
import { INSTANCE_LAYOUT } from '../../src/marks/instance';
import { Cls } from '../../src/model/classes';
import {
  DWARF_TINT,
  NO_DWARF,
  dwarfIds,
  mergerFraming,
  mergerViewUniform,
} from '../../src/model/merger';
import { blendCores, litHaloShare, snapSelect, SAT_HALO_EXCESS } from '../../src/sim/merger';
import { tailShapes } from './support/tail-shape';
import { GoldenNode } from '../golden/compare/node';

const node = new GoldenNode(resolve(import.meta.dirname, '../..'));
const cpu = (P: Params) => new CpuMerger(P, node.cpu.meta, node.referenceOptions(P, 1).merger);

describe('mergerLit mergers', () => {
  it('strips a satellite’s halo a step a pericentre: the excess halves at each', () => {
    // a separation that closes, opens, closes and opens: two pericentres
    const seps = [5, 3, 1, 3, 5, 3, 1.2, 3, 5];
    const pos = new Float64Array(seps.length * 6);
    seps.forEach((d, k) => (pos[k * 6 + 3] = d));
    const { w, n } = litHaloShare(pos, seps.length, 0);
    expect(n).toBe(2);
    const E = SAT_HALO_EXCESS;
    expect(w[0]).toBeCloseTo(1, 6);
    expect(w[4]).toBeCloseTo((1 + E / 2) / (1 + E), 6);
    expect(w[8]).toBeCloseTo((1 + E / 4) / (1 + E), 6);
  });

  it('keeps a minor satellite’s stars through its first passage, tails only after (Peñarrubia et al. 2008)', () => {
    /** the satellite's share beyond 2 of its radii at each pericentre, and at the horizon */
    const run = (mergerLit: number) => {
      const P = presetParams('Merger: minor, a stream', 1, {
        orbitAuto: 1,
        mergeAuto: 1,
        mergerLit,
        mTime: 1,
        mStage: 8,
        mHorizon: 30,
      });
      const m = cpu(P);
      const D = m.scene.desc;
      const n0 = D.n[0];
      const n1 = D.n[1];
      const r1 = D.gals[1].rmax;
      const rows: { sep: number; far: number }[] = [];
      const ts: number[] = [];
      for (let t = 0; t < 1; t += 0.02) ts.push(t);
      for (let t = 1.0005; t <= 30; t += 0.1) ts.push(t);
      for (const t of ts) {
        const sel = snapSelect(D.track, t);
        const [c0, c1] = blendCores(D.track, sel);
        const cur = m.stars.blend(sel);
        let far = 0;
        for (let i = n0; i < n0 + n1; i++)
          if (
            Math.hypot(
              (cur[i * 4] ?? 0) - c1[0],
              (cur[i * 4 + 1] ?? 0) - c1[1],
              (cur[i * 4 + 2] ?? 0) - c1[2],
            ) >
            2 * r1
          )
            far++;
        rows.push({
          sep: Math.hypot(c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]),
          far: far / n1,
        });
      }
      const peris: number[] = [];
      for (let j = 1; j < rows.length - 1; j++) {
        const a = rows[j - 1];
        const b = rows[j];
        const c = rows[j + 1];
        if (a && b && c && b.sep < a.sep && b.sep <= c.sep) peris.push(b.far);
      }
      return { peris, end: rows[rows.length - 1]?.far ?? 0 };
    };
    const lit = run(1);
    const v21 = run(0);
    expect(lit.peris.length).toBeGreaterThanOrEqual(2);
    // v21's satellite loses a tenth of its stars by its first pericentre; with the flag none
    expect(v21.peris[0]).toBeGreaterThan(0.08);
    expect(lit.peris[0]).toBeLessThan(0.01);
    expect(lit.peris[1]).toBeLessThan(0.02);
    // and its tails come after, as the halo runs down
    expect(lit.end).toBeGreaterThan(0.1);
  }, 900000);

  it('draws tidal tails at most 0.2 of their length wide (research doc §4.2)', () => {
    const ratios: number[] = [];
    for (const preset of ['Merger: the Mice', 'Merger: long tails'])
      for (const seed of [1, 7]) {
        const P = presetParams(preset, seed, {
          orbitAuto: 1,
          mergeAuto: 1,
          mergerLit: 1,
          mTime: 3,
        });
        const m = cpu(P);
        const fr = mergerFraming(m.scene, 1, m.frames);
        const cur = m.stars.blend(fr.sel);
        for (const g of [0, 1] as const)
          for (const t of tailShapes(m.scene.desc, cur, fr.cores[g], g))
            if (t.n >= 150) ratios.push(t.ratio);
      }
    // every populated tail, and the tails are there
    expect(ratios.length).toBeGreaterThanOrEqual(6);
    for (const r of ratios) expect(r).toBeLessThanOrEqual(0.2);
    expect(Math.min(...ratios)).toBeGreaterThan(0.05);
  }, 900000);

  it('tints a tidal dwarf’s knots bluer than its parent, and only with the flag (Kaviraj et al. 2012)', () => {
    const tints = (mergerLit: number) => {
      const P = presetParams('Merger: long tails', 7, {
        orbitAuto: 1,
        mergeAuto: 1,
        mergerLit,
        mTime: 0.7,
      });
      const m = cpu(P);
      const fr = mergerFraming(m.scene, 1, m.frames);
      const mv = mergerViewUniform(m.scene, fr, 1);
      const c = runMergerSprites(
        mv,
        m.stars.blend(fr.sel),
        m.stars.ic,
        m.scene.pool,
        m.scene.dotBase,
      );
      const W = INSTANCE_LAYOUT.size / 4;
      const ids = dwarfIds(m.scene.desc, m.scene.hot).filter((i) => i !== NO_DWARF);
      const seen = new Set<number>();
      for (const i of ids)
        for (let s = 0; s < MERGER_SLOTS; s++) {
          const slot = i * MERGER_SLOTS + s;
          if (c.classes[slot] === Cls.knot) seen.add(Math.floor((c.f32[slot * W + 3] ?? 0) * 0.5));
        }
      return { tint: mv.dwarf_tint, seen: [...seen] };
    };
    const lit = tints(1);
    expect(lit.tint).toBe(DWARF_TINT);
    expect(lit.seen).toEqual([DWARF_TINT]);
    const off = tints(0);
    expect(off.tint).toBe(0);
    expect(off.seen).toEqual([0]);
  }, 300000);

  it('keeps Toomre’s contrast with the flag on: tails from a prograde disc, a plume from a retrograde one', () => {
    const far = (spin: number, mergerLit = 1) => {
      const P = presetParams('Merger: the Mice', 1, {
        orbitAuto: 1,
        mergeAuto: 1,
        mergerLit,
        mTime: 3,
        mSpin1: spin,
        mSpin2: spin,
      });
      const m = cpu(P);
      const fr = mergerFraming(m.scene, 1, m.frames);
      const cur = m.stars.blend(fr.sel);
      const D = m.scene.desc;
      const c = fr.cores[0];
      const r = D.gals[0].rmax;
      let k = 0;
      for (let i = 0; i < D.n[0]; i++)
        if (
          Math.hypot(
            (cur[i * 4] ?? 0) - c[0],
            (cur[i * 4 + 1] ?? 0) - c[1],
            (cur[i * 4 + 2] ?? 0) - c[2],
          ) >
          1.5 * r
        )
          k++;
      return k / D.n[0];
    };
    // the page's bound orbit (orbitAuto): at mTime 3 part of each tail has fallen back
    const pro = far(0);
    const retro = far(180);
    const pro0 = far(0, 0);
    expect(pro).toBeGreaterThan(0.06);
    expect(retro).toBeLessThan(pro / 3);
    expect(Math.abs(pro - pro0)).toBeLessThan(0.03);
  }, 300000);
});

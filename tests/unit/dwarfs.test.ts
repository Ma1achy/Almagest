/**
 * Tidal dwarfs (`orbitAuto`, ADR 0124): three stars per disc galaxy may seed one, so a tail has at
 * most three; the rest of the debris is the same marks with or without them.
 */
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { CpuMerger } from '../../src/fallback/merger';
import { MERGER_SLOTS, runMergerSprites } from '../../src/fallback/kernels/merger-sprites';
import {
  DWARFS_PER_GALAXY,
  NO_DWARF,
  mergerFraming,
  mergerViewUniform,
} from '../../src/model/merger';
import { GoldenNode } from '../golden/compare/node';

const node = new GoldenNode(resolve(import.meta.dirname, '../..'));

const build = (name: string, seed: number, extra = {}) => {
  const P = presetParams(name, seed, { mergeAuto: 1, orbitAuto: 1, ...extra });
  const m = new CpuMerger(P, node.cpu.meta, node.referenceOptions(P, 1).merger);
  return m;
};

const ids = (mv: Record<string, number | readonly number[]>) =>
  Array.from({ length: 16 }, (_, k) => k).map((k) => mv[`dw${String(k)}`] as number);

describe('tidal dwarfs, eight seeds per galaxy', () => {
  const m = build('Merger: long tails', 2);
  m.scene.P.mTime = 0.7;
  const fr = mergerFraming(m.scene, 1, m.frames);
  const mv = mergerViewUniform(m.scene, fr, 1);
  const D = m.scene.desc;

  it('names eight stars per galaxy, each in its own galaxy', () => {
    const v = ids(mv);
    for (let g = 0; g < 2; g++) {
      const own = v.slice(g * DWARFS_PER_GALAXY, (g + 1) * DWARFS_PER_GALAXY);
      expect(own.length).toBe(DWARFS_PER_GALAXY);
      for (const id of own) {
        if (id === NO_DWARF) continue;
        expect(id).toBeGreaterThanOrEqual(g === 0 ? 0 : D.n[0]);
        expect(id).toBeLessThan(g === 0 ? D.n[0] : D.total);
      }
      expect(own.filter((x) => x !== NO_DWARF).length).toBeGreaterThan(0);
    }
  });

  it('leaves every other star’s marks as they are without the dwarfs', () => {
    mv.keep_dots = 1;
    const cur = m.stars.blend(fr.sel);
    const run = (u: typeof mv) =>
      runMergerSprites(u, cur, m.stars.ic, m.scene.pool, m.scene.dotBase);
    const withDwarfs = run(mv);
    const none = { ...mv };
    for (let k = 0; k < 16; k++) none[`dw${String(k)}`] = NO_DWARF;
    const without = run(none);
    const seeds = new Set(ids(mv));
    let differing = 0;
    for (let i = 0; i < D.total; i++) {
      let same = true;
      for (let s = 0; s < MERGER_SLOTS; s++)
        if (withDwarfs.classes[i * MERGER_SLOTS + s] !== without.classes[i * MERGER_SLOTS + s])
          same = false;
      if (!same) {
        differing++;
        expect(seeds.has(i)).toBe(true);
      }
    }
    expect(differing).toBeLessThanOrEqual(6);
  });

  it('has none with orbitAuto at 0, or for an elliptical', () => {
    const off = build('Merger: long tails', 2, { orbitAuto: 0 });
    const u = mergerViewUniform(off.scene, mergerFraming(off.scene, 1, off.frames), 1);
    expect(ids(u).every((x) => x === NO_DWARF)).toBe(true);
    expect(u.mauto).toBe(1);
    const dry = build('Merger: dry (two ellipticals)', 3);
    const d = mergerViewUniform(dry.scene, mergerFraming(dry.scene, 1, dry.frames), 1);
    expect(ids(d).every((x) => x === NO_DWARF)).toBe(true);
  });
});

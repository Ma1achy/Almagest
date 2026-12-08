/**
 * Dwarfs per tail (`orbitAuto`, ADR 0124): a galaxy offers eight seeds and a tail keeps the first
 * three of its own that are in it, so a real tail gets one to three.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { CpuMerger } from '../../src/fallback/merger';
import { MERGER_SLOTS, runMergerSprites } from '../../src/fallback/kernels/merger-sprites';
import { NO_DWARF, mergerFraming, mergerViewUniform } from '../../src/model/merger';
import { GoldenNode } from '../golden/compare/node';

const node = new GoldenNode(resolve(import.meta.dirname, '../..'));
const PRESETS = [
  'Merger: the Mice',
  'Merger: long tails',
  'Merger: minor, a stream',
  'Merger: spiral meets elliptical',
  'Merger: polar collision',
  'Merger: three-armed pair',
];

describe('dwarfs per tail', () => {
  it('gives every real tail one to three', () => {
    const hist = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    const rows: string[] = [];
    let tails = 0;
    for (const name of PRESETS)
      for (const seed of [1, 2, 3])
        for (const t of [0.5, 0.7, 0.9]) {
          const P = presetParams(name, seed, { mergeAuto: 1, orbitAuto: 1, mTime: t });
          const m = new CpuMerger(P, node.cpu.meta, node.referenceOptions(P, 1).merger);
          const fr = mergerFraming(m.scene, 1, m.frames);
          const mv = mergerViewUniform(m.scene, fr, 1);
          mv.keep_dots = 1;
          const cur = m.stars.blend(fr.sel);
          const D = m.scene.desc;
          const run = (u: typeof mv) =>
            runMergerSprites(u, cur, m.stars.ic, m.scene.pool, m.scene.dotBase);
          const a = run(mv);
          const none = { ...mv };
          for (let k = 0; k < 16; k++) none[`dw${String(k)}`] = NO_DWARF;
          const b = run(none);
          for (let g = 0; g < 2; g++) {
            const lo = g === 0 ? 0 : D.n[0];
            const hi = g === 0 ? D.n[0] : D.total;
            const G = D.gals[g as 0 | 1];
            const c = fr.cores[g as 0 | 1];
            let tail = 0;
            let dw = 0;
            for (let i = lo; i < hi; i++) {
              const d = Math.hypot(
                (cur[i * 4] ?? 0) - c[0],
                (cur[i * 4 + 1] ?? 0) - c[1],
                (cur[i * 4 + 2] ?? 0) - c[2],
              );
              if (d > 1.15 * G.rmax) tail++;
              for (let s = 0; s < MERGER_SLOTS; s++)
                if (a.classes[i * MERGER_SLOTS + s] !== b.classes[i * MERGER_SLOTS + s]) {
                  dw++;
                  break;
                }
            }
            if (tail < 100 || G.type === 'elliptical') continue;
            tails++;
            hist[Math.min(dw, 8)] = (hist[Math.min(dw, 8)] ?? 0) + 1;
            rows.push(
              `${name} s${String(seed)} t${String(t)} g${String(g)} tail ${String(tail)} dwarfs ${String(dw)}`,
            );
          }
        }
    if (process.env.DWARF_OUT)
      writeFileSync(process.env.DWARF_OUT, rows.join('\n') + '\n' + hist.join(',') + '\n');
    expect(tails).toBeGreaterThan(40);
    expect(hist[0]).toBe(0);
    expect(hist.slice(4).every((x) => x === 0)).toBe(true);
  }, 600000);
});

import { describe, it, expect } from 'vitest';
import { stretchThin, TEAR, torn, sceneLines } from '../../../../../src/engine/render/drawn/lines/galaxy/tide';
import { generateProceduralSplats } from '../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { findScenario } from '../../../../../src/makers/cosmos/galaxy/presets/index';
import { sheets } from './art';
import { dotWidth, firstDot } from '../../../../../src/engine/render/drawn/lines/dots';
import { InkPage } from '../../../../../src/engine/render/drawn/page/index';
import { compose, MODES } from '../../../../../src/engine/render/drawn/marks/paper';
import { drawnShader } from '../../../../../src/engine/render/drawn/records';
import { SLIPPED } from '../../../../../src/engine/render/drawn/lines/galaxy/plates';

describe('under a tide', () => {
  const line = { at: Float32Array.from(Array.from({ length: 21 }, (_, i) => [i / 10, 0, 0]).flat()), id: 5, k: 0, w: 1, a: 1, role: 'arm' as const, taper: true, stretch: false };
  it(
    'thins a stroke that is stretched and tears one that is stretched too far',
    () => {
      expect(stretchThin(1)).toBe(1);
      expect(stretchThin(TEAR)).toBeCloseTo(.15);
      const same = torn(line, p => p, 1);
      expect(same).toHaveLength(1);
      expect([...same[0]!.thin!].every(v => v === 1)).toBe(true);
      const wide = torn(line, ([x, y, z]) => [1.4 * x, y, z], 1);
      expect(wide).toHaveLength(1);
      expect(wide[0]!.thin![9]).toBeCloseTo(stretchThin(1.4), 5);
      const apart = torn(line, ([x, y, z]) => [x > 1 ? x + 3 : x, y, z], 1);
      expect(apart).toHaveLength(2);
      expect(torn(line, ([x, y, z]) => [3 * x, y, z], 1)).toHaveLength(0);
    }
  );
  it('joins no two pieces of a tail that the tide took out apart', () => {
    const g = generateProceduralSplats(structuredClone(findScenario('merger_three_arm').params)),
      tails = sceneLines(g.structureCtx.params, g.galaxies!.map(x => x.ctx), sheets, true).ribbons.filter(r => r.role === 'tail'),
      steps = tails.map(r => Array.from(
        { length: r.at.length / 3 - 1 },
        (_, i) => Math.hypot(r.at[3 * i + 3]! - r.at[3 * i]!, r.at[3 * i + 4]! - r.at[3 * i + 1]!, r.at[3 * i + 5]! - r.at[3 * i + 2]!)
      ).sort((a, b) => a - b));
    expect(tails.length).toBeGreaterThan(0); expect(Math.max(...steps.map(d => d.at(-1)! / d[d.length >> 1]!))).toBeLessThan(6);
  }, 60000);
  it('gives both galaxies of a merger their lines, in their own places', () => { const p = structuredClone(findScenario('antennae_merger').params),
    g = generateProceduralSplats(p);
  expect(g.galaxies!.length).toBe(2);
  const f = sceneLines(g.structureCtx.params, g.galaxies!.map(x => x.ctx), sheets, true), arms = f.ribbons.filter(r => r.role === 'arm' || r.role === 'arm-fibre');
  expect(arms.length).toBeGreaterThan(4);
  expect(f.ribbons.every(r => r.at.every(Number.isFinite))).toBe(true);
    for (const q of g.galaxies!) expect(arms.some(r => Math.hypot(...[0, 1, 2].map(c => r.at[c]! - q.place.centre[c]!)) < 1.2 * q.place.scale)).toBe(true); }, 120000);
});

describe('the first engine\'s dots', () => {
  it(
    'has its sizes: 2.6 to 4.2 of a page of 800 for a dot, old stars finer, young ones larger',
    () => {
      expect(dotWidth(4)).toBeCloseTo(1.25 * 2.0592, 3);
      expect(dotWidth(60)).toBeCloseTo(1.25 * 3.366, 3);
      const mean = (part: number, young: boolean) => {
        let s = 0, n = 0;
        for (let i = 0; i < 4000; i++) { const d = firstDot(i * 7919, part, young, 1, 8, .5); if (!d.form) { s += d.size; n++; } }
        return s / n;
      };
      expect(mean(0, false)).toBeLessThan(mean(4, false));
      expect(mean(4, true)).toBeCloseTo(1.3 * mean(4, false), 5);
    }
  );
  it(
    'mixes drawn stars in as it did, and deals by chance',
    () => {
      let stars = 0, knots = 0, early = 0;
      const n = 20000;
      for (let i = 0; i < n; i++) { const d = firstDot(i * 7919, 4, true, 1, 8, .5); if (d.form === 2) stars++; if (d.form === 1) knots++; if (d.order < .1) early++; }
      expect(stars / n).toBeGreaterThan(.24);
      expect(stars / n).toBeLessThan(.31);
      expect(knots / n).toBeGreaterThan(.03);
      expect(knots / n).toBeLessThan(.06);
      expect(early / n).toBeCloseTo(.1, 1);
      let halo = 0;
      for (let i = 0; i < 2000; i++) halo += Number(firstDot(i, 1, false, 2, 8, .5).form);
      expect(halo).toBe(0);
    }
  );
});

describe('slipped plates', () => {
  it('stand out of register beside the ink, the same in the shader, and leave the page alone when off', () => {
    const page = new InkPage(80, 80),
      paper = { w: 1, h: 1, rgb: Uint8Array.of(255, 255, 255) };
    for (let y = 30; y < 50; y++) for (let x = 30; x < 50; x++) page.ink.set([.11, .1, .1, 1], 4 * (y * 80 + x));
    const off = compose(page, MODES.ink, paper),
      big = new InkPage(800, 800);
    big.ink.set([.11, .1, .1, 1], 4 * (400 * 800 + 400));
    const on = compose(big, MODES.ink, paper, 1, undefined, true),
      at = (x: number, y: number) => [...on.subarray(3 * (y * 800 + x), 3 * (y * 800 + x) + 3)],
      field = MODES.ink.field.map(v => Math.round(255 * v));
    expect([...off.subarray(0, 3)]).toEqual(field);
    expect(at(403, 401)[1]!).toBeLessThan(field[1]!);
    expect(at(420, 420)).toEqual(field);
    const text = drawnShader('page');
    for (const s of SLIPPED) { for (const v of s.ink) expect(text).toContain(String(v || '0.0')); expect(text).toContain(String(s.gain)); }
  });
});

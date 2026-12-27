import { expect, it } from 'vitest';
import { generateProceduralSplats, PRESETS } from '../../../../../../src/makers/galaxy/presets/procedural/index';
import { epicycle } from '../../../../../../src/makers/galaxy/physics/stars/young';
import { armDepth } from '../../../../../../src/makers/galaxy/subsystems/stars/stellar-pattern';

it('follows an epicycle as its equations of motion do', () => {
  const om = 1.05, ka = 1.56, u = .3, v = -.2, end = 6.3, n = 60000, h = end / n;
  // Hill's equations: x radial, y forward.
  let x = 0, y = 0, a = u, b = v;
  for (let i = 0; i < n; i++) {
    const am = a + h / 2 * (2 * om * b + (4 * om * om - ka * ka) * x), bm = b - h / 2 * 2 * om * a;
    x += h * am; y += h * bm;
    a += h * (2 * om * bm + (4 * om * om - ka * ka) * x); b -= h * 2 * om * am;
  }
  const [r, f] = epicycle(om, ka, u, v, end);
  expect(r).toBeCloseTo(x, 3);
  expect(f).toBeCloseTo(y, 3);
});

it('leaves the skirt of older stars downstream of the knots', () => {
  const ctx = generateProceduralSplats({ ...PRESETS.spiral!, generator: 'measured' }).structureCtx, rows = ctx.young!;
  const light = [0, 0], turn: number[][] = [[], []];
  // Phase of the two-armed part of each age's light inside corotation (1.0-1.5 scene units).
  for (const c of [0, 1]) {
    for (let k = 0; k < 5; k++) {
      let re = 0, im = 0;
      for (let i = 0; i < rows.length; i += 5) {
        const r = Math.hypot(rows[i]!, rows[i + 1]!), w = rows[i + 3 + c]!;
        if (!k) light[c]! += w;
        if (Math.abs(r - 1 - .1 * k) > .05) continue;
        const p = 2 * Math.atan2(rows[i + 1]!, rows[i]!); re += w * Math.cos(p); im += w * Math.sin(p);
      }
      turn[c]!.push(Math.atan2(im, re) / 2);
    }
    expect(light[c]).toBeCloseTo(1, 4);
  }
  const ahead = turn[0]!.map((p, k) => { const d = turn[1]![k]! - p; return -ctx.winding * (d - Math.PI * Math.round(d / Math.PI)); });
  ahead.forEach(d => expect(d).toBeGreaterThan(.02));
});

it('gives the old stars the measured arm contrast', () => {
  const ratio = (s: number) => (1 + s * (1 / .367425 - 1)) / (1 + s * (Math.exp(-3) / .367425 - 1));
  expect(ratio(armDepth(.62, 0))).toBeCloseTo(1.32, 1);
  expect(ratio(armDepth(1, 0))).toBeGreaterThan(1.8);
  expect(ratio(armDepth(1, 0))).toBeLessThan(3);
});

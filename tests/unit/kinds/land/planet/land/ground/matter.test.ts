import { describe, expect, it } from 'vitest';
import { GROUND_CELL_M, WIDEST_M, groundEye, groundRows, type GroundPlace } from '../../../../../../../src/engine/render/matter/surface/ground';
import { DRY } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { SUBSTANCES as SOILS, type Substance } from '../../../../../../../src/makers/land/planet-sites/land/spectra';
import { groundProbe, MARS, R, type V3 } from './matter';

const { run } = groundProbe(DRY, MARS);
const unit = (v: readonly number[]): V3 => { const l = Math.hypot(...v); return [v[0]! / l, v[1]! / l, v[2]! / l]; };

describe('the rows of a ground', () => {
  it('has one for every soil its pages can name, the same for the same world, others for another', () => {
    const a = groundRows(DRY, MARS); expect(a).toHaveLength(DRY.length + 2); expect(a.every(r => r)).toBe(true); expect(groundRows(DRY, MARS)).toEqual(a); expect(groundRows(DRY, { ...MARS, seed: 8 })).not.toEqual(a);
    expect(groundRows(['shade'], MARS)[0]).toBeNull();
    const all = (Object.keys(SOILS) as Substance[]).filter(x => x !== 'shade'); groundRows(all, MARS).forEach((r, i) => expect(r, all[i] ?? 'more').not.toBeNull());
  });
  it('grows nothing where no rain falls, and has ripples only where there is air', () => {
    for (const r of groundRows(DRY, MARS)) { expect(r!.answers.life).toBe(0); expect(r!.answers.water).toBe(0); }
    const ripple = (w: GroundPlace) => groundRows(DRY, w)[DRY.indexOf('dark sand')]!.own[4]!; expect(ripple({ ...MARS, air: false })).toBe(0); expect(ripple({ ...MARS, gravity: 1.5 })).toBeGreaterThan(ripple(MARS));
  });
});

describe('on the ground', () => {
  const n0 = unit([.31, -.52, .79]), a = unit([n0[1], -n0[0], 0]), b: V3 = [n0[1] * a[2] - n0[2] * a[1], n0[2] * a[0] - n0[0] * a[2], n0[0] * a[1] - n0[1] * a[0]];
  const place = (x: number, y: number) => unit(n0.map((v, k) => v + (x * a[k]! + y * b[k]!) / R));
  const look = (e: V3, at: V3[], aboveM = 2, pixelRad = .0005) => run(at.length, at.flatMap(p => [...p.map((x, k) => x - e[k]!), 0]), `var l: Lie; l.sent = vec3f(0.1); l.soils[0] = 0.4; l.soils[3] = 0.6; let q = ground_near(l, given[i].xyz); put(o, q.sent); put(o + 3u, q.grain); put(o + 6u, q.sand); out[o + 9u] = q.spread;`, 10, groundEye(e, R, 0, MARS), e, aboveM, pixelRad);
  it('lies still when the eye moves, also over the border of a cube', () => {
    const at = Array.from({ length: 160 }, (_, i) => place(i * .71 % 6, i * .31 % 5)), one = look(place(0, 0), at), two = look(place(1.3, -.9), at); let worst = 0;
    at.forEach((_, i) => { worst = Math.max(worst, Math.abs(one[10 * i]! - two[10 * i]!)); }); expect(at.filter((_, i) => Math.abs(one[10 * i]! - two[10 * i]!) > .02).length, `worst ${worst}`).toBeLessThan(8);
    const k = Math.floor(n0[0] * R / GROUND_CELL_M), step = (k * GROUND_CELL_M - n0[0] * R) / (a[0] || 1), over = Array.from({ length: 120 }, (_, i) => place(step + (i % 12 - 6) * .8, Math.floor(i / 12) * .6)), c1 = groundEye(place(step - 1, 2), R, 0, MARS), c2 = groundEye(place(step + 1, 2), R, 0, MARS);
    expect([...new Int32Array(c1.buffer, 0, 3)]).not.toEqual([...new Int32Array(c2.buffer, 0, 3)]);
    const aboveM = 1000;
    const footprintM = .001;
    const l1 = look(place(step - 1, 2), over, aboveM, footprintM / aboveM);
    const l2 = look(place(step + 1, 2), over, aboveM, footprintM / aboveM);
    expect(over.filter((_, i) => Math.abs(l1[10 * i]! - l2[10 * i]!) > .03).length).toBeLessThan(10);
    expect(over.some((_, i) => Math.abs(l1[10 * i]! - .1) > .03)).toBe(true);
  });
  it.each([['snow', [.85, .87, .9]], ['sulphur', [.7, .6, .15]], ['red dust', [.3, .13, .05]], ['moss', [.05, .12, .03]]])('keeps the colour of ground that a maker painted, and lets its grains differ: %s', (_, c) => {
    const at = Array.from({ length: 300 }, (_, i) => place(i * .71 % 6, i * .31 % 5)), out = run(at.length, at.flatMap(p => [...p.map((x, k) => x - n0[k]!), 0]), `var l: Lie; l.sent = vec3f(${c.map(x => x.toFixed(3)).join(', ')}); l.soils[3] = 1.0; let q = ground_near(l, given[i].xyz); put(o, q.sent); put(o + 3u, q.grain);`, 10, groundEye(n0, R, 0, MARS), n0);
    const mean = [0, 1, 2].map(k => at.reduce((a, _, i) => a + out[10 * i + k]! / at.length, 0)), spread = Math.sqrt(at.reduce((a, _, i) => a + (out[10 * i]! / mean[0]! - 1) ** 2 / at.length, 0));
    console.log(`painted ${c.join(' ')}: near by ${mean.map(x => x.toFixed(3)).join(' ')}, grains differ by ${spread.toFixed(3)}`); mean.forEach((x, k) => expect(Math.abs(x / c[k]! - 1)).toBeLessThan(.15)); expect(spread).toBeGreaterThan(.02);
  });
  it('is what the pages say where a pixel is too wide for it, and on any other ball', () => {
    const e = place(0, 0), out = look(e, [place(0, 0), place(5, 3)], WIDEST_M / .0005 * 1.01); for (const i of [0, 1]) { expect([...out.subarray(10 * i, 10 * i + 3)].every(x => Math.abs(x - .1) < 1e-7)).toBe(true); expect([...out.subarray(10 * i + 3, 10 * i + 9)]).toEqual([0, 0, 0, 1, 1, 1]); }
    const other = run(1, [0, 0, 0, 0], 'var l: Lie; l.sent = vec3f(0.1); l.soils[0] = 1.0; let q = ground_near(l, given[i].xyz); put(o, q.sent); put(o + 3u, q.sand);', 6, groundEye(e, R, -1, MARS), e); expect([...other].map(x => +x.toFixed(6))).toEqual([.1, .1, .1, 1, 1, 1]);
  });
  it('keeps spectral reflectance bounded and independent of cavity openness, and conserves footprint radiance through LOD', () => {
    const at = Array.from({ length: 400 }, (_, i) => place(((i % 20) - 10) * 4.7, (Math.floor(i / 20) - 10) * 4.9));
    const sampleRadiosity = (aboveM: number) => {
      const out = run(
        at.length,
        at.flatMap(p => [...p.map((x, k) => x - n0[k]!), 0]),
        `var l: Lie; l.sent = vec3f(0.32, 0.24, 0.16); l.soils[3] = 1.0;
         let q = ground_near(l, given[i].xyz);
         put(o, q.sent); out[o + 3u] = q.open; out[o + 4u] = q.mean_open;`,
        6,
        groundEye(n0, R, 0, MARS),
        n0,
        aboveM,
      );
      let rMean = 0, openMean = 0, openSq = 0, skyRadMean = 0, whiteFurnaceMaxErr = 0, maxSent = 0;
      for (let i = 0; i < at.length; i++) {
        const sentR = out[6 * i]!;
        const sentG = out[6 * i + 1]!;
        const sentB = out[6 * i + 2]!;
        const open = out[6 * i + 3]!;
        maxSent = Math.max(maxSent, sentR, sentG, sentB);
        expect(sentR).toBeGreaterThanOrEqual(0);
        expect(sentR).toBeLessThanOrEqual(1);
        expect(open).toBeGreaterThanOrEqual(0);
        expect(open).toBeLessThanOrEqual(1);
        rMean += sentR / at.length;
        openMean += open / at.length;
        openSq += (open * open) / at.length;
        const cavitySky = open / Math.max(1 - (1 - open) * sentR, 1e-3);
        skyRadMean += (sentR * cavitySky) / at.length;
        const white = open / Math.max(1 - (1 - open) * 0.999, 1e-3);
        whiteFurnaceMaxErr = Math.max(whiteFurnaceMaxErr, Math.abs(white - 1));
      }
      return { rMean, openMean, openSpread: Math.sqrt(Math.max(openSq - openMean * openMean, 0)), skyRadMean, whiteFurnaceMaxErr, maxSent };
    };
    const near = sampleRadiosity(2);
    const mid = sampleRadiosity(2000);
    const far = sampleRadiosity(WIDEST_M / 0.0005 * 1.2);
    const soilLook = run(
      at.length,
      at.flatMap((_, i) => [(i % 20) * 0.71, Math.floor(i / 20) * 0.73, 0, 0.002]),
      `let g = given[i]; var r = unpack_material(3u); r.seed += 5u;
       let lk = ground_soil(3u, r, g.xyz, vec3f(0.0, 0.0, 1.0), g.w);
       put(o, lk.tint); out[o + 3u] = lk.open;`,
      4,
      groundEye(n0, R, 0, MARS),
      n0,
      2,
    );
    let maxTint = 0, lowOpenMeanTint = 0, lowOpenN = 0, hiOpenMeanTint = 0, hiOpenN = 0;
    for (let i = 0; i < at.length; i++) {
      const t = soilLook[4 * i]!;
      const op = soilLook[4 * i + 3]!;
      maxTint = Math.max(maxTint, t);
      if (op < 0.75) { lowOpenMeanTint += t; lowOpenN++; } else if (op > 0.92) { hiOpenMeanTint += t; hiOpenN++; }
    }
    expect(near.maxSent).toBeLessThanOrEqual(1);
    expect(maxTint).toBeLessThan(3.0);
    if (lowOpenN > 5 && hiOpenN > 5) {
      const ratio = (lowOpenMeanTint / lowOpenN) / (hiOpenMeanTint / hiOpenN);
      expect(ratio).toBeGreaterThan(0.85);
    }
    expect(near.openSpread).toBeGreaterThan(0.01);
    expect(near.whiteFurnaceMaxErr).toBeLessThan(0.01);
    expect(Math.abs(near.rMean / far.rMean - 1)).toBeLessThan(0.08);
    expect(Math.abs(near.openMean - far.openMean)).toBeLessThan(0.08);
    expect(Math.abs(near.skyRadMean / far.skyRadMean - 1)).toBeLessThan(0.08);
    expect(Math.abs(mid.skyRadMean / far.skyRadMean - 1)).toBeLessThan(0.08);
  });
});

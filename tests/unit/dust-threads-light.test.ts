import { afterEach, describe, expect, it } from 'vitest';
import field from '../../src/shaders/photometric/dust-field.wgsl?raw';
import jitter from '../../src/shaders/photometric/dust-volume-jitter.wgsl?raw';
import dense from '../../src/shaders/photometric/volume/sample/dense.wgsl?raw';
import { DV_ACC_FRAMES, dvJitter, dvRay } from '../../src/photometric/dust-volume';
import { fastField, lagOut } from '../../src/photometric/physics/dust/fast-field';
import { dustMean, LANE_LAYER_PC, LANE_SPREAD, LANE_THICK } from '../../src/photometric/physics/dust/gamer';
import { sceneDust } from '../../src/photometric/physics/gas/birthplace';
import { findScenario, withGenerator } from '../../src/photometric/presets';
import { generateProceduralSplats } from '../../src/photometric/procedural';

const breathe = () => new Promise<void>(done => { setTimeout(done); });
afterEach(breathe);
const H = 90, S = 300, TOP = 2.6 * H, TAUS = [.3, 1, 3];
const between = (h: number, a: number, b: number) => .5 * (Math.tanh(b / h) - Math.tanh(a / h)), above = between(S, TOP, 1e6);

describe('light through dust whose threads a pixel cannot show', () => {
  it.each(['barred', 'spiral'])('is the mean of the light through them, blurred and at rest: %s', async id => {
    const ctx = generateProceduralSplats(withGenerator(findScenario(id)!.params, 'measured')).structureCtx, k = ctx.gas!.kpcPerUnit, dust = sceneDust(ctx), at = fastField(dust), pc = 1 / (1000 * k);
    /** Light of stars mixed into a layer seen from above, for each depth; `mend`: with the depth kept for what the footprint blurs. */
    const ray = (x: number, y: number, wide: number, step: number, jit: number, mend: boolean, out: number[], w: number) => {
      const n = Math.round(2 * TOP / step), d = 2 * TOP / n, mid = dust.plane(x, y), t = [0, 0, 0], l = [above, above, above];
      for (let i = 0; i < n; i++) {
        const a = TOP - i * d, phi = at(x, y, mid + (a - jit * d) * pc, wide * pc), share = between(H, a - d, a), glow = between(S, a - d, a);
        for (let q = 0; q < 3; q++) { const dt = TAUS[q]! * phi * share * (mend ? dustMean(lagOut.lost, TAUS[q]!, .907 * H) : 1); l[q]! += Math.exp(-t[q]!) * glow * (dt > 1e-6 ? -Math.expm1(-dt) / dt : 1); t[q]! += dt; }
      }
      for (let q = 0; q < 3; q++) out[q]! += w * (l[q]! + Math.exp(-t[q]!) * above);
    };
    let s = 17; const r = () => (s = s * 16807 % 2147483647) / 2147483647, PLACES = 10, N = 8;
    for (const wide of [96, 191]) {
      const all = [0, 0, 0], plain = [0, 0, 0], first = [0, 0, 0], rest = [0, 0, 0], jumps: number[] = [];
      for (let p = 0; p < PLACES; p++) {
        await breathe();
        const a = 2 * Math.PI * (p + r()) / PLACES, rk = 3.5 + 5 * (p + .5) / PLACES, x0 = rk / k * Math.cos(a), y0 = rk / k * Math.sin(a), here = [0, 0, 0], start = [0, 0, 0];
        for (let i = 0; i < N * N; i++) {
          const x = x0 + (i % N - N / 2) * wide * pc, y = y0 + (Math.floor(i / N) - N / 2) * wide * pc, u = r(), v = r(), z = r();
          for (let q = 0; q < 36; q++) ray(x + (q % 6 + r()) / 6 * wide * pc, y + (Math.floor(q / 6) + r()) / 6 * wide * pc, 6, 13, r(), false, here, 1 / (36 * N * N));
          // The march's own places and shares of the footprint: its first frame, and the mean of all of them.
          for (let j = 0; j < DV_ACC_FRAMES; j++) {
            const [e, g, h] = dvJitter(j), px = x + (g + u) % 1 * wide * pc, py = y + (h + v) % 1 * wide * pc;
            ray(px, py, wide * dvRay(j), 13, (e + z) % 1, true, rest, 1 / (DV_ACC_FRAMES * N * N * PLACES));
            if (j < 2) { ray(px, py, wide, 13, (e + z) % 1, true, start, 1 / (2 * N * N)); ray(px, py, wide, 13, (e + z) % 1, false, plain, 1 / (2 * N * N * PLACES)); }
          }
        }
        for (let q = 0; q < 3; q++) { all[q]! += here[q]! / PLACES; first[q]! += start[q]! / PLACES; }
        jumps.push(100 * (start[2]! / here[2]! - 1));
      }
      const off = (v: number[]) => v.map((x, q) => 100 * (x / all[q]! - 1)), say = (v: number[]) => v.map(x => x.toFixed(1)).join(' ');
      console.log(`${id}, footprint ${wide} pc, depth ${TAUS.join(' ')}: % off as it was ${say(off(plain))}, first frame ${say(off(first))}, at rest ${say(off(rest))}; single places at depth 3 ${say(jumps)}`);
      for (const v of [...off(first), ...off(rest)]) expect(Math.abs(v)).toBeLessThan(2);
      expect(Math.abs(off(plain)[2]!)).toBeGreaterThan(8);
    }
  }, 240_000);

  it('follows the frames of a picture at rest, and is the same law in the shader', () => {
    expect(Array.from({ length: DV_ACC_FRAMES }, (_, j) => dvRay(j)).slice(0, 5)).toEqual([1, 1 / 2, 1 / 3, 1 / 4, 1 / 4]);
    expect(dvRay(DV_ACC_FRAMES - 1)).toBe(1 / 4);
    expect(jitter).toContain('if (u_acc.at.w > 0.0) { dust_ray = u_acc.at.w; }');
    const rows = [...field.match(/const LANE_SPREAD = array<vec4f, 4>\((.*)\);/)![1]!.matchAll(/vec4f\(([^)]*)\)/g)].map(m => { const v = m[1]!.split(',').map(Number); return v.length === 1 ? Array(4).fill(v[0]) as number[] : v; });
    expect(rows).toEqual(LANE_SPREAD.map(r => [...r]));
    expect(Number(field.match(/LANE_SPREAD_ALL: f32 = ([\d.]+)/)![1])).toBeCloseTo(LANE_SPREAD.flat().reduce((a, b) => a + b, 0), 9);
    expect(field).toContain(`pow(${LANE_LAYER_PC}.0 / max(height, 10.0), ${LANE_THICK})`);
    // Nothing is lost where nothing is blurred, nor by the noise of the accepted look, which does not count its spread.
    expect(dustMean(0, 3, 80)).toBe(1);
    expect(dense.match(/mix\(1\.0, vt_dust_mean\(gd, h\), vt_noise\)/g)).toHaveLength(3);
    expect(dense).toContain('dust_lost = 0.0;\n  if (shape.x == 0.0) { return vec2f(1.0); }');
  });
});

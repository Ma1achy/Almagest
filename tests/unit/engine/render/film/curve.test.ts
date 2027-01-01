import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { spread } from '../camera/meter/counted';
import bins_ from '../../../../../src/engine/render/camera/meter/bins.wgsl?raw';
import meterWgsl from '../../../../../src/engine/render/camera/meter/auto-exposure-hist.wgsl?raw';
import { AUTO_EXPOSURE_MIN_LOG2 } from '../../../../../src/engine/render/camera/optics';
import { FILM, GREY, filmTone, filmUse, type LitBall } from '../../../../../src/engine/render/camera/graph/film-curve';

const part = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
// source: tools/light/film.py tone and curve on cloud/light-everywhere
const LIGHT = [1e-4, .002, .01, .05, .18, .4, 1, 3, 6], TONE = [0, .000112, .003213, .034279, .18, .405354, .719539, .937788, .988674];

describe('the film a lit thing is developed on', () => {
  it('is the curve of the offline tracers', () => {
    LIGHT.forEach((y, i) => expect(filmTone(y)).toBeCloseTo(TONE[i]!, 5));
    expect(filmTone(GREY)).toBeCloseTo(GREY, 6); expect(filmTone(GREY * 2 ** FILM.latitude)).toBeGreaterThan(.999);
    let last = -1; for (let e = -12; e < 8; e += .05) { const t = filmTone(2 ** e); expect(t).toBeGreaterThanOrEqual(last); last = t; }
  });

  it('is exposed for what the sun strikes, not for the shade round it', () => {
    const lit = Array.from({ length: 4000 }, (_, i) => i % 5 < 3 ? 2 ** (-9 + 2 * (i * 37 % 997) / 997) : 2 ** (1 + 2.2 * (i * 53 % 991) / 991));
    // source: litKey at 468b0e4e7 on the same samples.
    const reference = 4.124025209245589;
    const more = [...lit, ...Array.from({ length: 4000 }, () => 2 ** -8)];
    for (const width of [.5, 1]) {
      const bins = (v: number[]) => {
        const c = new Uint32Array(640);
        for (const x of v) {
          const at = (Math.log2(x) - AUTO_EXPOSURE_MIN_LOG2) / width, i = at > 0 ? Math.min(63, 1 + Math.floor(at)) : 0, step = i && Math.round(63 * (at - i + 1));
          [[64, 1], [256, step], [320, step * step]].forEach(([from, k]) => { c[from! + i]! += 4 * k!; });
        }
        return c;
      };
      const run = (v: number[]) => { const out = new Float32Array(1);
      new WgslExec(new WgslParser().parse(
        `const AUTO_EXPOSURE_MIN_LOG2 = ${AUTO_EXPOSURE_MIN_LOG2}.0; @group(0) @binding(0) var<storage, read> sh_counts: array<u32>; @group(0) @binding(1) var<storage, read_write> o: array<f32>;
        struct Ae { tone: vec4f, cfg3: vec4f } var<private> u_ae: Ae;
        fn wide_meter() -> bool { return ${width === 1}; }
        ${spread}
        ${part(bins_, 'fn level_width', 'fn level_bin')}
        ${part(meterWgsl, 'fn place_in', 'fn metric_place')}
        ${part(meterWgsl, 'const LIT_STOPS', '// The asinh stretch')}
        @compute @workgroup_size(1) fn main() { o[0] = lit_key(); }`)).dispatchWorkgroups('main', 1, { 0: [bins(v), out] }); return out[0]!; };
      const key = run(lit);
      // source: film.py lit_key of the same light.
      expect(key).toBeCloseTo(4.122, 1);
      expect(Math.abs(Math.log2(key / reference))).toBeLessThan(.12);
      expect(Math.abs(Math.log2(run(more) / key))).toBeLessThan(.1);
      expect(Math.abs(Math.log2(run([...Array(9000).fill(0), ...lit.filter(x => x > 1)]) / reference))).toBeLessThan(.15);
      expect(run(Array(100).fill(0))).toBe(0);
    }
  });

  it('comes in with the ball and stays away from the galaxy', () => {
    const ball = (radiusPx: number, o: Partial<LitBall> = {}): LitBall => ({ radiusPx, offPx: 0, halfPx: 500, inside: false, sunUp: 30, ...o });
    expect(filmUse([]).share).toBe(0); expect(filmUse([ball(4)]).share).toBe(0); expect(filmUse([ball(300)]).share).toBe(1);
    let last = 0;
    for (let r = 5; r < 80; r++) { const s = filmUse([ball(r)]).share;
    expect(s - last).toBeGreaterThanOrEqual(0);
    expect(s - last).toBeLessThan(.05);
    last = s; }
    expect(filmUse([ball(40, { offPx: 900 })]).share).toBe(0);
    const day = filmUse([ball(1e4, { inside: true })]), dusk = filmUse([ball(1e4, { inside: true, sunUp: -4 })]);
    expect(day).toEqual({ share: 1, zone: .8 }); expect(dusk.zone).toBeCloseTo(.14, 5);
  });
});

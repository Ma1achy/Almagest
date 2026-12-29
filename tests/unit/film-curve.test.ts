import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import lookWgsl from '../../src/engine/light/sky/look.wgsl?raw';
import commonWgsl from '../../src/engine/camera/shaders/look-common.wgsl?raw';
import meterWgsl from '../../src/engine/camera/shaders/auto-exposure-hist.wgsl?raw';
import { AUTO_EXPOSURE_MIN_LOG2 } from '../../src/engine/camera/camera-optics';
import { FILM, GREY, filmTone, filmUse, litKey, type LitBall } from '../../src/engine/camera/graph/film-curve';
import { LOOKS } from '../../src/engine/camera/graph/looks';
import { skySide } from '../../src/engine/body/develop';
import { cameraFocalPx } from '../../src/core/camera';
import { LOOK_FLOATS, lookUniform } from '../../src/engine/gpu/look';

const part = (text: string, from: string, to: string) => text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));
// Made by tools/light/film.py on cloud/light-everywhere (its `tone` and `curve`), the display curve of the offline tracers.
const LIGHT = [1e-4, .002, .01, .05, .18, .4, 1, 3, 6], TONE = [0, .000112, .003213, .034279, .18, .405354, .719539, .937788, .988674];
const COLOURS = [[1, .45, .1], [.2, .5, 1], [.3, .6, .2]];
const PRINTS: Record<string, number[][]> = {
  .1: [[.0692, .0309, .0067], [.0135, .0337, .0674], [.0218, .0431, .0146]],
  .6: [[.6079, .2717, .0587], [.1258, .3136, .6266], [.1967, .3892, .1323]],
};

describe('the film a lit thing is developed on', () => {
  it('is the curve of the offline tracers', () => {
    LIGHT.forEach((y, i) => expect(filmTone(y)).toBeCloseTo(TONE[i]!, 5));
    expect(filmTone(GREY)).toBeCloseTo(GREY, 6); expect(filmTone(GREY * 2 ** FILM.latitude)).toBeGreaterThan(.999);
    let last = -1; for (let e = -12; e < 8; e += .05) { const t = filmTone(2 ** e); expect(t).toBeGreaterThanOrEqual(last); last = t; }
  });

  it('is the same in the shader, in tone and in colour', () => {
    const uniform = lookUniform(LOOKS.gallery, 500, 1, undefined, undefined, { share: 1, zone: 0 }); expect(uniform).toHaveLength(LOOK_FLOATS);
    const n = LIGHT.length, m = 2 * COLOURS.length, code = `${commonWgsl}
      @group(0) @binding(0) var<storage, read> look: LookUniform;
      @group(0) @binding(1) var<storage, read> asked: array<vec4f>;
      @group(0) @binding(2) var<storage, read_write> got: array<vec4f>;
      ${part(lookWgsl, 'const OKLAB_FROM', 'fn look_output')}
      @compute @workgroup_size(1) fn main() {
        for (var i = 0u; i < ${n}u; i++) { got[i] = vec4f(film_tone(asked[i].x)); }
        for (var i = ${n}u; i < ${n + m}u; i++) { let c = asked[i].xyz; let t = film_tone(dot(c, vec3f(.212639,.715169,.072192))); got[i] = vec4f(film_colour(c, t) * t, t); }
      }`;
    const asked = new Float32Array(4 * (n + m)), got = new Float32Array(4 * (n + m)), rows = Object.entries(PRINTS).flatMap(([e, p]) => COLOURS.map((c, i) => ({ c: c.map(x => x * +e), p: p[i]! })));
    LIGHT.forEach((y, i) => { asked[4 * i] = y; }); rows.forEach((r, i) => asked.set(r.c, 4 * (n + i)));
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [uniform, asked, got] });
    LIGHT.forEach((y, i) => expect(got[4 * i]!).toBeCloseTo(filmTone(y), 4));
    // Where the offline print had to ease a colour into the screen's range (0.6: blue near white), the display does that after this step.
    rows.forEach((r, i) => r.p.forEach((x, c) => expect(Math.abs(got[4 * (n + i) + c]! - x)).toBeLessThan(.02)));
  });

  it('is exposed for what the sun strikes, not for the shade round it', () => {
    const lit = Array.from({ length: 4000 }, (_, i) => i % 5 < 3 ? 2 ** (-9 + 2 * (i * 37 % 997) / 997) : 2 ** (1 + 2.2 * (i * 53 % 991) / 991));
    expect(litKey(lit)).toBeCloseTo(4.122, 1); // film.py lit_key of the same light
    const more = [...lit, ...Array.from({ length: 4000 }, () => 2 ** -8)]; expect(Math.abs(Math.log2(litKey(more) / litKey(lit)))).toBeLessThan(.1);
    // The shader reads it from bins of half a stop, and of a whole stop with a star system in the scene.
    for (const width of [.5, 1]) {
      const bins = (v: number[]) => { const c = new Uint32Array(192); for (const x of v) c[64 + (x > 2 ** AUTO_EXPOSURE_MIN_LOG2 ? Math.min(63, 1 + Math.floor((Math.log2(x) - AUTO_EXPOSURE_MIN_LOG2) / width)) : 0)]! += 4; return c; };
      const run = (v: number[]) => { const out = new Float32Array(1); new WgslExec(new WgslParser().parse(`const AUTO_EXPOSURE_MIN_LOG2 = ${AUTO_EXPOSURE_MIN_LOG2}.0; @group(0) @binding(0) var<storage, read> sh_counts: array<u32>; @group(0) @binding(1) var<storage, read_write> o: array<f32>;
        fn level_width() -> f32 { return ${width.toFixed(1)}; }
        ${part(meterWgsl, 'const LIT_STOPS', '// The asinh stretch')}
        @compute @workgroup_size(1) fn main() { o[0] = lit_key(); }`)).dispatchWorkgroups('main', 1, { 0: [bins(v), out] }); return out[0]!; };
      expect(Math.abs(Math.log2(run(lit) / litKey(lit)))).toBeLessThan(.12); expect(Math.abs(Math.log2(run(more) / run(lit)))).toBeLessThan(.12);
      // A small lit moon in an empty sky.
      expect(Math.abs(Math.log2(run([...Array(9000).fill(0), ...lit.filter(x => x > 1)]) / litKey(lit)))).toBeLessThan(.15);
      expect(run(Array(100).fill(0))).toBe(0);
    }
  });

  it('comes in with the ball and stays away from the galaxy', () => {
    const ball = (radiusPx: number, o: Partial<LitBall> = {}): LitBall => ({ radiusPx, offPx: 0, halfPx: 500, inside: false, sunUp: 30, ...o });
    expect(filmUse([]).share).toBe(0); expect(filmUse([ball(4)]).share).toBe(0); expect(filmUse([ball(300)]).share).toBe(1);
    let last = 0; for (let r = 5; r < 80; r++) { const s = filmUse([ball(r)]).share; expect(s - last).toBeGreaterThanOrEqual(0); expect(s - last).toBeLessThan(.05); last = s; }
    expect(filmUse([ball(40, { offPx: 900 })]).share).toBe(0);
    const day = filmUse([ball(1e4, { inside: true })]), dusk = filmUse([ball(1e4, { inside: true, sunUp: -4 })]);
    expect(day).toEqual({ share: 1, zone: .8 }); expect(dusk.zone).toBeCloseTo(.14, 5);
  });
});

describe('what the meter leaves out', () => {
  it('knows the sky from the land, however the camera is held', () => {
    const R = 3390, cam = { width: 800, height: 500, fovY_deg: 50 } as never, focal = cameraFocalPx(cam);
    for (const [pitch, roll] of [[0, 0], [-.3, 0], [.2, .7], [-.1, -1.2]] as const) {
      const p = [Math.cos(pitch) * Math.sin(roll), -Math.cos(pitch) * Math.cos(roll), Math.sin(pitch) * -1], up = p, eyeKm = up.map(x => -x * (R + .5)) as [number, number, number], f = { order: [{ id: 'w', albedo: .2, radiusM: R * 1e3 }], eyeKm: [eyeKm] } as never, [x, y, z, w] = skySide(f, cam, 1); expect(w).toBe(1);
      for (let i = 0; i < 60; i++) { const px = i * 131 % 800, py = i * 77 % 500, ray = [(px - 400) / focal, (py - 250) / focal, -1], l = Math.hypot(...ray), sine = ray.reduce((a, r, k) => a + r * up[k]!, 0) / l + Math.sqrt(1 - (R / (R + .5)) ** 2); if (Math.abs(sine) > .03) expect(Math.sign(x * px + y * py + z)).toBe(Math.sign(sine)); }
    }
  });
});

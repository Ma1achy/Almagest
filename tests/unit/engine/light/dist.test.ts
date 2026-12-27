// The shared distance format (src/engine/points/dist.wgsl and dist.ts): what it loses from 1 cm to 14 Gpc, that order and emptiness are kept, and that the shader,
// run by the wgsl_reflect interpreter, gives the twin's answers. The interpreter counts in 64 bits, the twin in 32 as a graphics chip does: where they
// round apart, a place may differ by one. No graphics chip has run it.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import source from '../../../../src/engine/points/dist.wgsl?raw';
import { DIST_DUST, DIST_FAR, DIST_LIGHT, DIST_SCALE_FLOATS, distAhead, distBefore, distEmpty, distError, distFits, distFromDepth, distHard, distHardMove, distIn, distInverse, distMove, distNearer, distPack, distPlace, distRank, distScale,
  distScaleEven, distShare, distShown, distToDepth, distU, distUnpack, distX, writeDistScale, type DistScale, type DistSoft } from '../../../../src/engine/points/dist';

const PC = 3.0857e16, GPC = 1e9 * PC, FARTHEST = 14 * GPC;
/** 1 cm to 14 Gpc, eight to a decade. */
const lengths = Array.from({ length: 8 * 29 }, (_, i) => 0.01 * 10 ** (i / 8)).filter(x => x < FARTHEST).concat(FARTHEST);
const scales: [string, DistScale][] = [
  ['a room', distScale(0.01, 10)], ['a planet from its orbit', distScale(4e5, 2e6)], ['a nebula near by', distScale(1 * PC, 30 * PC)], ['a galaxy 30 kpc deep at 10 Mpc', distScale(1e7 * PC, 3e4 * PC)],
  ['the same at 1 Gpc', distScale(GPC, 3e4 * PC)], ['the same at 14 Gpc', distScale(FARTHEST, 3e4 * PC)], ['from 1 cm to 14 Gpc', distScale(0.01, FARTHEST)], ['a shell without end', distScale(150 * PC, Infinity)],
  ['from inside, even', distScaleEven(0, 78)], ['far away, even', distScaleEven(GPC, 3e4 * PC)]];
/** Places through a scale, as x. */
const through = (s: DistScale, n = 400) => Array.from({ length: n }, (_, i) => { const u = (i + 0.37) / n; return Math.fround(u * s.p / (1 - s.c * u)); });
const soft = (light: number, dust = -1, lo = dust, hi = dust, nebula = false): DistSoft => ({ light, dust, lo, hi, nebula });

describe('hard distance', () => {
  it('holds 1 cm to 14 Gpc to 6e-8 of itself, in order', () => {
    lengths.forEach((t, i) => { expect(Math.abs(distHard(t) / t - 1)).toBeLessThan(6e-8); if (i) expect(distHard(t)).toBeGreaterThan(distHard(lengths[i - 1]!)); });
  });
  it('is nothing for a miss, for what is behind and for what is no number', () => { for (const t of [0, -3, NaN, Infinity, -Infinity, 1e31]) expect(distHard(t)).toBe(0); });
  it('keeps the nearer, and nothing never wins', () => {
    expect([distNearer(3, 5), distNearer(0, 5), distNearer(5, 0), distNearer(0, 0)]).toEqual([3, 5, 5, 0]);
    expect([distBefore(3, 5), distBefore(5, 3), distBefore(5, 0), distBefore(0, 5), distBefore(0, 0)]).toEqual([true, false, true, false, false]);
  });
  it('goes to reversed depth and back', () => {
    for (const t of lengths) expect(Math.abs(distFromDepth(distToDepth(t, 0.1, 1.3), 0.1, 1.3) / t - 1)).toBeLessThan(5e-7);
    expect(distToDepth(0, 0.1, 1.3)).toBe(0); expect(distFromDepth(0, 0.1, 1.3)).toBe(0);
  });
  it('is seen from another eye without a square of metres', () => {
    for (const t of lengths) { const r = distHardMove([0.6, 0, 0.8], t, [0.6 * t, 0, 0]); expect(r.t / (0.8 * t)).toBeCloseTo(1, 6); expect(r.d[2]).toBeCloseTo(1, 6); }
    expect(distHardMove([0, 0, 1], 0, [1, 2, 3])).toEqual({ d: [0, 0, 1], t: 0 });
    expect(distIn(FARTHEST, GPC)).toBeCloseTo(14, 5);
  });
});

describe('soft distance', () => {
  it.each(scales)('comes back within the stated error: %s', (_, s) => {
    for (const x of through(s)) {
      const light = distUnpack(s, distPack(s, soft(x))).light, dust = distUnpack(s, distPack(s, soft(-1, x))).dust;
      expect(Math.abs(light - x)).toBeLessThanOrEqual(distError(s, x, DIST_LIGHT)); expect(Math.abs(dust - x)).toBeLessThanOrEqual(distError(s, x, DIST_DUST));
    }
  });
  it('states an error of half a step: 1 / 4092 of a thin or an even scale, and the same parallax everywhere in a deep one', () => {
    for (const s of [distScale(GPC, 3e4 * PC), distScaleEven(0, 78)]) expect(distError(s, s.p / 2, DIST_LIGHT) / s.p).toBeCloseTo(1 / 4092, 5);
    const s = distScale(1, 100); for (const x of [0.1, 1, 10, 50]) expect(distError(s, x, DIST_LIGHT) / (1 + x) ** 2 * 4092 / s.c).toBeCloseTo(1, 1);
  });
  it('holds one scale from 1 cm to 14 Gpc in order, and there the places say 1 / distance', () => {
    const s = distScale(0.01, FARTHEST); let last = 2048;
    for (const t of lengths) { const q = distPlace(s, t - 0.01, DIST_LIGHT); expect(q).toBeLessThanOrEqual(last); expect(q).toBeGreaterThan(0); last = q; expect(Math.abs(distInverse(s, distU(s, t - 0.01)) - 1 / t)).toBeLessThan(1e-4 / 0.01); }
  });
  it.each(scales)('keeps the order, for the rank and across scales: %s', (_, s) => {
    const words = through(s).map(x => distPack(s, soft(x)));
    words.forEach((w, i) => { if (i) { expect(w).toBeLessThanOrEqual(words[i - 1]!); expect(distRank(w)).toBeGreaterThanOrEqual(distRank(words[i - 1]!)); } });
    expect(new Set(words).size).toBeGreaterThan(395); // no places are lost to 32 bits, however far
    expect(distRank(0)).toBeGreaterThan(distRank(distPack(s, soft(DIST_FAR))));
  });
  it('tells which of two scales\' things is nearer', () => {
    const a = distScale(GPC, 3e4 * PC), b = distScaleEven(GPC, 78 * PC);
    expect(distAhead(a, 40 * PC, b, 50 * PC)).toBeLessThan(0); expect(distAhead(a, 60 * PC, b, 50 * PC)).toBeGreaterThan(0);
  });
  it('stays empty', () => {
    const s = distScale(1, 9); expect(distPack(s, soft(-1))).toBe(0); expect(distEmpty(0)).toBe(true); expect(distUnpack(s, 0)).toEqual(soft(-1)); expect(distShown(s, 0)).toBe(-1); expect(distMove(s, 0, distScale(2, 9), 3)).toBe(0);
    expect(distUnpack(s, distPack(s, soft(3))).dust).toBe(-1); expect(distUnpack(s, distPack(s, soft(-1, 3))).light).toBe(-1);
    // A thing right at either end is still something.
    for (const x of [0, 9, 1e9]) { expect(distEmpty(distPack(s, soft(x)))).toBe(false); expect(distEmpty(distPack(s, soft(-1, x)))).toBe(false); }
  });
  it('clamps what lies outside to the ends without touching other bits, and says so', () => {
    const s = distScale(1, 9), w = distPack(s, soft(-0, 5, 4, 6, true));
    for (const x of [9.5, 1e29, DIST_FAR]) { expect(distPack(s, soft(x, 5, 4, 6, true)) & ~0x7ff).toBe(w & ~0x7ff); expect(distPack(s, soft(x)) & 0x7ff).toBe(1); expect(distFits(s, x)).toBe(false); }
    expect(distPlace(s, -4, DIST_LIGHT)).toBe(2047); expect(distFits(s, -1e-3)).toBe(false); expect(distFits(s, NaN)).toBe(false);
    for (const x of [0, 1, 9]) expect(distFits(s, x)).toBe(true);
    expect(distFits(distScale(1, Infinity), DIST_FAR)).toBe(true);
  });
  it('has a last place without end: 1 / distance is 0 there, and x stays a number', () => {
    const s = distScale(1, Infinity), w = distPack(s, soft(DIST_FAR, DIST_FAR)), v = distUnpack(s, w);
    expect(w & 0x7ff).toBe(1); expect(w >>> 11 & 0x3ff).toBe(1); expect(v.light).toBe(DIST_FAR); expect(v.dust).toBe(DIST_FAR); expect(distInverse(s, 1)).toBe(0); expect(distMove(s, w, s, DIST_FAR)).toBe(w);
    expect(distPlace(s, 1, DIST_LIGHT)).toBe(1024); // twice the near end: half way
  });
  it.each(scales)('never gives dust too short a reach, nor much too long a one: %s', (_, s) => {
    const back = (u: number) => u >= 1 && s.c >= 1 ? DIST_FAR : u * s.p / (1 - s.c * u);
    for (let i = 0; i < 300; i++) {
      const m = (i * 0.618) % 1, before = m * ((i * 0.377) % 1) ** 3, past = (1 - m) * ((i * 0.733) % 1) ** 3, v = soft(-1, back(m), back(m - before), back(m + past)), r = distUnpack(s, distPack(s, v)), u = (x: number) => distU(s, x);
      if (before > 1e-4) { expect(u(r.lo)).toBeLessThanOrEqual(m - before + 1e-6); expect(u(r.lo)).toBeGreaterThanOrEqual(m - 1.27 * before - 0.0021); }
      if (past > 1e-4) { expect(u(r.hi)).toBeGreaterThanOrEqual(m + past - 1e-6); expect(u(r.hi)).toBeLessThanOrEqual(m + 1.27 * past + 0.0021); }
    }
  });
  it('is moved to another eye and back within a rounding a move, light and dust together', () => {
    const a = distScale(5, 20), b = distScale(5.5, 20);
    for (let x = 1; x < 18; x += 0.61) {
      const w = distPack(a, soft(x, x + 1, x + 0.5, x + 1.4, true)), there = distMove(a, w, b, distShown(a, w) - 0.5), home = distMove(b, there, a, distShown(b, there) + 0.5), v = distUnpack(a, home);
      expect(Math.abs(v.light - x)).toBeLessThan(3.1 * distError(a, x, DIST_LIGHT)); expect(Math.abs(v.dust - x - 1)).toBeLessThan(3.2 * (distError(a, x + 1, DIST_DUST) + distError(a, x, DIST_LIGHT))); expect(v.nebula).toBe(true);
      expect(v.lo).toBeLessThan(x + 0.55); expect(v.hi).toBeGreaterThan(x + 1.35);
    }
  });
  it('gives the share of the dust in front of a thing that stands in it', () => {
    const v = soft(-1, 5, 4, 8); expect([3, 4, 6, 8, 9].map(x => distShare(v, x))).toEqual([0, 0, 0.5, 1, 1]);
    expect([4, 6].map(x => distShare(soft(-1, 5), x))).toEqual([0, 1]); expect(distShare(soft(3), 9)).toBe(0);
  });
  it('refuses a scale without a near end or a depth', () => { for (const [n, d] of [[0, 1], [-1, 1], [1, 0], [NaN, 1], [1, NaN], [Infinity, 1]] as const) expect(() => distScale(n, d)).toThrow(/distance scale/); expect(() => distScaleEven(0, Infinity)).toThrow(); });
});

describe('the shader gives the same answers', () => {
  const run = (body: string, input: Float32Array, out: number, n: number) => {
    const result = new Float32Array(out * n).fill(NaN);
    new WgslExec(new WgslParser().parse(`${source}
@group(0) @binding(0) var<storage, read_write> result: array<f32>;
@group(0) @binding(1) var<storage, read> given: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let i = id.x; ${body} }`)).dispatchWorkgroups('main', [n, 1, 1], { 0: [result, input] });
    return result;
  };
  const same = (a: number, b: number, rel: number, what: string) => expect(Math.abs(a - b), `${what}: ${a} for ${b}`).toBeLessThanOrEqual(rel * Math.abs(b) + 1e-30);

  it('converts units and orders hits and misses', () => {
    const values = new Float32Array([0, 3, 5, 8]);
    const got = run(`result[3u * i] = dist_in(given[i], 2.0);
      result[3u * i + 1u] = f32(dist_before(given[i], 5.0));
      result[3u * i + 2u] = f32(dist_before(given[i], 0.0));`, values, 3, values.length);
    expect([...got]).toEqual([...values].flatMap(t => [distIn(t, 2), +distBefore(t, 5), +distBefore(t, 0)]));
  });

  it('for hard distances', () => {
    const n = lengths.length, r = run(`let t = given[i]; let m = dist_hard_move(vec3f(0.6, 0.0, 0.8), t, vec3f(0.25 * t, 0.5 * t, 0.0));
      result[8u * i] = dist_hard(t); result[8u * i + 1u] = dist_from_depth(dist_to_depth(t, 0.1, 1.3), 0.1, 1.3); result[8u * i + 2u] = dist_nearer(t, 100.0); result[8u * i + 3u] = dist_nearer(0.0, t);
      result[8u * i + 4u] = m.x; result[8u * i + 5u] = m.y; result[8u * i + 6u] = m.z; result[8u * i + 7u] = m.w;`, Float32Array.from(lengths), 8, n);
    lengths.forEach((t, i) => { const m = distHardMove([0.6, 0, 0.8], t, [0.25 * t, 0.5 * t, 0]); [distHard(t), distFromDepth(distToDepth(t, 0.1, 1.3), 0.1, 1.3), distNearer(distHard(t), 100), distHard(t), ...m.d, m.t].forEach((x, k) => same(r[8 * i + k]!, x, 1e-6, `value ${k} of ${t}`)); });
  });
  it('for no distance at all', () => {
    const r = run('result[0] = dist_hard(-3.0); result[1] = dist_hard(1e31); result[2] = dist_nearer(0.0, 0.0); result[3] = dist_to_depth(0.0, 1.0, 1.0); result[4] = dist_from_depth(0.0, 1.0, 1.0); result[5] = f32(dist_rank(0u)); result[6] = f32(dist_empty(0u)); result[7] = dist_hard_move(vec3f(0.0, 0.0, 1.0), 0.0, vec3f(1.0)).w;', new Float32Array(1), 8, 1);
    expect([...r]).toEqual([0, 0, 0, 0, 0, 0xffff, 1, 0]);
  });
  it('for words: packed, read, ranked, moved', () => {
    const cases = scales.flatMap(([name, s]) => through(s, 24).map((x, i) => ({ name, s, v: soft(i % 7 === 3 ? -1 : x, i % 5 === 2 ? -1 : x, x * (1 - 0.3 * (i % 4) / 4), x * (1 + 0.2 * (i % 3)), i % 2 === 1) })));
    const F = DIST_SCALE_FLOATS + 5, O = 17, input = new Float32Array(F * cases.length);
    cases.forEach(({ s, v }, i) => { writeDistScale(input, F * i, s); input.set([v.light, v.dust, v.lo, v.hi, +v.nebula], F * i + DIST_SCALE_FLOATS); });
    const r = run(`let g = ${F}u * i; let o = ${O}u * i; let s = DistScale(given[g], given[g + 1u], given[g + 2u], 0.0);
      let w = dist_pack(s, DistSoft(given[g + 4u], given[g + 5u], given[g + 6u], given[g + 7u], u32(given[g + 8u])));
      result[o] = f32(w & 0x7ffu); result[o + 1u] = f32((w >> 11u) & 0x3ffu); result[o + 2u] = f32((w >> 21u) & 1u); result[o + 3u] = f32((w >> 22u) & 31u); result[o + 4u] = f32((w >> 27u) & 31u);
      let v = dist_unpack(s, w); result[o + 5u] = dist_u(s, v.light); result[o + 6u] = dist_u(s, v.dust); result[o + 7u] = dist_u(s, v.lo); result[o + 8u] = dist_u(s, v.hi); result[o + 9u] = f32(v.nebula);
      result[o + 10u] = f32(dist_rank(w)); result[o + 11u] = dist_share(v, given[g + 5u]); result[o + 12u] = dist_inverse(s, dist_u(s, v.light)) * (s.near + s.p); result[o + 13u] = f32(dist_fits(s, given[g + 7u]));
      let m = dist_move(s, w, s, dist_shown(s, w)); result[o + 14u] = f32(m & 0x7ffu); result[o + 15u] = f32((m >> 11u) & 0x3ffu); result[o + 16u] = f32(dist_empty(w));`, input, O, cases.length);
    cases.forEach(({ name, s, v }, i) => {
      const q = r.subarray(O * i, O * (i + 1)), w = distPack(s, v), b = distUnpack(s, w), m = distMove(s, w, s, distShown(s, w));
      const near = (k: number, x: number, by: number, what: string) => expect(Math.abs(q[k]! - x), `${name}, case ${i}, ${what}: ${q[k]} for ${x}`).toBeLessThanOrEqual(by);
      near(0, w & 0x7ff, 1, 'light'); near(1, w >>> 11 & 0x3ff, 1, 'dust'); near(2, w >>> 21 & 1, 0, 'nebula'); near(3, w >>> 22 & 31, 1, 'before'); near(4, w >>> 27, 1, 'past');
      near(5, distU(s, b.light), 0.001, 'light read'); near(6, distU(s, b.dust), 0.0015, 'dust read'); near(9, +b.nebula, 0, 'nebula read'); near(10, distRank(w), 4, 'rank'); if (s.near > 0) near(12, distInverse(s, distU(s, b.light)) * (s.near + s.p), 0.002, '1 / distance');
      if (q[3] === (w >>> 22 & 31) && q[4] === w >>> 27) { near(7, distU(s, b.lo), 0.0015, 'dust begins'); near(8, distU(s, b.hi), 0.0015, 'dust ends'); }
      near(13, +distFits(s, v.hi), 0, 'fits'); near(14, m & 0x7ff, 1, 'moved light'); near(15, m >>> 11 & 0x3ff, 1, 'moved dust'); near(16, +distEmpty(w), 0, 'empty');
    });
    // Most words are the same to the bit, or the twin is not a twin.
    const equal = cases.filter(({ s, v }, i) => { const w = distPack(s, v), q = r.subarray(O * i); return q[0] === (w & 0x7ff) && q[1] === (w >>> 11 & 0x3ff) && q[3] === (w >>> 22 & 31) && q[4] === w >>> 27; }).length;
    expect(equal / cases.length).toBeGreaterThan(0.97);
  });
  it('for scales it makes itself', () => {
    const r = run('let a = dist_scale(3.0, 9.0); let b = dist_scale_open(3.0); let c = dist_scale_even(0.0, 9.0); result[0] = a.p; result[1] = a.c; result[2] = b.p; result[3] = b.c; result[4] = dist_x(c, 0.5); result[5] = dist_x(b, 1.0) / 1e30; result[6] = dist_inverse(b, 1.0); result[7] = dist_ahead(a, 1.0, b, 2.0);', new Float32Array(1), 8, 1);
    const a = distScale(3, 9), b = distScale(3, Infinity); [a.p, a.c, b.p, b.c, distX(distScaleEven(0, 9), 0.5), 1, 0, -1].forEach((x, i) => expect(r[i]).toBeCloseTo(x, 6));
  });
});

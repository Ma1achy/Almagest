// Matter (src/engine/matter): the row, the table, the families and the light. The shader is run by the wgsl_reflect interpreter; no graphics chip has run it.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import type { Bands } from '../../../src/photometric/body/frame';
import { radiance } from '../../../src/photometric/body/planck';
import { matterAt, matterCode } from '../../../src/engine/matter/compose';
import { FAMILIES } from '../../../src/engine/matter/families/index';
import { matterOver } from '../../../src/engine/matter/bare';
import { matterSkin, matterSky, matterSkyBehind, matterSun, thinLayer } from '../../../src/engine/matter/light';
import { packMaterial, unpackMaterial } from '../../../src/engine/matter/row';
import { SUBSTANCES } from '../../../src/engine/matter/substances';
import { MatterTable, PLANCK, substanceFloats } from '../../../src/engine/matter/table';
import { NONE, NO_CAUSE, materialRow, type Matter, type MaterialRow, type Substance, type V3 } from '../../../src/engine/matter/types';

let state = 7;
const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
const between = (a: number, b: number) => a + (b - a) * random();
const way = (up = false): V3 => { const z = up ? between(.05, 1) : between(-1, 1), a = between(0, 6.283), r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; };
const VISIBLE: Bands = { channels: [[[.65, 1]], [[.55, .6], [.53, .4]], [[.45, 1]]], z: 0 };
const WARM: Bands = { channels: [[[24, 1]], [[12, 1]], [[8, 1]]], z: 0 };
const LIST: Substance[] = [...SUBSTANCES,
  { id: 'clear', um: [.4, .7], sent: [0, 0], index: 1.5, inertia: 1000, lossPerM: [900, 90], source: 'test', measured: false },
  { id: 'red', um: [.4, .7], sent: [.05, .6], index: 1.6, inertia: 1200, lossPerM: [4000, 400], scatterPerM: 9000, source: 'test', measured: false },
  { id: 'gold', um: [.45, .55, .65], sent: [0], metal: { n: [1.4, .35, .16], k: [1.9, 2.7, 3.5] }, index: 1, inertia: 25000, source: 'test', measured: false }];

const someRow = (): MaterialRow => {
  const n = 1 + Math.floor(random() * 4), sub = [0, 1, 2, 3].map(i => i < n ? Math.floor(random() * LIST.length) : NONE), share = sub.map(s => s === NONE ? 0 : random() + .01);
  return materialRow({ family: 0, form: Math.floor(random() * 256), flags: Math.floor(random() * 65536), seed: Math.floor(random() * 2 ** 32), sub: sub as never, share: share as never,
    film: random() < .5 ? NONE : 1, filmUm: between(0, 300), rough: between(0, 1), reliefM: between(0, .01), piece: { length: between(0, .5), height: random(), depth: random(), joint: between(0, .02) },
    answers: { heat: random(), water: random(), wind: random(), life: random(), touch: random(), time: random(), radiation: random() }, own: Array.from({ length: 10 }, () => between(-50, 50)), thickM: random() < .5 ? 0 : 10 ** between(-6, -1) });
};

const flat = (m: Matter) => [...m.sub, ...m.share, ...m.n, m.rough, m.kelvin, m.shade, m.open, m.wet, m.film, m.filmUm, m.thickM, m.below];
/** The interpreter keeps whole numbers in structs as 32-bit floats, in which 0xffffffff becomes 0: it gets a mark for "none" that a float can hold.
 * Runs `body` for every one of `n` rows of eight numbers in `given`; it fills `out[o ..]`. */
function run(words: Uint32Array, given: Float32Array, n: number, each: number, body: string): Float32Array {
  const out = new Float32Array(n * each);
  const exec = new WgslExec(new WgslParser().parse(`${matterCode().replace('0xffffffffu', '0xffff00u')}
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read> given: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let i = id.x; let o = i * ${each}u; ${body} }`));
  exec.dispatchWorkgroups('main', [n, 1, 1], { 0: { 0: words, 1: given, 2: out } });
  return out;
}

describe('a material row', () => {
  it('packs and unpacks to the same bytes', () => { for (let i = 0; i < 500; i++) { const w = packMaterial(someRow()); expect([...packMaterial(unpackMaterial(w))]).toEqual([...w]); } });
  it('keeps shares that add up to 1', () => { for (let i = 0; i < 500; i++) expect(unpackMaterial(packMaterial(someRow())).share.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12); });
  it('refuses what does not fit', () => {
    expect(() => packMaterial(materialRow({ share: [0, 0, 0, 0] }))).toThrow(); expect(() => packMaterial(materialRow({ share: [.5, .5, 0, 0] }))).toThrow('without a substance');
    expect(() => packMaterial(materialRow({ own: Array(11).fill(1) }))).toThrow(); expect(() => packMaterial(materialRow({ sub: [70000, NONE, NONE, NONE] }))).toThrow();
  });
});

describe('substances', () => {
  it('have a source, and send back no more than comes', () => {
    for (const s of LIST) {
      expect(s.source.length).toBeGreaterThan(3); expect(s.sent.every(x => x >= 0 && x <= 1)).toBe(true); if (!s.metal) expect(s.sent.length).toBe(s.um.length);
      for (const b of [VISIBLE, WARM]) { const f = substanceFloats(s, b); for (let c = 0; c < 3; c++) expect(f[c]! + f[4 + c]! + f[12 + c]!).toBeCloseTo(1, 12); }
    }
  });
  it('take one row for the same material twice', () => { const t = new MatterTable(LIST), r = someRow(); expect([t.add(r), t.add(someRow()), t.add({ ...r }), t.version]).toEqual([0, 1, 0, 2]); });
});

describe('the shader', () => {
  it('gives the twin of every family, from the same words', () => {
    const N = 4096, table = new MatterTable(LIST), given = new Float32Array(N * 8), n: V3[] = [];
    const rows = Array.from({ length: N }, () => table.add({ ...someRow(), family: Math.floor(random() * FAMILIES.length) }));
    rows.forEach((row, i) => { n.push(way().map(Math.fround) as unknown as V3); given.set([between(-3, 3), between(-3, 3), between(-3, 3), row, ...n[i]!, 10 ** between(-4, 0)], 8 * i); });
    const out = run(table.words(VISIBLE), given, N, 20, `let g = given[2u * i]; let h = given[2u * i + 1u]; let m = mat_at(u32(g.w), g.xyz, h.xyz, h.w, Cause(0.0, 0.5, 1.0, 0.0));
      for (var k = 0u; k < 4u; k++) { out[o + k] = select(f32(m.sub[k]), -1.0, m.sub[k] == NO_ROW); out[o + 4u + k] = m.share[k]; }
      out[o + 8u] = m.n.x; out[o + 9u] = m.n.y; out[o + 10u] = m.n.z; out[o + 11u] = m.rough; out[o + 12u] = m.kelvin; out[o + 13u] = m.shade; out[o + 14u] = m.open; out[o + 15u] = m.wet;
      out[o + 16u] = select(f32(m.film), -1.0, m.film == NO_ROW); out[o + 17u] = m.film_um; out[o + 18u] = m.thick_m; out[o + 19u] = select(f32(m.below), -1.0, m.below == NO_ROW);`);
    let worst = 0;
    rows.forEach((row, i) => {
      const g = given.subarray(8 * i, 8 * i + 8), r = unpackMaterial(packMaterial(table.materials[row]!));
      flat(matterAt(r, [g[0]!, g[1]!, g[2]!], n[i]!, g[7]!, NO_CAUSE)).forEach((x, k) => { const w = x === NONE ? -1 : x; worst = Math.max(worst, Math.abs(out[20 * i + k]! - w) / Math.max(1, Math.abs(w)));  });
    });
    expect(worst).toBeLessThan(1e-5);
  });

  it('gives a lamp its share of a black body\'s light, and mixes lamps by weight; without one there is none', () => {
    const table = new MatterTable(LIST), row = table.add(someRow()), T = 2700, lamps = [[0, 0], [T, 4e-4], [T, 0]] as const, given = new Float32Array(lamps.flatMap(l => [row, ...l, .25, 0, 0, 0, 0]));
    const out = run(table.words(VISIBLE), given, 3, 8, `let g = given[2u * i]; var m = mat_at(u32(g.x), vec3f(0.0), vec3f(0.0, 0.0, 1.0), 0.01, Cause(0.0, 0.5, 1.0, 0.0)); var other = m; m.lamp = g.yz; let a = matter_lamp(m);
      let q = matter_over(other, m, g.w); for (var k = 0u; k < 3u; k++) { out[o + k] = a[k]; } out[o + 4u] = q.lamp.x; out[o + 5u] = q.lamp.y;`);
    lamps.forEach(([k, share], i) => {
      VISIBLE.channels.forEach((c, b) => { const want = share * c.reduce((a, [um, w]) => a + w * radiance(k || 300, um), 0); expect(Math.abs(out[8 * i + b]! - want)).toBeLessThanOrEqual(2e-3 * want); });
      const m = matterAt(table.materials[0]!, [0, 0, 0], [0, 0, 1], .01, NO_CAUSE), q = matterOver(m, { ...m, lamp: [k, share] }, .25).lamp; expect(out[8 * i + 4]).toBe(q[0]); expect(out[8 * i + 5]).toBeCloseTo(q[1], 9);
    });
  });
  it('gives the twin of the light', () => {
    const N = 600, table = new MatterTable(LIST), given = new Float32Array(N * 8), rows = Array.from({ length: N }, () => table.add(someRow())), n: V3 = [0, 0, 1], wet = rows.map(() => random());
    rows.forEach((row, i) => given.set([...way(), row, ...way(true), wet[i]!], 8 * i));
    const out = run(table.words(VISIBLE), given, N, 9, `let g = given[2u * i]; let h = given[2u * i + 1u]; var m = mat_at(u32(g.w), vec3f(0.0), vec3f(0.0, 0.0, 1.0), 0.01, Cause(0.0, 0.5, 1.0, 0.0));
      m.wet = h.w; m.shade = 0.9; let s = matter_skin(m); let a = matter_sun(s, g.xyz, 0.005, h.xyz); let b = matter_sky(s, vec3f(1.0, 2.0, 3.0), h.xyz) + matter_sky_behind(s, vec3f(3.0, 1.0, 2.0), h.xyz);
      for (var k = 0u; k < 3u; k++) { out[o + k] = a[k]; out[o + 3u + k] = b[k]; out[o + 6u + k] = s.warm[k]; }`);
    let worst = 0;
    rows.forEach((row, i) => {
      const g = given.subarray(8 * i, 8 * i + 8), m = matterAt(unpackMaterial(packMaterial(table.materials[row]!)), [0, 0, 0], n, .01, NO_CAUSE); m.wet = g[7]!; m.shade = .9;
      const s = matterSkin(m, VISIBLE, LIST), to = [...g.subarray(0, 3)] as unknown as V3, eye = [...g.subarray(4, 7)] as unknown as V3;
      [...matterSun(s, to, .005, eye), ...matterSky(s, [1, 2, 3], eye).map((x, c) => x + matterSkyBehind(s, [3, 1, 2], eye)[c]!), ...s.warm].forEach((x, k) => { worst = Math.max(worst, Math.abs(out[9 * i + k]! - x) / (Math.abs(x) + 1e-3)); });
    });
    expect(worst).toBeLessThan(2e-4);
  });

  it('gives the twin of two matters side by side, and of four by weight', () => {
    const N = 500, table = new MatterTable(LIST), given = new Float32Array(N * 8), rows = Array.from({ length: 2 * N }, () => table.add(someRow())), w = rows.map(() => random());
    for (let i = 0; i < N; i++) given.set([rows[2 * i]!, rows[2 * i + 1]!, w[i]!, 0, random(), random(), 0, 0], 8 * i);
    const out = run(table.words(VISIBLE), given, N, 13, `let g = given[2u * i]; let h = given[2u * i + 1u]; let c = Cause(0.0, 0.5, 1.0, 0.0); let n = vec3f(0.0, 0.0, 1.0);
      var a = mat_at(u32(g.x), vec3f(0.0), n, 0.01, c); var b = mat_at(u32(g.y), vec3f(0.0), n, 0.01, c); a.shade = 0.5 + h.x; b.shade = 0.5 + h.y; let m = matter_over(a, b, g.z);
      for (var k = 0u; k < 4u; k++) { out[o + k] = select(f32(m.sub[k]), -1.0, m.sub[k] == NO_ROW); out[o + 4u + k] = m.share[k]; } out[o + 8u] = m.shade; out[o + 9u] = m.rough; out[o + 10u] = m.thick_m;
      let q = mat_mixed(vec4u(u32(g.x), u32(g.y), NO_ROW, NO_ROW), vec4f(2.0 * (1.0 - g.z), 2.0 * g.z, 5.0, 0.0), vec3f(0.0), n, 0.01, c); out[o + 11u] = q.rough; out[o + 12u] = q.shade;`);
    let worst = 0;
    for (let i = 0; i < N; i++) { const [a, b] = [rows[2 * i]!, rows[2 * i + 1]!].map(r => matterAt(unpackMaterial(packMaterial(table.materials[r]!)), [0, 0, 0], [0, 0, 1], .01, NO_CAUSE)) as [Matter, Matter]; const rough = a.rough + (b.rough - a.rough) * w[i]!; a.shade = .5 + given[8 * i + 4]!; b.shade = .5 + given[8 * i + 5]!; const m = matterOver(a, b, w[i]!);
      expect(m.share.reduce((x, y) => x + y, 0)).toBeCloseTo(1, 9); [...m.sub.map(s => s === NONE ? -1 : s), ...m.share, m.shade, m.rough, m.thickM, rough, 1].forEach((x, k) => { worst = Math.max(worst, Math.abs(out[13 * i + k]! - x) / Math.max(1, Math.abs(x))); }); }
    expect(worst).toBeLessThan(1e-5);
  });

  it('has the black body from 3 K to 1e8 K, in light and in heat', () => {
    const T = Array.from({ length: 300 }, () => Math.exp(between(Math.log(3), Math.log(1e8)))), given = new Float32Array(T.length * 8), table = new MatterTable();
    T.forEach((t, i) => { given[8 * i] = Math.log(t); });
    for (const bands of [VISIBLE, WARM]) {
      const out = run(table.words(bands), given, T.length, 3, 'let a = planck(given[2u * i].x); for (var k = 0u; k < 3u; k++) { out[o + k] = a[k]; }');
      T.forEach((t, i) => bands.channels.forEach((ch, c) => { const real = ch.reduce((a, [um, w]) => a + w * radiance(t, um), 0); if (real > 1e-25) expect(Math.abs(out[3 * i + c]! / real - 1), `${t} K`).toBeLessThan(.003); }));
    }
    expect(PLANCK.steps * 16).toBe(4096);
  });
});

describe('a family', () => {
  // The filter: one wide look must equal the mean of the narrow ones in it, or a surface changes its colour with distance.
  it.each(FAMILIES.map((f, i) => [f.id, i] as const))('is the mean over the pixel: %s', (_, family) => {
    for (let i = 0; i < 40; i++) {
      const r = { ...unpackMaterial(packMaterial(someRow())), family }, q: V3 = [between(-1, 1), between(-1, 1), 0], fp = 10 ** between(-4, -1), sum = [0, 0, 0, 0, 0], n: V3 = [0, 0, 1];
      for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) { const m = matterAt(r, [q[0] + (a - 3.5) * fp, q[1] + (b - 3.5) * fp, 0], n, fp, NO_CAUSE); m.sub.forEach((s, k) => { const at = r.sub.indexOf(s); if (s !== NONE) sum[at < 0 ? k : at]! += m.share[k]! / 64; }); sum[4]! += m.shade / 64; }
      const wide = matterAt(r, q, n, 8 * fp, NO_CAUSE), got = [0, 0, 0, 0, wide.shade];
      wide.sub.forEach((s, k) => { const at = r.sub.indexOf(s); if (s !== NONE) got[at < 0 ? k : at]! += wide.share[k]!; });
      got.forEach((x, k) => expect(Math.abs(x - sum[k]!)).toBeLessThan(.08));
    }
  });
});

describe('light', () => {
  it('is never more than came, from any side', () => {
    for (let i = 0; i < 40; i++) {
      const m = matterAt(unpackMaterial(packMaterial(someRow())), [0, 0, 0], [0, 0, 1], .01, NO_CAUSE), eye = way(true); m.wet = random();
      const s = { ...matterSkin(m, VISIBLE, LIST) }; s.rough = Math.max(s.rough, .15);
      // Turned round: what one way out receives of an even sky of radiance 1.
      const sum = [0, 0, 0], N = 160;
      for (let a = 0; a < N; a++) for (let b = 0; b < 2 * N; b++) { const z = (a + .5) / N, r = Math.sqrt(1 - z * z), q = Math.PI * (b + .5) / N, L = matterSun(s, [r * Math.cos(q), r * Math.sin(q), z], 0, eye); for (let c = 0; c < 3; c++) sum[c]! += L[c as 0]! * Math.PI / N / N; }
      for (const x of sum) expect(x).toBeLessThan(1.01);
    }
  });
  it('a thin thing: what comes back, goes through and stays is what came', () => {
    const s = (loss: number, scatter: number) => ({ sent: [.5, .5, .5] as [number, number, number], metal: 0, loss: [loss, loss, loss] as [number, number, number], scatter });
    // Without loss nothing stays; without scatter it is Bouguer's law; twice the thickness is two layers one behind the other (Stokes).
    for (const S of [100, 3000, 1e5]) { const l = thinLayer(s(0, S), 2e-4); expect(l.back[0] + l.through[0]).toBeCloseTo(1, 2); expect(l.through[0]).toBeCloseTo(1 / (1 + S * 2e-4), 2); }
    for (const K of [10, 1000, 2e4]) { const l = thinLayer(s(K, 0), 2e-4); expect(l.through[0]).toBeCloseTo(Math.exp(-K * 2e-4), 2); expect(l.back[0]).toBeLessThan(.001); }
    for (let i = 0; i < 200; i++) { const q = s(10 ** between(1, 5), 10 ** between(2, 5)), t = 10 ** between(-5, -3), one = thinLayer(q, t), two = thinLayer(q, 2 * t), [r, h] = [one.back[0], one.through[0]]; expect(r + h).toBeLessThanOrEqual(1); expect(two.through[0]).toBeCloseTo(h * h / (1 - r * r), 3); expect(two.back[0]).toBeCloseTo(r + h * h * r / (1 - r * r), 3); }
    expect(thinLayer(s(0, 0), 1e-6)).toEqual({ back: [.5, .5, .5], through: [0, 0, 0] });
  });
  it('through a thin thing is never more than came, both sides together', () => {
    for (let i = 0; i < 25; i++) {
      const m = matterAt(unpackMaterial(packMaterial({ ...someRow(), thickM: 10 ** between(-6, -3) })), [0, 0, 0], [0, 0, 1], .01, NO_CAUSE), eye = way(true), s = { ...matterSkin(m, VISIBLE, LIST) }; s.rough = Math.max(s.rough, .15); const sum = [0, 0, 0], N = 100;
      for (let a = 0; a < 2 * N; a++) for (let b = 0; b < 2 * N; b++) { const z = (a + .5) / N - 1, r = Math.sqrt(1 - z * z), q = Math.PI * (b + .5) / N, L = matterSun(s, [r * Math.cos(q), r * Math.sin(q), z], 0, eye); for (let c = 0; c < 3; c++) sum[c]! += L[c as 0]! * Math.PI / N / N; } for (const x of sum) expect(x).toBeLessThan(1.01);
    }
  });
  it('a green leaf against the sun is bright green, and the same matter thick lets none through', () => {
    const leaf = SUBSTANCES.findIndex(x => x.id === 'oak leaf'), row = materialRow({ sub: [leaf, NONE, NONE, NONE], thickM: 2e-4 }), at = (r: MaterialRow) => matterSkin(matterAt(unpackMaterial(packMaterial(r)), [0, 0, 0], [0, 0, 1], .01, NO_CAUSE), VISIBLE), thin = at(row), thick = at({ ...row, thickM: 0 });
    const behind = matterSun(thin, [0, 0, -1], .005, [0, 0, 1]); expect(behind[1]).toBeGreaterThan(3 * behind[0]); expect(behind[1]).toBeGreaterThan(8 * behind[2]); expect(thin.through[1]).toBeGreaterThan(.08); expect(thin.through[1]).toBeLessThan(.4); expect(thick.through).toEqual([0, 0, 0]); expect(matterSun(thick, [0, 0, -1], .005, [0, 0, 1])).toEqual([0, 0, 0]); thin.sent.forEach((x, c) => expect(x).toBeLessThanOrEqual(thick.sent[c]! + 1e-9));
  });
  it('moss on bark sends back what its share says', () => {
    const [bark, moss] = ['oak bark', 'moss'].map(id => matterAt(materialRow({ sub: [SUBSTANCES.findIndex(x => x.id === id), NONE, NONE, NONE] }), [0, 0, 0], [0, 0, 1], .01, NO_CAUSE)) as [Matter, Matter]; moss.shade = .7; bark.shade = 1.2;
    const [a, b, both] = [bark, moss, matterOver(bark, moss, .3)].map(m => matterSkin(m, VISIBLE)); for (let c = 0; c < 3; c++) expect(both!.sent[c]).toBeCloseTo(.7 * a!.sent[c]! + .3 * b!.sent[c]!, 9); expect(matterOver(bark, moss, 0)).toBe(bark); expect(matterOver(bark, moss, 1)).toBe(moss);
  });
  it('is the same both ways round', () => {
    const s = matterSkin(matterAt({ ...someRow(), thickM: 0 }, [0, 0, 0], [0, 0, 1], .01, NO_CAUSE), VISIBLE, LIST);
    for (let i = 0; i < 100; i++) { const a = way(true), b = way(true); matterSun(s, a, 0, b).forEach((x, c) => expect(x / a[2] / (matterSun(s, b, 0, a)[c]! / b[2])).toBeCloseTo(1, 9)); }
  });
  it('darkens wet ground', () => {
    const m = matterAt(materialRow({}), [0, 0, 0], [0, 0, 1], .01, NO_CAUSE), dry = matterSkin(m, VISIBLE), wet = matterSkin({ ...m, wet: 1 }, VISIBLE);
    expect(wet.sent[0]).toBeCloseTo(.2 / (1.7689 * .8 + .2), 6); expect(wet.warm[0]).toBeGreaterThan(dry.warm[0]);
  });
});

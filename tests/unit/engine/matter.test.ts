// Matter (src/engine/matter): the row, the table, the families and the light. The shader is run by the wgsl_reflect interpreter; no graphics chip has run it.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import type { Bands } from '../../../src/photometric/body/frame';
import { radiance } from '../../../src/photometric/body/scene';
import { matterAt, matterCode } from '../../../src/engine/matter/compose';
import { FAMILIES } from '../../../src/engine/matter/families/index';
import { matterSkin, matterSky, matterSun } from '../../../src/engine/matter/light';
import { KINDS } from '../../../src/engine/matter/kinds';
import { packMaterial, unpackMaterial } from '../../../src/engine/matter/row';
import { SUBSTANCES } from '../../../src/engine/matter/substances';
import { MatterTable, PLANCK, substanceFloats } from '../../../src/engine/matter/table';
import { NONE, NO_CAUSE, materialRow, type Cause, type Matter, type MaterialRow, type Substance, type V3 } from '../../../src/engine/matter/types';

let state = 7;
const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
const between = (a: number, b: number) => a + (b - a) * random();
const way = (up = false): V3 => { const z = up ? between(.05, 1) : between(-1, 1), a = between(0, 6.283), r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; };
const VISIBLE: Bands = { channels: [[[.65, 1]], [[.55, .6], [.53, .4]], [[.45, 1]]], z: 0 };
const WARM: Bands = { channels: [[[24, 1]], [[12, 1]], [[8, 1]]], z: 0 };
const LIST: Substance[] = [...SUBSTANCES,
  { id: 'red', um: [.4, .7], sent: [.05, .6], index: 1.6, inertia: 1200, lossPerM: [4000, 400], scatterPerM: 9000, source: 'test', measured: false },
  { id: 'gold', um: [.45, .55, .65], sent: [0], metal: { n: [1.4, .35, .16], k: [1.9, 2.7, 3.5] }, index: 1, inertia: 25000, source: 'test', measured: false }];

const someRow = (): MaterialRow => {
  const n = 1 + Math.floor(random() * 4), sub = [0, 1, 2, 3].map(i => i < n ? Math.floor(random() * LIST.length) : NONE), share = sub.map(s => s === NONE ? 0 : random() + .01);
  return materialRow({ family: 0, form: Math.floor(random() * 256), flags: Math.floor(random() * 65536), seed: Math.floor(random() * 2 ** 32), sub: sub as never, share: share as never,
    film: random() < .5 ? NONE : 1, filmUm: between(0, 300), rough: between(0, 1), reliefM: between(0, .01), piece: { length: between(0, .5), height: random(), depth: random(), joint: between(0, .02) },
    answers: { heat: random(), water: random(), wind: random(), life: random(), touch: random(), time: random(), radiation: random() }, own: Array.from({ length: 10 }, () => between(-50, 50)) });
};

const flat = (m: Matter) => [...m.sub, ...m.share, ...m.n, m.rough, m.kelvin, m.shade, m.open, m.wet, m.film, m.filmUm, m.thickM, m.below];
/** The interpreter multiplies in doubles and loses low bits: the same product in halves, which it keeps. */
const exact = (code: string) => { const out = code.replace('{ return a * b; }', '{ let lo = (a & 65535u) * (b & 65535u); let hi = ((a >> 16u) & 65535u) * (b & 65535u) + (a & 65535u) * ((b >> 16u) & 65535u); return lo + (hi & 65535u) * 65536u; }'); if (out === code) throw new Error('no mm to replace'); return out; };
const kindRow = (i: number): MaterialRow => { const all = Object.values(KINDS), r = all[i % all.length]!(1 + Math.floor(random() * 2 ** 31)); return { ...r, own: r.own.map(x => x * between(.8, 1.2)) }; };
/** The interpreter keeps whole numbers in structs as 32-bit floats, in which 0xffffffff becomes 0: it gets a mark for "none" that a float can hold.
 * Runs `body` for every one of `n` rows of eight numbers in `given`; it fills `out[o ..]`. */
function run(words: Uint32Array, given: Float32Array, n: number, each: number, body: string): Float32Array {
  const out = new Float32Array(n * each);
  const exec = new WgslExec(new WgslParser().parse(`${exact(matterCode()).replace('0xffffffffu', '0xffff00u')}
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
    const N = 4096, table = new MatterTable(), given = new Float32Array(N * 12), n: V3[] = [];
    const rows = Array.from({ length: N }, (_, i) => table.add(i % 20 ? kindRow(i) : materialRow({ seed: i, rough: random() }))), causes = rows.map((): Cause => ({ edge: random(), own: random(), up: between(-1, 1), age: random() < .2 ? 0 : random() }));
    rows.forEach((row, i) => { n.push(way().map(Math.fround) as unknown as V3); given.set([between(-3, 3), between(-3, 3), between(-3, 3), row, ...n[i]!, 10 ** between(-4, 0), causes[i]!.edge, causes[i]!.own, causes[i]!.up, causes[i]!.age], 12 * i); });
    const out = run(table.words(VISIBLE), given, N, 20, `let g = given[3u * i]; let h = given[3u * i + 1u]; let q = given[3u * i + 2u]; let m = mat_at(u32(g.w), g.xyz, h.xyz, h.w, Cause(q.x, q.y, q.z, q.w));
      for (var k = 0u; k < 4u; k++) { out[o + k] = select(f32(m.sub[k]), -1.0, m.sub[k] == NO_ROW); out[o + 4u + k] = m.share[k]; }
      out[o + 8u] = m.n.x; out[o + 9u] = m.n.y; out[o + 10u] = m.n.z; out[o + 11u] = m.rough; out[o + 12u] = m.kelvin; out[o + 13u] = m.shade; out[o + 14u] = m.open; out[o + 15u] = m.wet;
      out[o + 16u] = select(f32(m.film), -1.0, m.film == NO_ROW); out[o + 17u] = m.film_um; out[o + 18u] = m.thick_m; out[o + 19u] = select(f32(m.below), -1.0, m.below == NO_ROW);`);
    const bad: Record<string, number> = {};
    rows.forEach((row, i) => {
      const g = given.subarray(12 * i, 12 * i + 12), r = unpackMaterial(packMaterial(table.materials[row]!));
      const far = Math.max(...flat(matterAt(r, [g[0]!, g[1]!, g[2]!], n[i]!, g[7]!, { edge: g[8]!, own: g[9]!, up: g[10]!, age: g[11]! })).map((x, k) => { const w = x === NONE ? -1 : x; return Math.abs(out[20 * i + k]! - w) / Math.max(1, Math.abs(w)); }));
      if (!(far < 1e-4)) { const id = FAMILIES[r.family]!.id; bad[id] = (bad[id] ?? 0) + 1; }
    });
    // A point on a border may fall to the other side of it by the last bit of a number.
    expect(bad, JSON.stringify(bad)).toEqual({});
  });

  it('gives the twin of the light', () => {
    const N = 600, table = new MatterTable(LIST), given = new Float32Array(N * 8), rows = Array.from({ length: N }, () => table.add(someRow())), n: V3 = [0, 0, 1], wet = rows.map(() => random());
    rows.forEach((row, i) => given.set([...way(true), row, ...way(true), wet[i]!], 8 * i));
    const out = run(table.words(VISIBLE), given, N, 9, `let g = given[2u * i]; let h = given[2u * i + 1u]; var m = mat_at(u32(g.w), vec3f(0.0), vec3f(0.0, 0.0, 1.0), 0.01, Cause(0.0, 0.5, 1.0, 0.0));
      m.wet = h.w; m.shade = 0.9; let s = matter_skin(m); let a = matter_sun(s, g.xyz, 0.005, h.xyz); let b = matter_sky(s, vec3f(1.0, 2.0, 3.0), h.xyz);
      for (var k = 0u; k < 3u; k++) { out[o + k] = a[k]; out[o + 3u + k] = b[k]; out[o + 6u + k] = s.warm[k]; }`);
    let worst = 0;
    rows.forEach((row, i) => {
      const g = given.subarray(8 * i, 8 * i + 8), m = matterAt(unpackMaterial(packMaterial(table.materials[row]!)), [0, 0, 0], n, .01, NO_CAUSE); m.wet = g[7]!; m.shade = .9;
      const s = matterSkin(m, VISIBLE, LIST), to = [...g.subarray(0, 3)] as unknown as V3, eye = [...g.subarray(4, 7)] as unknown as V3;
      [...matterSun(s, to, .005, eye), ...matterSky(s, [1, 2, 3], eye), ...s.warm].forEach((x, k) => { worst = Math.max(worst, Math.abs(out[9 * i + k]! - x) / (Math.abs(x) + 1e-3)); });
    });
    expect(worst).toBeLessThan(2e-4);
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
  // Families with pieces: families.test.ts, over many pieces at once.
  it.each([['plain', 0]] as const)('is the mean over the pixel: %s', (_, family) => {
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
  it('is the same both ways round', () => {
    const s = matterSkin(matterAt(someRow(), [0, 0, 0], [0, 0, 1], .01, NO_CAUSE), VISIBLE, LIST);
    for (let i = 0; i < 100; i++) { const a = way(true), b = way(true); matterSun(s, a, 0, b).forEach((x, c) => expect(x / a[2] / (matterSun(s, b, 0, a)[c]! / b[2])).toBeCloseTo(1, 9)); }
  });
  it('darkens wet ground', () => {
    const m = matterAt(materialRow({}), [0, 0, 0], [0, 0, 1], .01, NO_CAUSE), dry = matterSkin(m, VISIBLE), wet = matterSkin({ ...m, wet: 1 }, VISIBLE);
    expect(wet.sent[0]).toBeCloseTo(.2 / (1.7689 * .8 + .2), 6); expect(wet.warm[0]).toBeGreaterThan(dry.warm[0]);
  });
});

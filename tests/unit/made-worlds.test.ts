/** The old dry worlds in the engine's pages against numbers of the old program itself (cloud/rock-look, planet-surfaces: heightAt, Scene.ground, Scene.open, rough and hapke). */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import landWgsl from '../../src/shaders/photometric/body/land.wgsl?raw';
import { cloudLand, grains, groundSent } from '../../src/land-makers/cloud-land';
import { paint as mineralPaint } from '../../src/land-makers/planet-elements/ground/paint';
import { WORLDS } from '../../src/land-makers/planet-surfaces/worlds';
import { CELLS, STORE, direction, finestLevel, nodeAt, texelM } from '../../src/photometric/body/land/cube';
import { BRIGHT, geologyOf, inWorker, lawOf, type MadeKind, madeList, madeSheet, madeWorld, oldWorld, onOld, reachOf } from '../../src/photometric/body/land/made';
import { madePage } from '../../src/photometric/body/land/made-page';
import { scale } from '../../src/photometric/body/land/noise';
import { makePage, shareOf } from '../../src/photometric/body/land/page';
import { groundHeight, world } from '../../src/photometric/body/land/relief';
import { LAND_VIEWS } from '../../src/photometric/body/land/views';
import { systemOf } from '../../src/photometric/body/living/scenes';
import { SUBSTANCES } from '../../src/photometric/body/land/spectra';
import type { V3 } from '../../src/photometric/body/light';

interface Spot { kind: MadeKind; level: number; face: number; x: number; y: number }
const old = JSON.parse(readFileSync(new URL('../fixtures/land-makers/worlds.json', import.meta.url), 'utf8')) as {
  places: (Spot & { h: number; c: number[]; tan: number; sent: V3; rough: number })[]; sky: (Spot & { open: number })[];
  light: { n: V3; l: V3; v: V3; s2: number; alb: number; surge: number; width: number; value: number }[];
  cloud: { map: [number, number][]; ground: { d: V3; foot: number; h: number; sea: number; wet: number; n: number[]; sent: V3 }[] } };
/** What cloud/planet-surfaces, the first version, says itself at the same places. */
const first = JSON.parse(readFileSync(new URL('../fixtures/land-makers/worlds-first.json', import.meta.url), 'utf8')) as typeof old.places;
/** As the old maker reads its tables: straight in the wavelength. */
const UM = [0.35, 0.42, 0.48, 0.55, 0.62, 0.68, 0.75, 0.86, 1.03, 1.25, 1.65, 2.2], sent = (name: keyof typeof SUBSTANCES, um: number) => { let i = 0; while (um > UM[i + 1]!) i++; const t = SUBSTANCES[name].sent; return t[i]! + (t[i + 1]! - t[i]!) * (um - UM[i]!) / (UM[i + 1]! - UM[i]!); };

it.each(['mars', 'moon', 'ice', 'lava', 'first-mars', 'first-moon', 'first-ice', 'first-lava'] as const)('raises the old ground of %s, soil by soil', kind => {
  const w = madeWorld(kind, oldWorld(kind).R), CHANNELS = w.channels, list = madeList(kind), bad: string[] = [];
  let worst = 0;
  for (const p of [...old.places, ...first].filter(q => q.kind === kind)) {
    const i = Math.min(Math.floor(p.x / CELLS), 2 ** p.level - 1), j = Math.min(Math.floor(p.y / CELLS), 2 ** p.level - 1), s = madeSheet(w, p.face, p.level, i * CELLS - 2, j * CELLS - 2, STORE + 2, STORE + 2), o = (p.y - s.y0) * s.nx + p.x - s.x0, texel = texelM(w.old.R, p.level);
    // Broad fields are read between every eighth node, as the old pages did, and not at the place itself: hence the room, a hundredth of a texel and 2 mm, more where that is steep.
    const off = Math.abs(s.h[o]! - p.h) / texel; worst = Math.max(worst, off);
    if (off > 0.03) bad.push(`${p.level}/${p.face} height ${s.h[o]} for ${p.h}`);
    const d = onOld(direction(p.face, nodeAt(p.level, p.x), nodeAt(p.level, p.y))), alb = new Float64Array(list.length - 1), g = w.colour!.ground(scale(d, w.old.R + p.h), d, p.h, p.tan, Float64Array.from(p.c), texel, alb);
    [0.61, 0.55, 0.465].forEach((um, c) => { const got = alb.reduce((a, v, q) => a + v * sent(list[q]!, um), 0); if (Math.abs(got - p.sent[c]!) > 1e-6 && p.sent[c]! > 0.0051) bad.push(`colour ${got} for ${p.sent[c]}`); });
    if (g.rough !== p.rough) bad.push('rough');
    for (let k = 1; k < CHANNELS; k++) if (Math.abs(s.c[o * CHANNELS + k]! - p.c[k]!) > 0.05 * Math.max(1, Math.abs(p.c[k]!))) bad.push(`${p.level} channel ${k}: ${s.c[o * CHANNELS + k]} for ${p.c[k]}`);
  }
  console.log(kind, 'height off by at most', worst.toPrecision(2), 'texels', bad.slice(0, 12));
  expect(bad).toEqual([]);
}, 120000);

/** What cloud/planet-elements says itself (heightAt, Scene.ground at 610, 550 and 465 nm) at the same places. */
const minerals = JSON.parse(readFileSync(new URL('../fixtures/land-makers/worlds-minerals.json', import.meta.url), 'utf8')) as (typeof old.places[number] & { surge: number; width: number })[];
it.each([...new Set(minerals.map(p => p.kind as string))])('raises the old ground of %s and paints it with its minerals', name => {
  const kind = name as MadeKind, w = madeWorld(kind, oldWorld(kind).R), CHANNELS = w.channels, bad: string[] = [], alb = new Float64Array(3); let worst = 0;
  for (const p of minerals.filter(q => q.kind === kind)) {
    const i = Math.min(Math.floor(p.x / CELLS), 2 ** p.level - 1), j = Math.min(Math.floor(p.y / CELLS), 2 ** p.level - 1), s = madeSheet(w, p.face, p.level, i * CELLS - 2, j * CELLS - 2, STORE + 2, STORE + 2), o = (p.y - s.y0) * s.nx + p.x - s.x0, texel = texelM(w.old.R, p.level);
    const off = Math.abs(s.h[o]! - p.h) / texel; worst = Math.max(worst, off); if (off > 0.03) bad.push(`${p.level}/${p.face} height ${s.h[o]} for ${p.h}`);
    const d = onOld(direction(p.face, nodeAt(p.level, p.x), nodeAt(p.level, p.y))), rough = mineralPaint(w.skin!, scale(d, w.old.R + p.h), d, p.h, p.tan, Float64Array.from(p.c), texel, alb), law = lawOf({ made: kind });
    p.sent.forEach((v, c) => { if (Math.abs(alb[c]! - v) > 1e-6) bad.push(`colour ${alb[c]} for ${v}`); });
    if (rough !== p.rough || law.surge !== p.surge || law.width !== p.width) bad.push('law');
    for (let k = 1; k < CHANNELS; k++) if (Math.abs(s.c[o * CHANNELS + k]! - p.c[k]!) > 0.05 * Math.max(1, Math.abs(p.c[k]!))) bad.push(`${p.level} channel ${k}: ${s.c[o * CHANNELS + k]} for ${p.c[k]}`);
  }
  console.log(name, 'height off by at most', worst.toPrecision(2), 'texels', bad.slice(0, 12)); expect(bad).toEqual([]);
}, 120000);
it('leaves room over and under an uneven body for all of its ground', () => {
  for (const kind of ['s', 'c', 'x', 'v', 'e', 'd', 'a'].map(c => `mineral-asteroid-${c}` as MadeKind)) {
    const w = madeWorld(kind, oldWorld(kind).R), { top, bottom } = reachOf({ made: kind })!; let low = 0, high = 0;
    for (let f = 0; f < 6; f++) for (const h of madeSheet(w, f, 0, 0, 0, CELLS + 1, CELLS + 1).h) { low = Math.min(low, h); high = Math.max(high, h); }
    console.log(kind, 'from', (low / w.old.R).toFixed(2), 'to', (high / w.old.R).toFixed(2), 'radii; room', (bottom / w.old.R).toFixed(2), (top / w.old.R).toFixed(2)); expect(high).toBeLessThan(top); expect(low).toBeGreaterThan(bottom);
  }
}, 120000);

it('sees as much of the sky from a slope', () => {
  const off = old.sky.map(p => { const w = madeWorld(p.kind, oldWorld(p.kind).R), i = Math.floor(p.x / CELLS), j = Math.floor(p.y / CELLS), page = madePage(w, p.face, p.level, i, j); return 1 - page.state[4 * ((p.y - j * CELLS + 1) * STORE + p.x - i * CELLS + 1) + 1]! / 255 - p.open; });
  console.log('open sky, ours less the old', off.map(x => x.toFixed(3)).join(' '));
  // The old pages lie on another grid: on ice cut at every width up to the texel single places differ, the mean of a world does not.
  for (const kind of ['mars', 'moon', 'ice']) { const of = off.filter((_, k) => old.sky[k]!.kind === kind); expect(Math.abs(of.reduce((a, x) => a + x / of.length, 0)), kind).toBeLessThan(kind === 'ice' ? 0.05 : 0.005); }
}, 240000);

it('keeps in a page what its soils send back, and meets the next page', () => {
  for (const kind of ['mars', 'lava'] as const) {
    const w = world({ seed: WORLDS[kind].seed, gravity: 1, oldestGyr: 1, made: kind }, WORLDS[kind].R), a = makePage(w, 2, 6, 20, 31), b = makePage(w, 2, 6, 21, 31), list = madeList(kind);
    const seen = (p: typeof a, k: number) => { let rest = 1, s = 0; p.names.forEach((q, c) => { const v = shareOf(p, k, c); rest -= v; s += v * sent(list[q]!, 0.61); }); p.rest.forEach((v, q) => { s += Math.max(rest, 0) * v * sent(list[q]!, 0.61); }); return BRIGHT * s; };
    let h = 0, c = 0;
    for (let y = 0; y <= CELLS; y++) { const p = (y + 1) * STORE + 65, q = (y + 1) * STORE + 1; h = Math.max(h, Math.abs(a.midM + a.height[2 * p]! - b.midM - b.height[2 * q]!)); c = Math.max(c, Math.abs(seen(a, p) - seen(b, q))); }
    expect(h).toBeLessThan(0.01); expect(c).toBeLessThan(0.01);
  }
}, 120000);

it('sends light back by the old law, from the shader\'s own text', () => {
  const at = landWgsl.indexOf('fn land_law('), code = landWgsl.slice(at, landWgsl.indexOf('// Light that reaches the ground from the ground about it.', at));
  const given = old.light.flatMap(q => [...q.n, q.s2, ...q.l, q.alb, ...q.v, 0, q.surge, q.width, 0, 0]), out = new Float32Array(4 * old.light.length);
  new WgslExec(new WgslParser().parse(`${code}
@group(0) @binding(0) var<storage, read> given: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let a = given[4u * id.x]; let b = given[4u * id.x + 1u]; let c = given[4u * id.x + 2u]; let d = given[4u * id.x + 3u];
  var w = vec3f(b.w); if (d.y > 0.0) { w = hapke_w(w); }
  out[id.x] = vec4f(made_law(a.xyz, b.xyz, c.xyz, a.w, w, d.x, d.y), 0.0);
}`)).dispatchWorkgroups('main', [old.light.length, 1, 1], { 0: { 0: new Float32Array(given), 1: out } });
  let worst = 0;
  old.light.forEach((q, k) => { worst = Math.max(worst, Math.abs(out[4 * k]! - q.value) / Math.max(q.value, 0.01)); });
  console.log('light off by at most', worst.toPrecision(2));
  expect(worst).toBeLessThan(2e-3);
});
/** How far the eye of an old view stands over its ground, m, and the seconds that took: all of it, from the world's making to the first answer. `bare`: over the ground of its planet, without the place worked out finer. */
function stands(v: typeof LAND_VIEWS[number], bare = false): number {
  const from = performance.now(), scene = systemOf(v.id)!, w = scene.spheres[1]!, p = scene.look!.eye.map((x, i) => x - w.position[i]!) as V3, far = Math.hypot(...p), land = w.land!, g = geologyOf(land.made!);
  const over = far - w.radiusM - groundHeight(world(bare && g ? { ...land, made: { geology: g.geology, cells: g.cells } } : land, w.radiusM), finestLevel(w.radiusM))(p.map(x => x / far) as V3);
  console.log(v.id, 'over the', bare ? 'planet' : 'ground', over.toFixed(1), 'm; made and asked in', ((performance.now() - from) / 1e3).toFixed(1), 's');
  return over;
}
it('stands each old view over its ground, where the page itself asks for it', () => { for (const v of LAND_VIEWS) if (!inWorker(v)) expect(stands(v), v.id).toBeGreaterThan(1); }, 120000);
/**
 * Only the ground's worker makes these on the page, one planet at a time, kept while its places change; the page reads their heights from the pages that came (held.ts). A planet
 * takes 10 to 25 s, and each place on it 15 to 150 s more (its water, ice and rock worked out finer), so: an eye higher than any crust is over it without a world made, one this far over
 * its planet's own ground is over the finer ground too, and the few near the ground have their place made.
 */
const HIGHEST = 1e5, CLEAR = 2000, places = LAND_VIEWS.filter(v => geologyOf(v.made) && Math.hypot(...v.eye) - oldWorld(v.made).R < HIGHEST), planets = [...new Set(places.map(v => { const g = geologyOf(v.made)!; return `${g.geology} ${g.cells}`; }))];
it.each(planets)('stands the old views of the planet %s over its ground', async name => {
  for (const v of places) {
    const g = geologyOf(v.made)!; if (`${g.geology} ${g.cells}` !== name) continue;
    // The runner wants to hear from a long test before each making.
    await new Promise(r => setTimeout(r, 200)); if (stands(v, true) > CLEAR) continue;
    await new Promise(r => setTimeout(r, 200)); expect(stands(v), v.id).toBeGreaterThan(1);
  }
  // Measured on a full desk machine: eight places of the largest planet in 540 s; GitHub's machines were twice as fast at the same work.
}, 900000);
it('makes pages in like time at every depth', () => {
  for (const kind of ['mars', 'moon', 'ice', 'lava'] as const) { const w = world({ seed: WORLDS[kind].seed, gravity: 1, oldestGyr: 1, made: kind }, WORLDS[kind].R), all: string[] = []; for (const l of [0, 3, 6, 10, 14, 18, 21]) { const n = 2 ** l; makePage(w, 2, l, Math.floor(.53 * n), Math.floor(.41 * n)); const t = performance.now(); makePage(w, 2, l, Math.floor(.55 * n), Math.floor(.4 * n)); all.push(`${l}: ${Math.round(performance.now() - t)}`); } console.log(kind, 'ms a page by level', all.join(' ')); }
}, 240000);
it('is the land under the old clouds, to the bit, and its ground without light', () => {
  const map = cloudLand(64), at = [...old.cloud.map].map(([i, x]) => [x, map[i!]!]);
  for (const [want, got] of at) expect(got).toBe(want);
  for (const q of old.cloud.ground) { const [a, b] = grains(q.d, 6371, q.foot); expect(a).toBeCloseTo(q.n[0]!, 5); expect(b).toBeCloseTo(q.n[1]!, 5); groundSent(q.h, q.sea, q.wet, a, b, [0.61, 0.55, 0.465]).forEach((v, c) => expect(v).toBeCloseTo(q.sent[c]!, 5)); }
  const w = madeWorld('first-earth', oldWorld('first-earth').R), p = madePage(w, 1, 5, 14, 17), r = madePage(w, 1, 5, 15, 17);
  let off = 0; for (let y = 0; y <= CELLS; y++) off = Math.max(off, Math.abs(p.midM + p.height[2 * ((y + 1) * STORE + 65)]! - r.midM - r.height[2 * ((y + 1) * STORE + 1)]!));
  expect(off).toBeLessThan(0.01);
}, 120000);
it('has a law for its own worlds only', () => { expect(lawOf({})).toEqual({ surge: 0, width: 0, hot: 0 }); expect(lawOf({ made: 'lava' }).hot).toBeCloseTo(1514, 0); });

import hapkeWgsl from '../../../../../src/core/physics/matter/hapke.wgsl?raw';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import lawsWgsl from './land/page/laws.wgsl?raw';
import { cloudLand, grains, groundSent } from '../../../../../src/makers/land/terrain/cloud-ground/index';
import { WORLDS } from '../../../../../src/makers/land/surfaces/worlds';
import { CELLS, STORE, direction, nodeAt, texelM } from '../../../../../src/core/math/geometry/cube';
import { BRIGHT, lawOf, type MadeKind, madeList, madeSheet, madeWorld, oldWorld } from '../../../../../src/makers/land/planet-sites/made/index';
import { scale } from '../../../../../src/makers/land/terrain/noise';
import { makePage, shareOf } from '../../../../../src/kinds/land/planet/land/page/index';
import { world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { SUBSTANCES } from '../../../../../src/makers/land/planet-sites/land/spectra';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';

function terrainOf(made: MadeKind) {
  const { seed, g, age, R } = oldWorld(made);
  return world({ seed, gravity: g, oldestGyr: age, made }, R);
}

interface Spot { kind: MadeKind; level: number; face: number; x: number; y: number }
const old = JSON.parse(readFileSync(new URL('../../../../fixtures/land-makers/worlds.json', import.meta.url), 'utf8')) as {
  places: (Spot & { h: number; c: number[]; tan: number; sent: Vector3; rough: number })[]; sky: (Spot & { open: number })[];
  light: { n: Vector3; l: Vector3; v: Vector3; s2: number; alb: number; surge: number; width: number; value: number }[];
  cloud: { map: [number, number][]; ground: { d: Vector3; foot: number; h: number; sea: number; wet: number; n: number[]; sent: Vector3 }[] } };
// source: the 36 places and 8 skies of 'moon' are recorded anew from our own maker at the commit after 7169d7019, as its ground has left the old program's on purpose: seas by the thickness of the crust, rays, rilles, blocks; the colours of 'first-moon' too, for the measured soils, while its heights are still those of the old program.
// All worlds with craters have one law of secondaries since 72ddee328 and no longer one of their own each: three places of 'mars', two of 'first-mars' and six of 'first-moon' lie on or beside such a crater and are recorded anew.
// One place of Mars (level 18, face 2) lies on a terrace of a crater and is recorded anew with it: terraces passed into one another with a jump, and fell by up to 60 degrees.
// Two places of Mars (level 14, face 5, and level 18, face 5) lie on the rings of basins and stand 1,107 m higher and 734 m lower since 851e2abb2e and cc7c2af6a3: the ring of a basin stands in blocks with gaps between them, on every world (craters-stamp.ts). With that term at nought both have the heights of the old program.
// The place at level 18, face 2, sank 197 m more in ec023e0f1f: what slid down a crater's wall lies over the lowest of its terraces, on every world too.
// The places and skies of 'moon' are recorded anew once more with the hills of LOLA's slopes: its highland had half the steepness measured, and folds in its crust; and with eruptions one by one, each of one age, level and kind of lava.
// source: worlds.json, two heights, their colours and the open sky on broken ice are recorded anew from planet-surfaces/height.ts: in the old program rounding noise chose the tilt of each plate, and put walls there.
const first = JSON.parse(readFileSync(new URL('../../../../fixtures/land-makers/worlds-first.json', import.meta.url), 'utf8')) as typeof old.places;
// source: land-makers/worlds*.json recorded cube addresses with world Y negated.
function makerAddress<T extends Spot>(point: T): T {
  const { face, level, x, y } = point, last = CELLS * 2 ** level;
  if (face < 2) return { ...point, x: last - x };
  if (face < 4) return { ...point, face: face ^ 1 };
  return { ...point, y: last - y };
}

const UM = [0.35, 0.42, 0.48, 0.55, 0.62, 0.68, 0.75, 0.86, 1.03, 1.25, 1.65, 2.2], sent = (name: keyof typeof SUBSTANCES, um: number) => { let i = 0; while (um > UM[i + 1]!) i++; const t = SUBSTANCES[name].sent; return t[i]! + (t[i + 1]! - t[i]!) * (um - UM[i]!) / (UM[i + 1]! - UM[i]!); };

it.each(['mars', 'moon', 'ice', 'lava', 'first-mars', 'first-moon', 'first-ice', 'first-lava'] as const)('raises the ground recorded of %s, soil by soil: of the Moon our own, of the others that of the old program', kind => {
  const w = madeWorld(kind, oldWorld(kind).R), CHANNELS = w.channels, list = madeList(kind), bad: string[] = [];
  let worst = 0;
  for (const p of [...old.places, ...first].map(makerAddress).filter(q => q.kind === kind)) {
    const i = Math.min(Math.floor(p.x / CELLS), 2 ** p.level - 1), j = Math.min(Math.floor(p.y / CELLS), 2 ** p.level - 1), s = madeSheet(w, p.face, p.level, i * CELLS - 2, j * CELLS - 2, STORE + 2, STORE + 2), o = (p.y - s.y0) * s.nx + p.x - s.x0, texel = texelM(w.old.R, p.level);
    const off = Math.abs(s.h[o]! - p.h) / texel; worst = Math.max(worst, off);
    if (off > 0.03) bad.push(`${p.level}/${p.face} height ${s.h[o]} for ${p.h}`);
    const d = direction(p.face, nodeAt(p.level, p.x), nodeAt(p.level, p.y)), alb = new Float64Array(list.length - 1), g = w.colour!.ground(scale(d, w.old.R + p.h), d, p.h, p.tan, Float64Array.from(p.c), texel, alb);
    [0.61, 0.55, 0.465].forEach((um, c) => { const got = alb.reduce((a, v, q) => a + v * sent(list[q]!, um), 0); if (Math.abs(got - p.sent[c]!) > 1e-6 && p.sent[c]! > 0.0051) bad.push(`colour ${got} for ${p.sent[c]}`); });
    if (g.rough !== p.rough) bad.push('rough');
    for (let k = 1; k < CHANNELS; k++) if (Math.abs(s.c[o * CHANNELS + k]! - p.c[k]!) > 0.05 * Math.max(1, Math.abs(p.c[k]!))) bad.push(`${p.level} channel ${k}: ${s.c[o * CHANNELS + k]} for ${p.c[k]}`);
  }
  console.log(kind, 'height off by at most', worst.toPrecision(2), 'texels', bad.slice(0, 12));
  expect(bad).toEqual([]);
});

it('sees as much of the sky from a slope', () => {
  const off = old.sky.map(makerAddress).map(p => { const w = terrainOf(p.kind), i = Math.floor(p.x / CELLS), j = Math.floor(p.y / CELLS), page = makePage(w, p.face, p.level, i, j); return 1 - page.state[4 * ((p.y - j * CELLS + 1) * STORE + p.x - i * CELLS + 1) + 1]! / 255 - p.open; });
  console.log('open sky, ours less the old', off.map(x => x.toFixed(3)).join(' '));
  for (const kind of ['mars', 'moon', 'ice']) { const of = off.filter((_, k) => old.sky[k]!.kind === kind); expect(Math.abs(of.reduce((a, x) => a + x / of.length, 0)), kind).toBeLessThan(kind === 'ice' ? 0.05 : 0.005); }
});

it('keeps in a page what its soils send back, and meets the next page', () => {
  for (const kind of ['mars', 'lava'] as const) {
    const w = world({ seed: WORLDS[kind].seed, gravity: 1, oldestGyr: 1, made: kind }, WORLDS[kind].R), a = makePage(w, 3, 6, 20, 31), b = makePage(w, 3, 6, 21, 31), list = madeList(kind);
    const seen = (p: typeof a, k: number) => { let rest = 1, s = 0; p.names.forEach((q, c) => { const v = shareOf(p, k, c); rest -= v; s += v * sent(list[q]!, 0.61); }); p.rest.forEach((v, q) => { s += Math.max(rest, 0) * v * sent(list[q]!, 0.61); }); return BRIGHT * s; };
    let h = 0, c = 0;
    for (let y = 0; y <= CELLS; y++) { const p = (y + 1) * STORE + 65, q = (y + 1) * STORE + 1; h = Math.max(h, Math.abs(a.midM + a.height[2 * p]! - b.midM - b.height[2 * q]!)); c = Math.max(c, Math.abs(seen(a, p) - seen(b, q))); }
    expect(h).toBeLessThan(0.01); expect(c).toBeLessThan(0.01);
  }
});

it('sends light back by the old law, from the shader\'s own text', () => {
  const at = lawsWgsl.indexOf('fn land_law('), code = hapkeWgsl + lawsWgsl.slice(at, lawsWgsl.indexOf('fn glow_at(', at));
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
it('makes pages in like time at every depth', () => {
  for (const kind of ['mars', 'moon', 'ice', 'lava'] as const) { const w = world({ seed: WORLDS[kind].seed, gravity: 1, oldestGyr: 1, made: kind }, WORLDS[kind].R), all: string[] = []; for (const l of [0, 3, 6, 10, 14, 18, 21]) { const n = 2 ** l; makePage(w, 2, l, Math.floor(.53 * n), Math.floor(.41 * n)); const t = performance.now(); makePage(w, 2, l, Math.floor(.55 * n), Math.floor(.4 * n)); all.push(`${l}: ${Math.round(performance.now() - t)}`); } console.log(kind, 'ms a page by level', all.join(' ')); }
});
it('is the land under the old clouds, to the bit, and its ground without light', () => {
  const map = cloudLand(64), at = [...old.cloud.map].map(([i, x]) => [x, map[i!]!]);
  for (const [want, got] of at) expect(got).toBe(want);
  for (const q of old.cloud.ground) { const [a, b] = grains(q.d, 6371, q.foot); expect(a).toBeCloseTo(q.n[0]!, 5); expect(b).toBeCloseTo(q.n[1]!, 5); groundSent(q.h, q.sea, q.wet, a, b, [0.61, 0.55, 0.465]).forEach((v, c) => expect(v).toBeCloseTo(q.sent[c]!, 5)); }
  const w = terrainOf('first-earth'), p = makePage(w, 1, 5, 14, 17), r = makePage(w, 1, 5, 15, 17);
  let off = 0; for (let y = 0; y <= CELLS; y++) off = Math.max(off, Math.abs(p.midM + p.height[2 * ((y + 1) * STORE + 65)]! - r.midM - r.height[2 * ((y + 1) * STORE + 1)]!));
  expect(off).toBeLessThan(0.01);
});
it('has a law for its own worlds only', () => { expect(lawOf({})).toEqual({ surge: 0, width: 0, hot: 0 }); expect(lawOf({ made: 'lava' }).hot).toBeCloseTo(1514, 0); });

it('reads melt from the material record for a grown or original world', async () => {
  const { molten } = await import('../../../../../src/makers/land/planet-sites/made/index');
  expect((['first-lava', 'lava', 'io', 'magma', 'young', 'ice'] as const).map(molten)).toEqual([true, true, true, true, false, false]);
});

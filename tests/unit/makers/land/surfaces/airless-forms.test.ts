import { expect, it } from 'vitest';
import { atOnce } from '../../../../../src/core/workers/steps';
import { add, cross, len, scale, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { oldWorld } from '../../../../../src/makers/land/planet-sites/made';
import { gather, exposure, type Crater, type Ground, stamp, strewnCraters, wideCraters } from '../../../../../src/makers/land/surfaces/relief/craters';
import { THROWN_M, fallenBlocks, thrownBlocks, track, tracksAt } from '../../../../../src/makers/land/surfaces/relief/tracks';
import { bared, haloSteps, raysAt } from '../../../../../src/makers/land/surfaces/relief/mare';
import { eruptionSteps } from '../../../../../src/makers/land/surfaces/relief/lavas';
import { ventRelief, ventsNear, ventsOf } from '../../../../../src/makers/land/surfaces/relief/vents';
import { youngSpot } from '../../../../../src/makers/land/surfaces/colour';
import { prepare } from '../../../../../src/makers/land/surfaces/worlds';
import { PER_GYR, crept } from '../../../../../src/makers/land/terrain/craters-law';
import { Patch } from '../../../../../src/makers/land/surfaces/relief/height';
import { pondLevel } from '../../../../../src/makers/land/surfaces/relief/highland';
import { footOf } from '../../../../../src/makers/land/terrain/craters-stamp';
import { regolith, stoneLife } from '../../../../../src/makers/land/terrain/history/laws';

const moon = prepare(oldWorld('moon'));
const middle = (values: readonly number[]) => [...values].sort((a, b) => a - b)[values.length >> 1]!;

it('cuts the channels of lava and raises its domes at the shores of the seas, as many and as large as on the Moon', () => {
  const { rilles, domes } = ventsOf(moon);
  // source: Hurwitz et al. 2013, 194 rilles of 33 km and 480 m on average; Head and Gifford 1980, some 200 domes
  expect(rilles.length).toBeGreaterThan(80); expect(rilles.length).toBeLessThan(400);
  expect(middle(rilles.map(k => k.longM))).toBeGreaterThan(22e3); expect(middle(rilles.map(k => k.longM))).toBeLessThan(50e3);
  expect(middle(rilles.map(k => k.wideM))).toBeGreaterThan(300); expect(middle(rilles.map(k => k.wideM))).toBeLessThan(750);
  expect(domes.length).toBeGreaterThan(60); expect(domes.length).toBeLessThan(600);
  for (const k of domes) { expect(2 * k.R).toBeGreaterThan(2900); expect(2 * k.R).toBeLessThan(17100); }
});

it('leads a channel unbroken from its vent, to half of its depth at the least, over the first half of its way', () => {
  const { rilles } = ventsOf(moon), k = [...rilles].sort((a, b) => b.wideM - a.wideM)[3]!, near = ventsNear(moon, scale(k.at, moon.R), 2 * k.longM), only = { rilles: [k], domes: [] };
  expect(near.rilles).toContain(k);
  for (let x = 2 * k.wideM; x < k.longM / 2; x += k.wideM) {
    let least = 0;
    for (let y = -12 * k.wideM; y <= 12 * k.wideM; y += k.wideM / 10) least = Math.min(least, ventRelief(only, moon.R, scale(unit(add(add(k.at, scale(k.on, x / moon.R)), scale(k.aside, y / moon.R))), moon.R), 20));
    expect(least, `${x} m from its vent`).toBeLessThan(-.5 * k.deepM);
  }
});

it('looks for no vents where no texel would show one, and misses none that a texel shows', () => {
  const all = ventsOf(moon), places = [...all.domes, ...all.rilles].map(({ at }) => scale(at, moon.R));
  for (let texel = 100; texel < 4e5; texel *= 1.5) {
    if (ventsNear(moon, places[0]!, moon.R, texel).domes.length) continue;
    expect(places.filter(p => ventRelief(all, moon.R, p, texel) !== 0), `${texel} m a texel`).toEqual([]);
  }
  expect(ventsNear(moon, [0, 0, 0], 2 * moon.R, 3e5)).toEqual({ rilles: [], domes: [] });
  expect(ventsNear(moon, [0, 0, 0], 2 * moon.R, 200)).toEqual(all);
});

it('cuts nowhere but along the channel', () => {
  for (const k of ventsOf(moon).rilles) {
    let cut = 0, widest = 0;
    for (let x = 0; x < k.longM; x += k.wideM) {
      let touched = 0;
      for (let y = -12 * k.wideM; y <= 12 * k.wideM; y += k.wideM / 2) touched += +(ventRelief({ rilles: [k], domes: [] }, moon.R, scale(unit(add(add(k.at, scale(k.on, x / moon.R)), scale(k.aside, y / moon.R))), moon.R), 20) < 0);
      cut += touched / 2; widest = Math.max(widest, touched);
    }
    // in widths: what a winding channel takes up across its way, and no whole strip of the ground
    if (!(cut / (k.longM / k.wideM) < 2.5 && widest < 45)) expect({ mean: cut / (k.longM / k.wideM), widest }, `rille ${k.seed}`).toEqual({});
  }
});

it('lays blocks on the rims of young craters that dug through the loose soil, and on no others', () => {
  const blocks = { lastN1: PER_GYR * stoneLife(2, 1) / 1e9, soilM: regolith(3.5e9, 1) }, found: Crater[] = [], at = scale(unit([.3, .8, .45]), moon.R);
  gather(at, 6e4, moon.R, exposure(moon.age), moon.craters!, moon.seed + 901, 60, found);
  const rubble = (k: Crater) => {
    const out = unit(k.c), [east, north] = [unit(cross([0, 0, 1], out)), cross(out, unit(cross([0, 0, 1], out)))]; let most = 0;
    for (let a = 0; a < 6.28; a += .5) { const way = scale(add(scale(east, Math.cos(a)), scale(north, Math.sin(a))), 1.02 * k.R), g: Ground = { h: 0, n1: 1e30, fresh: 0, rubble: 0, blocks, cover: [] }; stamp(k, len(way), way, 1, g, 1e30); most = Math.max(most, g.rubble!); }
    return most;
  };
  const made = (own: Partial<Crater>) => rubble({ ...found.find(k => k.R > 400 && k.R < 2000)!, left: 1, fill: 0, ...own });
  expect(made({ n1: PER_GYR * .01 }), 'ten million years').toBeGreaterThan(.5);
  expect(made({ n1: PER_GYR }), 'a billion years').toBeLessThan(.01);
  expect(made({ n1: PER_GYR * .01, depth: 1 }), 'a bowl of one metre in five of soil').toBeLessThan(.01);
});

it('lets blocks roll down the walls of craters, and wipes no furrow past a tenth of their width', () => {
  const found: Crater[] = []; gather(scale(unit([.3, .8, .45]), moon.R), 6e4, moon.R, exposure(moon.age), moon.craters!, moon.seed + 901, 1000, found);
  const k = found.filter(c => c.R > 500 && c.left > .5 && c.fill < .5).sort((a, b) => a.R - b.R)[0]!, out = unit(k.c), east = unit(cross([0, 0, 1], out)), north = cross(out, east);
  let deepest = 0, tallest = 0, touched = 0, all = 0;
  const place = (r: number, a: number): Vector3 => add(k.c, scale(add(scale(east, Math.cos(a)), scale(north, Math.sin(a))), r * k.R));
  for (let r = .22; r < 1; r += .5 / k.R) for (let a = 0; a < 6.283; a += 1.5 / k.R) { tracksAt([k], place(r, a), .5); all++; touched += +(track.h < -.05); deepest = Math.min(deepest, track.h); tallest = Math.max(tallest, track.block); }
  expect(touched).toBeGreaterThan(20); expect(touched / all).toBeLessThan(.05);
  expect(deepest).toBeGreaterThan(-1.3); expect(deepest).toBeLessThan(-.15);
  expect(tallest).toBeGreaterThan(1); expect(tallest).toBeLessThan(10);
  tracksAt([k], place(1.3, 1), .5); expect(track).toEqual({ h: 0, block: 0, dug: 0 });
});

it('varies the unripe soil of highlands from spot to spot between the two that were measured on one rim', () => {
  const all = Array.from({ length: 4000 }, (_, k) => youngSpot(unit([Math.sin(k * 1.7), Math.cos(k * 2.3), Math.sin(k * .9 + 1)]), moon.R, 1, moon.seed)).sort((a, b) => a - b);
  // source: RELAB, 67960 and 67511, .219 and .416 at 0.55 um about their mean of .317
  expect(all[0]!).toBeGreaterThan(.219 / .317 - .01); expect(all.at(-1)!).toBeLessThan(.416 / .317 + .01);
  expect(all[3600]! - all[400]!).toBeGreaterThan(.2);
  expect(Math.abs(all.reduce((a, b) => a + b, 0) / all.length - 1)).toBeLessThan(.04);
  expect(youngSpot([1, 0, 0], moon.R, 1e6, moon.seed)).toBe(1);
});

it('throws great blocks out of young craters, fewer the larger and the farther, and none out of old ones', () => {
  const found: Crater[] = []; gather(scale(unit([.3, .8, .45]), moon.R), 6e4, moon.R, exposure(moon.age), moon.craters!, moon.seed + 901, 1000, found);
  const k = found.find(c => c.R > 500 && c.R < 1500 && c.fill < .5)!, blocks = (myr: number) => { const out: Parameters<typeof thrownBlocks>[5] = []; thrownBlocks(moon, [{ ...k, n1: PER_GYR * myr / 1000 }], k.c, 4 * k.R, .5, out); return out; };
  const young = blocks(5), far = (b: { p: Vector3 }) => len(add(b.p, scale(k.c, -1))) / k.R;
  // as many as the law has of at least a metre, the greatest there being one, less those that the years have broken up
  const law = (.29 * (2 * k.R) ** (2 / 3)) ** 2.8;
  expect(young.length).toBeGreaterThan(.4 * law); expect(young.length).toBeLessThan(1.3 * law);
  for (const b of young) { expect(2 * b.r).toBeGreaterThan(THROWN_M - .01); expect(2 * b.r).toBeLessThan(.29 * (2 * k.R) ** (2 / 3) + .01); }
  expect(young.filter(b => far(b) < 2).length).toBeGreaterThan(2 * young.filter(b => far(b) > 2).length);
  expect(blocks(1000).length).toBeLessThan(.02 * young.length);
});

it('rounds the rim of a crater by the soil that creeps, and leaves the ground away from it alone', () => {
  const found: Crater[] = []; gather(scale(unit([.3, .8, .45]), moon.R), 6e4, moon.R, exposure(moon.age), moon.craters!, moon.seed + 901, 1000, found);
  const k = { ...found.find(c => c.R > 500 && c.R < 1500)!, fill: 0, left: 1 }, out = unit(k.c), east = unit(cross([0, 0, 1], out));
  k.roundM = Math.sqrt(2 * crept(.08 * PER_GYR, 2 * k.R, moon.craters!));
  const height = (r: number, creeps: boolean) => { const way = scale(east, r * k.R), g: Ground = { h: 0, n1: 1e30, fresh: 0, cover: [], ...creeps ? { creeps: true } : {} }; stamp(k, r * k.R, way, 200, g, 1e30); return g.h; };
  // told at 200 m a texel, where the folds of the soil are too small to see
  const low = (r: number) => height(r, false) - height(r, true);
  // the rim winds a few hundredths in and out
  const rim = Math.max(...Array.from({ length: 41 }, (_, i) => low(.9 + i * .005)));
  // source: Fassett and Thomson 2014, a crater of a kilometre creeps by 5.5 m2 in a million years
  expect(crept(.08 * PER_GYR, 1000, moon.craters!)).toBeCloseTo(440, 6);
  expect(rim).toBeGreaterThan(3); expect(rim).toBeLessThan(25);
  expect(Math.abs(low(.7))).toBeLessThan(.05 * rim); expect(Math.abs(low(1.3))).toBeLessThan(.05 * rim);
});

it('gathers fallen blocks in a belt at the foot of the walls of wide craters', () => {
  const found: Crater[] = []; for (const d of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const) gather(scale(d, moon.R), 1.2 * moon.R, moon.R, exposure(moon.age), moon.craters!, moon.seed + 901, 2e4, found);
  const wide = { ...found.find(k => k.R > 1.2e4 && k.R < 3e4)!, fill: 0, n1: .05 * PER_GYR }, L = .6 * wide.complex * wide.R, out = unit(wide.c), east = unit(cross([0, 0, 1], out)), blocks: Parameters<typeof fallenBlocks>[4] = [];
  for (let a = 0; a < 6.28; a += .2) fallenBlocks([wide], add(wide.c, scale(add(scale(east, Math.cos(a)), scale(cross(out, east), Math.sin(a))), L)), 300, .5, blocks);
  // source: LROC NAC M139802338L, 300 to 500 blocks of more than a metre on 500 m of the belt in Menelaus
  const perM = blocks.filter(b => b.r >= .5).length / (32 * 840);
  // source: LROC NAC M139802338L, 434 bright dots on 300 m of it, down to blocks of half a metre
  expect(blocks.length / (32 * 840)).toBeGreaterThan(1); expect(blocks.length / (32 * 840)).toBeLessThan(3);
  expect(perM).toBeGreaterThan(.3); expect(perM).toBeLessThan(1.5);
  for (const b of blocks) { const way = add(b.p, scale(wide.c, -1)); expect(Math.abs(len(way) - footOf(wide, way) * wide.R), 'from the foot of the wall').toBeLessThan(70); }
  const old: typeof blocks = []; fallenBlocks([{ ...wide, n1: 6 * PER_GYR }], add(wide.c, scale(east, L)), 300, .5, old); expect(old).toHaveLength(0);
});

it('leaves the rim of a wide crater standing that the soil has crept over since the heavy bombardment', () => {
  const found: Crater[] = []; for (const d of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const) gather(scale(d, moon.R), 1.2 * moon.R, moon.R, exposure(moon.age), moon.craters!, moon.seed + 901, 4e4, found);
  const old = found.filter(k => k.n1 > 15 * PER_GYR && k.R < 5e4)[0]!, east = unit(cross([0, 0, 1], unit(old.c)));
  const rim = Math.max(...Array.from({ length: 60 }, (_, i) => { const way = scale(east, (.9 + i * .005) * old.R), g: Ground = { h: 0, n1: 1e30, fresh: 0, cover: [], creeps: true }; stamp(old, len(way), way, 100, g, 1e30); return g.h; }));
  expect(rim).toBeGreaterThan(.4 * old.left * old.rim);
});

it('surrounds a wide crater with the craters of what it threw out, more of them the smaller, and in chains that point away from it', () => {
  const k = wideCraters(moon).filter(c => c.R > 3.5e4 && c.R < 6e4).sort((a, b) => Math.abs(a.R - 46500) - Math.abs(b.R - 46500))[0]!, D = 2 * k.R, out: Crater[] = [];
  strewnCraters({ ...k, n1: .8 * PER_GYR }, moon.craters!, moon.R, k.c, 9 * k.R, .003 * D, out);
  const over = (share: number) => out.filter(c => 2 * c.R > share * D).length, far = (c: Crater) => len(add(c.c, scale(k.c, -1))) / k.R;
  const slope = Math.log(over(.006) / over(.012)) / Math.log(2);
  // source: Hirata and Nakamura 2005, 3.4 round Tycho
  expect(slope).toBeGreaterThan(2.9); expect(slope).toBeLessThan(3.9);
  for (const c of out) { expect(2 * c.R / D).toBeLessThan(.0501); expect(far(c)).toBeGreaterThan(2); expect(c.within).toBeDefined(); }
  // source: Singer et al. 2020, table 2, round Copernicus, 93 km wide, the widest at R km is 120 R^-.68; the formula for all parents, table 3, lies up to 1.8 times over that
  for (const c of out) if (far(c) > 6) expect(2 * c.R / 1000).toBeLessThan(1.85 * 120 * (far(c) * k.R / 1000) ** -.68);
  // of two neighbours in a chain the one lies behind the other as seen from the parent
  let along = 0, pairs = 0;
  for (let i = 1; i < out.length; i++) {
    const a = add(out[i]!.c, scale(out[i - 1]!.c, -1)), gap = len(a); if (gap > 8 * out[i]!.R) continue;
    const away = add(out[i]!.c, scale(k.c, -1)), share = Math.abs((a[0] * away[0] + a[1] * away[1] + a[2] * away[2]) / (gap * len(away))); pairs++; along += +(share > .7);
  }
  expect(pairs).toBeGreaterThan(50); expect(along / pairs).toBeGreaterThan(.7);
});

it('gives the same secondaries to a page whoever asks, and none of a parent older than they last', () => {
  const k = wideCraters(moon).filter(c => c.R > 3e4 && c.R < 6e4).sort((a, b) => a.n1 - b.n1)[0]!, young = { ...k, n1: .8 * PER_GYR }, D = 2 * k.R;
  const all: Crater[] = [], page: Crater[] = []; strewnCraters(young, moon.craters!, moon.R, k.c, 9 * k.R, .004 * D, all);
  // a place in a ray, for between them next to nothing fell
  const at = all.filter(c => len(add(c.c, scale(k.c, -1))) < 6 * k.R)[0]!.c; strewnCraters(young, moon.craters!, moon.R, at, .5 * k.R, .004 * D, page);
  const near = all.filter(c => len(add(c.c, scale(at, -1))) < .5 * k.R + 3 * c.R), key = (c: Crater) => `${c.id} ${c.R.toFixed(6)}`;
  expect(page.length).toBeGreaterThan(5); expect(page.map(key).sort()).toEqual(near.map(key).sort());
  const old: Crater[] = []; strewnCraters({ ...k, n1: 500 * PER_GYR }, moon.craters!, moon.R, at, .5 * k.R, .003 * D, old); expect(old).toHaveLength(0);
});

it('gives the seas as much titanium on average as was measured from orbit', () => {
  let sum = 0, N = 0; for (let seed = 1; seed < 9; seed++) for (const { rich } of atOnce(eruptionSteps({ ...moon, seed }))) { sum += rich; N++; }
  // source: Sato et al. 2017, 3.9 percent of titanium oxide in the 17 great seas; the soils of Apollo 12 and 11 hold 2.81 and 7.56
  expect(2.81 + (7.56 - 2.81) * sum / N).toBeGreaterThan(3.5); expect(2.81 + (7.56 - 2.81) * sum / N).toBeLessThan(4.3);
});

it('passes from terrace to terrace without a wall that no slide made', () => {
  const k = { ...wideCraters(moon).find(c => c.R > 1.5e4 && c.R < 3e4)!, fill: 0, left: 1 }, out = unit(k.c), east = unit(cross([0, 0, 1], out)), north = cross(out, east);
  const height = (r: number, a: number) => { const way = scale(add(scale(east, Math.cos(a)), scale(north, Math.sin(a))), r * k.R), g: Ground = { h: 0, n1: 1e30, fresh: 0, cover: [] }; stamp(k, r * k.R, way, 1, g, 1e30); return g.h; };
  const slopes: number[] = [];
  for (let a = 0; a < 6.28; a += .35) for (let r = .62, last = height(r, a); r < .99; r += 2 / k.R) { const h = height(r, a); slopes.push(Math.abs(h - last) / 2); last = h; }
  slopes.sort((a, b) => a - b);
  // broken rock stands no steeper than some 40 degrees: all but a hundredth of the wall, and no place of it is a cliff
  expect(slopes[Math.floor(.99 * slopes.length)]!).toBeLessThan(1.1); expect(slopes.at(-1)!).toBeLessThan(2);
});

it('keeps the bowls of craters of every size whole: no shaft and no drum', () => {
  const found: Crater[] = []; gather(scale(unit([.3, .8, .45]), moon.R), 3e3, moon.R, exposure(moon.age), moon.craters!, moon.seed + 901, 10, found);
  const sizes = [6, 20, 60, 200, 700].map(R => found.filter(c => c.R > R && c.R < 2 * R)[0]!).filter(Boolean);
  expect(sizes.length).toBeGreaterThan(3);
  for (const k of sizes) {
    const east = unit(cross([0, 0, 1], unit(k.c))), bare = { ...k, left: 1, fill: 0 };
    const height = (r: number) => { const way = scale(east, r * k.R), g: Ground = { h: 0, n1: 1e30, fresh: 0, cover: [], creeps: true }; stamp(bare, len(way), way, k.R / 100, g, 1e30); return g.h; };
    for (let r = .02, last = height(0); r < 1.6; r += .02) { const h = height(r); if (Math.abs(h - last) > .02 * k.R * 1.3) expect({ R: k.R, r, step: h - last }).toEqual({}); last = h; }
    expect(height(0), `floor of a crater of ${k.R} m`).toBeLessThan(-.05 * k.R);
  }
});

it('bares the walls of craters and lights the soil they threw, as much from afar as near by', () => {
  const found: Crater[] = []; gather(scale(unit([.3, .8, .45]), moon.R), 6e4, moon.R, exposure(moon.age), moon.craters!, moon.seed + 901, 2000, found);
  const many = found.filter(c => c.R > 2000 && c.R < 6000).slice(0, 16).map(c => ({ ...c, left: 1, fill: 0, fresh: 1, dug: 1, wall: 1 }));
  // the whole of it over the ground round the crater, in areas of the crater
  const whole = (radii: number, what: 'bared' | 'fresh') => { let sum = 0; for (const k of many) { const out = unit(k.c), east = unit(cross([0, 0, 1], out)), north = cross(out, east); for (let r = .01, n = 0; r < 8; r += .02, n++) { const g: Ground = { h: 0, n1: 1e30, fresh: 0, bared: 0, cover: [] }, turn = n * 2.4, way = scale(unit([0, 1, 2].map(q => east[q]! * Math.cos(turn) + north[q]! * Math.sin(turn)) as never), r * k.R); stamp(k, r * k.R, way, radii * k.R, g, 1e30); sum += g[what]! * 2 * r * .02 / many.length; } } return sum; };
  const wide = many.slice(), small = (radii: number) => { many.splice(0, many.length, ...wide.map(k => ({ ...k, R: 100 }))); const told = whole(radii, 'fresh'); many.splice(0, many.length, ...wide); return told; };
  for (const texel of [.7, 1, 2, 4]) expect(Math.abs(small(texel) / small(.02) - 1), `a small one, ${texel} radii a texel`).toBeLessThan(.2);
  const near = whole(.02, 'bared'); expect(near).toBeGreaterThan(.15); expect(near).toBeLessThan(.8);
  for (const what of ['bared', 'fresh'] as const) for (const texel of [.7, 1, 2, 4]) {
    const share = whole(texel, what) / whole(.02, what);
    const off = what === 'fresh' ? .15 : .3; expect(Math.abs(share - 1), `${what}, ${texel} radii a texel`).toBeLessThan(off);
  }
});

it('lights the soil a small impact dug up until smaller ones have turned it under', () => {
  const found: Crater[] = []; gather(scale(unit([.3, .8, .45]), moon.R), 300, moon.R, exposure(moon.age), moon.craters!, moon.seed + 901, 8, found);
  const aged = found.filter(k => 2 * k.R < 60).sort((a, b) => a.n1 - b.n1);
  expect(aged.length).toBeGreaterThan(50); expect(aged[0]!.dug).toBeGreaterThan(.08);
  for (const k of aged) { expect(k.dug).toBeLessThanOrEqual(.2); if (k.n1 > 1.5 * PER_GYR) expect(k.dug, `${2 * k.R} m wide, ${k.n1 / PER_GYR} Gyr`).toBeLessThan(.05); }
});

it('gives a part of a page the same craters as asked for alone', () => {
  for (const texel of [2000, 212, 13, .4]) {
    const middle = scale(unit([.3, .8, .45]), moon.R), page = { c: middle, rad: 74 * texel }, out = unit(middle), east = unit(cross([0, 0, 1], out)), north = cross(out, east);
    for (const [x, y, rad] of [[0, 0, 36], [25, -20, 36], [-32, 32, 1.6], [32, 31, 1.6], [5, -9, 1.6]] as const) {
      const at = scale(unit(add(middle, add(scale(east, x * texel), scale(north, y * texel)))), moon.R), told = (p: Patch) => p.craters.map(k => [k.id, k.R, k.n1, ...k.c]);
      expect(told(new Patch(moon, at, rad * texel, texel, page)), `${texel} m a texel, ${x} ${y}`).toEqual(told(new Patch(moon, at, rad * texel, texel)));
    }
  }
});

it('lays the belt of fallen blocks where the wall ends and the floor begins', () => {
  const found: Crater[] = []; for (const d of [[1, 0, 0], [0, 1, 0]] as const) gather(scale(d, moon.R), 1.2 * moon.R, moon.R, exposure(moon.age), moon.craters!, moon.seed + 901, 2e4, found);
  const k = { ...found.find(k => k.R > 1.2e4 && k.R < 2e4 && k.complex > .9)!, fill: 0, left: 1, n1: .01 * PER_GYR, roundM: 0 }, out = unit(k.c), east = unit(cross([0, 0, 1], out)), north = cross(out, east);
  // how often the ground climbs outward from there, but does not yet inside it: terraces and hummocks hide it here and there
  const often = (shift: number) => { let n = 0; for (let a = 0; a < 63; a++) {
    const way = add(scale(east, Math.cos(a / 10)), scale(north, Math.sin(a / 10))), foot = footOf(k, way) + shift, high = (r: number) => { const g: Ground = { h: 0, n1: 1, fresh: 0, cover: [] }; stamp(k, r * k.R, scale(way, r * k.R), 40, g, 1); return g.h; };
    if (high(foot + .04) - high(foot) > .04 * k.depth && high(foot) - high(foot - .04) < .04 * k.depth) n++;
  } return n / 63; };
  expect(often(0)).toBeGreaterThan(.8); expect(often(.03)).toBeLessThan(.5); expect(often(-.03)).toBeLessThan(.5);
});

it('leaves small craters plain bowls: no pattern in the brightness of their soil, and no edge round it', () => {
  const found: Crater[] = []; gather(scale(unit([.3, .8, .45]), moon.R), 400, moon.R, exposure(moon.age), moon.craters!, moon.seed + 901, 8, found);
  const small = found.filter(k => k.R < 40 && !k.streaks && k.dug > .03); expect(small.length).toBeGreaterThan(20);
  for (const k of small) {
    const out = unit(k.c), east = unit(cross([0, 0, 1], out)), north = cross(out, east);
    const light = (r: number, a: number) => { const g: Ground = { h: 0, n1: 1e30, fresh: 0, bared: 0, cover: [] }; stamp(k, r * k.R, scale(add(scale(east, Math.cos(a)), scale(north, Math.sin(a))), r * k.R), .05 * k.R, g, 1e30); return (g.fresh + g.bared!) / k.dug; };
    // round the bowl it changes by less than a tenth, and outward by small steps to nothing
    const round = Array.from({ length: 24 }, (_, i) => light(.5, i * .2618)); expect(Math.max(...round) - Math.min(...round), `${k.R} m`).toBeLessThan(.1);
    for (let r = .05; r < 3.1; r += .05) expect(Math.abs(light(r, 1) - light(r - .05, 1)), `${k.R} m at ${r}`).toBeLessThan(.12);
  }
});

it('lays bright soil far round small young craters, less of it the farther out and with no dark ring', () => {
  const found = [[1, 0, 0], [0, -1, 0], [0, 0, 1]].flatMap(d => atOnce(haloSteps(moon, scale(d as Vector3, moon.R), 5e5, 2000)));
  const young = found.filter(({ k, bright, skew }) => k.R > 1000 && k.R < 2500 && bright > .6 && skew < .1); expect(young.length).toBeGreaterThan(3);
  for (const one of young) {
    const { k } = one, out = unit(k.c), east = unit(cross([0, 0, 1], out)), north = cross(out, east);
    const light = (r: number) => { let sum = 0; for (let a = 0; a < 40; a++) sum += raysAt([one], add(k.c, scale(add(scale(east, Math.cos(a * Math.PI / 20)), scale(north, Math.sin(a * Math.PI / 20))), r * k.R)), moon.seed, 1); return sum / 40; };
    const ways = [1.2, 2, 3, 5, 8, 12].map(light); ways.forEach((v, i) => { if (i) expect(v, `${k.R} m, ${i}`).toBeLessThan(ways[i - 1]! + .03); });
    expect(ways[0]).toBeGreaterThan(.4); expect(ways[3]).toBeGreaterThan(.02); expect(bared.own).toBeLessThanOrEqual(1);
    // what a wide texel shows is as bright as what narrow ones do
    const wide = [2.5, 4].map(r => { let sum = 0; for (let a = 0; a < 40; a++) sum += raysAt([one], add(k.c, scale(add(scale(east, Math.cos(a * Math.PI / 20)), scale(north, Math.sin(a * Math.PI / 20))), r * k.R)), moon.seed, k.R); return sum / 40; });
    wide.forEach((v, i) => expect(Math.abs(v - light([2.5, 4][i]!)), `${k.R} m from afar`).toBeLessThan(.15));
  }
});

it('floods a crater on the rim of a wider one to one level, and not half of it', () => {
  const made = (x: number, R: number) => ({ c: [moon.R, x, 0] as Vector3, R }) as Crater, wide = { k: made(0, 3e5), level: -8900 };
  const small = { k: made(3e5, 4e4), level: 0 }; small.level = pondLevel([wide], small.k.c, -1500); expect(small.level).toBeCloseTo(-1500);
  const at = (x: number) => pondLevel([wide, small], [moon.R, x, 0], -1500);
  for (let x = 2e5; x < 3.6e5; x += 500) expect(Math.abs(at(x) - at(x - 500)), `${x} m out`).toBeLessThan(130);
  expect(at(1e5)).toBe(-8900); expect(at(3.05e5)).toBeCloseTo(-1500);
});

// The first light and the web of matter against the old programs (cloud/cmb, cloud/early-universe): tools/studies/early/fixtures.py made the numbers there.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { bakePart, clearedAt, clusterPart, deflection, fronts, project, ringAngles, skyPiece, slabDepth } from '../../../../../src/kinds/cosmos/early-universe/core';
import { gasBlock, litGas } from '../../../../../src/kinds/cosmos/early-universe/gas/clouds';
import { LIT, VIEW_FLOATS, behindOf, marchRow, stamped, starsOf, type Lit, type LitName } from '../../../../../src/kinds/cosmos/early-universe/gas/view';
import LITGAS from '../../../../fixtures/lit-gas.json';
import PAIROLD from '../../../../fixtures/pair.json';
import YOUNGOLD from '../../../../fixtures/young.json';
import { clusters, fields, setUp, through } from '../../../../../src/kinds/cosmos/early-universe/gas/young/stars';
import { AGES, PAIRS, YOUNG, YOUNG_FLOATS, camera, closeOf, closeUp, depthTo, youngOf, youngRow, type CloseName, type YoungName } from '../../../../../src/kinds/cosmos/early-universe/gas/young/view';
import { filmRgb } from '../../../../../src/kinds/cosmos/early-universe/film';
import { zAt } from '../../../../../src/kinds/cosmos/early-universe/background/far';
import { FIRST_LIGHT_KEYS, firstLightOf, standsAt } from '../../../../../src/kinds/cosmos/early-universe/background/settings';
import { AXIS, LAYER, LUT, MOTION, SHOWN, SLABS, T0, approachWay, doppler, falseColour, lightTable, lnPlanck, mapShare, patchWay, pictureGain, polarise, ringAngle, slabFor, spinOf, szShape } from '../../../../../src/kinds/cosmos/early-universe/background/sky';
import { blockOf, edgeOf, halosIn, heatOf } from '../../../../../src/kinds/cosmos/early-universe/web/map';
import { blocksInView } from '../../../../../src/kinds/cosmos/early-universe/view-blocks';
import { flightWay } from '../../../../../src/kinds/cosmos/early-universe/web/flight';
import { look } from '../../../../../src/kinds/cosmos/early-universe/view-blocks';
import { WEB_KEYS, boostAt, webViewOf } from '../../../../../src/kinds/cosmos/early-universe/web/view';
import { openCatalogue } from '../../../../../src/universe/catalogue/index';
import { oneNoise } from '../../../../../src/universe/noise';
import { firstLight } from '../../../../../src/universe/sky/index';
import clear from '../../../../../src/kinds/cosmos/early-universe/gas/clear.json';
import old from '../../../../fixtures/early.json';

const { light, web } = old, rms = (a: ArrayLike<number>) => Math.sqrt(Array.from(a).reduce((s, v) => s + v * v, 0) / a.length);
const off = (made: ArrayLike<number>, was: readonly number[]) => { expect(made.length).toBe(was.length); return Math.max(...was.map((v, i) => Math.abs(v - made[i]!))) / rms(was); };

describe('the first light', () => {
  test('its noise is the noise that the galaxies grow from', () => {
    let i = 0; for (let x = -3; x < -1; x++) for (let y = 5; y < 7; y++) for (let z = 7; z < 9; z++) expect(oneNoise(x, y, z, 4, 7)).toBeCloseTo(light.noise[i++]!, 6);
  });
  test('temperature, polarisation and bending of the shared field, to 1e-4 of the rms', () => {
    expect(off(project('temperature', light.ways, 3, 3, 7), light.T)).toBeLessThan(1e-4);
    expect(off(project('polarisation', light.ways, 0, 1, 7), light.E)).toBeLessThan(1e-4);
    expect(off(project('bending', light.ways, 0, 1, 7), light.L)).toBeLessThan(1e-4);
  }, 60000);
  test('the slab of the layer, whole and in parts', () => {
    const s = { axis: AXIS, half: light.bake.half as [number, number], du: 8, dr: 40, bands: 5 }, [h, w, d] = light.bake.shape as [number, number, number], all = bakePart(s, 7, 0, w, 0, h);
    expect(slabDepth(40)).toBe(d);
    for (let q = 0; q < 3; q++) expect(off(all.filter((_, i) => i % 3 === q), light.bake.v.filter((_, i) => i % 3 === q))).toBeLessThan(1e-4);
    const part = bakePart(s, 7, 2, 5, 1, 4);
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) for (let z = 0; z < 3 * d; z++) expect(Math.abs(part[(y * 3 + x) * 3 * d + z]! - all[((y + 1) * w + x + 2) * 3 * d + z]!)).toBeLessThan(1e-6);
  }, 60000);
  test('clusters in front: y, motion, X-rays, electrons', () => {
    const v = clusterPart(light.cluster.row, 1), at = light.cluster.cols.flatMap(c => [0, 1, 2, 3].map(q => v[4 * c + q]!));
    light.cluster.v.forEach((x, i) => expect(at[i]! / x).toBeCloseTo(1, 4));
    for (const [ghz, s] of light.sz) expect(szShape(ghz!)).toBeCloseTo(s!, 6);
  });
  test('a flat patch has the old Q and U, and rings have the same far from the poles', () => {
    const { psi, q, u } = light.spin, s = polarise(psi, 11, 9, .01);
    expect(off(q.map((_, i) => s[2 * i]!), q)).toBeLessThan(1e-5); expect(off(u.map((_, i) => s[2 * i + 1]!), u)).toBeLessThan(1e-5);
    // one wave across the equator, whichever law works it out: rows of rings go north, those of a patch run down
    const rings = 1536, step = Math.PI / rings, n = 11, row0 = 763, wave = (r: number, c: number) => Math.cos(60 * c * step + 25 * (Math.PI / 2 - ringAngle(row0 + r, rings)) + 1), flat: number[] = [], round: number[] = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { round.push(wave(r, c)); flat.push(wave(n - 1 - r, c)); }
    const a = polarise(flat, n, n, step), b = spinOf(round, n, n, row0, 3);
    for (const k of [0, 1]) expect(Math.abs(b[2 * (2 * 5 + 2) + k]! - a[2 * (5 * n + 5) + k]!)).toBeLessThan(.01 * 60 ** 2);
  });
  test('rings, patch, colours, distances and the flight of the old sheets', () => {
    const n = 1536, a = ringAngles(n); for (const r of [0, 5, 700, 1535]) expect(ringAngle(r, n)).toBeCloseTo(a[r]!, 5);
    [[0, 0], [700, 200], [959, 539]].forEach(([x, y], i) => patchWay(AXIS, x!, y!).forEach((v, c) => expect(v).toBeCloseTo(light.patch[3 * i + c]!, 7)));
    for (const [v, ...rgb] of light.scale) falseColour(v!, 330).forEach((x, c) => expect(x).toBeCloseTo(rgb[c]!, 6));
    for (const [d, z] of light.z) expect(zAt(d!)).toBeCloseTo(z!, z! > 100 ? 0 : 3);
    approachWay().filter((_, i) => i % 33 === 0).forEach((x, i) => expect(x / light.approach[i]!).toBeCloseTo(1, 5));
    expect([slabFor(1200), slabFor(300), slabFor(2400)]).toEqual(['mid', 'near', 'far']); expect([mapShare(2300), mapShare(3100)]).toEqual([0, 1]); expect(pictureGain(300)).toBeCloseTo(5409, 6);
    expect(SLABS.near.half[0]).toBe(480);
  });
  test('a black body of 2.7255 K in every band, the same as the universe gives, and the Sun\'s motion', () => {
    for (const um of [500, 1871, 1e4, 1e6]) expect(Math.exp(lnPlanck(um, T0)) / firstLight(um)).toBeCloseTo(1, 5);
    expect(Math.exp(lnPlanck(.55, T0))).toBe(0);
    const lut = lightTable([.6, .55, .45], 2700), at = Math.round((Math.log(2700) - LUT.from) / (LUT.to - LUT.from) * (LUT.size - 1)); expect(Math.exp(lut[4 * at + 1]!) / SHOWN).toBeCloseTo(1, 1); expect(lut[4 * at]!).toBeGreaterThan(lut[4 * at + 2]!);
    let t = 0; for (let i = 0; i < 2000; i++) { const mu = -1 + (i + .5) / 1000; t += 1.5 * mu * T0 * doppler(MOTION.beta, mu) / 1000; }
    expect(1e3 * t).toBeCloseTo(3.362, 2);
  });
  test('drawn only where a band sees it, true to its contrast unless told', () => {
    const home = [0, 0, 0] as [number, number, number], eye = [.6, .55, .45], micro = [3000, 2000, 1400];
    expect(firstLightOf({}, true, eye, 0, home)).toBeNull(); expect(firstLightOf({}, false, micro, 0, home)).toBeNull(); expect(firstLightOf({ firstLight: false }, true, micro, 0, home)).toBeNull();
    expect(firstLightOf({}, true, micro, 0, home)).toMatchObject({ gain: 1, seed: 7, motion: true, sheet: null });
    // the eye sees the wall itself: 1050 K at 300 Mpc to go
    const near = standsAt({ firstLightToGo: 300 }, null); expect(Math.hypot(...near)).toBeCloseTo(LAYER.middle - 300, 6);
    expect(firstLightOf({ firstLightToGo: 300 }, false, eye, zAt(Math.hypot(...near)), near)).not.toBeNull();
    expect(FIRST_LIGHT_KEYS.length + WEB_KEYS.length).toBe(18);
  });
  test('points of the old whole sky, field and random rest, to 1e-4 of the rms', () => {
    expect(off(skyPiece(light.sky.row, 2, light.sky.col, 4, 7, [0, 0, 0], null), light.sky.v)).toBeLessThan(1e-4);
  }, 120000);
  test('the slopes of a known bending', () => {
    const n = 64, th = ringAngles(n), phi = new Float64Array(2 * n * n); for (let i = 0; i < n; i++) for (let j = 0; j < 2 * n; j++) phi[2 * n * i + j] = Math.sin(th[i]!) * Math.cos(Math.PI * j / n);
    const d = deflection(phi, n), i = 20, j = 11; expect(d[2 * (2 * n * i + j)]!).toBeCloseTo(Math.cos(th[i]!) * Math.cos(Math.PI * j / n), 4); expect(d[2 * (2 * n * i + j) + 1]!).toBeCloseTo(-Math.sin(Math.PI * j / n), 4);
  });
});

const solver = (() => { try { execFileSync('python3', ['-c', 'import numpy, scipy, numba'], { stdio: 'ignore' }); return true; } catch { return false; } })();
test.skipIf(!solver)('the table is what the old solver makes again', () => {
  const dir = mkdtempSync(join(tmpdir(), 'first-light-'));
  try {
    execFileSync('python3', [new URL('../../../../../tools/studies/objects/cmb/make-tables.py', import.meta.url).pathname, join(dir, 'a'), join(dir, 'far')], { stdio: 'ignore' });
    const read = (f: string | URL) => { const b = readFileSync(f), v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = new Map<string, { dims: number[]; v: number[] }>(); let at = 4; for (let i = 0; i < v.getUint32(0, true); i++) { const name = b.toString('latin1', at, at + 8).replace(/\0+$/, ''), w = v.getUint32(at + 8, true), a = v.getUint32(at + 12, true), dims = Array.from({ length: a }, (_, q) => v.getUint32(at + 16 + 4 * q, true)); at += 16 + 4 * a; const n = dims.reduce((p, q) => p * q, 1); out.set(name, { dims, v: Array.from({ length: n }, (_, q) => w === 8 ? v.getFloat64(at + 8 * q, true) : v.getFloat32(at + 4 * q, true)) }); at += n * w; } return out; };
    const a = read(join(dir, 'a')), b = read(new URL('../../../../../src/kinds/cosmos/early-universe/tables.bin', import.meta.url)); expect([...a.keys()]).toEqual([...b.keys()]);
    for (const [k, t] of b) {
      if (/^[TELB]\d\d[UV]$/.test(k)) continue;
      expect(a.get(k)!.dims, k).toEqual(t.dims); expect(off(a.get(k)!.v, t.v), k).toBeLessThan(1e-5);
    }
    for (const [k, U] of b) { if (!/U$/.test(k)) continue; const V = b.get(k.replace(/U$/, 'V'))!, P = a.get(k)!, Q = a.get(k.replace(/U$/, 'V'))!, [c, nk] = U.dims as [number, number], nx = V.v.length / c, x: number[] = [], y: number[] = []; expect(P.dims, k).toEqual(U.dims);
      for (let i = 0; i < nk; i += 9) for (let j = 0; j < nx; j += 11) { let p = 0, q = 0; for (let e = 0; e < c; e++) { p += U.v[e * nk + i]! * V.v[e * nx + j]!; q += P.v[e * nk + i]! * Q.v[e * nx + j]!; } x.push(p); y.push(q); } expect(off(y, x), k).toBeLessThan(1e-3); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}, 180000);

describe('the web of matter', () => {
  test('edges and heat of haloes, the camera, the film and the flight of the old program', () => {
    [3e11, 1e13, 5e14].forEach((M, i) => { expect(edgeOf(M) / web.edge[i]!).toBeCloseTo(1, 5); expect(heatOf(M, 2) / web.heat[i]!).toBeCloseTo(1, 4); });
    look([8, 52, 33], [60, 52, 31]).flat().forEach((v, i) => expect(v).toBeCloseTo(web.look[i]!, 6));
    filmRgb(um => um < .3 || um > .9 ? 0 : um ** 2, .1).forEach((v, i) => expect(v / web.rgb[i]!).toBeCloseTo(1, 3));
    const f = flightWay(); expect([f.lit, f.x.length]).toEqual([web.flight.lit, web.flight.frames]); web.flight.x.forEach((x, i) => expect(f.x[61 * i]! / x).toBeCloseTo(1, 4));
    expect([0, 3, 6, 12].map(boostAt)).toEqual([1, 1, 2, 3]);
  });
  test('a block is the engine\'s own field, and its haloes the engine\'s own', () => {
    const a = blockOf({ seed: 1, z: 0, cell: [2, 3, 2] }), b = blockOf({ seed: 1, z: 0, cell: [2, 3, 3] }), at = (m: typeof a, x: number, y: number, z: number, c: number) => m.span[c]! + m.span[c + 3]! * m.moved[4 * ((x * 39 + y) * 39 + z) + c]! / 32767;
    for (let x = 0; x < 39; x += 6) for (let y = 0; y < 39; y += 6) for (let c = 0; c < 3; c++) expect(at(a, x, y, 35, c)).toBeCloseTo(at(b, x, y, 3, c), 2);
    const rows = halosIn(openCatalogue({ seed: 1 }), [32, 48, 32], 16, 0); expect(rows.length).toBeGreaterThan(5); expect(a.halos.length).toBe(12 * rows.length); expect(rows[0]![3]!).toBeGreaterThan(rows.at(-1)![3]!);
  }, 120000);
  test('the view of web_z0.png finds the blocks round its line of sight', () => {
    const v = webViewOf({ web: 'picture' }, 1, { eye: [0, 0, 0], rows: [], tan: 1 })!, list = blocksInView(v.eye, v.rows, [v.tan, v.tan * 9 / 16], v.near, v.far); expect(list.length).toBeGreaterThan(300); expect(list.length).toBeLessThan(800);
    expect(v.mean).toBe(55); expect(webViewOf({ web: 'flight', webGone: 6000 }, 1, { eye: [0, 0, 0], rows: [], tan: 1 })!.boost).toBeGreaterThanOrEqual(1); expect(webViewOf({}, 1, { eye: [0, 0, 0], rows: [], tan: 1 })).toBeNull();
  });
  // lit-gas.json: glow_view.py of cloud/early-universe, every seventh of 512 places of the block and 64 directions.
  test('the first star and the first stars: the web\'s gas at redshift 22, and how far their light has gone', () => {
    const at = (front: ArrayLike<number>, i: number) => front[(i >> 3) * 16 * 256 + (i & 7) * 32]!, near = litGas(1, 'first-stars'), far = litGas(1, 'first-star'); let sum = 0;
    LITGAS.near.forEach((v, i) => expect(Math.abs(at(near.front, i) - Math.max(v, .33))).toBeLessThan(.0014)); LITGAS.star.fronts.forEach((v, i) => expect(Math.abs(at(far.front, i) - v)).toBeLessThan(.003));
    LITGAS.star.some.forEach((v, k) => { const i = 7 * k, c = [Math.floor(i / 64), Math.floor(i / 8) % 8, i % 8].map(x => 4 + 24 * x); sum += (far.gas[(c[0]! * 192 + c[1]!) * 192 + c[2]!]! - v) ** 2; }); expect(Math.sqrt(sum / LITGAS.star.some.length) / LITGAS.star.rms).toBeLessThan(.05);
  }, 300000);
  test('every picture of lit gas has its rows, and the light of what stands behind is all there', () => {
    for (const [name, l] of Object.entries(LIT) as [LitName, Lit][]) { for (const m of l.marches) { const r = marchRow(l, m, 40, 24, 16); expect(r).toHaveLength(VIEW_FLOATS); expect(r.every(Number.isFinite)).toBe(true); } expect(l.exposure, name).toBeGreaterThan(0); expect(starsOf(name).length).toBeLessThanOrEqual(16); }
    const one = [[.5, .5, .002, .7, 1, 3, 2, 1]], small = stamped(one, 160, 90)!, large = stamped(one, 640, 360)!, light = (v: Float32Array) => v.reduce((s, x, i) => i % 4 ? s : s + x, 0); expect(light(small) * 100).toBeCloseTo(3, 4); expect(light(large) * 1600 ** 2 / 640 ** 2).toBeCloseTo(3 * 1, 4); expect(stamped(behindOf('bubble'), 16, 9)).toBeNull();
  });
  // young.json: galaxy_view.py of cloud/early-universe, its set-ups to seven figures.
  test('early galaxies from near by: shape, clumps, light and dust of the record, the densities, the star clusters', () => {
    const far = (a: readonly unknown[] | ArrayLike<number>, b: readonly unknown[]) => { const x = [a].flat(4) as number[], y = [b].flat(4) as number[], top = Math.max(...y.map(Math.abs)); return Math.max(...y.map((v, i) => Math.abs(x[i]! - v) / (Math.abs(v) + 1e-9 * top + 1e-300))); }, o = new Float64Array(5);
    for (const [name, old] of Object.entries(YOUNGOLD)) {
      const { g } = YOUNG[name as YoungName], s = setUp(g, name === 'dusty-giant' ? 96 : 6), S = { ...s, nrm: old.nrm }; for (const k of ['p', 'E', 'kap', 'J0', 'stars', 'nuc'] as const) expect(far(s[k], old[k]), `${name} ${k}`).toBeLessThan(1e-5); if (name === 'dusty-giant') expect(far(s.nrm, old.nrm)).toBeLessThan(1e-5);
      expect(far(s.c.filter((_, i) => i % 5 === 0), old.c)).toBeLessThan(1e-5); expect(far(clusters(g, s).slice(0, 12), old.clusters)).toBeLessThan(1e-5); expect(camera(YOUNG[name as YoungName], s.Rd).dist / old.dist).toBeCloseTo(1, 5);
      old.fields.forEach(([x, y, z, ...v], i) => { fields(x!, y!, z!, s.p, s.c, 3 + i % 5, s.seed, o); expect(far(Array.from(o), v), `${name} ${i}`).toBeLessThan(2e-3); });
      const e = camera(YOUNG[name as YoungName], s.Rd).eye, r = s.Rd; expect(depthTo([0, 0, 0], e, S, Math.max(Math.min(6 * s.p[1]!, 2.4), 2.5 * s.p[6]! + .6) * r, 6 * r) / old.tau_nuc).toBeCloseTo(1, 4);
    }
  }, 120000);
  // pair.json: scenes.py, _eye.
  test('a far galaxy by eye and by bands that follow it: hydrogen on the way, light, dust', () => {
    const far = (a: readonly unknown[], b: readonly unknown[]) => { const x = [a].flat(4) as number[], y = [b].flat(4) as number[], top = Math.max(...y.map(Math.abs)); return Math.max(...y.map((v, i) => Math.abs(x[i]! - v) / (Math.abs(v) + 1e-6 * top + 1e-300))); };
    const { gas, lam, ...rows } = PAIROLD; for (const [z, t] of gas as [number, number[]][]) t.forEach((v, i) => expect(Math.abs(through(lam[i]!, z, z === 8 ? .8901473598671449 : 0) - v), `${z} ${lam[i]}`).toBeLessThan(1e-4));
    expect(PAIRS).toEqual([.2, .8, 1.6, 3, 5, 8]);
    for (const [z, both] of Object.entries(rows)) for (const [how, old] of Object.entries(both)) { const name = `${how} ${z}` as CloseName, c = closeOf(name), s = setUp(c.g, 6, how === 'eye' ? { z: c.g.z, neutral: z === '8' ? .8901473598671449 : 0 } : undefined); for (const k of ['E', 'kap', 'J0', 'stars', 'nuc'] as const) expect(far(s[k], old[k]), `${name} ${k}`).toBeLessThan(1e-4); expect(s.Rd / old.Rd).toBeCloseTo(1, 5); expect(camera(c, s.Rd).dist / old.dist).toBeCloseTo(1, 5); }
    expect(youngOf({ web: 'by-eye', webRedshift: 4.6 })).toBe('eye 5'); expect(youngOf({ web: 'by-camera' })).toBe('camera 1.6');
    const eye = closeUp('eye 8').row, cam = closeUp('camera 8').row; expect(Math.max(...eye.subarray(16, 19))).toBeLessThan(1e-6 * Math.max(...cam.subarray(16, 19)));
  }, 120000);
  test('a close view has its rows, and one galaxy its ten ages', () => {
    const { row, points } = closeUp('compact-starburst'), r = youngRow(row, 640, 360, 32); expect(r).toHaveLength(YOUNG_FLOATS); expect(r.every(Number.isFinite)).toBe(true); expect(points).toHaveLength(5 * 901); expect(points.every(Number.isFinite)).toBe(true); expect([r[7], r[11], r[56]]).toEqual([640, 360, 32]); expect(r[15]).toBeCloseTo(Math.tan(13 * Math.PI / 180), 6);
    expect(AGES).toHaveLength(10); expect(youngOf({ web: 'one-galaxy' })).toBe('age-13.7'); expect(youngOf({ web: 'one-galaxy', webAge: 1 })).toBe('age-1.2'); expect(youngOf({ web: 'blue-dwarf' })).toBe('blue-dwarf'); expect(youngOf({ web: 'age-1.2' })).toBeNull(); expect(youngOf({ web: 'here' })).toBeNull();
  }, 120000);
  test('gas round the first galaxy: the block, the reach of its light, the clock of the bubbles', () => {
    const b = gasBlock(1, [...LIT.bubble.block.centre], 2, 12, 11, 24); expect(off(b, web.block)).toBeLessThan(.05);
    const f = fronts({ at: [.5, .5, .5], core: [0, 0, 0, 0, 0], threads: [.25, 16], seed: 5, n0: .0004, across: 5e23, photons: 1e52, seconds: 1e15, clump: 3, axis: [0, 0, 1], cosine: 1 }, web.block, 24, web.fronts.row, 1);
    web.fronts.v.forEach((v, i) => expect(Math.abs(f[16 * i]! - v)).toBeLessThan(.0014));
    const d = Array.from({ length: 1080 }, (_, i) => 1.5 * Math.sin(i * 1.7)); expect(off(clearedAt(clear, d, [12, 10, 9], 2), web.cleared)).toBeLessThan(2e-3);
  }, 60000);
});

/** Rings hold the numbers of the old maker (cloud/ringed-giants, ringmodel.py, slab.py, scene.py), written down in tests/giants/old.json. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bodyTraceCode } from '../../../src/photometric/body/pass';
import { ACROSS, FINE, heights, nearest, ringPart, ROOM, RUNGS_HELD, rungsFor, SHEETS, TILTS, WINDOW } from '../../../src/photometric/body/ring';
import { sumsOf, pastIce } from '../../../src/photometric/body/rings/bands';
import { RingBook } from '../../../src/photometric/body/rings/book';
import { DEBRIS_ROOM, LINE_ROOM, packDebris, packLine, readDebris, readLine } from '../../../src/photometric/body/rings/debris';
import { ringsOf } from '../../../src/photometric/body/rings/record';
import { dustLaw, eclipse, EDGE, HOURS, planetShine, RADII, stones, stoneScale } from '../../../src/photometric/body/rings/shade';
import { slabs } from '../../../src/photometric/body/rings/slab';
import { laplaceTilt, reflects, SATURN, streamLife, TILT_ROWS, TILTED, tiltRows, WARM } from '../../../src/photometric/body/rings/tilted';
import { LAM, neptune, rock, saturn, uranus, wide, young, type Rings } from '../../../src/photometric/body/rings/systems';
import { common, COMMON, look, LOOK, ready, rung, RUNGS, rungOf, type Sums } from '../../../src/photometric/body/rings/table';
import { LAYER_TEXELS } from '../../../src/photometric/body/tables';
import { systemOf } from '../../../src/photometric/body/living/scenes';
import { atOnce } from '../../../src/photometric/slices';
import type { V3 } from '../../../src/photometric/body/light';
import XYZ from '../../giants/xyz.json';

interface Old { r0: number; dr: number; n: number; sum: number[]; i: number[]; tau: number[]; dust: number[]; w: number[][]; wake: number[] | null }
const old = JSON.parse(readFileSync(new URL('../../giants/old.json', import.meta.url), 'utf8')) as { sheets: Record<string, Old>; look: { mu0: number; mus: number[]; look: number[][][][]; T0: number[]; ps: number[][] } };
const OLD = (JSON.parse(readFileSync(new URL('../../giants/old.json', import.meta.url), 'utf8')) as { tilted: { tilt: number[][]; life: number[][]; rows: Record<string, number[][][]> } }).tilted;
const sums: Sums = { channels: XYZ, bright: XYZ[1]!, white: XYZ.map(r => r.reduce((a, b) => a + b, 0)) }, all = (a: Float64Array) => a.reduce((x, y) => x + y, 0), S = saturn();

describe('rings', () => {
  it.each(Object.entries({ saturn: () => S, uranus, neptune, rock, young, wide } as Record<string, () => Rings>))('of %s have the old depth, stones and dust at every radius', (name, make) => {
    make().sheets.forEach((q, k) => {
      const o = old.sheets[`${name}${k}`]!; expect(q.r0).toBeCloseTo(o.r0, 8); expect(q.dr / o.dr).toBeCloseTo(1, 7); expect(q.tau.length).toBe(o.n);
      expect(all(q.tau) / o.sum[0]!).toBeCloseTo(1, 7); expect(all(q.w) / o.sum[1]!).toBeCloseTo(1, 7);
      o.i.forEach((i, j) => { expect(Math.abs(q.tau[i]! - o.tau[j]!)).toBeLessThan(1e-7 * o.tau[j]! + 1e-14); expect(q.dust[i]).toBeCloseTo(o.dust[j]!, 8); [0, 3, 7].forEach((l, m) => expect(q.w[i * 8 + l]).toBeCloseTo(o.w[j]![m]!, 8)); if (o.wake) expect(q.wake![i]).toBeCloseTo(o.wake[j]!, 8); });
    });
  });
  it('show the old light on both faces, and pass the old share of it', () => {
    const r = ready(S.sheets[0]!, sums, 8192), layers = atOnce(slabs(old.look.mu0)), c = common(r, [old.look.mu0]);
    for (const face of [0, 1] as const) old.look.mus.forEach((mu, m) => { const t = look(r, sums, layers, old.look.mu0, mu, face); old.look.look[face]![m]!.forEach((v, k) => v.forEach((x, n) => expect(Math.abs(t[(1000 + 630 * k) * LOOK + n]! - x)).toBeLessThan(2e-6))); });
    old.look.T0.forEach((x, k) => { const at = (1000 + 630 * k) * COMMON; expect(c[at + 4]).toBeCloseTo(x, 5); for (let n = 0; n < 3; n++) expect(c[at + n]).toBeCloseTo(old.look.ps[k]![n]!, 5); });
    // The row of halves is the mean of what passes and shines, not of the depth.
    expect(c[(8192 + 700) * COMMON + 4]).toBeCloseTo((c[1400 * COMMON + 4]! + c[1401 * COMMON + 4]!) / 2, 6);
  });
  it('keep all light: laws of stones and of dust have a mean of one', () => {
    const scale = stoneScale(3.09), mean = (f: (c: number) => number) => { let s = 0; for (let i = 0; i < 20000; i++) { const a = (i + .5) / 20000 * Math.PI; s += f(Math.cos(a)) * Math.sin(a) * Math.PI / 20000 / 2; } return s; };
    expect(mean(c => stones(c, { ...S, surge: 0 }, scale))).toBeLessThan(1.05); expect(Math.abs(mean(dustLaw) - 1)).toBeLessThan(.02);
  });
  it('lie in a shadow with an edge as soft as the air and the star make it', () => {
    const f = (y: number, d: number) => eclipse([-d, 1 + y, 0], [1, 0, 0], 1, 5e-4, 1e-3); expect(f(0, -2)).toBe(1); expect(f(.08, 2)).toBeGreaterThan(.97); expect(f(-.2, 2)).toBeLessThan(1e-3);
    let was = 0; for (let y = -.03; y < .03; y += 3e-4) { const v = f(y, 2); expect(v).toBeGreaterThanOrEqual(was - 1e-9); expect(v - was).toBeLessThan(.06); was = v; }
    expect(eclipse([-4000, 0, 0], [1, 0, 0], 1, 1e-3, 1e-3)).toBeGreaterThan(.9);
  });
  it('take light from the planet: most at noon, on the side the star lights', () => {
    const e = atOnce(planetShine((m: number) => [Math.max(m, 0), 0, 0] as V3, .4, 1.1, 1.3, 2.2)), at = (face: number, i: number, h: number) => e[4 * ((face * RADII + i) * HOURS + h)]!;
    expect(at(0, 2, 0)).toBeGreaterThan(at(1, 2, 0)); expect(at(0, 2, 0)).toBeGreaterThan(at(0, 2, HOURS - 1)); expect(at(0, 2, 0)).toBeGreaterThan(at(0, 9, 0));
  });
  it('of any record have its edges, its depth and their own ringlets', () => {
    const R = 5e7, mk = (seed: number, depth = 1) => ringsOf({ inner: 1.3 * R, outer: 2.1 * R, depth, ice: .9, seed }, R).sheets[0]!, a = mk(3), b = mk(4), mean = all(a.tau) / a.tau.length;
    expect(a.r0).toBeCloseTo(1.3, 9); expect(a.r0 + a.dr * (a.tau.length - 1)).toBeCloseTo(2.1, 9); expect(mean).toBeGreaterThan(.4); expect(mean).toBeLessThan(2.5); expect(a.tau[0]!).toBeLessThan(.02); expect(a.tau[4000]).not.toBe(b.tau[4000]);
    expect(ringsOf({ inner: 1, outer: 2, depth: 1, ice: 1, seed: 1, like: 'uranus' }, R).name).toBe('uranus');
  });
});
describe('their rows in the tables of the trace', () => {
  it('lie one after another and are read where they lie', () => {
    const code = bodyTraceCode([ringPart]); ROOM.forEach((r, i) => { expect(r.looks[1] + RUNGS_HELD[1] * r.each).toBe(r.end); expect(r.each * LAYER_TEXELS).toBeGreaterThanOrEqual(4 * ACROSS[i]!); if (i) expect(r.own).toBe(ROOM[i - 1]!.end); });
    expect(WINDOW.common).toBe(ROOM[SHEETS - 1]!.end); expect(WINDOW.each * LAYER_TEXELS).toBeGreaterThanOrEqual(4 * FINE); expect(ringPart.tables).toBe(WINDOW.end + Math.ceil(TILTS * TILT_ROWS * 3 / LAYER_TEXELS)); expect(code).toContain(`array<Tilt, ${TILTS}>`); expect(code).toContain(`array<RingHit, ${SHEETS + 9}>`); expect(ringPart.tables!).toBeLessThanOrEqual(256 - 33);
    expect(code).toContain(`RING_RUNGS = ${RUNGS - 1}.0`); expect(code).toContain(`RING_LOW = ${rung(0)}`); expect(code).toContain(`/ 100.0 * ${EDGE - 1}.0`); expect(code).toContain(`* ${HOURS - 1 - .001}`); expect(code).toContain(`select(${RADII * HOURS}u, 0u, north)`);
    expect(code).toContain(`array<Ring, ${SHEETS}>`);
  });
  it('are finer near the eye, and the same light', async () => {
    const bands = { channels: [[[.6, 1]], [[.55, 1]], [[.45, 1]]] as [number, number][][], z: 0 }, book = await RingBook.make({ inner: 7e7, outer: 1.4e8, depth: 1, ice: 1, seed: 1, like: 'saturn' }, 6.0268e7, { sines: [.3], bands, kelvin: 5772, inv: 1.1, sends: () => [.3, .3, .3] }, [ACROSS[0], ACROSS[1]]);
    const each = 65536 / ACROSS[0], f = atOnce(book.finer(each * 5000, FINE, FINE, [{ face: 0, rung: 20, each: 1, held: 2 }])), whole = book.look(0, 0, 0, 21), S = book.sheets[0]!.sheet;
    expect(f.r0).toBeCloseTo(S.r0 - .5 * S.dr + 5000 * each * S.dr, 9); expect(f.looks[0]).toHaveLength(2);
    for (let k = 0; k < FINE / each; k++) for (let c = 0; c < LOOK; c++) { let m = 0; for (let i = 0; i < each; i++) m += f.looks[0]![1]![(k * each + i) * LOOK + c]! / each; expect(Math.abs(m - whole[(5000 + k) * LOOK + c]!)).toBeLessThan(1e-5); }
  });
  it('are looked for where the eye is near', () => {
    const f = { width: 1000, height: 800, focal: 1000 }, pole: V3 = [0, 0, 1], s = nearest(f, pole, [2, 0, .01], 1.2, 2.3, 1e-3)!;
    expect(s.best).toBeCloseTo(2, 1); expect(s.width).toBeCloseTo(1e-5, 6); expect(s.from).toBeGreaterThan(1.99); expect(s.to).toBeLessThan(2.01); expect(nearest(f, pole, [2, 0, 5], 1.2, 2.3, 1e-3)).toBeNull(); expect(nearest(f, pole, [2, 0, -.01], 1.2, 2.3, 1)).toBeNull();
  });
  it('hold the rungs that the picture needs, and change them no sooner', () => {
    const near = rungsFor(.2, .28, 6); expect(rung(near.rung)).toBeLessThanOrEqual(.2); expect(rung(near.rung + 5 * near.each)).toBeGreaterThanOrEqual(.28); expect(near.each).toBe(1);
    expect(rungsFor(.21, .29, 6, near)).toBe(near); const wide = rungsFor(.004, 1, 6); expect(wide.rung).toBe(0); expect(wide.rung + 5 * wide.each).toBeGreaterThanOrEqual(RUNGS - 1);
    for (const mu of [.004, .05, .7, 1]) expect(rung(rungOf(mu))).toBeCloseTo(mu, 9);
    const f = { width: 1600, height: 1000, focal: 4400 }, [low, high] = heights(f, [0, Math.cos(.35), -Math.sin(.35)] as unknown as V3); expect(low).toBeLessThan(Math.sin(.35)); expect(high).toBeGreaterThan(Math.sin(.35)); expect(heights(f, [0, 1, 0])[0]).toBe(.004);
  });
  it('sum to white in every band of the visible, and to less where ice is dark', () => {
    const b = (um: number) => sumsOf({ channels: [[[um, 1]], [[um, 1]], [[um, 1]]], z: 0 }, 5772, pastIce).white[0]!; for (const l of LAM) expect(b(l)).toBeCloseTo(1, 9); expect(b(.5)).toBeCloseTo(1, 9); expect(b(3)).toBeLessThan(.1);
  });
});
describe('debris', () => {
  it('comes back from its file with its depth, height and glow, in the room of the flat rings', async () => {
    const [nr, na] = DEBRIS_ROOM, made = new Float32Array(5 * nr * na), at = (i: number, j: number) => 5 * (j * nr + i); expect(nr * na).toBeLessThanOrEqual(WINDOW.end * LAYER_TEXELS);
    for (let j = 0; j < na; j++) for (let i = 150; i < 350; i++) { const d = Math.exp(-(((i - 250) / 60) ** 2)) * (1.2 + Math.sin(j / 40)), z = .1 * Math.sin(2 * Math.PI * j / na), s = .03, o = at(i, j); made[o] = .7 * d; made[o + 1] = .3 * d; made[o + 2] = d * z; made[o + 3] = d * (z * z + s * s); made[o + 4] = .1 * d; }
    const file = await packDebris(made, 1, 5), b = await readDebris(file.buffer); expect(file.length).toBeLessThan(4e5); expect([b.r0, b.r1]).toEqual([1, 5]);
    for (const [i, j] of [[250, 10], [220, 400], [280, 800]] as const) { const o = at(i, j), q = 4 * (j * nr + i), d = made[o]! + made[o + 1]!; expect(Math.abs(b.texels[q]! + b.texels[q + 1]! - d)).toBeLessThan(.09 * d); expect(b.texels[q + 2]).toBeCloseTo(made[o + 2]! / d, 2); expect(Math.floor(b.texels[q + 3]!) * 1e-4).toBeCloseTo(.03, 2); expect(b.texels[q + 3]! % 1 / .99 * b.most / made[o + 4]!).toBeCloseTo(1, 0); }
    expect(b.texels[4 * (5 * nr + 20)]).toBeLessThan(1e-4);
  });
  it('of two rings lies about the line where they cross, thread and fog', async () => {
    const [nl, nd, na] = LINE_ROOM, made = new Float32Array(3 * nl * nd * na); expect(nl * nd * na).toBeLessThanOrEqual(WINDOW.end * LAYER_TEXELS);
    for (let a = 0; a < na; a++) for (let l = 0; l < nl; l++) for (let d = 0; d < nd; d++) { const o = 3 * ((a * nl + l) * nd + d); made[o] = 40 * Math.exp(-d / 6); made[o + 1] = 2 * made[o]!; made[o + 2] = d < 9 ? 5 : 0; }
    const file = await packLine(made, 1.7), b = await readLine(file.buffer); expect(b.line).toBeCloseTo(1.7, 6); expect(file.length).toBeLessThan(2e6);
    for (const i of [7 * nd + 1, 90 * nd + 20, 5000 * nd + 40]) { expect(b.texels[4 * i]! / made[3 * i]!).toBeCloseTo(1, 0); expect(b.texels[4 * i + 1]! / made[3 * i + 1]!).toBeCloseTo(1, 0); }
  });
});
describe('tilted rings', () => {
  it('lie where the pull of planet and star lets them, as the old laws have it', () => { OLD.tilt.forEach(([a, i]) => expect(laplaceTilt(WARM, a!) / i!).toBeCloseTo(1, 4)); OLD.life.forEach(([a, tau, angle, half, t, v]) => { const [T, V] = streamLife(SATURN, a!, tau!, angle, half); expect(T / t!).toBeCloseTo(1, 4); expect(V / v!).toBeCloseTo(1, 4); }); });
  // The two makers hold the Sun's mass and the au to different last digits: 3e-5.
  it('have the old rows: axis, depth, dust, oval and bunches', () => {
    for (const [name, rows] of Object.entries(OLD.rows)) TILTED[name as 'two-ways'].forEach((r, k) => { const t = tiltRows(name === 'retro-warped' ? WARM : SATURN, r, sums); expect(t).toHaveLength(12 * TILT_ROWS); rows[k]!.forEach((o, j) => { const i = 12 * 57 * j; for (const c of [0, 1, 2, 3, 7, 8, 9, 10, 11]) expect(Math.abs(t[i + c]! - o[c]!), `${name} ${k} ${j} ${c}`).toBeLessThan(2e-6 + 4e-5 * Math.abs(o[c]!)); reflects(o.slice(4, 7), sums).forEach((x, c) => expect(t[i + 4 + c]).toBeCloseTo(x, 6)); }); });
  });
  it('show white as white', () => reflects([1, 1, 1], sums).forEach((x, c) => expect(x / sums.white[c]!).toBeCloseTo(1, 3)));
});
describe('the scenes with invented rings', () => {
  it.each(['two-ways', 'retro-warped', 'dense-cross', 'young-debris', 'wide-rings'])('%s opens by its id, with its rings and nothing of the ringed giant', id => {
    const s = systemOf(id)!; expect(s.frame.id).toBe(id); const p = s.spheres.find(x => x.id === 'world')!; expect(!!p.ring).toBe(id === 'wide-rings'); expect(!!p.tilted).toBe(id !== 'wide-rings'); expect(new Set(s.spheres.map(x => x.id)).size).toBe(3);
    if (p.tilted) { const c = p.spin!.pole[2]; expect(Math.acos(c) * 180 / Math.PI).toBeCloseTo(p.tilted.host.tilt, 0); expect(p.tilted.host.starM / Math.hypot(...p.position)).toBeCloseTo(1, 6); }
    else { const m = s.spheres[2]!, to = m.position.map((x, i) => x - p.position[i]!); expect(Math.abs(to.reduce((a, x, i) => a + x * p.spin!.pole[i]!, 0)) / Math.hypot(...to)).toBeLessThan(1e-9); expect(Math.hypot(...to) / p.radiusM).toBeCloseTo(855, 3); }
  });
});

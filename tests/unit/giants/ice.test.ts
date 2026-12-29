/** Single pieces of the rings are the old maker's (cloud/rings-ice-2, swarm.py), stone by stone; its numbers in tests/giants/ice.json. */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { crowd, NODE, PIECE, SHAPE, spot, swarm } from '../../../src/ice/core';
import { ICE, kindWords, type IceKind } from '../../../src/ice/kinds';
import type { V3 } from '../../../src/photometric/body/light';
import type { RingBook } from '../../../src/photometric/body/rings/book';
import { IceRows, kindAt, NEAR_M, RingIce, type IceFrame } from '../../../src/photometric/body/rings/ice';

interface Place { r: number; R: number; tau: number; f: number; K: number[] }
const old = JSON.parse(readFileSync(new URL('../../giants/ice.json', import.meta.url), 'utf8')) as { place: Record<IceKind, Place>; swarm: { K: number[]; W: number[]; t: number; n: number; z: number; ids: number[]; p: number[][]; r: number[]; q: number[][] } };
const GM = { saturn: 3.7931e16, uranus: 5.794e15, rock: 5.2e15, young: 3.7931e16 }, J2 = { saturn: .0162907, uranus: .0033437, rock: .0011, young: .0162907 }, of = (k: IceKind) => k === 'uranus' || k === 'rock' || k === 'young' ? k : 'saturn';
const about = (k: IceKind) => ({ gm: GM[of(k)], j2: J2[of(k)], radiusM: old.place[k].R });
describe('pieces of a ring', () => {
  it.each(['A', 'B', 'CD', 'uranus', 'young'] as const)('%s has the old numbers, and as much more ice as its ropes leave open', k => { const o = old.place[k], s = spot(k, o.tau, about(k), o.r); expect(s.fill).toBeCloseTo(o.f, 5); s.words.forEach((x, i) => expect(Math.abs(x - o.K[i]!), `${i}`).toBeLessThan(2e-5 * Math.abs(o.K[i]!) + 1e-12)); }, 60000);
  it('lie where the old maker laid them, each with its size and turn', () => {
    const o = old.swarm, w = o.W, s = swarm(new Float64Array(o.K), { eye: [w[0]!, w[1]!, w[2]!], heading: [w[3]!, w[4]!], half: Math.acos(w[5]!), near: w[6]!, pixel: w[7]!, far: w[8]!, fade: [w[9]!, w[10]!] }, o.t), F = new Float32Array(s.pieces.buffer), n = s.pieces.length / PIECE, at = new Map<number, number>(); expect(n).toBe(o.n);
    for (let i = 0; i < n; i++) at.set(s.pieces[PIECE * i + 8]!, PIECE * i);
    o.ids.forEach((id, k) => { const i = at.get(id)!; expect(i).toBeDefined(); const [x, y, z] = o.p[k]!; if (Math.hypot(x!, y!, z! - o.z) < 1.25 * o.r[k]! + 1) return; [x, y, z, o.r[k]!, ...o.q[k]!].forEach((v, c) => expect(Math.abs(F[i + c]! - v!), `${k} ${c}`).toBeLessThan(2e-3)); });
    // Every piece lies in one leaf of the tree, and its shape is there where it is seen as more than a ball.
    let held = 0; for (let i = 0; i < s.nodes.length; i += NODE) held += s.nodes[i + 7]!; expect(held).toBe(n); const shapes = s.shapes.length / SHAPE; for (let i = 0; i < n; i++) { const q = s.pieces[PIECE * i + 10]!; if (q !== 0xffffffff) expect(q).toBeLessThan(shapes); }
  }, 60000);
  it('crowd into ropes where there are ropes', () => { const x = Float64Array.from({ length: 400 }, (_, i) => 7 * i), y = x.map(v => .3 * v), c = crowd(kindWords('A', .5, about('A'), 128e6), x, y); expect(Math.max(...c)).toBeGreaterThan(1.3); expect(Math.min(...c)).toBeLessThan(.7); expect([...crowd(kindWords('C', .1, about('C'), 83.2e6), [1, 2], [3, 4])]).toEqual([1, 1]); expect(ICE.C.wake).toBe(0); });
});
describe('the ring that the eye is near to', () => {
  it('is made of what lies there', () => { expect([80e3, 100e3, 119e3, 128e3, 138e3, 7e4].map(km => kindAt('saturn', km, .5, .9))).toEqual(['C', 'B', 'CD', 'A', null, null]); expect(kindAt('uranus', 5e4, .5, 0)).toBe('uranus'); expect(kindAt('own', 1e5, 2, .9)).toBe('B'); expect(kindAt('own', 1e5, .3, 0)).toBe('rock'); expect(kindAt('own', 1e5, 1e-3, 1)).toBeNull(); });
  it('is laid once as pieces under the eye, which then moves among them', async () => {
    vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, UNIFORM: 4 });
    const made: number[] = [], device = { createBuffer: (d: { size: number }) => { made.push(d.size); return { size: d.size, destroy() {} }; }, queue: { writeBuffer() {}, onSubmittedWorkDone: () => Promise.resolve() } } as unknown as GPUDevice;
    const n = 400, r0 = 1.3, dr = 5e-4, book = { rings: { name: 'saturn', km: 60268 }, sheets: [{ sheet: { r0, dr, tau: new Float64Array(n).fill(.09), w: new Float64Array(8 * n).fill(.125) } }], sums: { channels: [Array(8).fill(.5), Array(8).fill(.4), Array(8).fill(.3)], bright: Array(8).fill(.4), white: [1, 1, 1] }, *shows() { return () => [.2, .2, .1]; } } as unknown as RingBook;
    const R = 60268e3, r = 1.38, a = .7, seen = (out: number, along: number, up: number): IceFrame => ({ book, ring: 0, ice: 1, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], eye: [(r + out / R) * Math.cos(a) - along / R * Math.sin(a), (r + out / R) * Math.sin(a) + along / R * Math.cos(a), up / R], forward: [-Math.cos(a), -Math.sin(a), 0], about: { gm: 3.7931e16, j2: .0163, radiusM: R }, inv: 1.1, haze: 1e-3, stars: [{ way: [.8, .1, .5916], light: [2, 2, 2], width: 4.9e-4 }], cloud: [.4, .4, .3], focal: 400, width: 320, height: 200, time: 0 });
    let told = 0; const ice = new RingIce(device, () => { told++; }), out = new Float32Array(4 * IceRows.rows + 8), u = new Uint32Array(out.buffer), at = (row: 'eye' | 'out' | 'along' | 'lamp') => [...out.subarray(8 + IceRows.float(row), 11 + IceRows.float(row))], nodes = () => u[8 + IceRows.float('along') + 3];
    ice.write(seen(0, 0, 5), out, 2); expect(ice.making).toBe(true); expect(nodes()).toBe(0); await vi.waitFor(() => expect(told).toBe(1), 60000); await Promise.resolve();
    expect(ice.changed).toBe(true); expect(ice.shown).toBe(true); expect(made[1]).toBeGreaterThan(1e6);
    const near = (v: number[], w: V3, digits: number) => w.forEach((x, i) => expect(v[i]).toBeCloseTo(x, digits));
    ice.write(seen(3, -4, 6), out, 2); expect(nodes()).toBeGreaterThan(1000); near(at('eye'), [3, -4, 6], 1); near(at('out'), [Math.cos(a), Math.sin(a), 0], 6); near(at('along'), [-Math.sin(a), Math.cos(a), 0], 6);
    near(at('lamp'), [.8 * Math.cos(a) + .1 * Math.sin(a), .1 * Math.cos(a) - .8 * Math.sin(a), .5916], 6); expect(ice.making).toBe(false);
    ice.changed = false; ice.write(seen(0, 0, NEAR_M + 1), out, 2); expect(ice.shown).toBe(false); expect(ice.changed).toBe(true);
    vi.unstubAllGlobals();
  }, 90000);
});

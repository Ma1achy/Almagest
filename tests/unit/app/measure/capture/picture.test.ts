import { valueOf } from '../../../names/value';
import { describe, expect, it } from 'vitest';
import { blackEdges, difference, flicker, ghosting } from '../../../../../src/app/measure/capture/picture.dev';
import type { Picture } from '../../../../../src/app/measure/capture/picture-data.dev';
import { chance } from '../../../../../src/app/measure/frame/stats.dev';

const W = 216, H = 162;
type Field = (x: number, y: number) => number;
const draw = (f: Field, noise = 0, seed = 1): Picture => { const data = new Uint8ClampedArray(4 * W * H), r = chance(seed);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.fill(f(x, y) + noise * (r() - .5), 4 * (y * W + x), 4 * (y * W + x) + 3), data[4 * (y * W + x) + 3] = 255; return { width: W, height: H, data }; };
const mix = (a: Picture, b: Picture, k: number): Picture => ({ ...a, data: a.data.map((x, i) => (1 - k) * x + k * b.data[i]!) });
const soft = (p: Picture, r: number): Picture => { const data = p.data.slice(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) { let s = 0, n = 0; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const u = x + i, v = y + j; if (u >= 0 && v >= 0 && u < W && v < H) { s += p.data[4 * (v * W + u) + c]!; n++; } } data[4 * (y * W + x) + c] = s / n; } return { ...p, data }; };
const clouds = (dx: number): Field => (x, y) => { let s = 90; for (let k = 1; k < 7; k++) s += 60 / k * Math.sin((x + dx) * .035 * 1.7 ** k + 1.3 * k + 2 * Math.sin(y * .02 * 1.6 ** k)) * Math.sin(y * .03 * 1.7 ** k + k); return s; };
const stars = (dx: number): Field => (x, y) => { let s = 12; for (let k = 0; k < 60; k++) { const u = (k * 137.5) % W - x - dx, v = (k * 89.3) % H - y; s += 200 * Math.exp(-(u * u + v * v) / 2.5); } return s; };
const slope = (dx: number): Field => (x) => 60 + .15 * (x + dx);

describe('difference', () => {
  const a = draw(clouds(0));
  it('of a picture and itself is nothing', () => expect(valueOf(difference(a, a))).toEqual({ over2: 0, p99: 0, worst: 0, at: [0, 0], eye: { seen: 0, strong: 0 }, detail: [1, 1], light: 1 }));
  it('says softer for a blur and brighter for more light', () => {
    const d = valueOf(difference(a, soft(a, 2))); expect(d.detail[0]!).toBeLessThan(.8); expect(d.over2).toBeGreaterThan(.1);
    const b = valueOf(difference(a, { ...a, data: a.data.map(x => x * 1.02) })); expect(b.light!).toBeGreaterThan(1.03); expect(b.detail[0]!).toBeCloseTo(1, 1);
  });
  it('weighs like an eye: the same error is worse on an even ground than in busy texture, and at a size that is well seen', () => {
    const error = (base: Field, period: number) => { const r = draw(base); return valueOf(difference(r, draw((x, y) => base(x, y) + 5 * Math.sin(2 * Math.PI * x / period)))).eye.strong; };
    const flat: Field = () => 100, busy: Field = (x, y) => 100 + 70 * Math.sin(2 * Math.PI * x / 12) * Math.sin(2 * Math.PI * y / 12);
    expect(error(flat, 12)).toBeGreaterThan(2 * error(busy, 12)); expect(error(flat, 12)).toBeGreaterThan(1.3 * error(flat, 2.2));
    const grain = draw(flat, 7, 5), clump: Field = (x, y) => { const k = 4 * ((y / 5 | 0) * W + (x / 5 | 0)); return grain.data[k]!; }, [fine, coarse] = [grain, draw(clump)].map(p => valueOf(difference(draw(flat), p)));
    expect(Math.abs(fine!.over2 - coarse!.over2)).toBeLessThan(.05); expect(coarse!.eye.strong).toBeGreaterThan(1.2 * fine!.eye.strong);
  });
  it('detects a changed picture in the recorded comparison size', () => {
    const image = { width: 64, height: 36, data: new Uint8Array(64 * 36 * 4) }, other = structuredClone(image);
    other.data[0] = 127;
    expect(valueOf(difference(image, image)).worst).toBe(0);
    expect(valueOf(difference(image, other)).worst).toBe(127);
  });
});
describe('flicker', () => {
  it('is none where the error stands still or the scene alone moves, and is found where the error changes', () => {
    const [a, b] = [draw(clouds(0)), draw(clouds(3))]; expect(valueOf(flicker(a, a, b, b))).toEqual({ rms: 0, jumped: 0 });
    const lift = (p: Picture) => ({ ...p, data: p.data.map((x, i) => i % 4 < 3 ? x + 6 : x) }); expect(valueOf(flicker(lift(a), a, lift(b), b)).rms).toBeLessThan(1.5);
    expect(valueOf(flicker(draw(clouds(0), 20, 1), a, draw(clouds(3), 20, 2), b)).rms).toBeGreaterThan(5);
  });
});
describe('ghosting', () => {
  for (const [name, f] of Object.entries({ clouds, stars })) for (const step of [1, 4, 11]) describe(`${name}, ${step} pixels a frame`, () => {
    const [p, r, q] = [-step, 0, step].map(dx => draw(f(dx))) as [Picture, Picture, Picture];
    it('finds a planted trail at its strength', () => { for (const k of [.1, .3]) expect(valueOf(ghosting(p, r, q, mix(r, p, k)))!.share).toBeCloseTo(k, 1.3); });
    it('takes neither a blur, nor noise, nor an even error for a trail', () => {
      for (const x of [r, soft(r, 1), soft(r, 3), draw(f(0), 24, 3), { ...r, data: r.data.map(v => v * 1.05) }]) expect(Math.abs(valueOf(ghosting(p, r, q, x))!.share)).toBeLessThan(name === 'stars' && step === 11 ? .1 : .04);
    });
    it('finds the trail in a blurred and noisy frame', () => expect(valueOf(ghosting(p, r, q, soft(mix(draw(f(0), 16, 8), p, .3), 1)))!.share).toBeGreaterThan(.12));
    it('is not misled by noise in the references', () => { const [a, b, c] = [-step, 0, step].map((dx, i) => draw(f(dx), 12, 20 + i)) as [Picture, Picture, Picture]; expect(Math.abs(valueOf(ghosting(a, b, c, r))!.share)).toBeLessThan(.05); });
  });
  it('says nothing over smooth ground with a moving camera, or with a camera at rest', () => {
    const [p, r, q] = [-4, 0, 4].map(dx => draw(slope(dx))) as [Picture, Picture, Picture];
    expect(valueOf(ghosting(p, r, q, soft(r, 3)))).toBeNull(); expect(valueOf(ghosting(r, r, r, soft(r, 2)))).toBeNull();
  });
  it('finds a trail behind one near object that moves over still ground', () => {
    const ball = (dx: number): Field => (x, y) => Math.hypot(x - 60 + dx, y - 80) < 14 ? 200 : 60, [p, r, q] = [-8, 0, 8].map(dx => draw(ball(dx))) as [Picture, Picture, Picture];
    expect(valueOf(ghosting(p, r, q, mix(r, p, .25)))!.share).toBeCloseTo(.25, 1);
  });
});

it('tells an edge against black that one look gave from one that has its cover', () => {
  const side = 200, disc = (looks: number): Picture => {
    const data = new Uint8ClampedArray(4 * side * side);
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      let cover = 0;
      for (let k = 0; k < looks ** 2; k++) cover += Number(Math.hypot(x + (k % looks + .5) / looks - 99.7, y + (Math.floor(k / looks) + .5) / looks - 100.2) < 80) / looks ** 2;
      data.set([...Array<number>(3).fill(Math.max(1, 255 * (.25 * cover) ** (1 / 2.2))), 255], 4 * (y * side + x));
    }
    return { width: side, height: side, data };
  };
  expect(blackEdges(disc(1)).smooth).toBeLessThan(.05);
  expect(blackEdges(disc(8)).smooth).toBeGreaterThan(.8);
  expect(blackEdges({ width: 64, height: 64, data: new Uint8ClampedArray(4 * 64 * 64) }).smooth, 'a picture without edges').toBeNull();
});

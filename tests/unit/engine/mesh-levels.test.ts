import { expect, it } from 'vitest';
import { facesOf, type Faces } from '../../../src/engine/solid/bodies';
import { gapTriangle } from '../../../src/engine/solid/ground';
import { ballMesh } from '../../../src/engine/surface/ball';
import { measure, measuredM } from '../../../src/engine/surface/measure';
import { clusters, reduce, thin, triangleTarget } from '../../../src/engine/surface/reduce';
import { automaticLevels, meshLevels } from '../../../src/engine/surface/mesh-levels';
import { answer } from '../../../src/engine/crew';
import { jobKey } from '../../../src/engine/jobs';
import { Chooser, Refused } from '../../../src/engine/surface/draws';
import { inPixels } from '../../../src/engine/choose';
import type { Seen } from '../../../src/engine/items';
import type { AnyKind, Made } from '../../../src/engine/kind';

const sheet = (z: number, side = 1): Faces => ({
  p: Float32Array.of(0, 0, z, side, 0, z, side, side, z, 0, side, z), f: Uint32Array.of(0, 1, 2, 2, 3, 0),
});
it('joins the corners of a ball that its faces share, at every fineness', () => {
  for (let n = 1; n <= 32; n++) {
    const { points, index } = ballMesh(n), edges = new Map<string, number>();
    for (let i = 0; i < index.length; i++) {
      const next = i % 3 === 2 ? i - 2 : i + 1, key = [index[i]!, index[next]!].sort((a, b) => a - b).join();
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
    expect(points, `n = ${n}`).toHaveLength(10 * n * n + 2);
    expect([...edges.values()].filter(k => k !== 2), `n = ${n}`).toEqual([]);
  }
});

it('measures both directions, including a missing surface, and separates coverage and incident light', () => {
  const near = sheet(0), raised = sheet(.25), half = sheet(0, .5);
  expect(measure(near, raised).lengthM).toBe(.25);
  const a = measure(near, half), b = measure(half, near);
  expect(a.forwardM).toBeCloseTo(Math.SQRT1_2);
  expect(a.reverseM).toBe(0);
  expect(b.reverseM).toBe(a.forwardM);
  expect(a.coverage).toBeCloseTo(.75, 2);
  const shade = measure(near, { ...near, light: new Float32Array(4).fill(.25) });
  expect(shade.coverage).toBe(0);
  expect(shade.light).toBeCloseTo(.75);
  expect(measure(near, { ...near, f: new Uint32Array() }).coverage).toBe(1);
});

it('is close to an independent dense barycentric sweep on a folded sheet', () => {
  const flat = sheet(0), folded = sheet(0);
  folded.p[2] = .3;
  const triangle = (f: Faces, t: number) => Array.from(f.f.slice(t, t + 3)).flatMap(i => [...f.p.slice(3 * i, 3 * i + 3)]);
  const dense = (a: Faces, b: Faces) => {
    const targets = [triangle(b, 0), triangle(b, 3)];
    let max = 0;
    for (const t of [triangle(a, 0), triangle(a, 3)]) for (let i = 0; i <= 64; i++) for (let j = 0; i + j <= 64; j++) {
      const p = [0, 1, 2].map(k => (i * t[k]! + j * t[3 + k]! + (64 - i - j) * t[6 + k]!) / 64) as [number, number, number];
      max = Math.max(max, Math.min(...targets.map(q => Math.abs(gapTriangle(q, 0, p, [0, 0, 1], 0, true)))));
    }
    return max;
  };
  const m = measure(flat, folded);
  expect(m.forwardM).toBeCloseTo(dense(flat, folded), 4);
  expect(m.reverseM).toBeCloseTo(dense(folded, flat), 4);
});

it('detects isolated features between sampled faces and measures gains as well as losses', () => {
  const base = sheet(0), raised = sheet(1);
  const both = { p: Float32Array.from([...base.p, ...raised.p]), f: Uint32Array.from([...base.f, 4, 5, 6]) };
  expect(measure(base, both, 1).reverseM).toBe(1);
  const grown = sheet(0, 2);
  expect(measure(base, grown).appearanceM).toBeCloseTo(measure(grown, base).appearanceM, 8);
  expect(measure({ ...base, f: new Uint32Array() }, grown).appearanceM).toBeGreaterThan(0);
  expect(() => measure(base, grown, 0)).toThrow('Sample');
});

it('measures projected displacement even when a moving leaf covers the same area in both images', () => {
  const a = sheet(0), b = sheet(0);
  for (let i = 0; i < b.p.length; i += 3) b.p[i]! += .5;
  const error = measure(a, b);
  expect(error.coverage).toBe(0);
  expect(error.light).toBe(0);
  expect(measuredM(error)).toBe(.5);
  expect(measuredM(error, true)).toBeCloseTo(Math.sqrt((.5 ** 3) / 3), 2);
});

const rows = { stride: 7, head: 2, keep: [4, 5, 6] };
function globe(n: number): Made {
  const { points, index } = ballMesh(n), words = new Uint32Array(2 + 7 * points.length), floats = new Float32Array(words.buffer);
  words.set([123, 456]);
  for (const [i, p] of points.entries()) {
    const o = 2 + i * 7;
    floats.set(p, o);
    words.set([i, Number(p[0] > 0), Number(p[2] > 0), Number(p[1] > 0)], o + 3);
  }
  return { index, words };
}
it('keeps full rows, joint weights, bend regions and the clip, at deterministic endpoints', () => {
  const source = globe(7), target = triangleTarget(8, source.index.length / 3);
  const a = reduce(source, rows, target), b = reduce(source, rows, target);
  expect(a.words).toEqual(b.words);
  expect(a.index).toEqual(b.index);
  expect(a.index.length).toBeLessThan(source.index.length);
  expect(a.words.slice(0, 2)).toEqual(source.words.slice(0, 2));
  const posed = (w: Uint32Array, o: number) => new Float32Array(w.buffer)[o]! + w[o + 5]! * .5;
  const moving = new Set<number>();
  for (let o = 2; o < a.words.length; o += 7) {
    const v = a.words[o + 3]!, before = 2 + v * 7;
    expect(a.words.slice(o, o + 7)).toEqual(source.words.slice(before, before + 7));
    expect(posed(a.words, o)).toBe(posed(source.words, before));
    moving.add(a.words[o + 5]!);
  }
  expect(moving.size).toBe(2);
  expect(measure(facesOf(source, 7, 2), facesOf(a, 7, 2)).lengthM).toBeGreaterThan(0);
});

it('keeps every shared edge paired even with adjacent clusters at opposite resolutions', () => {
  const source = globe(10), pieces = clusters(source, rows, 128);
  expect(pieces.length).toBeGreaterThan(1);
  const count = new Map<string, number>();
  let removed = 0;
  for (const [i, part] of pieces.entries()) {
    expect(part.index.length).toBeLessThanOrEqual(3 * 128);
    const m = i % 2 ? reduce(part, rows, 24) : part;
    removed += part.index.length - m.index.length;
    for (let j = 0; j < m.index.length; j++) {
      const id = (k: number) => m.words[5 + 7 * m.index[k]!]!;
      const a = id(j), b = id(j % 3 === 2 ? j - 2 : j + 1);
      const key = [Math.min(a, b), Math.max(a, b)].join();
      count.set(key, (count.get(key) ?? 0) + 1);
    }
  }
  expect(removed).toBeGreaterThan(0);
  expect(new Set(count.values())).toEqual(new Set([2]));
});
it('preserves area and light of uneven, thin pieces when thinning them', () => {
  const leaves = Array.from({ length: 27 }, (_, i) => ({ size: (1 + i) / 27, lit: (i % 7) / 7 }));
  const kept = thin(leaves, 9);
  expect(kept.length).toBe(9);
  for (const lit of [true, false]) {
    const area = (l: typeof leaves) => l.reduce((sum, p) => sum + p.size ** 2 * (lit ? p.lit : 1), 0);
    expect(area(kept)).toBeCloseTo(area(leaves), 9);
  }
});

it('builds and draws mixed resolutions from a single mesh recipe on a worker', () => {
  const m = globe(7);
  let calls = 0;
  const jobs = automaticLevels({
    version: 'globe', corners: 3, estimateMs: 1, radiiPx: [4], reachM: () => 1, rows,
    make() { calls++; return m; },
  });
  const kind = { ...jobs, id: 'globe' } as AnyKind, work = answer([kind]), data = { seed: 9 };
  const done = new Map<string, Made>();
  for (const job of ['surface2', 'surface1']) {
    const { reply, move } = work({ source: kind.id, id: 0, data, job });
    if ('error' in reply) throw new Error(reply.error);
    done.set(jobKey(kind, job, data), structuredClone(reply.made, { transfer: move }) as Made);
  }
  expect(calls).toBe(1);
  expect(m.words.length).toBeGreaterThan(0);
  const [near, far] = [...done.values()];
  expect(near!.words).toEqual(m.words);
  expect(far!.words.length).toBeLessThan(near!.words.length);
  expect(far!.words.slice(0, 2)).toEqual(m.words.slice(0, 2));
  expect(far!.index.every(i => (i + 1) * rows.stride + rows.head <= far!.words.length)).toBe(true);
  const residents = {
    has: (name: string) => done.has(name), error: (name: string) => done.get(name)?.error,
    regions: (name: string) => done.get(name)?.regions,
    use(name: string) {
      const m = done.get(name)!;
      return { indexAt: 0, wordsAt: 0, words: m.words.length, index: m.index.length, regions: m.regions, error: m.error };
    },
  };
  const chooser = new Chooser(residents as never, () => { throw new Error('Already prepared'); }, {} as never, new Refused(() => 1e6));
  const seen = { entry: { kind, item: { data }, reachM: 1 }, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], at: [0, 0, -1.1], distM: .1, originM: 1.1 } as unknown as Seen;
  const draw = (focalPx: number) => chooser.of(seen, {} as never, d => inPixels(d, focalPx, 1), () => null);
  const mixed = [1, 2, 4, 8, 16, 32, 64].map(draw).find(list => new Set(list.map(d => d.level)).size > 1);
  expect(mixed?.length).toBe([...done.values()][0]!.regions!.length);
  expect(mixed!.every(d => d.first === 0 && d.made!.index === d.made!.regions![d.region!]!.count)).toBe(true);
});

it('does not share a reference mesh across makers with the same local version', () => {
  const make = (z: number) => meshLevels({
    version: 'initial', of: (r: object) => r, start: [{ corners: [3] }], featureM: () => 1,
    meshes: [{ names: ['full'], estimateMs: 1, make: () => ({ words: Uint32Array.of(z), index: Uint32Array.of(0, 0, 0) }) }],
  });
  const a = make(7), b = make(11);
  expect(a.jobs!.full!.run({}).words[0]).toBe(7);
  expect(b.jobs!.full!.run({}).words[0]).toBe(11);
});

it('preserves a shared recipe result across transfers and uses the last active step for its reference', () => {
  const source = globe(2), steps: number[] = [];
  const recipe = meshLevels({
    version: 'one-piece', of: (r: object) => r, start: [{ corners: [3] }], featureM: () => 1,
    meshes: [{ names: ['cut', 'full', null], estimateMs: 1, rows,
      make: (_, level) => { steps.push(level); return source; } }],
  });
  const run = answer([{ id: 'test', jobs: recipe.jobs }]);
  for (const job of ['cut', 'full']) {
    const { reply, move } = run({ source: 'test', job, data: {}, id: 0 });
    if ('error' in reply) throw new Error(reply.error);
    const received = structuredClone(reply.made, { transfer: move }) as Made;
    expect(received.words.length).toBeGreaterThan(0);
    expect(received.words).toEqual(source.words);
  }
  expect(steps).toEqual([2, 1]);
});

it('does not erase the border of a thin leaf or a sharp crease', () => {
  const flat = sheet(0), points = Float32Array.from([...flat.p, .5, .5, 2]);
  const outline = Uint32Array.of(0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4);
  const sharp = reduce({ index: outline, words: new Uint32Array(points.buffer) }, { stride: 3, keep: [] }, 1);
  expect(sharp.index).toHaveLength(12);
  const thin = new Float32Array(flat.p);
  for (let i = 0; i < thin.length; i += 3) thin[i] = thin[i]! * 1e-5;
  const blade = reduce({ index: flat.f.slice(), words: new Uint32Array(thin.buffer) }, { stride: 3, keep: [] }, 0);
  expect(blade.index).toHaveLength(6);
  expect(new Float32Array(blade.words.buffer)).toEqual(thin);
});

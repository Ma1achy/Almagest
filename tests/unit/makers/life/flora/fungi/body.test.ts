import { scheduler } from 'node:timers/promises';
import { beforeEach, expect, test } from 'vitest';
import { bodyMesh, fungusBody, type FungusBody } from '../../../../../../src/makers/life/flora/fungi/body';
import { FUNGUS_KINDS } from '../../../../../../src/makers/life/flora/fungi/records';
import old from './body.reference.json';

type Row = [kind: string, seed: number, age: number, triangles: number, areaMm2: number, low: number[], high: number[], colour: number[]];
const ROWS = old as unknown as Row[];
const SMALL = 80_000;
const MATTER = 29, CORNER = 6;

function made(kind: string, seed: number, age: number): FungusBody {
  const got = fungusBody({ kind, seed, age });
  if (!got.ok) throw new Error(got.error.kind);
  return got.value;
}

function areaAndColour(body: FungusBody): { area: number; colour: number[] } {
  let area = 0; const colour = [0, 0, 0];
  for (const { part } of body.parts) {
    const { index, words } = bodyMesh(body, part, 3), floats = new Float32Array(words.buffer, words.byteOffset, words.length), base = 1 + MATTER * words[0]!;
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map(k => base + CORNER * index[t + k]!) as [number, number, number];
      const e = [0, 1, 2].map(i => floats[b + i]! - floats[a + i]!), f = [0, 1, 2].map(i => floats[c + i]! - floats[a + i]!);
      const size = 0.5 * Math.hypot(e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!);
      area += size;
      const matter = 1 + MATTER * (words[a + 5]! >>> 29);
      for (let i = 0; i < 3; i++) colour[i]! += size * floats[matter + 5 + i]!;
    }
  }
  return { area, colour: colour.map(x => x / area) };
}

test('every kind of fungus has old bodies to be held against', () => {
  expect([...new Set(ROWS.map(r => r[0]))].sort()).toEqual(FUNGUS_KINDS.map(k => k.name).sort());
});

test.each(FUNGUS_KINDS.map(k => k.name))('one body of %s has the triangles and the size the old maker gave it', kind => {
  for (const [, seed, age, triangles, , low, high] of ROWS.filter(r => r[0] === kind)) {
    const body = made(kind, seed, age), what = `${seed} ${age}`;
    expect(body.parts.reduce((n, p) => n + p.triangles, 0), what).toBe(triangles);
    for (let i = 0; i < 3; i++) {
      expect(Math.min(...body.parts.map(p => p.mid[i]! - p.half[i]!)), what).toBeCloseTo(low[i]!, 2);
      expect(Math.max(...body.parts.map(p => p.mid[i]! + p.half[i]!)), what).toBeCloseTo(high[i]!, 2);
    }
  }
}, 120_000);

beforeEach(() => scheduler.yield());

test('small bodies keep the area and the colour in three bands', () => {
  const small = ROWS.filter(r => r[3] < SMALL);
  expect(small.length).toBeGreaterThan(5);
  for (const [kind, seed, age, , areaMm2, , , colour] of small) {
    const got = areaAndColour(made(kind, seed, age));
    expect(Math.abs(got.area / areaMm2 - 1), `${kind} area`).toBeLessThan(1e-4);
    for (let i = 0; i < 3; i++) expect(Math.abs(got.colour[i]! - colour[i]!), `${kind} band ${i}`).toBeLessThan(2e-4);
  }
}, 600_000);

test('a body depends on its kind, seed and age and on nothing asked before it', () => {
  const first = made('elf-cup', 5, 0.4);
  made('yellow-brain', 6, 0.9);
  const again = made('elf-cup', 5, 0.4);
  expect(again.parts).toEqual(first.parts);
  expect(made('elf-cup', 6, 0.4).parts).not.toEqual(first.parts);
});

test('levels grow finer and say how far they are from the whole', () => {
  const body = made('night-bonnet', 3, 0.6), [p] = body.parts;
  const counts = [0, 1, 2, 3].map(level => bodyMesh(body, p!.part, level).index.length);
  expect(counts).toEqual([...counts].sort((a, b) => a - b));
  expect(p!.offMm[0]).toBeGreaterThan(p!.offMm[1]);
  expect(p!.offMm[1]).toBeGreaterThan(p!.offMm[2]);
});

test('what cannot be made is said', () => {
  expect(fungusBody({ kind: 'truffle', seed: 1, age: 0.5 })).toMatchObject({ ok: false, error: { kind: 'no-such-fungus' } });
  for (const [seed, age] of [[1.5, 0.5], [2 ** 24, 0.5], [1, 2]] as const) expect(fungusBody({ kind: 'cep', seed, age })).toMatchObject({ ok: false, error: { kind: 'outside-range' } });
});

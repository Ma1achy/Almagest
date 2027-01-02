import { expect, it } from 'vitest';
import { openParcels } from '../../../../../src/kinds/land/weather/columns/parcels';
import { valueOf } from '../../../names/value';

const place = { seed: 11, surfaceM: [6371000, 0, 0] as [number, number, number], cellM: 20 };
const heaps = Float32Array.of(1, 2.9, 1.7, 0.5, 0, 0, 0, 0, 8, 11, 0, 6371);

it('ships a maker that grows seeded, dated heaps and leaves clear gaps', async () => {
  const read = valueOf(await openParcels());
  const line = (ageH: number) => Array.from({ length: 128 }, (_, i) =>
    read(heaps, place.seed, { ...place, surfaceM: [6371000, i * 200, 0] }, 1300, ageH)[0]!);
  const first = line(0);
  expect(Math.min(...first)).toBe(0);
  expect(Math.max(...first)).toBeGreaterThan(1);
  expect(line(0.25)).not.toEqual(first);
  expect(line(0)).toEqual(first);
}, 30000);

it('uses one lean for the stem and ice collar without recalculating a discarded displacement', async () => {
  const { readFileSync } = await import('node:fs');
  const grow = readFileSync(new URL('../../../../../src/kinds/land/weather/rust/src/grow.rs', import.meta.url), 'utf8');
  expect(grow.match(/\.lean_at\(zz\)/g)).toHaveLength(1);
  expect(grow).toContain('s.lean_at(s.top * 0.8)');
});

it('places the same younger towers in a column and its grown volume', async () => {
  const { readFileSync } = await import('node:fs');
  for (const name of ['column', 'thermal']) {
    const source = readFileSync(new URL('../../../../../src/kinds/land/weather/rust/src/clouds/' + name + '.rs', import.meta.url), 'utf8');
    expect(source).toContain('families::follower(');
    expect(source).not.toContain('0.62 - 0.045');
  }
});

it('keeps the same footprints as the surrounding air changes by a ten-thousandth', async () => {
  const read = valueOf(await openParcels());
  const line = (cover: number) => {
    const words = heaps.slice();
    words[3] = cover;
    return Array.from({ length: 96 }, (_, i) =>
      read(words, 11, { ...place, surfaceM: [6371000, i * 125, 0] }, 1100, 0.5)[0]!);
  };
  const before = line(0.5);
  expect(Math.max(...before)).toBeGreaterThan(1);
  const changed = line(0.5001);
  expect(Math.max(...before.map((value, i) => Math.abs(value - changed[i]!)))).toBeLessThan(0.1);
}, 30000);

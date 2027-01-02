import { valueOf } from '../../../../names/value';
/** Close pieces of weather, and the kinds that nobody has seen, are the old makers' (cloud/planet-giants near.py `patch`, beyond.py): numbers on small grids in tests/giants/old.json. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { FLOWS, KINDS } from '../../../../../../src/kinds/land/planet/giants/kinds';
import { NEAR, piecesNear } from '../../../../../../src/kinds/land/planet/giants/look';
import { packPiece, unpackPiece } from '../../../../../../src/kinds/land/planet/giants/pack';
import { unwaved, waves } from '../../../../../../src/kinds/land/planet/giants/wave';
import { FIELDS, giantMap, PIECES, pieceMap, type PieceMap } from '../../../../../../src/kinds/land/planet/giants/paint';
import { axes } from '../../../../../../src/kinds/land/planet/giants/paint';

const old = JSON.parse(readFileSync(new URL('../../../../../giants/old.json', import.meta.url), 'utf8')) as { pieces: { far: number[][][][] } & Record<'puffy' | 'helium' | 'spinner' | 'dwarf', { ny: number; v: number[][][] }> };
const whole = <T>(g: Generator<number, T>): T => { for (;;) { const s = g.next(); if (s.done) return s.value; } };
it.each([[300, 9000, 6000, 0], [30, 900, 600, 1]])('a piece at %i km a texel has the old cloud, dye, height and clearings, with its small heads', async (km, wide, tall, which) => {
  const m: PieceMap = whole(pieceMap(FLOWS.jupiter(64, 5, { spinup: 1, keep: 8, dt: 5400 }), KINDS.jupiter, { kind: 'jupiter', lon: -55, lat: -20, wide, tall, km, touched: false }, 1)); expect([m.nx, m.ny]).toEqual([30, 20]);
  old.pieces.far[which]!.forEach((row, j) => row.forEach(([c, d, h, open], i) => { const o = (4 * j * m.nx + 5 * i) * FIELDS, [x, y] = axes(KINDS.jupiter, c!, d!); expect(Math.abs(m.data[o]! - x)).toBeLessThan(1e-3); expect(Math.abs(m.data[o + 1]! - y)).toBeLessThan(1e-3); expect(Math.abs(m.data[o + 2]! - h!)).toBeLessThan(.02); expect(Math.abs(m.data[o + 3]! - open!)).toBeLessThan(1e-3); }));
  const back = valueOf(await unpackPiece((valueOf(await packPiece(m, 3, 4, 5))).buffer)); expect([back.nx, back.ny, back.km]).toEqual([30, 20, km]); let off = 0; for (let i = 0; i < 600; i++) off += (back.data[i]! / 255 * 3 - m.data[i * FIELDS]!) ** 2 / 600; expect(Math.sqrt(off)).toBeLessThan(.05); expect([...back.axes].slice(0, 3)).toEqual([...new Float32Array(m.centre)]);
});
it.each(['puffy', 'helium', 'spinner', 'dwarf'] as const)('%s has the old cloud and noise', k => {
  const o = old.pieces[k], m = whole(giantMap(FLOWS[k](o.ny, 5, { spinup: 2 }), KINDS[k], 64));
  o.v.forEach((row, j) => row.forEach(([c, n], i) => { const p = (10 * j * 128 + 21 * i) * FIELDS; expect(Math.abs(m.data[p]! * 4 - 1.5 - Math.min(Math.max(c!, -1.5), 2.5)), `${j} ${i}`).toBeLessThan(.004); expect(Math.abs(m.data[p + 1]! * 8 - 4 - Math.min(Math.max(n!, -4), 4))).toBeLessThan(1e-3); }));
});
it('the waves of a plane give it back to within their step, whatever its size', () => {
  for (const [w, h] of [[37, 22], [64, 64], [5, 131]] as const) {
    const x = Float32Array.from({ length: w * h }, (_, i) => 120 + 90 * Math.sin(i % w / 5) * Math.cos(Math.floor(i / w) / 7) + (i * 7919 % 13)), b = valueOf(waves(x, w, h, .2)), back = unwaved(b, 0, w, h, .2); expect(back.used).toBe(b.length); x.forEach((v, i) => expect(Math.abs(back.plane[i]! - v)).toBeLessThan(1));
    const rough = unwaved(valueOf(waves(x, w, h, 8)), 0, w, h, 8).plane; expect(Math.sqrt(x.reduce((a, v, i) => a + (rough[i]! - v) ** 2, 0) / x.length)).toBeLessThan(4);
  }
});
it('a piece comes only near it, stays a while, and none is there for a planet seen whole', () => {
  const pixel = 1 / 1200, at = (d: number, z = 1): [number, number, number] => [0, 0, z * d];
  const names = (kind: Parameters<typeof piecesNear>[0], eye: [number, number, number], km: number, now: string[] = []) => piecesNear(kind, eye, pixel, km, new Set(now)).map(({ name }) => name);
  expect(names('saturn', at(14), 60268)).toEqual([]); expect(names('saturn', at(2.5), 60268)).toEqual(['hexagon']);
  expect(names('saturn', at(4), 60268)).toEqual([]); expect(names('saturn', at(4), 60268, ['hexagon'])).toEqual(['hexagon']);
  expect(names('jupiter', at(1.6, -1), 71492)[0]).toBe('southpole'); expect(names('neptune', at(1.2), 24764)).toEqual([]);
  expect(names('jupiter', [1.4 * .30952, -1.4 * .8712, -1.4 * .38107], 71492), 'all that are near, the nearest first').toEqual(['spot', 'festoon']);
});
it.each(NEAR.map(n => [n.name, n] as const))('%s is under five and a half megabytes and lies where the list says', (name, n) => {
  const b = readFileSync(n.url()), h = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + 76)); expect(b.length, name).toBeLessThan(5.5e6); n.at.forEach((x, i) => expect(Math.abs(h[10 + i]! - x)).toBeLessThan(3e-4)); expect(h[1]! * h[7]!).toBeCloseTo(PIECES[name]!.tall, -2);
});

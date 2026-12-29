/** Close pieces of weather, and the kinds that nobody has seen, are the old makers' (cloud/planet-giants near.py `patch`, beyond.py): numbers on small grids in tests/giants/old.json. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { FLOWS, KINDS } from '../../../src/photometric/body/giants/kinds';
import { packPiece, unpackPiece } from '../../../src/photometric/body/giants/pack';
import { FIELDS, giantMap, pieceMap, type PieceMap } from '../../../src/photometric/body/giants/paint';
import { axes } from '../../../src/photometric/body/giants/paint';

const old = JSON.parse(readFileSync(new URL('../../giants/old.json', import.meta.url), 'utf8')) as { pieces: { far: number[][][][] } & Record<'puffy' | 'helium' | 'spinner' | 'dwarf', { ny: number; v: number[][][] }> };
const whole = <T>(g: Generator<number, T>): T => { for (;;) { const s = g.next(); if (s.done) return s.value; } };
it.each([[300, 9000, 6000, 0], [30, 900, 600, 1]])('a piece at %i km a texel has the old cloud, dye, height and clearings, with its small heads', async (km, wide, tall, which) => {
  const m: PieceMap = whole(pieceMap(FLOWS.jupiter(64, 5, { spinup: 1, keep: 8, dt: 5400 }), KINDS.jupiter, { kind: 'jupiter', lon: -55, lat: -20, wide, tall, km, touched: false }, 1)); expect([m.nx, m.ny]).toEqual([30, 20]);
  old.pieces.far[which]!.forEach((row, j) => row.forEach(([c, d, h, open], i) => { const o = (4 * j * m.nx + 5 * i) * FIELDS, [x, y] = axes(KINDS.jupiter, c!, d!); expect(Math.abs(m.data[o]! - x)).toBeLessThan(1e-3); expect(Math.abs(m.data[o + 1]! - y)).toBeLessThan(1e-3); expect(Math.abs(m.data[o + 2]! - h!)).toBeLessThan(.02); expect(Math.abs(m.data[o + 3]! - open!)).toBeLessThan(1e-3); }));
  const back = await unpackPiece((await packPiece(m, 3, 4, 5)).buffer); expect([back.nx, back.ny, back.km]).toEqual([30, 20, km]); expect(back.data[7]! / 255 * 3).toBeCloseTo(m.data[7 * FIELDS]!, 1); expect([...back.axes].slice(0, 3)).toEqual([...new Float32Array(m.centre)]);
});
it.each(['puffy', 'helium', 'spinner', 'dwarf'] as const)('%s has the old cloud and noise', k => {
  const o = old.pieces[k], m = whole(giantMap(FLOWS[k](o.ny, 5, { spinup: 2 }), KINDS[k], 64));
  o.v.forEach((row, j) => row.forEach(([c, n], i) => { const p = (10 * j * 128 + 21 * i) * FIELDS; expect(Math.abs(m.data[p]! * 4 - 1.5 - Math.min(Math.max(c!, -1.5), 2.5)), `${j} ${i}`).toBeLessThan(.004); expect(Math.abs(m.data[p + 1]! * 8 - 4 - Math.min(Math.max(n!, -4), 4))).toBeLessThan(1e-3); }));
}, 120000);

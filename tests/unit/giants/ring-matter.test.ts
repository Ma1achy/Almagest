/** Rings told as bands of matter: colour follows from what grains are made of and how large they are. */
import { expect, it } from 'vitest';
import { banded, ERID, scatters, sends } from '../../../src/photometric/body/rings/matter';
import { ringsOf } from '../../../src/photometric/body/rings/record';
import { LAM } from '../../../src/photometric/body/rings/systems';

const blue = LAM.indexOf(.48), green = LAM.indexOf(.56), red = LAM.indexOf(.64);
it('gives stones the colour of their matter, deeper the larger the grain', () => {
  const fine = sends({ ice: 1 }, .05), deep = sends({ ice: 1 }, 900), rust = sends({ ice: .95, rust: .05 }, .16), turquoise = sends({ ice: .999, iron: .001 }, 560);
  expect(Math.min(...fine)).toBeGreaterThan(.95); expect(deep[red]).toBeLessThan(.5 * deep[blue]!); expect(rust[red]).toBeGreaterThan(3 * rust[blue]!); expect(turquoise[red]).toBeLessThan(.5 * turquoise[green]!); expect(turquoise[blue]! / turquoise[green]!).toBeGreaterThan(.75); expect(turquoise[blue]! / turquoise[green]!).toBeLessThan(1.35);
});
it('lets dust finer than a wave scatter blue by the fourth power, and coarse dust all alike', () => {
  const fine = scatters({ ice: 1 }, .05), coarse = scatters({ ice: 1 }, 12); expect(fine[blue]! / fine[red]!).toBeCloseTo((.64 / .48) ** 4, 5); expect(Math.min(...coarse)).toBeGreaterThan(.9); expect(scatters({ salt: 1 }, .1)[red]).toBeLessThan(.12);
});
it('lays Erid\'s rings: stones in one sheet, blue dust in its own, clear gaps between', () => {
  const r = banded(ERID, 1e4), [s, d] = r.sheets, at = (x: number) => s!.tau[Math.round((x - s!.r0) / s!.dr)]!; expect([r.sheets.length, r.kind]).toEqual([2, 5]); expect(r.sheets.map(q => q.tau.length)).toEqual([65536, 4096]); expect(d!.wDust[blue]).toBeGreaterThan(5 * d!.wDust[red]!);
  expect(at(1.72)).toBeLessThan(2e-3); expect(at(1.787)).toBeGreaterThan(.3); expect(at(2.05)).toBeGreaterThan(.2); expect(d!.tau[4095]).toBeLessThan(2e-3); for (const q of r.sheets) for (const x of [...q.tau, ...q.w]) if (!(x >= 0 && x < 5)) throw new Error(`a number is ${x}`);
  expect(ringsOf({ inner: 1, outer: 2, depth: 1, ice: 1, seed: 1, like: 'erid' }, 1e7).sheets.length).toBe(2);
});

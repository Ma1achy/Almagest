import { describe, expect, it } from 'vitest';
import { bulk } from '../../../../../src/makers/fauna/plans/anatomy';
import { DESIGNS, body } from '../../../../../src/makers/fauna/plans/bodies';
import old from './bodies.reference.json';

const OLD = old as unknown as Record<string, { cell: number; n: number; nt: number; V: number; c: number[]; lo: number[]; hi: number[] }>;
const entries = Object.entries(OLD), breath = () => new Promise<void>(r => setImmediate(r));
const slices = Array.from({ length: 4 }, (_, i) => [i * 13 + 1, Math.min(entries.length, (i + 1) * 13), entries.slice(i * 13, (i + 1) * 13)] as const);
describe('the bodies of the designs', () => {
  it('has all thirty-six, and the twenty-two that were drawn out, six of them settlers', () => { expect(Object.keys(DESIGNS).filter(n => n.startsWith('first ')).length).toBe(36); expect(Object.keys(DESIGNS).filter(n => DESIGNS[n]!.coat).length).toBe(22); expect(entries.length).toBe(52); });
  it.each(slices)('grows them as the old programs did (%i to %i of 52): the same points, triangles, room and volume', async (_, __, part) => {
    for (const [id, o] of part) { await breath(); const S = body(id, o.cell).S, B = bulk(S); expect([S.n, S.nt], id).toEqual([o.n, o.nt]); expect(Math.abs(B.V / o.V - 1), id).toBeLessThan(1e-6); for (const [a, b] of [[B.c, o.c], [B.lo, o.lo], [B.hi, o.hi]] as const) a.forEach((v, k) => expect(Math.abs(v - b[k]!), id).toBeLessThan(1e-5 * Math.max(1, o.cell))); }
  }, 600_000);
});

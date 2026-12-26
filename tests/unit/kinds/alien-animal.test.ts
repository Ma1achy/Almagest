import { describe, expect, it } from 'vitest';
import { bulk } from '../../../src/makers/fauna/plans/anatomy';
import { DESIGNS, body } from '../../../src/makers/fauna/plans/bodies';
import old from './alien-bodies.old.json';

const OLD = old as unknown as Record<string, { cell: number; n: number; nt: number; V: number; c: number[]; lo: number[]; hi: number[] }>;
describe('the bodies of the designs', () => {
  it('has all thirty-six, and the twenty-two that were drawn out, six of them settlers', () => { expect(Object.keys(DESIGNS).filter(n => n.startsWith('first ')).length).toBe(36); expect(Object.keys(DESIGNS).filter(n => DESIGNS[n]!.coat).length).toBe(22); });
  it("grows them as the old programs did, the thirty-six first and the sixteen later: the same points, triangles, room and volume", () => {
    for (const [id, o] of Object.entries(OLD)) { const S = body(id, o.cell).S, B = bulk(S); expect([S.n, S.nt], id).toEqual([o.n, o.nt]); expect(Math.abs(B.V / o.V - 1), id).toBeLessThan(1e-6); for (const [a, b] of [[B.c, o.c], [B.lo, o.lo], [B.hi, o.hi]] as const) a.forEach((v, k) => expect(Math.abs(v - b[k]!), id).toBeLessThan(1e-5 * Math.max(1, o.cell))); }
  }, 300_000);
});

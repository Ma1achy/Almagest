import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { region, above, parentBox, pack } from '../../../../src/universe/address/field';
import { sampleSpace, satellites, pathOf } from '../../../../src/universe/census/population';
import { formation, formationTable } from '../../../../src/universe/census/formation';
import { growthSpeed, galaxy, haloPath } from '../../../../src/universe/census/galaxy';
import { child } from '../../../../src/universe/census/chance';

const said = (v: unknown) => createHash('sha256').update(JSON.stringify(v, (_, x) => typeof x === 'function' || _ === 'line' || _ === 'uneven' ? undefined : ArrayBuffer.isView(x) ? Array.from(x as unknown as number[]) : x)).digest('hex').slice(0, 16);

it('leaves the galaxies of the usual universe as they were, to the last bit', () => {
  const sample = [0, 1.3, 4].flatMap(z => sampleSpace(z, 40, 7));
  const n = child({ hi: 1, lo: 2 }, 3), path = pathOf(n, 2e12, 0), lit = formation({ name: n, path, t: 11 });
  const rest = { lit: [lit.galaxy, lit.disc, lit.layers, formationTable(lit).data, lit.births], sats: satellites(n, path, 13.8, 1e10), later: galaxy({ name: n, path: haloPath(3e12, 0, growthSpeed(n)), t: 40 }) };
  expect([sample.length, said(sample), said(rest)]).toMatchInlineSnapshot(`
    [
      479,
      "45ac29927272c115",
      "58b6d8b145f69f85",
    ]
  `);
}, 120000);

it('leaves the ripples of the usual universe as they were, to the last bit', () => {
  const lo: [number, number, number] = [3, -5, 7], p = parentBox(lo, 24), r = region(11, 8, lo, 24, above(11, 7, p.lo, p.n), true);
  expect(said(pack(r.total, lo, 24, lo, 24))).toMatchInlineSnapshot(`"f9f5f971f3901071"`);
}, 120000);

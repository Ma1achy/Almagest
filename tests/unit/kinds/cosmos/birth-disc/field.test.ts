/** Discs under falling gas: their laws in the core, held against the third renderer of cloud/discs-systems (tools/studies/birth/reference-field.py), by the records that renderer had. */
import { describe, expect, test } from 'vitest';
import { fieldAt, fieldRowNumbers } from '../../../../../src/kinds/cosmos/birth-disc/core';
import type { FieldDisc, FieldKind } from '../../../../../src/universe/systems/discs/field';
import RECORDS from '../../../../../src/universe/systems/discs/field.json';
import OLD from '../../../../fixtures/birth-field.json';

const ENVELOPE = { far: 15, dense: 16 };
const densities = (disc: FieldDisc, rows: readonly (readonly number[])[]) => fieldAt(fieldRowNumbers(disc), rows.flatMap(row => row.slice(0, 3)));
describe('the core of the discs under falling gas', () => {
  test.each(Object.keys(OLD.cells) as (FieldKind & keyof typeof OLD.cells)[])('%s: densities are the old ones, but for the end its envelope had', kind => {
    const rows = OLD.cells[kind].dens, disc = (RECORDS as unknown as Record<FieldKind, FieldDisc>)[kind], whole = densities(disc, rows);
    const bare = densities({ ...disc, p: disc.p.map((x, i) => i === ENVELOPE.dense ? 0 : x) }, rows);
    for (const [i, [x, y, z, ...then]] of rows.entries()) for (const k of [0, 1]) {
      const fell = whole[2 * i + k]! - bare[2 * i + k]!, ended = Math.exp(-((Math.hypot(x!, y!, z!) / disc.p[ENVELOPE.far]!) ** 2));
      expect(Math.abs(bare[2 * i + k]! + fell * ended - then[k]!), `${i}`).toBeLessThan(1e-6 * then[k]! + 1e-26);
    }
  });
});

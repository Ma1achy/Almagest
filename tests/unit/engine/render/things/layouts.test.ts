import { expect, it } from 'vitest';
import { layoutsOf, rowValues } from '../../../../../src/engine/render/things/layouts';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { bed, herb } from '../../../../../src/kinds/life/herb/world';
import { WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';

it.each(WORLD_KINDS.map(kind => [kind.id, kind] as const))('the row of %s has names and types that the chip takes', (_, kind) => {
  const { row, piece } = layoutsOf(kind);
  expect(row.words + piece.words).toBeGreaterThan(0);
});

it('lays one herb through its real row', () => {
  const { row, piece } = layoutsOf(herb), one = { at: [0, 0, 0] as const, turn: [0, 0, 0, 1] as const, size: 1, form: 0, own: 0.5 };
  const { data } = bed(0, 'daisy', { frame: 'site', offset: [0, 0, 0], turn: [0, 0, 0, 1] }, [[{ ...one, at: [0, 0, 0], turn: [0, 0, 0, 1] }]])!;
  const words = new Uint32Array(row.words + piece.words), floats = new Float32Array(words.buffer), values = rowValues(herb, data, 0n, visibleBands);
  row.write(values, words, 0, () => 7);
  for (const name of row.fields.map(field => field.name)) expect(values[name], name).toBeDefined();
  expect(floats.slice(0, 6).every(Number.isFinite)).toBe(true);
});

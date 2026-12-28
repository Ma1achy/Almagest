import { expect, it } from 'vitest';
import { dotSheet } from '../../../../src/engine/render/drawn/paint/dots';
import dots from '../../../../public/drawn/dots.json';
import { all } from '../../../../src/engine/simulate/nods/rule';
import { nodRecords } from '../../../../src/engine/simulate/nods/records';
import debris from '../../../../src/engine/render/nebulae/debris/shells.json';
import { shellRows } from '../../../../src/engine/render/nebulae/debris/vectors';

it('identifies a broken schedule, host or interval in a bundled record', () => {
  const row = all()[0]!;
  for (const change of [{ when: { hour: [1] } }, { on: ['unknown'] }, { needs: { age_myr: [1, 2, 3] } }]) {
    expect(nodRecords([{ ...row, ...change }])).toEqual({ ok: false, error: { kind: 'invalid-nod', id: row.id } });
  }
});

it('checks the axes of every shell and the vectors in its surroundings', () => {
  const rows = Object.values(debris).flatMap(value => value.shells);
  expect(shellRows(rows)).toEqual({ ok: true, value: rows });
  const row = rows[0]!;
  const failure = { ok: false, error: { kind: 'invalid-shell-vector', id: row.id } };
  expect(shellRows([{ ...row, axis: [0, 0] }])).toEqual(failure);
  expect(shellRows([{ ...row, around: { ...row.around, lopsided: [0, 0, NaN] } }])).toEqual(failure);
});

it('rejects a dot sheet whose sizes do not match its drawings', () => {
  expect(dotSheet(dots)).toEqual({ ok: true, value: dots });
  expect(dotSheet({ ...dots, size: dots.size.slice(1) })).toMatchObject({ ok: false, error: { kind: 'invalid-dot-sheet' } });
});

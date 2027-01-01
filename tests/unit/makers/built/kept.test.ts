import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { listAllSpaceBases } from '../../../../src/makers/built/space-works/design/bases';
import { auditSpaceBase } from '../../../../src/makers/built/space-works/design/synthesize';
import { evaluateWorkLifecycleAt } from '../../../../src/makers/built/space-works/lifecycle';
import { momentAfterYears } from '../../../../src/makers/built/space-works/units';
import { BOATS } from '../../../../src/makers/built/towns/buildings/boat/boats';
import { things, weigh } from '../../../../src/makers/life/alien/machines/thing';
import { STUFF, aged } from '../../../../src/makers/life/alien/machines/stuff';
import { vehicleBases } from '../../../../src/makers/built/vehicles/bases';

function digest(value: unknown) {
  const text = JSON.stringify(value, (_, field) => typeof field === 'bigint' ? String(field) : field);
  return createHash('sha256').update(text).digest('hex');
}

it('keeps the authored space records, fitted budgets, refusals and abandoned stages', () => {
  const measured: unknown[] = [], works = listAllSpaceBases().map(base => {
    const { result } = auditSpaceBase(base, true);
    const ages = result.ok ? [1, 10, 30, 1000].map(years =>
      evaluateWorkLifecycleAt({ ...result.value, abandonedAfterYears: 10 }, momentAfterYears(0n, years))) : [];
    const { measured: real, ...body } = base.body as Record<string, unknown>;
    if (real) measured.push(body.id);
    return [body, result, ages];
  });
  // source: the craft that were drawn anew after the real ones on 31 December 2026 bear their measured lines beside the record, which changes no budget, refusal or age
  expect(measured).toEqual(['comes-back', 'first-round', 'moon-lander', 'tall-fins', 'three-to-the-moon', 'whole-ship', 'winged-carrier']);
  expect(digest(works)).toBe('c7257724ab8e0969e4b9fb11180695c5e6739e89e5a98806bad4defc007280ee');
});

it('keeps every boat’s lines, loads, equilibrium and fittings at seed 101', () => {
  // source: counted again on 1 January 2027, when the powers in the lines of a hull went over to core/math/det, for those of a processor end in another digit on another machine
  expect(digest(Object.values(BOATS).map(make => make(101)))).toBe('bddd04b8d039ed03b9cb1fb8d5c57a5e80b48bd7bf9a631119b23d65c5efb336');
});

it('keeps machine dimensions, masses and material changes', () => {
  const masses = things().map(machine => [machine.id, weigh(machine)]);
  const surfaces = Object.keys(STUFF).map(id => [id, [0, 1, 60, 350, 100001].map(years => aged(id, years))]);
  expect(digest([masses, surfaces])).toBe('83067922f2c38d9698b12f1f50aac1076215ec8aace87c3b7953b0086f13a807');
});

it('keeps every dated carrier and part range', () => {
  expect(digest(vehicleBases)).toBe('0d638f0b92e9003faf3a8a4b57920c64e8ff6012f37428ab48e98cbf1e8c4eb0');
});

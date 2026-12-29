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
  const works = listAllSpaceBases().map(base => {
    const { result } = auditSpaceBase(base, true);
    const ages = result.ok ? [1, 10, 30, 1000].map(years =>
      evaluateWorkLifecycleAt({ ...result.value, abandonedAfterYears: 10 }, momentAfterYears(0n, years))) : [];
    return [base.body, result, ages];
  });
  expect(digest(works)).toBe('c7257724ab8e0969e4b9fb11180695c5e6739e89e5a98806bad4defc007280ee');
});

it('keeps every boat’s lines, loads, equilibrium and fittings at seed 101', () => {
  expect(digest(Object.values(BOATS).map(make => make(101)))).toBe('98bf36b6ed7793612710219a15b21f4cb6835b733af1873a486297c9ae0cbf16');
});

it('keeps machine dimensions, masses and material changes', () => {
  const masses = things().map(machine => [machine.id, weigh(machine)]);
  const surfaces = Object.keys(STUFF).map(id => [id, [0, 1, 60, 350, 100001].map(years => aged(id, years))]);
  expect(digest([masses, surfaces])).toBe('83067922f2c38d9698b12f1f50aac1076215ec8aace87c3b7953b0086f13a807');
});

it('keeps every dated carrier and part range', () => {
  expect(digest(vehicleBases)).toBe('0d638f0b92e9003faf3a8a4b57920c64e8ff6012f37428ab48e98cbf1e8c4eb0');
});

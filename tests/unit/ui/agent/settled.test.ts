import { expect, it } from 'vitest';
import { lateness, settled } from '../../../../src/ui/agent/settled';
import type { BareSession } from '../../../../src/session/index';

const refining = (lightRounds: number, more: object = {}) => ({
  changed: true, uncapped: false, gpu: { faults: {}, adapter: { info: { architecture: 'swiftshader' } } },
  flat: { answer: { reading: { late: [] } }, numbers: { late: 1, lightRounds }, waiting: true, choosing: false, adapting: false, ...more },
}) as unknown as BareSession;

it('takes a picture once every pixel has its rays, though its light is still refined', async () => {
  expect(lateness(refining(0), 1)).toEqual({ busy: true, late: ['picture work'] });
  expect(lateness(refining(1), 1)).toEqual({ busy: false, late: [] });
  expect(lateness(refining(3), 4).busy).toBe(true);
  expect(lateness(refining(64)).busy, 'the chip waits for every round').toBe(true);
  expect(await settled(refining(1), { turn: async () => {} }, 1000)).toEqual({ ok: true, value: true });
});

it('still waits for what is being chosen or has not come', () => {
  expect(lateness(refining(2, { choosing: true }), 1).busy).toBe(true);
  expect(lateness(refining(2, { answer: { reading: { late: ['ground a'] } } }), 1).late).toEqual(['ground a']);
});

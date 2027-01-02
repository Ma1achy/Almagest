import { expect, it, vi } from 'vitest';
import type { BareSteer } from '../../../../src/app/flight/steer';
import type { BareSession } from '../../../../src/session';
import { addressedVisit } from '../../../../src/app/flight/addressed-visit';
import { goAddress } from '../../../../src/ui/flight/address';

vi.mock('../../../../src/ui/flight/address', () => ({ goAddress: vi.fn() }));

it('uses addressed flight and keeps debug views out of the published controls', async () => {
  const session = { debug: {}, markDirty: vi.fn(), keeping: async () => ({}), faces: async () => ({}) } as unknown as BareSession;
  const steer = {} as BareSteer;
  const visit = addressedVisit(session, async () => steer);
  expect(visit.view('bare')).toMatchObject({ ok: false, error: { kind: 'view' } });
  expect(visit.view('plain')).toEqual({ ok: true, value: { view: 'light-picture/plain' } });
  expect(visit.view('none')).toEqual({ ok: true, value: { view: 'none' } });
  expect(session.debug.system).toBeUndefined();
  const route = { address: '10/263/248/270/0', flags: { lens: '64' }, withinS: 30, arrive: true };
  vi.mocked(goAddress).mockResolvedValue({ ok: false, error: { kind: 'usage', say: 'Give more distance' } });
  expect(await visit.go(route)).toEqual({ ok: false, error: { kind: 'flight', message: 'Give more distance' } });
  expect(goAddress).toHaveBeenCalledWith(session, steer, {}, route.address, route.flags, 30, false);
});

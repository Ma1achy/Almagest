import { expect, it } from 'vitest';
import { broken, failed } from '../../../../src/core/result';
import type { BareSteer } from '../../../../src/app/flight/steer';
import type { BareSession } from '../../../../src/session/index';
import type { NebulaAsk } from '../../../../src/session/inquiry/nebula';
import { goAddress } from '../../../../src/ui/flight/address';

const NEBULA = '10/273/448/247/0>0/0/0/0/1>planetary-nebula';

function sessionFor(nebulaAt: BareSession['nebulaAt']): BareSession {
  return {
    clock: { now: 0n },
    obs: { universeSeed: 1 },
    faces: async () => ({ take: () => () => broken('unexpected face read') }),
    nebulaAt,
  } as unknown as BareSession;
}

it('pumps waits.turn while awaiting session.nebulaAt during goAddress', async () => {
  let turns = 0;
  let deliver: (() => void) | undefined;
  const session = sessionFor(async ({ address }: NebulaAsk) => new Promise(resolve => {
    deliver = () => resolve(failed({ kind: 'nothing-there', address, what: 'nebula at this date' }));
  }));
  const waits = {
    async turn() {
      turns++;
      if (turns >= 2) deliver?.();
      await Promise.resolve();
    },
  };
  const reply = await Promise.race([
    goAddress(session, {} as BareSteer, waits, NEBULA, {}, 5, false),
    new Promise<never>((_, reject) => setTimeout(() => reject(Error('goAddress stalled without turning')), 500)),
  ]);
  expect(turns).toBeGreaterThanOrEqual(2);
  expect(reply).toMatchObject({ ok: false, error: { kind: 'nothing-there', address: NEBULA } });
});

it('returns a time-limit fault when session.nebulaAt does not answer within withinS', async () => {
  let turns = 0;
  const session = sessionFor(() => new Promise(() => {}));
  const waits = {
    async turn() {
      turns++;
      await new Promise(resolve => setTimeout(resolve, 5));
    },
  };
  const reply = await goAddress(session, {} as BareSteer, waits, NEBULA, {}, 0.02, false);
  expect(turns).toBeGreaterThan(0);
  expect(reply).toMatchObject({ ok: false, error: { kind: 'not-loaded', face: 'nebulae' } });
});

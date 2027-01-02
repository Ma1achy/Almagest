import { expect, it, vi } from 'vitest';
import type { BareSteer } from '../../../../src/app/flight/steer';
import type { BareSession } from '../../../../src/session';
import { turnTo } from '../../../../src/ui/flight/address';
import { vtCellSize } from '../../../../src/universe/web/lattice';

it('turns the eye to the cell of a star that is still being made, and stays where it is', async () => {
  const flyAddress = vi.fn(), scene = { id: 'galaxy' }, at = [100, 0, 0];
  const session = { address: '10/1/2/3/0', visit: async () => ({ place: () => ({ at }) }), flightFrames: () => ({ scene }) } as unknown as BareSession;
  const steer = { flyAddress } as unknown as BareSteer;
  await turnTo(session, steer, '10/1/2/3/0>11/0/0/0/39>A1');
  const [pose, centre, radius, frame] = flyAddress.mock.calls[0]!, half = vtCellSize(11) / 2;
  expect(pose.at).toEqual(at);
  expect(pose.rows[2][0]).toBeCloseTo(1, 3);
  expect([centre, radius, frame]).toEqual([[half, half, half], 0, scene]);
  await turnTo(session, steer, '10/1/2/4/0>11/0/0/0/39>A1');
  await turnTo(session, steer, '10/1/2/3/0');
  expect(flyAddress).toHaveBeenCalledTimes(1);
});

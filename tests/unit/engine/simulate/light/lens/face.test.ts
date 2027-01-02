import { expect, it, vi } from 'vitest';
import { lightSpeedMS } from '../../../../../../src/core/physics/constants';
import { positionAt, universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../../../src/core/result';
import type { LensSight } from '../../../../../../src/engine/simulate/light/lens/gives';
import { pathHole, type PathMass } from '../../../../../../src/engine/simulate/light/lens/path';
import plug from '../../../../../../src/engine/render/light/lens/plug';
import { defaultCamera } from '../../../../../../src/engine/render/camera/flight/state';
import { BareSession } from '../../../../../../src/session';
import { facesFor } from '../../../../../../src/session/plug/faces';
import { verbNamed } from '../../../../../../src/session/plug/register';
import type { Plug } from '../../../../../../src/session/plug/contract';
import { askBare } from '../../../../../../src/ui/agent/serve.dev';
import type { Answer } from '../../../../../../src/universe/address/faces';
import { NONE } from '../../../../../../src/universe/common';
import { valueOf } from '../../../../names/value';

const from = positionAt(universeFrame(), [0, 0, 0]);
const sight = { from, direction: [0, 0, 1], wideRad: 0.01, farthestM: 2e6 } satisfies LensSight;
const asked = { address: '9/-7/7/-12/1', moment: 100n };
const inspect = { id: 'inspect-lens', name: 'Inspect lens', ticket: 'lens', reads: ['lens'] } satisfies Plug;

it('asks for masses in the rest frame along the dated, aberrated ray', async () => {
  const masses = vi.fn((_sight: LensSight, _most: number): Answer<readonly PathMass[]> => succeeded([pathHole([1000, 0, 1e6], 1)]));
  const missing = () => failed({ kind: 'part-not-in-yet', what: 'local gravity' });
  const of = vi.fn(async () => ({ ok: true as const, value: { at: missing, pullMS2: missing, potentialM2S2: missing, masses } }));
  const gravity = { id: 'test-gravity', name: 'Test gravity', ticket: 'test', gives: { gravity: { open: async () => ({ of }) } } } satisfies Plug;
  const universe = { seed: 1, how: NONE };
  const take = facesFor([plug, gravity], universe)(inspect);
  const lens = valueOf(await take('lens'));
  const current = valueOf(await lens.of(asked));
  const still = valueOf(current.trace(sight, 4, [0, 0, 0]));
  expect(of).toHaveBeenCalledExactlyOnceWith(asked);
  expect(masses).toHaveBeenLastCalledWith(sight, 4);
  expect(still.frequencyRatio).toBe(1);
  expect(still.properSecondsPerRestSecond).toBe(1);
  expect(still.sourceDirection?.[0]).toBeCloseTo(0.004, 4);
  expect(still.massCount).toBe(1);

  const moving = valueOf(current.trace(sight, 4, [0.6 * lightSpeedMS, 0, 0]));
  expect(masses).toHaveBeenLastCalledWith({ ...sight, direction: [expect.closeTo(-0.6, 12), 0, 0.8] }, 4);
  expect(moving.frequencyRatio).toBeCloseTo(0.8, 12);
  expect(moving.properSecondsPerRestSecond).toBeCloseTo(0.8, 12);
  expect(moving.sourceDirection?.[0]).toBeCloseTo(-0.6, 5);
  expect(current.trace(sight, 4, [lightSpeedMS, 0, 0])).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(masses).toHaveBeenCalledTimes(2);

  const along = valueOf(current.trace(sight, 4, [0, 0, 0.6 * lightSpeedMS]));
  expect(along.frequencyRatio).toBeCloseTo(2, 12);
  expect(along.properSecondsPerRestSecond).toBeCloseTo(0.8, 12);

  const visit = {
    camera: () => ({ ...defaultCamera(), place: { at: from, flyPos: [0, 0, 0] as [number, number, number] } }),
    look: vi.fn(), setMoment: vi.fn(), go: async () => succeeded(undefined), change: async () => succeeded(undefined),
  };
  const command = verbNamed('lens-ray');
  expect(command?.plug.id).toBe(plug.id);
  expect(verbNamed('lens')?.plug.id).not.toBe(plug.id);
  const answer = await command!.card.answer({ ...universe, ...asked, visit, take,
    args: ['0', '0', '1', '2e6', '0.01', '4'], flags: { 'lens-velocity': `${0.6 * lightSpeedMS},0,0` } });
  expect(valueOf(answer)).toEqual(moving);
  const explicit = await command!.card.answer({ ...universe, ...asked, take,
    args: ['0', '0', '1', '2e6', '0.01', '4'], flags: { 'lens-origin': '0,0,0', 'lens-velocity': `${0.6 * lightSpeedMS},0,0` } });
  expect(valueOf(explicit)).toEqual(moving);

  const pending = failed({ kind: 'part-not-in-yet', what: 'gravity in these cells' });
  masses.mockReturnValueOnce(pending);
  expect(current.trace(sight, 4, [0, 0, 0])).toEqual(pending);
  masses.mockReturnValueOnce(succeeded([]));
  expect(valueOf(current.trace(sight, 4, [0, 0, 0])).sourceDirection).toEqual(sight.direction);
});

it('reports the missing mass source instead of tracing empty space', async () => {
  const take = facesFor([plug], { seed: 1, how: NONE })(inspect);
  const lens = valueOf(await take('lens'));
  expect(await lens.of(asked)).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'gravity' } });
});

it('reaches the gravity face through the bare dispatcher without camera state', async () => {
  const session: BareSession = Object.assign(Object.create(BareSession.prototype), {
    clock: { now: 0n }, camera: { width: 1, height: 1 }, debug: {}, obs: {}, hosts: {},
    faces: async () => ({ take: facesFor([plug], { seed: 1, how: NONE }) }),
  });
  await expect(askBare(session, ['lens-ray', '0', '0', '1', '2e6', '0.01', '4', '--lens-origin', '0,0,0']))
    .rejects.toThrow(/Not in yet: gravity/);
});

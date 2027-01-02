import { expect, it, vi } from 'vitest';
import { add, scale, type Vector3 } from '../../../../../../../src/core/math/vec';
import { kiloparsecM, parsecM, solarMassKg, solarRadiusM } from '../../../../../../../src/core/physics/constants';
import { positionAt, universeFrame } from '../../../../../../../src/core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../../../../src/core/result';
import lensPlug from '../../../../../../../src/engine/render/light/lens/plug';
import type { MicrolensEvent } from '../../../../../../../src/engine/simulate/light/lens/micro/gives';
import micro from '../../../../../../../src/engine/simulate/light/lens/micro/plug';
import { brighter, einstein, MAS } from '../../../../../../../src/engine/simulate/light/lens/micro/single';
import galaxy from '../../../../../../../src/makers/cosmos/galaxy/laws/plug';
import { gravityWithSky } from '../../../../../../../src/makers/cosmos/galaxy/physics/gravity';
import type { StellarPair } from '../../../../../../../src/makers/cosmos/galaxy/physics/gives';
import gravity from '../../../../../../../src/makers/cosmos/galaxy/physics/plug';
import type { StarTree } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/gives';
import type { Plug } from '../../../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../../../src/session/plug/faces';
import { placeKey } from '../../../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../../../src/universe/common';
import { DAY } from '../../../../../../../src/universe/systems/record';
import { seconds, steps, YEAR_S } from '../../../../../../../src/universe/time/clock';
import { valueOf } from '../../../../../names/value';

const address = '10/273/448/247/0';
const root = universeFrame();
const named = (slot: number) => placeKey({ galaxy: address, star: [8, 1, 2, 3, slot] });

function reading(sourceAt: (moment: bigint) => StarTree['microlensPairs']) {
  const stars = {
    id: 'test-stars', name: 'Test star catalogue', ticket: 'test', gives: { 'star-tree': { open: async () => ({
      of: async ({ moment }) => succeeded({ near: () => [], starsPerPc3: () => failed({ kind: 'part-not-in-yet', what: 'sky density' }), microlensPairs: sourceAt(moment) }),
    }) } },
  } satisfies Plug;
  const withSky = { ...gravity, gives: { gravity: { from: ['galaxy', 'web', 'star-tree'], open: async take => gravityWithSky(take) } } } satisfies Plug;
  const universe = { seed: 1, how: NONE };
  const take = facesFor([galaxy, stars, withSky, lensPlug, micro], universe)(micro);
  return (action: string, moment: bigint, ...rest: string[]) => micro.verbs[0]!.answer({
    ...universe, take, moment, address, flags: { 'lens-origin': '0,0,0' },
    args: [action, address, '0', '0', '1', '0.001', String(YEAR_S), ...rest],
  });
}

const crossingDays = 20, peak = steps(60 * DAY), impact = 0.5;
const theta = einstein(1, 4, 8).mas * MAS;
const einsteinM = theta * 4 * kiloparsecM;
const velocityMps: Vector3 = [einsteinM / (crossingDays * DAY), 0, 0];

function pair(moment: bigint, slot: number, xPerDepth = 0): StellarPair {
  const foregroundM: Vector3 = [(-velocityMps[0] * seconds(peak)) + xPerDepth * 4 * kiloparsecM, impact * einsteinM, 4 * kiloparsecM];
  const backgroundM: Vector3 = [xPerDepth * 8 * kiloparsecM, 0, 8 * kiloparsecM];
  return {
    foreground: { address: named(slot), place: positionAt(root, scale(add(foregroundM, velocityMps, seconds(moment)), 1 / parsecM)), massKg: solarMassKg, velocityMps },
    background: { address: named(slot + 1), place: positionAt(root, scale(backgroundM, 1 / parsecM)), massKg: solarMassKg, radiusM: solarRadiusM, velocityMps: [0, 0, 0] },
  };
}

it('counts dated sky events from stellar positions and follows the same event from a later start', async () => {
  const provider = vi.fn((moment: bigint) => succeeded([pair(moment, 1), pair(moment, 3, 0.1)]));
  const ask = reading(moment => () => provider(moment));
  const { events } = valueOf(await ask('survey', 0n)) as { events: readonly MicrolensEvent[] };
  expect(events).toHaveLength(1);
  const event = events[0]!;
  expect(event.id).toBe(`${named(1)}:${named(2)}`);
  expect(seconds(event.peak - peak)).toBeCloseTo(0, 5);
  expect(event.impact).toBeCloseTo(impact, 10);
  expect(event.einsteinDays).toBeCloseTo(crossingDays, 10);
  const later = steps(DAY);
  const followed = valueOf(await ask('follow', later, event.id)) as { event: MicrolensEvent; samples: readonly { magnification: number }[] };
  expect(seconds(followed.event.peak - event.peak)).toBeCloseTo(0, 5);
  expect(followed.samples[2]!.magnification).toBeCloseTo(brighter(impact), 5);
  expect(provider.mock.calls).toEqual([[0n], [later]]);
});

it('passes a missing or incomplete stellar pair reading through as a named failure', async () => {
  const noProvider = reading(() => undefined);
  expect(await noProvider('survey', 0n)).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  const pending = failed({ kind: 'part-not-in-yet', what: 'proper motion in this field' });
  const incomplete = reading(() => () => pending);
  expect(await incomplete('survey', 0n)).toEqual(pending);
});

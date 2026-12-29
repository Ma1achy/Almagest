import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../../../src/core/result';
import { cosmologyOf, today } from '../../../../../../src/core/physics/cosmology';
import { betweenFields, betweenGalaxies, betweenVerb, webBetweenAt } from '../../../../../../src/makers/cosmos/galaxy/laws/structure/between';
import type { Plug } from '../../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../../src/session/plug/faces';
import { sayFault } from '../../../../../../src/session/plug/register';
import { spacing, TIDE } from '../../../../../../src/universe/address/field';
import { WHOLE_UNIVERSE } from '../../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../../src/universe/common';
import type { WebAround } from '../../../../../../src/universe/web/gives';
import { valueOf } from '../../../../names/value';

const universe = { seed: 3, how: NONE };
const asked = { address: WHOLE_UNIVERSE, moment: 100n };
const unavailable = () => failed({ kind: 'part-not-in-yet', what: 'web flow' });

function usesWeb(environment?: WebAround['environment']) {
  const of = vi.fn(async () => succeeded({ overdensity: unavailable, flowKmS: unavailable, galaxies: () => [], environment }));
  const web = { id: 'test-web', name: 'Test web', ticket: 'test', gives: { web: { open: async () => ({ of }) } } } satisfies Plug;
  const between = {
    id: 'test-between', name: 'Test between galaxies', ticket: 'test', reads: ['between-galaxies'],
    gives: { 'between-galaxies': { from: ['web'], open: async take => betweenGalaxies(take) } },
  } satisfies Plug;
  return { of, take: facesFor([web, between], universe)(between) };
}

it('uses the same dated web cell for the face, command and map', async () => {
  const cosmology = cosmologyOf({ ...today, hubbleOver100: 0.73, ordinaryMatterShare: 0.055 });
  const input = { matterOverMean: 14, shape: 'filament', redshiftZ: 1, linearGrowth: 0.5, firstOrderPullMpc: [2, 1, -1] as const, cosmology };
  const environment = vi.fn(() => succeeded(input));
  const { of, take } = usesWeb(environment);
  const pointMpc: [number, number, number] = [4, 8, 12];
  const gas = valueOf(webBetweenAt({ ...input, pointMpc }));
  expect(gas.gas.totalMsunMpc3 / (gas.gas.totalMsunMpc3 + gas.darkMatterMsunMpc3)).toBeCloseTo(cosmology.baryonShare, 12);
  expect(gas.gas.totalMsunMpc3).toBeCloseTo(cosmology.meanSolarPerMpc3 * input.matterOverMean * (1 + input.redshiftZ) ** 3 * cosmology.baryonShare, 4);
  const face = valueOf(await take('between-galaxies'));
  expect(valueOf(valueOf(await face.of(asked)).gas(pointMpc))).toEqual(gas);
  expect(valueOf(await betweenVerb.answer({ ...asked, args: pointMpc.map(String), take }))).toEqual(gas);
  const field = betweenFields(sayFault).find(field => field.id === 'universe.heat')!;
  const heat = valueOf(await field.from!(asked, take));
  expect(heat({ point: { webMpc: pointMpc } })).toEqual(gas.warmthK);
  expect(of).toHaveBeenCalledTimes(3);
  expect(of).toHaveBeenLastCalledWith(asked);
  expect(environment).toHaveBeenCalledTimes(3);
  expect(environment).toHaveBeenLastCalledWith(pointMpc, spacing(TIDE));
});

it('reports a missing web reading before returning a map or command result', async () => {
  const { take } = usesWeb();
  const missing = { ok: false, error: { kind: 'part-not-in-yet', what: 'dated conditions between galaxies' } };
  expect(await betweenFields(sayFault)[0]!.from!(asked, take)).toEqual(missing);
  expect(await betweenVerb.answer({ ...asked, args: ['0', '0', '0'], take })).toEqual(missing);
});

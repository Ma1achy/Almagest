import { placeKey } from '../../../../../src/universe/address/place-key';
import { settlementPart } from '../../../../../src/makers/built/settlements/address';
import { plainGround, wayFinderOn } from '../../../makers/built/settlements/settlement-ground';
import {
  type WorldCauses,
  type WorldPeopleRecord,
  deriveWorldPeople,
  buildRegionGrid,
  evaluateCivilisationAt,
  momentAtElapsedYears,
  planRegionSettlements,
  buildTownAt,
} from '../../../../../src/makers/built/settlements';
import { sampleCauses as settlementCauses } from '../settlements/causes';
import { EARTH_GIVES } from '../../../makers/built/settlements/civilisation-worlds';
import { buildTownInfrastructure } from '../../../../../src/makers/built/networks';
import { sunlikeSystem } from '../../../makers/built/space-works/home';
import { evaluateSystemSpaceWorks } from '../../../../../src/makers/built/space-works';
import { HOME } from '../../../../../src/universe/address/home';
import { keyOf } from '../../../../../src/universe/catalogue';
import { places } from '../../../../../src/universe/systems/orbits/orbit';

const systemPlace = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17] } as const;
export const ground = plainGround();
export const LAND = { surfaceFactory: () => ground, waysFactory: () => wayFinderOn(ground) };

export function sampleCauses(worldSeed = 4242, overrides: Partial<WorldCauses> = {}): WorldCauses {
  return settlementCauses(worldSeed, { gives: EARTH_GIVES, bodyAddress: placeKey({ ...systemPlace, body: home.id }), ...overrides });
}

type Step = keyof WorldPeopleRecord['plan']['steps'];
export function yearOf(record: WorldPeopleRecord, step: Step): number {
  const years = record.plan.steps[step].firstReachedYears;
  if (years === null) throw new Error(`these people never reach ${step}`);
  return Math.round(years);
}

export function peopleOf(causes: WorldCauses): WorldPeopleRecord {
  const record = deriveWorldPeople(causes, { peoplesRarity: 1 }, { forcePresent: true, originMoment: 0n })!;
  return { ...record, shocks: [], fall: { years: 1e6, cause: 'test' } };
}

export function townOf(record: WorldPeopleRecord, years: number, grid = buildRegionGrid(ground, 5150, { size: 64, halfExtentM: 9600 }), peopledYears = years) {
  const snap = evaluateCivilisationAt(record, momentAtElapsedYears(0n, years));
  const then = evaluateCivilisationAt(record, momentAtElapsedYears(0n, peopledYears));
  const site = planRegionSettlements(grid, record, then, settlementPart(record.bodyAddress, 'region/0'), 5150, { maxSites: 8 }).sites[0]!;
  return buildTownInfrastructure(buildTownAt(site, grid, record, snap), site, grid, record.causes, record, snap, [1, 0, 0]);
}

export const networkStar = (rank: number) => placeKey({ galaxy: keyOf(HOME), star: [0, 0, 0, 0, rank] });

const { system, home } = sunlikeSystem(309);
export function spaceFor(record: WorldPeopleRecord, moment: bigint) {
  const works = evaluateSystemSpaceWorks(system, placeKey(systemPlace), moment, [{ body: home, record }], false);
  return { works, homeBodyId: home.id, homeAtM: places(system, moment).get(home.id)! };
}

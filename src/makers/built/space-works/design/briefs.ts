import { workAddress } from '../address';
import { byName, childOf, draw } from '../../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { Moment } from '../../../../universe/time/clock';
import { bodyOf, type Body, type StarSystem } from '../../../../universe/systems/record';
import type { SpaceDesignBase, SpaceWantTag, SpaceWorkFamily } from './bases';
import { readBodyPath, writeBodyPath } from './body-path';
import { chooseDesign } from './choose';
import type { SpaceWorkFault } from '../faults';
import { synthesizeSpaceWorkParts } from './synthesize';
import {
  chooseOrbitalPlacement,
  distanceFromPrimaryStarM,
  eclipseShareForOrbit,
  sinkTempForPlacementK,
  stationKeepingDeltaVPerYearMs,
  systemTotalStarLuminosityW,
} from '../orbits';
import type { OrbitalPlacement, SpaceWorkRecord, StationOrbitUse } from './parts';
import { makersAt, type PeopleSmallFace } from './people-face';
import type { DevelopmentStepId } from '../../settlements/development';
import type { WorldPeopleRecord } from '../../settlements/people/index';
import {
  clampRange,
  momentAfterYears,
  type Watts,
  type Years,
} from '../units';

export interface SpaceWorkBrief {
  readonly id: string;
  readonly address: string;
  readonly want: SpaceWantTag;
  readonly family: Extract<SpaceWorkFamily, 'station' | 'instrument' | 'ship'>;
  readonly hostBodyId: string;
  readonly secondaryBodyId?: string;
  readonly orbitUse: StationOrbitUse;
  readonly crewAsked: number;
  readonly powerAskedW: Watts;
  readonly buildDurationYears: Years;
  readonly designLifeYears: Years;
  readonly countAsked: number;
  readonly foundedMoment: Moment;
  readonly abandonedAfterYears?: Years;
  readonly reason: string;
}

function tailorBaseToPeopleAndBrief(
  design: SpaceDesignBase,
  people: PeopleSmallFace,
  brief: SpaceWorkBrief,
): SpaceDesignBase {
  let nextBody = structuredClone(design.body) as Record<string, unknown>;
  nextBody = writeBodyPath(nextBody, 'need.crew', brief.crewAsked);
  nextBody = writeBodyPath(nextBody, 'need.work', brief.powerAskedW);
  nextBody = writeBodyPath(
    nextBody,
    'need.each',
    clampRange(people.powerPerPersonW * 0.55, 1400, 38000),
  );
  nextBody = writeBodyPath(
    nextBody,
    'need.pressure',
    brief.crewAsked > 0 ? people.breathPressurePa : 0,
  );
  nextBody = writeBodyPath(nextBody, 'craft.join', people.joinStyle);
  nextBody = writeBodyPath(nextBody, 'craft.piece', people.maxLaunchPieceM);

  if (brief.crewAsked >= 28 && people.medium === 'air' && !people.fliesInAir) {
    const existingR = readBodyPath(nextBody, 'need.radius');
    const targetG = clampRange(people.homeGravityMs2 * 0.82, 1.5, 18);
    const spinRadiusM =
      typeof existingR === 'number' && existingR > 15 && existingR < 50000
        ? existingR
        : clampRange(45 + Math.sqrt(brief.crewAsked) * 12 * (people.bodyHeightM / 1.7), 55, 2400);
    nextBody = writeBodyPath(nextBody, 'need.radius', spinRadiusM);
    nextBody = writeBodyPath(nextBody, 'need.gravity', targetG);
  } else if (people.fliesInAir && brief.crewAsked > 0) {
    const lowG = clampRange(people.homeGravityMs2 * 0.45, 0.4, 2.8);
    if (brief.crewAsked >= 60) {
      nextBody = writeBodyPath(nextBody, 'need.radius', 160);
      nextBody = writeBodyPath(nextBody, 'need.gravity', lowG);
    } else {
      nextBody = writeBodyPath(nextBody, 'need.radius', 0);
      nextBody = writeBodyPath(nextBody, 'need.gravity', 0);
    }
  } else if (people.medium === 'water') {
    nextBody = writeBodyPath(nextBody, 'need.radius', 0);
    nextBody = writeBodyPath(nextBody, 'need.gravity', 0);
  }

  return {
    ...design,
    peopleId: people.id,
    body: Object.freeze(nextBody),
  };
}

function resolveOrbitalPlacementWithFallback(
  system: StarSystem,
  brief: SpaceWorkBrief,
  seed: number,
  mendedNotes: string[],
): Result<OrbitalPlacement, SpaceWorkFault> {
  const hostBody = bodyOf(system, brief.hostBodyId) ?? system.bodies.find(b => b.kind !== 'star') ?? system.bodies[0];
  if (!hostBody) {
    return failed({ kind: 'unknown-address', address: brief.address, reason: `no host body ${brief.hostBodyId}` });
  }
  const secondary = brief.secondaryBodyId ? bodyOf(system, brief.secondaryBodyId) : undefined;
  const direct = chooseOrbitalPlacement(system, hostBody, brief.orbitUse, seed, secondary);
  if (direct.ok) return direct;

  if (brief.orbitUse === 'still') {
    const balanceTry = chooseOrbitalPlacement(system, hostBody, 'balance-point', seed, secondary);
    if (balanceTry.ok) {
      mendedNotes.push(`moved station from impossible still orbit on ${hostBody.id} to ${balanceTry.value.lagrangePoint ?? 'balance-point'} orbit`);
      return balanceTry;
    }
    const lowTry = chooseOrbitalPlacement(system, hostBody, 'low', seed, secondary);
    if (lowTry.ok) {
      mendedNotes.push(`moved station from impossible still orbit on ${hostBody.id} to inclined low relay orbit`);
      return lowTry;
    }
  }
  return direct;
}

export function designWorkFromBrief(
  system: StarSystem,
  brief: SpaceWorkBrief,
  people: PeopleSmallFace,
  seed: number,
  allowImagined: boolean,
): Result<SpaceWorkRecord, SpaceWorkFault> {
  if (brief.powerAskedW > SHARE_FOR_ONE_WORK * people.totalPowerW) {
    return failed({ kind: 'insufficient-power', workKind: brief.want, neededW: brief.powerAskedW, availableW: SHARE_FOR_ONE_WORK * people.totalPowerW });
  }
  const chosen = chooseDesign(brief.family, brief.want, brief.crewAsked, people, seed, allowImagined);
  if (!chosen.ok) return chosen;
  const workingDesign = chosen.value;
  const extraMends: string[] = [];
  const placementRes = resolveOrbitalPlacementWithFallback(system, brief, seed, extraMends);
  if (!placementRes.ok) return placementRes;
  const placement = placementRes.value;

  const tailored = {
    ...tailorBaseToPeopleAndBrief(workingDesign, people, brief),
    mended: [...(workingDesign.mended ?? []), ...extraMends],
  };

  const starLuminosityW = systemTotalStarLuminosityW(system);
  const hostBody = bodyOf(system, placement.hostBodyId) ?? system.bodies[0]!;
  const distanceToStarM =
    placement.orbitUse === 'close-to-star'
      ? placement.orbitalRadiusM
      : distanceFromPrimaryStarM(system, hostBody);
  const eclipseShare = eclipseShareForOrbit(hostBody.radius, placement.orbitalRadiusM, placement.orbitUse);
  const sinkTempK = sinkTempForPlacementK(starLuminosityW, distanceToStarM, hostBody, placement.orbitalRadiusM);
  const keepingDv = stationKeepingDeltaVPerYearMs(placement);

  const built = synthesizeSpaceWorkParts(
    tailored,
    people,
    {
      starLuminosityW,
      distanceToStarM,
      eclipseShare,
      sinkTempK,
      placement,
      stationKeepingDeltaVMsPerYear: keepingDv,
    },
    brief.address,
    brief.foundedMoment,
    brief.buildDurationYears,
    brief.designLifeYears,
    allowImagined,
  );
  if (!built.ok) return built;

  if (brief.abandonedAfterYears !== undefined) {
    return succeeded({
      ...built.value,
      keptByPeople: false,
      abandonedAfterYears: brief.abandonedAfterYears,
    });
  }
  return built;
}

interface Wish {
  readonly want: SpaceWantTag;
  readonly family: SpaceWorkBrief['family'];
  readonly where: StationOrbitUse;
  readonly step: DevelopmentStepId;
  readonly after: Years;
  readonly crew: number;
  readonly wattsEach: Watts;
  readonly wattsMore: Watts;
  readonly build: Years;
  readonly life: Years;
}
// source: OURS, one work in five is left when it is old; the others are mended for as long as there are people
const RETIRED = 0.2;
// source: OURS, a twentieth of a people's power for one work
const SHARE_FOR_ONE_WORK = 0.05;
// source: OURS, what is wanted in what order, after Salyut (14 years from orbit), the ISS (7 heads, 100 kW, 13 years to build) and O'Neill 1974 (10,000 heads)
const WISHES: readonly Wish[] = [
  { want: 'watch', family: 'instrument', where: 'polar', step: 'orbit', after: 4, crew: 0, wattsEach: 0, wattsMore: 4200, build: 1.2, life: 18 },
  { want: 'relay', family: 'instrument', where: 'still', step: 'orbit', after: 7, crew: 0, wattsEach: 0, wattsMore: 8500, build: 1.4, life: 22 },
  { want: 'live', family: 'station', where: 'low', step: 'orbit', after: 14, crew: 7, wattsEach: 5000, wattsMore: 65000, build: 13, life: 30 },
  { want: 'carry', family: 'station', where: 'low', step: 'orbit', after: 70, crew: 24, wattsEach: 5000, wattsMore: 1.8e5, build: 4, life: 40 },
  { want: 'mine', family: 'station', where: 'moon-orbit', step: 'system', after: 0, crew: 40, wattsEach: 5000, wattsMore: 3.4e5, build: 5, life: 45 },
  { want: 'gather-light', family: 'station', where: 'close-to-star', step: 'system', after: 20, crew: 30, wattsEach: 5000, wattsMore: 2.4e7, build: 8, life: 90 },
  { want: 'grow', family: 'station', where: 'balance-point', step: 'system', after: 60, crew: 400, wattsEach: 6200, wattsMore: 0, build: 9, life: 120 },
  { want: 'live', family: 'station', where: 'balance-point', step: 'system', after: 150, crew: 10000, wattsEach: 8500, wattsMore: 0, build: 16, life: 250 },
  { want: 'go-to-the-stars', family: 'station', where: 'balance-point', step: 'stars', after: 0, crew: 280, wattsEach: 5000, wattsMore: 6.5e7, build: 14, life: 180 },
];

export function deriveBriefsForPeople(system: StarSystem, homeBody: Body, record: WorldPeopleRecord, systemAddress: string): readonly SpaceWorkBrief[] {
  const { plan, fall, originMoment, peopleSeed } = record, moon = system.bodies.find(b => b.kind === 'moon' && b.about === homeBody.id);
  return WISHES.flatMap((wish, i): SpaceWorkBrief[] => {
    const { firstReachedYears, reason } = plan.steps[wish.step], own = childOf(byName(peopleSeed, 'community', `works ${homeBody.id}`), 'individual', i);
    if (firstReachedYears === null || wish.where === 'moon-orbit' && !moon) return [];
    const begun = firstReachedYears + wish.after * (1 + 0.3 * draw(own, 'works.begun')), left = fall.years - begun, retires = wish.build + wish.life * (1 + draw(own, 'works.kept'));
    if (left <= 0) return [];
    const id = `${homeBody.id}-${wish.want}-${i}`;
    return [{
      id, address: workAddress(systemAddress, homeBody.id, id), want: wish.want, family: wish.family, hostBodyId: homeBody.id, ...wish.where === 'moon-orbit' && moon ? { secondaryBodyId: moon.id } : {}, orbitUse: wish.where,
      crewAsked: wish.crew, powerAskedW: wish.crew * wish.wattsEach + wish.wattsMore, buildDurationYears: wish.build, designLifeYears: wish.life, countAsked: 1, foundedMoment: momentAfterYears(originMoment, begun), abandonedAfterYears: draw(own, 'works.retired') < RETIRED ? Math.min(left, retires) : left, reason: `${wish.want}: ${reason}`,
    }];
  }).sort((a, b) => a.foundedMoment < b.foundedMoment ? -1 : 1);
}

export function buildStationsForPeople(system: StarSystem, homeBody: Body, record: WorldPeopleRecord, systemAddress: string, allowImagined: boolean): {
  readonly briefs: readonly SpaceWorkBrief[];
  readonly works: readonly SpaceWorkRecord[];
  readonly refusals: readonly { readonly briefId: string; readonly fault: SpaceWorkFault }[];
} {
  const briefs = deriveBriefsForPeople(system, homeBody, record, systemAddress), works: SpaceWorkRecord[] = [], refusals: { briefId: string; fault: SpaceWorkFault }[] = [];
  for (const brief of briefs) {
    const makers = makersAt(record, brief.foundedMoment, system.spec.elements);
    if (!makers) continue;
    const built = designWorkFromBrief(system, brief, makers, byName(record.peopleSeed, 'individual', brief.id), allowImagined);
    if (built.ok) works.push({ ...built.value, id: brief.id }); else refusals.push({ briefId: brief.id, fault: built.error });
  }
  return { briefs, works, refusals };
}

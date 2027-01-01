import { figureOfBody } from '../../../cosmos/strange/of-body';
import { levelUp, placedOver } from '../../../land/planet-sites/land/ground/datum-radius';
import { turn, turnBack } from '../../../../core/physics/frames/coordinates';
import { localSources } from './local';
import { add, len, unit, type Vector3 } from '../../../../core/math/vec';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { AnswerFault, PlaceAsked, Spot, Take } from '../../../../universe/address/faces';
import { placeKey, type PlaceParts } from '../../../../universe/address/place-key';
import type { SystemAgeState } from '../../../../universe/ages/system';
import { places, turnOf } from '../../../../universe/systems/orbits/orbit';
import { stars, type Body } from '../../../../universe/systems/record';
import { orbitSources } from './orbits';
import { airColumn, bodyLight, isHole } from '../adapters/system';
import type { GroundMean } from '../../../land/planet-sites/living/gives';
import { isEmitterRecord, underItsClouds } from '../adapters/emit';
import type { FamilyId } from '../faults';
import type { LightOf } from '../gives';
import { aggregateChildrenGives } from '../levels';
import { buildTakesReading } from '../reading';
import type { PhysicalLightRecord } from '../records';
import { lightAnswer, recordLight } from './answer';
import type { PlaceSourcesReading, ResolvedLightSource } from './records';
import { incidentAt } from './incident';
import { sourcesForPlace } from './place';
import { lightedWorld, workedEmission, type BuiltLight } from './works';
import { buildGivesReading } from '../reading';

interface Member { body: Body; record: PhysicalLightRecord; light: LightOf }

// source: For parallel incident rays on separated spheres, intercepted power is proportional to projected area.
function systemPartition(address: string, members: Member[], family: FamilyId): LightOf['takes'] {
  return band => {
    let reflected = 0, letThrough = 0, swallowed = 0, spread = 0, depth = 0, total = 0;
    for (const member of members) {
      const share = member.light.takes(band);
      if (!share.ok) return share;
      const weight = member.body.radius ** 2;
      total += weight;
      depth += weight * share.value.opticalDepth;
      reflected += weight * share.value.reflected;
      letThrough += weight * share.value.letThrough;
      swallowed += weight * share.value.swallowed;
      spread += weight * share.value.spread;
    }
    return lightAnswer(buildTakesReading({
      address, family, band, reflected: reflected / total, letThrough: letThrough / total,
      swallowed: swallowed / total, spread: spread / total, opticalDepth: depth / total,
      basis: 'theory', source: 'Projected areas and the absorption spectrum of each body',
      reason: 'Shares of the power intercepted by the system’s bodies, weighted by their cross sections.',
    }));
  };
}

// source: OURS, only the world that is asked for has its ground read, for the others would each open their land to light the sky of this one
async function groundOf(take: Take, body: Body | undefined, asked: PlaceAsked): Promise<GroundMean | undefined> {
  if (!body || body.kind === 'star' || !(['rock', 'soot', 'ice', 'sea'] satisfies Body['make'][] as readonly string[]).includes(body.make)) return;
  const face = await take('ground-mean');
  if (!face.ok) return;
  const mean = await face.value.of(asked);
  return mean.ok ? mean.value : undefined;
}

export async function systemLight(asked: PlaceAsked, parts: PlaceParts, age: SystemAgeState, take: Take, built?: BuiltLight): Promise<Result<LightOf, AnswerFault>> {
  const { system, ageGyr } = age;
  const { address, moment } = asked;
  const positions = places(system, moment);
  const primary = stars(system)[0];
  const members: Member[] = [], ground = await groundOf(take, system.bodies.find(body => body.id === parts.body), asked);
  for (const body of system.bodies) {
    const key = placeKey({ galaxy: parts.galaxy, star: parts.star, body: body.id });
    let hole;
    if (isHole(body)) {
      const face = await take('holes');
      if (!face.ok) return face;
      const answer = await face.value.of({ address: key, moment });
      if (!answer.ok) return answer;
      hole = answer.value;
    }
    const made = bodyLight(key, body, system, ageGyr, positions, hole, body.id === parts.body ? ground : undefined);
    if (!made.ok) return made;
    const record = lightedWorld(made.value, body.id, built), light = recordLight(record, { address: key, moment });
    const emission = workedEmission(record, body.id, built);
    members.push({ body, record, light: emission ? { ...light, gives: band => lightAnswer(emission(moment, band)) } : light });
  }
  const selected = members.find(m => m.body.id === (parts.body ?? primary?.id));
  if (!selected) return failed({ kind: 'nothing-there', address, what: 'body' });
  const { body, light, record } = selected;
  const centre = positions.get(body.id)!;
  const axes = turnOf(system, body, moment).flat();
  const local = (v: Readonly<Vector3>) => turn(axes, v);
  const onGround = (source: ResolvedLightSource) => ({ ...source, direction: local(source.direction) });
  let orbit: ReturnType<typeof orbitSources> | undefined;
  const column = (spot: Spot) => body.mix && airColumn(address, body, body.mix.gases, spot.heightM ?? 0, spot.cellM ** 2);
  const sources: LightOf['sources'] = (band, spot, lamps, filter): Result<PlaceSourcesReading, AnswerFault> => {
    const airAbove = spot && column(spot);
    if (spot && body.air > 0 && !airAbove) return failed({ kind: 'part-not-in-yet', what: 'atmospheric composition' });
    const world = { radiusM: body.radius, land: { datum: spot && figureOfBody(system, body) } };
    orbit ??= orbitSources(system, members, body.id, primary?.id, moment, positions, built);
    if (lamps && spot) return localSources(asked, world, local, orbit, airAbove, spot, band, lamps, filter);
    const way = spot && unit(spot.direction), normal = way && unit(turnBack(axes, levelUp(world, way))), standsM = way && placedOver(world, way, spot.heightM ?? 0);
    const answer = lightAnswer(sourcesForPlace({
      moment, band, ...orbit, airAbove, sample: lamps?.sample,
      candidates: [...orbit.candidates, ...lamps?.systemCandidates ?? [], ...lamps?.candidates ?? []],
      reflectors: [...orbit.reflectors, ...lamps?.reflectors ?? []], contact: lamps?.contact, occluders: lamps?.occluders,
      onlyAddresses: filter?.onlyAddresses, includeEchoes: filter?.includeEchoes,
      observerPositionM: standsM ? add(centre, turnBack(axes, standsM)) : centre,
      ...normal && { observerNormal: normal, observerBodyRadiusM: len(standsM!) },
    }));
    if (!answer.ok || !spot) return answer;
    const { strong, hidden, background } = answer.value;
    return succeeded({ ...answer.value, strong: strong.map(onGround), hidden: hidden.map(onGround),
      background: { ...background, netFluxVectorWm2: local(background.netFluxVectorWm2),
        meanDirection: background.meanDirection && local(background.meanDirection) } });
  };
  const illumination = incidentAt(asked, system, body, centre, local, () =>
    orbit ??= orbitSources(system, members, body.id, primary?.id, moment, positions, built));
  const at: LightOf['at'] = (spot): Result<LightOf, AnswerFault> => {
    const air = column(spot);
    if (!air) return failed({ kind: 'part-not-in-yet', what: 'atmospheric composition' });
    return succeeded({ ...recordLight(air, asked), sources: (band, atSpot, lamps, filter) => sources(band, atSpot ?? spot, lamps, filter), at, ...illumination });
  };
  const bare = isEmitterRecord(record) && underItsClouds(record), givesUnderClouds = bare ? recordLight(bare, asked).gives : undefined;
  if (parts.body) return succeeded({ ...light, at, sources, ...illumination, ...givesUnderClouds && { givesUnderClouds }, ...ground && { surfaceM: ground.heightM } });
  const children = members.map(member => ({ address: member.record }));
  const recordFamily: FamilyId = isEmitterRecord(record) ? record.family : record.kind;
  return succeeded({
    ...light, sources,
    gives: band => {
      if (!built) return lightAnswer(aggregateChildrenGives(address, recordFamily, children, moment, band));
      const parts = [];
      let areaM2 = 0, monochromaticWattsPerHz = 0;
      for (const member of members) {
        const reading = member.light.gives(band);
        if (!reading.ok) return reading;
        areaM2 += reading.value.areaM2;
        monochromaticWattsPerHz += reading.value.meanWattsPerHz;
        parts.push(...reading.value.parts.map(part => ({ ...part, name: reading.value.address + ': ' + part.name })));
      }
      return lightAnswer(buildGivesReading({ address, family: recordFamily, band, moment, parts, areaM2, monochromaticWattsPerHz,
        darkBecause: 'Dark, because no child emits in this band' }));
    },
    takes: systemPartition(address, members, recordFamily),
  });
}

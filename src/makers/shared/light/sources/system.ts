import { add, dot, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { AnswerFault, PlaceAsked, Spot, Take } from '../../../../universe/address/faces';
import { placeKey, type PlaceParts } from '../../../../universe/address/place-key';
import type { SystemAgeState } from '../../../../universe/ages/system';
import { places, turnOf } from '../../../../universe/systems/orbits/orbit';
import { stars, type Body } from '../../../../universe/systems/record';
import { orbitSources } from './orbits';
import { airColumn, bodyLight, isHole } from '../adapters/system';
import type { LightOf } from '../gives';
import { aggregateChildrenGives } from '../levels';
import { buildTakesReading } from '../reading';
import type { PhysicalLightRecord } from '../records';
import { lightAnswer, recordLight } from './answer';
import type { PlaceSourcesReading, ResolvedLightSource } from './records';
import { incidentAt } from './incident';
import { sourcesForPlace } from './place';

interface Member { body: Body; record: PhysicalLightRecord; light: LightOf }

// source: For parallel incident rays on separated spheres, intercepted power is proportional to projected area.
function systemPartition(address: string, members: Member[], family: PhysicalLightRecord['kind']): LightOf['takes'] {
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

export async function systemLight(asked: PlaceAsked, parts: PlaceParts, age: SystemAgeState, take: Take): Promise<Result<LightOf, AnswerFault>> {
  const { system, ageGyr } = age;
  const { address, moment } = asked;
  const positions = places(system, moment);
  const primary = stars(system)[0];
  const members: Member[] = [];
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
    const made = bodyLight(key, body, system, ageGyr, positions, hole);
    if (!made.ok) return made;
    members.push({ body, record: made.value, light: recordLight(made.value, { address: key, moment }) });
  }
  const selected = members.find(m => m.body.id === (parts.body ?? primary?.id));
  if (!selected) return failed({ kind: 'nothing-there', address, what: 'body' });
  const { body, light, record } = selected;
  const centre = positions.get(body.id)!;
  // source: session/star-systems/placement.ts basisInScene reverses the second ground axis.
  const [x, y, z] = turnOf(system, body, moment);
  const local = (v: Readonly<Vector3>): Vector3 => [dot(v, x), -dot(v, y), dot(v, z)];
  const outward = ([a, b, c]: Vector3) => add(add(scale(x, a), y, -b), z, c);
  const onGround = (source: ResolvedLightSource) => ({ ...source, direction: local(source.direction) });
  let orbit: ReturnType<typeof orbitSources> | undefined;
  const column = (spot: Spot) => body.mix && airColumn(address, body, body.mix.gases, spot.heightM ?? 0, spot.cellM ** 2);
  const sources: LightOf['sources'] = (band, spot): Result<PlaceSourcesReading, AnswerFault> => {
    const airAbove = spot && column(spot);
    if (spot && body.air > 0 && !airAbove) return failed({ kind: 'part-not-in-yet', what: 'atmospheric composition' });
    const radiusM = body.radius + (spot?.heightM ?? 0);
    orbit ??= orbitSources(system, members, body.id, primary?.id, moment, positions);
    const normal = spot && unit(outward(spot.direction));
    const answer = lightAnswer(sourcesForPlace({
      moment, band, ...orbit, airAbove,
      observerPositionM: normal ? add(centre, normal, radiusM) : centre,
      ...normal && { observerNormal: normal, observerBodyRadiusM: radiusM },
    }));
    if (!answer.ok || !spot) return answer;
    const { strong, hidden, background } = answer.value;
    return succeeded({ ...answer.value, strong: strong.map(onGround), hidden: hidden.map(onGround),
      background: { ...background, netFluxVectorWm2: local(background.netFluxVectorWm2),
        meanDirection: background.meanDirection && local(background.meanDirection) } });
  };
  const illumination = incidentAt(asked, system, body, centre, local, () =>
    orbit ??= orbitSources(system, members, body.id, primary?.id, moment, positions));
  const at: LightOf['at'] = (spot): Result<LightOf, AnswerFault> => {
    const air = column(spot);
    if (!air) return failed({ kind: 'part-not-in-yet', what: 'atmospheric composition' });
    return succeeded({ ...recordLight(air, asked), sources: band => sources(band, spot), at, ...illumination });
  };
  if (parts.body) return succeeded({ ...light, at, sources, ...illumination });
  const children = members.map(member => ({ address: member.record }));
  return succeeded({
    ...light, sources,
    gives: band => lightAnswer(aggregateChildrenGives(address, record.kind, children, moment, band)),
    takes: systemPartition(address, members, record.kind),
  });
}

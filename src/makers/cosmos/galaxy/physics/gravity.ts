import * as det from '../../../../core/math/det';
import { add, magnitude, scale } from '../../../../core/math/vec';
import { gravityM3KgS2, kiloparsecM, parsecM, solarMassKg } from '../../../../core/physics/constants';
import { commonFrame, convertVector, positionAt, separationPc, universeFrame, type Frame, type FramePosition, type Vec3 } from '../../../../core/physics/frames/coordinates';
import { broken, failed, succeeded, type Result } from '../../../../core/result';
import type { Answer, AnswerFault, Face, Take } from '../../../../universe/address/faces';
import type { StarPlace } from '../../../../universe/address';
import { placeKey, placeParts, WHOLE_UNIVERSE, type PlaceParts } from '../../../../universe/address/place-key';
import { datedSystemAt } from '../../../../universe/systems/dated';
import type { StarSystem } from '../../../../universe/systems/record';
import type { Moment } from '../../../../universe/time/clock';
import { galaxyAt } from '../laws/place';
import { massOf } from './dark-matter';
import { inGalaxy, inKiloparsecs, pointPc, reading, type GalaxyVerbAsk, type GalaxyVerbFault } from './reading';
import { systemMasses } from './system-masses';
import type { Gravity, GravityMass, GravitySight, MassProfile, SeenStellarPair, SightMass, StellarPair, WebMasses, WebPull } from './gives';

const pending = (what: string): Result<never, Extract<AnswerFault, { kind: 'part-not-in-yet' }>> => failed({ kind: 'part-not-in-yet', what });
const tooCoarse = (says: string): Result<never, Extract<AnswerFault, { kind: 'outside-law' }>> => failed({ kind: 'outside-law', law: 'gravity resolution', says });

function turnVector(vector: Vec3, from: Frame, to: Frame): Vec3 {
  return scale(convertVector(vector, from, to), to.unitPc / from.unitPc);
}

function offsetFromM(eye: FramePosition, place: FramePosition): Vec3 {
  const shared = commonFrame(eye.frame, place.frame);
  return turnVector(scale(separationPc(eye, place), parsecM), shared, eye.frame);
}

function seenFrom(record: GravityMass, eye: FramePosition): SightMass {
  const { place, profile } = record;
  let profileInEyeAxes: MassProfile = profile;
  if (profile.kind === 'hole' && profile.spin) {
    profileInEyeAxes = { ...profile, spin: turnVector(profile.spin, place.frame, eye.frame) };
  } else if (profile.kind === 'extended') {
    profileInEyeAxes = { ...profile, at(relativeM) {
      const sample = profile.at(turnVector(relativeM, eye.frame, place.frame));
      return { ...sample, pullMS2: turnVector(sample.pullMS2, place.frame, eye.frame) };
    } };
  }
  return { ...record, offsetM: offsetFromM(eye, place), profileInEyeAxes };
}

function validSight(sight: GravitySight, most: number) {
  const directionSize = magnitude(sight.direction);
  return directionSize > 0 && Number.isFinite(directionSize) && sight.wideRad >= 0 && sight.wideRad <= Math.PI &&
    sight.farthestM > 0 && Number.isFinite(sight.farthestM) && Number.isSafeInteger(most) && most > 0 &&
    (sight.maxErrorRad === undefined || sight.maxErrorRad >= 0 && Number.isFinite(sight.maxErrorRad));
}

function matchingFrame(from: Frame, kind: 'galaxy' | 'system', address: string): Frame | undefined {
  for (let frame: Frame | null = from; frame; frame = frame.parent) {
    if (frame.kind === kind && frame.id === address) return frame;
  }
}

export function gravity(take: Take): Face<Gravity> {
  const galaxy = galaxyGravity(take);
  return { async of(asked): Promise<Answer<Gravity>> {
    const parts = placeParts(asked.address);
    if (!parts.ok || !parts.value.star) return galaxy.of(asked);
    const ofGalaxy = (): Answer<never> => failed({ kind: 'nothing-there', address: asked.address, what: `the pull of the galaxy, which is asked at ${parts.value.galaxy}` });
    const system = await datedSystemAt(take, asked);
    const own = system.ok ? matterOfSystem(system.value.dated.system, system.value.place, asked.moment) : () => system;
    return succeeded({ at: ofGalaxy, pullMS2: ofGalaxy, potentialM2S2: ofGalaxy, matterAlong: own });
  } };
}

export function matterOfSystem(system: StarSystem, place: Pick<PlaceParts, 'galaxy'> & { readonly star: StarPlace }, moment: Moment): NonNullable<Gravity['matterAlong']> {
  return (sight, most) => {
    if (!validSight(sight, most)) return tooCoarse('Give a finite sight line and a positive whole mass budget.');
    const frame = matchingFrame(sight.from.frame, 'system', placeKey(place));
    if (!frame) return pending('the position and axes of this star system in the sight line');
    const records = systemMasses(system, place, frame, moment);
    if (records.length > most) return tooCoarse(`Allow ${records.length} masses, one for each body of the system.`);
    return succeeded({ records: records.map(record => seenFrom(record, sight.from)), scope: 'system' });
  };
}

function galaxyGravity(take: Take) {
  return inGalaxy<Gravity>(take, (laws, { moment }) => {
    const at = (atPc: Vec3) => {
      const state = reading(galaxyAt(laws, inKiloparsecs(atPc), moment));
      if (!state.ok) return state;
      const pull = state.value.pull;
      return succeeded({
        pullMS2: [...pull.accelerationMPerS2] as Vec3,
        potentialM2S2: pull.potentialKm2S2 * 1e6,
        darkDensityMsunPc3: pull.darkDensityMsunPc3,
        enclosedDarkMassMsun: pull.enclosedDarkMassMsun,
      });
    };
    return succeeded({
      at,
      pullMS2(point) {
        const result = at(point);
        return result.ok ? succeeded(result.value.pullMS2) : result;
      },
      potentialM2S2(point) {
        const result = at(point);
        return result.ok ? succeeded(result.value.potentialM2S2) : result;
      },
      matterAlong(sight, most) {
        if (!validSight(sight, most)) return tooCoarse('Give a finite sight line and a positive whole mass budget.');
        const frame = matchingFrame(sight.from.frame, 'galaxy', laws.record.address);
        if (!frame) return pending('the position and axes of this galaxy in the sight line');
        if (sight.maxErrorRad !== undefined) return pending('an angular error bound covering the web and the galaxy’s resolved bodies');
        const { stars, gas, bulge, rd } = laws.potential;
        const massKg = solarMassKg * (massOf(laws.contractedHalo.dark.terms) + stars.mass + gas.mass + bulge.mass);
        const record: GravityMass = {
          address: placeKey({ galaxy: laws.record.address }), place: positionAt(frame, [0, 0, 0]), massKg,
          profile: { kind: 'extended', scaleM: rd * kiloparsecM, at(relativeM) {
            const sample = at(scale(relativeM, 1 / parsecM));
            if (!sample.ok) broken('A finite gravity offset samples the opened galaxy at its own date');
            return sample.value;
          } },
        };
        return succeeded({ records: [seenFrom(record, sight.from)], scope: 'galaxy' });
      },
    });
  });
}

function webPull(masses: WebMasses, query: WebPull) {
  if (!(query.cellM > 0 && Number.isFinite(query.cellM) && Number.isSafeInteger(query.most) && query.most > 0 &&
    query.maxErrorMS2 >= 0 && Number.isFinite(query.maxErrorMS2))) {
    return tooCoarse('Give a positive cell size in metres, a whole mass budget and an acceleration error in m/s².');
  }
  const around = masses.around(query);
  if (!around.ok) return around;
  const { records, coverageErrorMS2 } = around.value;
  if (!(records.length <= query.most && coverageErrorMS2 >= 0 && coverageErrorMS2 <= query.maxErrorMS2)) {
    return tooCoarse('Increase the mass budget or allow a larger acceleration error.');
  }
  let pullMS2: Vec3 = [0, 0, 0];
  for (const record of records) {
    const { offsetM, profileInEyeAxes } = seenFrom(record, query.at);
    if (profileInEyeAxes.kind === 'extended') {
      pullMS2 = add(pullMS2, profileInEyeAxes.at(scale(offsetM, -1)).pullMS2);
      continue;
    }
    const distanceM = magnitude(offsetM);
    const radiusM = profileInEyeAxes.kind === 'opaque-sphere' ? profileInEyeAxes.radiusM : 0;
    if (distanceM <= radiusM) return pending(`an interior gravity profile at ${record.address}`);
    // source: Newton's shell theorem, exterior acceleration GM/r² towards the centre.
    pullMS2 = add(pullMS2, offsetM, gravityM3KgS2 * record.massKg / det.whole(distanceM, 3));
  }
  return succeeded({ pullMS2, coverageErrorMS2 });
}

export function gravityWithWeb(take: Take): Face<Gravity> {
  const galaxy = gravity(take);
  return { async of(asked): Promise<Answer<Gravity>> {
    const local = asked.address === WHOLE_UNIVERSE ? undefined : await galaxy.of(asked);
    if (local && !local.ok) return local;
    // source: OURS, the web tells of the galaxies round a galaxy; the star systems in it have no web of their own
    const parts = placeParts(asked.address);
    if (local && parts.ok && parts.value.star) return local;
    const needGalaxy = (): Answer<never> => failed({ kind: 'nothing-there', address: asked.address, what: 'a galaxy for local gravity' });
    const localGravity: Gravity = local?.value ?? { at: needGalaxy, pullMS2: needGalaxy, potentialM2S2: needGalaxy };
    const web = await take('web');
    const around = web.ok ? await web.value.of(asked) : web;
    const masses = around.ok ? around.value.gravityMasses : undefined;
    const unavailable = () => around.ok ? pending('the web mass tree with bounds on unresolved matter') : around;
    return succeeded({ ...localGravity,
      matterAlong: localGravity.matterAlong ?? ((sight, most) => {
        if (!masses) return unavailable();
        if (!validSight(sight, most)) return tooCoarse('Give a finite sight line and a positive whole mass budget.');
        const along = masses.along(sight, most);
        if (!along.ok) return along;
        const { records, coverageErrorRad } = along.value;
        if (!(records.length <= most && Number.isFinite(coverageErrorRad) && coverageErrorRad >= 0 &&
          (sight.maxErrorRad === undefined || coverageErrorRad <= sight.maxErrorRad))) {
          return tooCoarse('Increase the mass budget or allow a larger angular error.');
        }
        return succeeded({ records: records.map(record => seenFrom(record, sight.from)), scope: 'web', coverageErrorRad });
      }),
      webPull: query => masses ? webPull(masses, query) : unavailable(),
    });
  } };
}

export function gravityWithSky(take: Take): Face<Gravity> {
  const withWeb = gravityWithWeb(take);
  return { async of(asked): Promise<Answer<Gravity>> {
    const base = await withWeb.of(asked);
    if (!base.ok || asked.address === WHOLE_UNIVERSE) return base;
    const stars = await take('star-tree');
    const at = stars.ok ? await stars.value.of(asked) : stars;
    return succeeded({ ...base.value, stellarPairs(sight): Answer<readonly SeenStellarPair[]> {
      if (!at.ok) return at;
      if (!at.value.microlensPairs) return pending('dated stellar positions, radii and motions for microlensing pairs');
      const pairs = at.value.microlensPairs(sight);
      if (!pairs.ok) return pairs;
      const seen = ({ address, place, massKg, velocityMps }: StellarPair['foreground']) => ({
        address, massKg, offsetM: offsetFromM(sight.from, place),
        velocityInEyeAxesMps: turnVector([...velocityMps], place.frame, sight.from.frame),
      });
      return succeeded(pairs.value.map(({ foreground, background }) => ({
        foreground: seen(foreground), background: { ...seen(background), radiusM: background.radiusM },
      })));
    } });
  } };
}

export async function gravityAsk({ take, args, moment }: GalaxyVerbAsk): Promise<Result<unknown, GalaxyVerbFault>> {
  const [address, ...coordinates] = args;
  const point = pointPc(coordinates);
  if (!address || !point.ok) return failed({ kind: 'usage', say: 'Give a galaxy and three coordinates in parsecs.' });
  const face = await take('gravity');
  if (!face.ok) return face;
  const field = await face.value.of({ address, moment });
  return field.ok ? field.value.at(point.value) : field;
}

export const webPullVerb = {
  name: 'web-pull', calculates: true, inputs: 'x:number:pc y:number:pc z:number:pc cell:number:m error:number:m/s² budget:integer',
  example: 'web-pull 0 0 0 1e21 1e-13 256',
  help: 'Read the acceleration vector in m/s² at a point in universe parsecs. Give the cell size in metres, the error in m/s² and a mass budget.',
  async answer({ take, args, moment }: GalaxyVerbAsk): Promise<Result<unknown, GalaxyVerbFault>> {
    const point = pointPc(args.slice(0, 3));
    if (!point.ok || args.length !== 6 || args.slice(3).some(word => !word.trim() || !Number.isFinite(Number(word)))) {
      return failed({ kind: 'usage', say: 'Give three coordinates in parsecs, cell size in metres, acceleration error and mass budget.' });
    }
    const [cellM, maxErrorMS2, most] = args.slice(3).map(Number);
    const face = await take('gravity');
    if (!face.ok) return face;
    const at = await face.value.of({ address: WHOLE_UNIVERSE, moment });
    if (!at.ok) return at;
    const sample = at.value.webPull;
    if (!sample) return pending('pull from the web mass tree');
    return sample({ at: positionAt(universeFrame(), point.value), cellM: cellM!, most: most!, maxErrorMS2: maxErrorMS2! });
  },
};

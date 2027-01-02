import { len, sub, unit } from '../../../core/math/vec';
import { failed, succeeded, unhandled, type Result } from '../../../core/result';
import { doseHandoffAtPlace, type BodyEnvironment } from '../../../makers/cosmos/magnetism/face';
import type { Climate } from '../../../makers/land/climate/gives';
import type { Crust, CrustPlace } from '../../../makers/land/planet-sites/living/gives';
import type { Minerals } from '../../../makers/land/minerals/gives';
import {
  buildWorldProfile,
  placeMatter,
  radiativeWarmthK,
  type HostMagnetism,
  type PlaceError,
  type PlaceMatterRecord,
} from '../../../makers/land/minerals';
import type { AnswerFault, Face, PlaceAsked, Spot, Take, UniverseAsked } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { places } from '../../../universe/systems/orbits/orbit';
import type { Body, StarSystem } from '../../../universe/systems/record';
import { mineralReservesAt } from './reserves';

type WorldMagnetism = Extract<BodyEnvironment, { readonly kind: 'world' }>;

export interface DepthMinerals extends Minerals {
  atDepth(spot: Spot, depthShare: number): Result<PlaceMatterRecord, AnswerFault>;
}

function placeFault(error: PlaceError): AnswerFault {
  switch (error.kind) {
    case 'non-unit-direction': return { kind: 'outside-law', law: 'minerals', says: `Give a unit direction (got length ${error.length})` };
    case 'non-finite-coordinate': return { kind: 'outside-law', law: 'minerals', says: `Give finite coordinates (got ${error.value})` };
    case 'invalid-depth-share': return { kind: 'outside-law', law: 'minerals', says: `Give a depth share from 0 to 1 (got ${error.depthShare})` };
    case 'invalid-cell-size': return { kind: 'outside-law', law: 'minerals', says: `Give a positive cell size in metres (got ${error.cellM})` };
    default: return unhandled(error);
  }
}

function hostMagnetismFrom(
  hostMag: WorldMagnetism,
  system: StarSystem,
  body: Body,
  hostId: string,
  moment: PlaceAsked['moment'],
): HostMagnetism {
  const where = places(system, moment);
  const moonPos = where.get(body.id);
  const hostPos = where.get(hostId);
  const rel: [number, number, number] = moonPos && hostPos
    ? sub(moonPos, hostPos)
    : [body.orbit?.a ?? hostMag.field.radiusM * 6, 0, 0];
  const distM = len(rel);
  return {
    dipoleSurfaceT: hostMag.field.surfaceEquatorialDipoleT,
    orbitRadii: distM / Math.max(1, hostMag.field.radiusM),
    beltDoseSvYr: hostMag.belts.doseAtPointSvYr(rel),
  };
}

export function openMinerals(take: Take, _universe: UniverseAsked): Face<DepthMinerals> {
  return {
    async of(asked: PlaceAsked): Promise<Result<DepthMinerals, AnswerFault>> {
      const parsed = placeParts(asked.address);
      if (!parsed.ok || !parsed.value.star || !parsed.value.body) {
        return failed({ kind: 'nothing-there', address: asked.address, what: 'body' });
      }
      const { galaxy, star, body: bodyId } = parsed.value;
      const bodyAddress = placeKey({ galaxy, star, body: bodyId });
      const bodyAsked: PlaceAsked = { address: bodyAddress, moment: asked.moment };

      const ages = await take('ages');
      if (!ages.ok) return ages;
      const aged = await ages.value.of(bodyAsked);
      if (!aged.ok) return aged;
      if (aged.value.phase === 'not yet' || aged.value.phase === 'gone') {
        return failed({ kind: 'nothing-there', address: asked.address, what: `body (${aged.value.phase})` });
      }
      const { body } = aged.value;
      const system = aged.value.system?.system;
      if (!body || !system || body.kind === 'star') {
        return failed({ kind: 'nothing-there', address: asked.address, what: 'world' });
      }


      const magFace = await take('magnetism');
      if (!magFace.ok) return magFace;
      const magRes = await magFace.value.of(bodyAsked);
      if (!magRes.ok) return magRes;
      if (magRes.value.kind !== 'world') return failed({ kind: 'nothing-there', address: bodyAddress, what: 'world magnetic environment' });
      const { field, wind } = magRes.value;

      let hostMagnetism: HostMagnetism | undefined;
      if (body.kind === 'moon' && body.about) {
        const hostAddress = placeKey({ galaxy, star, body: body.about });
        const hostRes = await magFace.value.of({ address: hostAddress, moment: asked.moment });
        if (hostRes.ok && hostRes.value.kind === 'world') {
          hostMagnetism = hostMagnetismFrom(hostRes.value, system, body, body.about, asked.moment);
        }
      }

      const isGiant = body.make === 'giant' || body.make === 'neptune';
      const crustFace = await take('crust');
      if (!crustFace.ok) return crustFace;
      const crustRes = await crustFace.value.of(bodyAsked);
      let crust: Crust | undefined;
      if (crustRes.ok) {
        crust = crustRes.value;
      } else if (isGiant && crustRes.error.kind === 'nothing-there') {
        crust = undefined;
      } else if (body.make !== 'sea' && (crustRes.error.kind === 'nothing-there' || crustRes.error.kind === 'part-not-in-yet')) {
        crust = undefined;
      } else {
        return crustRes;
      }

      let climate: Climate | undefined;
      if (!isGiant && body.air > 0) {
        const climateFace = await take('climate');
        if (!climateFace.ok) return climateFace;
        const climRes = await climateFace.value.of(bodyAsked);
        if (!climRes.ok) return climRes;
        climate = climRes.value;
      }

      const profileCellM = Math.max(50e3, body.radius / 25);
      const crustAt = crust
        ? (dir: readonly [number, number, number]): CrustPlace | undefined => {
            const sampled = crust.at({ direction: [dir[0], dir[1], dir[2]], cellM: profileCellM });
            return sampled.ok ? sampled.value : undefined;
          }
        : undefined;

      const built = buildWorldProfile({ system, body, moment: asked.moment, crustAt, hostMagnetism, past: crust?.surface?.past });
      if (!built.ok) {
        return failed({ kind: 'nothing-there', address: asked.address, what: `world before formation (${built.error.ageGyr.toFixed(3)} Gyr)` });
      }
      const profile = built.value;

      function atDepth(spot: Spot, depthShare: number): Result<PlaceMatterRecord, AnswerFault> {
        const length = len(spot.direction);
        if (!(length > 0 && Number.isFinite(length) && Number.isFinite(spot.cellM) && spot.cellM > 0)) {
          return failed({ kind: 'outside-law', law: 'minerals', says: 'Give a finite direction and a positive cell size in metres' });
        }
        const dir = unit(spot.direction, length);
        const cleanSpot: Spot = { ...spot, direction: dir };

        let crustHere: CrustPlace | undefined;
        if (crust) {
          const c = crust.at(cleanSpot);
          if (c.ok) crustHere = c.value;
          else if (c.error.kind !== 'nothing-there') return c;
        }

        let temperatureK = isGiant ? profile.warmthK : radiativeWarmthK(profile.warmthK, dir);
        let rainMYr = 0;
        let runoffMYr = 0;
        if (climate) {
          const cl = climate.at(cleanSpot);
          if (!cl.ok) return cl;
          temperatureK = cl.value.annualMeanKelvin;
          rainMYr = cl.value.annualRainMYr;
          runoffMYr = cl.value.annualRunoffMYr;
        }

        const { dipoleSurfaceT, magneticLatRad, windDensityCm3 } = doseHandoffAtPlace(field, wind, dir);
        const sampled = placeMatter(profile, {
          dir,
          cellM: spot.cellM,
          depthShare,
          elevationM: spot.heightM,
          crust: crustHere,
          temperatureK,
          rainMYr,
          runoffMYr,
          dipoleSurfaceT,
          magneticLatRad,
          windDensityCm3,
          ...hostMagnetism?.beltDoseSvYr !== undefined && { hostBeltDoseSvYr: hostMagnetism.beltDoseSvYr },
        });
        return sampled.ok ? sampled : failed(placeFault(sampled.error));
      }
      const minerals = { bodyId: body.id, radiusM: body.radius, profile, at: (spot: Spot) => atDepth(spot, 0), atDepth };
      return succeeded({ ...minerals, ...mineralReservesAt(bodyAsked, { galaxy, star, body: bodyId }, crust?.surface, climate, minerals) });
    },
  };
}

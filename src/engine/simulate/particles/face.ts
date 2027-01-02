import { len, scale, unit, type Vector3 } from '../../../core/math/vec';
import { particleAir } from './flight/air';
import { byName } from '../../../core/random/chain';
import { failed, succeeded } from '../../../core/result';
import { standingWater, weatherSurfaceM } from '../../../makers/shared/particles/cover';
import { bornIn, inParticleFrame, type BirthSite } from '../../../makers/shared/particles/birth';
import type { ParticleReading, ParticleSpot, Particles, Strike } from '../../../makers/shared/particles/gives';
import type { ParticleSourceRecord } from '../../../makers/shared/particles/types';
import { PARTICLE_DESIGNS } from '../../../makers/shared/particles/designs';
import { settledMatterAt } from '../../../makers/shared/particles/settled';
import type { Answer, AnswerFault, Faces, Take } from '../../../universe/address/faces';
import { validMoment } from '../../../universe/time/clock';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { atPlace } from '../../run/fields/addressed';
import { cellMiddle, cellsRound, MOST_CELLS } from '../../run/things/place';
import { coma } from './coma';
import { fallsAt } from './flight/fall';
import { burstsAt, shoreTileAt } from './flight/burst';
import { BoundedMap } from '../../../core/memory/cache';
import { heard } from '../../../core/workers/spawn';
import type { Waters } from '../../../makers/land/waters/gives';
import type { ShoreMap } from '../../../makers/land/waters/shore/solve';

const missing = (what: string): Answer<never> => failed({ kind: 'part-not-in-yet', what });
const invalid = (says: string): Answer<never> => failed({ kind: 'outside-law', law: 'particle sources', says });

// source: OURS, no shore is asked for the spray of its walls where the sea is deeper than this
const WALL_DEPTH_M = 25;

type Read = NonNullable<Particles['at']>;
function sampled(read: Read): Answer<Particles> {
  const at: Read = (spot, reachM, strike) => {
    const length = len(spot.direction);
    if (!(length > 0 && Number.isFinite(length) && Number.isFinite(spot.heightM ?? 0) && Number.isFinite(spot.cellM)
        && spot.cellM > 0 && Number.isFinite(reachM) && reachM >= 0))
      return invalid('Give a direction, finite height, positive cell width and nonnegative reach in metres.');
    if ((2 * reachM / spot.cellM) ** 2 > MOST_CELLS) return invalid('Ask for a smaller radius or wider cells.');
    return read({ ...spot, direction: unit(spot.direction, length) }, reachM, strike);
  };
  return succeeded({ at, sources(spot, reachM) {
    const answer = at(spot, reachM);
    if (!answer.ok) return answer;
    const { sources, gaps } = answer.value;
    return !sources.length && gaps.length ? failed(gaps[0]!) : succeeded(sources);
  } });
}

export function particlesFrom(take: Take, seed: number): Faces['particles'] {
  const shores = new BoundedMap<string, { map?: ShoreMap; asked?: Waters }>(32);
  return { async of(asked): Promise<Answer<Particles>> {
    const parsed = placeParts(asked.address);
    if (!parsed.ok || !parsed.value.body) return failed({ kind: 'nothing-there', address: asked.address, what: 'a body emitting particles' });
    const { galaxy, star, body } = parsed.value;
    const place = { galaxy, star, body }, address = placeKey(place), bodySeed = byName(seed, 'body', address);
    function patches({ direction, cellM }: ParticleSpot, reachM: number, radiusM: number, gravity: number) {
      const cells = cellsRound({ body: place.body, frame: address, radiusM, gravity, seed: bodySeed,
        eyeM: scale(direction, radiusM) }, cellM, Math.max(reachM, cellM / 2));
      return cells.map(cell => {
        const [face, i, j] = cell.at, ground = { face, i, j, level: cell.level };
        const dir: Vector3 = [...cellMiddle(cell, radiusM).dir];
        return { ground, dir, widthM: 2 * radiusM / 2 ** cell.level };
      });
    }
    function shoreOf(waters: Waters, dir: Vector3, radiusM: number): ShoreMap | undefined {
      const tile = shoreTileAt(dir, radiusM), held = shores.getOrMake(placeKey({ ...place, ground: tile }), () => ({}));
      if (waters.shoreAt && held.asked !== waters) {
        held.asked = waters;
        heard(waters.shoreAt(tile).then(answer => { if (answer.ok) held.map = answer.value; }), 'A shore for its spray');
      }
      return held.map;
    }
    const small = await atPlace(take, 'small-bodies', asked);
    if (small.ok && small.value.comets.includes(body)) {
      const state = small.value.comet(body);
      if (!state.ok) return state;
      const activity = small.value.activity(body);
      if (!activity.ok) return activity;
      return sampled((spot, reachM, strike) => {
        if (strike) return missing('contact on a comet nucleus');
        const sources: ParticleSourceRecord[] = [];
        for (const { ground, dir, widthM } of patches(spot, reachM, state.value.radiusM, 0)) {
          const layer = Math.floor((spot.heightM ?? 0) / widthM);
          const heightM = layer * widthM;
          if (state.value.radiusM + heightM <= 0) return invalid('Give a sampling point outside the comet centre.');
          const patch = { ...place, ground, thing: 'coma ' + layer };
          sources.push(...coma(state.value, activity.value, patch, { direction: dir, heightM, cellM: widthM }));
        }
        return succeeded({ sources, gaps: [], settled: [] });
      });
    }
    const weather = await atPlace(take, 'weather', asked);
    if (!weather.ok && !(weather.error.kind === 'nothing-there' && weather.error.what === 'an atmosphere')) return weather;
    const waters = weather.ok ? await atPlace(take, 'waters', asked) : undefined;
    if (waters?.ok) await waters.value.swellsSoon?.();
    const crust = await atPlace(take, 'crust', asked);
    const recipe = crust.ok ? crust.value.surface : undefined;
    return sampled((spot: ParticleSpot, reachM: number, strike?: Strike): Answer<ParticleReading> => {
      const radiusM = recipe?.radiusM ?? spot.radiusM;
      const gravityMS2 = recipe?.land.gravity ?? spot.gravityMS2;
      const molarKgMol = recipe?.weathering.mu ?? spot.molarKgMol;
      if (radiusM === undefined || gravityMS2 === undefined) return crust.ok ? missing('radius and gravity from the crust') : crust;
      if (!(radiusM > 0 && gravityMS2 > 0 && Number.isFinite(radiusM + gravityMS2))) return invalid('Supply a positive body radius and surface gravity.');
      const { cellM } = spot;
      const airAt = weather.ok ? particleAir(weather.value, gravityMS2, molarKgMol) : undefined;
      const gaps: AnswerFault[] = [];
      if (!small.ok) gaps.push(small.error);
      if (!crust.ok) gaps.push(crust.error);
      const { contact } = spot;
      if (contact && !contact.ok) gaps.push(contact.error);
      const sources: ParticleSourceRecord[] = [], settled = [];
      if (strike && (!validMoment(String(strike.moment)) || !(strike.durationS > 0 && strike.radiusM >= 0 &&
          Number.isFinite(strike.durationS + strike.radiusM) && strike.fromM.every(Number.isFinite) && strike.wayM.every(Number.isFinite))))
        return invalid('Give a finite strike path, nonnegative radius, clock date and positive duration.');
      if (strike && strike.moment <= asked.moment) {
        if (!contact) return missing('a contact sweep for this strike');
        if (!contact.ok) return contact;
        const patch = contact.value.sweep([...strike.fromM], [...strike.wayM], strike.radiusM);
        if (!patch.ok) return patch;
        const hit = patch.value;
        if (hit && len(hit.atM) > 0) {
          const up = unit(hit.atM);
          const air = airAt?.(up, cellM);
          if (air && !air.ok) return air;
          const wind = air ? air.value.wind : { referenceWindMps: [0, 0, 0] as const, gustAmplitudeMps: 0, roughnessLengthM: 0 };
          for (const design of Object.values(PARTICLE_DESIGNS)) {
            if (design.causes.birth !== 'strike') continue;
            const source = bornIn({
              place: { ...place, thing: ['impact', encodeURIComponent(hit.stuffId), ...hit.atM, strike.moment].join(' ') },
              anchor: { direction: up, radiusM: len(hit.atM) }, widthM: cellM, gravityMS2, seed: bodySeed,
              fluidDensityKgM3: air ? air.value.fluidDensityKgM3 : 0, wind,
              surface: { groundHeightAtOriginM: 0, groundSlopeX: 0, groundSlopeY: 0, waterLevelM: null },
            }, design, 0, cellM, 0, 1);
            if (!source) continue;
            const ejecta = { ...source, epoch: strike.moment, durationS: strike.durationS };
            sources.push(ejecta);
            settled.push(settledMatterAt(ejecta, asked.moment, { ambientTemperatureK: air?.value.air.temperatureK }));
          }
        }
      }
      if (!airAt || !waters) return succeeded({ sources, gaps, settled });
      if (!waters.ok) {
        if (!sources.length) return waters;
        return succeeded({ sources, settled, gaps: [...gaps, waters.error] });
      }
      let groundRateMmH: number | undefined, flashRatePerKm2H: number | undefined;
      let floodOffsetM: number | undefined, poolDepthM: number | undefined;
      for (const { ground, dir, widthM } of patches(spot, reachM, radiusM, gravityMS2)) {
        const here = { direction: dir, cellM: widthM };
        const found = waters.value.at(here);
        if (!found.ok) return found;
        const water = found.value, wet = water.surfacePresent;
        const surfaceM = weatherSurfaceM(water);
        const heightM = (spot.heightM ?? surfaceM) - surfaceM;
        const local = airAt(dir, widthM);
        if (!local.ok) return local;
        const { air, wind, fluidDensityKgM3 } = local.value;
        const { sky } = air;
        const rock = crust.ok ? crust.value.at(here) : crust;
        if (crust.ok && !rock.ok) return rock;
        const nearVent = rock.ok && rock.value.nearVent;
        if (nearVent && water.liquid !== 'lava') gaps.push({ kind: 'part-not-in-yet', what: 'dated eruption and melt temperature at a vent' });
        const anchor = { direction: dir, radiusM: radiusM + (water.figureRiseM ?? 0) + surfaceM };
        let groundHeightAtOriginM = water.bedHeightM - surfaceM, groundSlopeX = 0, groundSlopeY = 0;
        if (contact?.ok && !wet) {
          const sweep = contact.value.sweep(scale(dir, anchor.radiusM + widthM), scale(dir, -2 * widthM), 0);
          if (!sweep.ok) return sweep;
          if (sweep.value) {
            const [x, y, up] = inParticleFrame(dir, sweep.value.normal);
            if (up > 0) {
              groundHeightAtOriginM = len(sweep.value.atM) - anchor.radiusM;
              groundSlopeX = -x / up;
              groundSlopeY = -y / up;
            }
          }
        }
        const site: BirthSite = {
          place: { ...place, ground }, anchor, figureRiseM: water.figureRiseM ?? 0, widthM, gravityMS2, fluidDensityKgM3, seed: bodySeed,
          wind,
          surface: { groundHeightAtOriginM, groundSlopeX, groundSlopeY, waterLevelM: wet ? 0 : null },
        };
        const made = fallsAt(site, air, water, nearVent, heightM, reachM, altitudeM => airAt(dir, widthM, altitudeM), gaps);
        if (!made.ok) return made;
        sources.push(...made.value);
        const shore = wet && water.depthM < WALL_DEPTH_M ? shoreOf(waters.value, dir, radiusM) : undefined;
        if (shore) sources.push(...burstsAt(site, shore, water.column.densityKgM3, asked.moment));
        if (groundRateMmH === undefined) {
          groundRateMmH = sky.precipitation.groundRateMmH;
          flashRatePerKm2H = sky.storm.flashRatePerKm2H;
          ({ floodOffsetM, poolDepthM } = standingWater(water));
        }
      }
      return succeeded({ sources, gaps, settled, groundRateMmH, flashRatePerKm2H, floodOffsetM, poolDepthM });
    });
  } };
}

import { add, scale, unit } from '../../../../core/math/vec';
import { byName, draw } from '../../../../core/random/chain';
import { failed, succeeded } from '../../../../core/result';
import type { Answer, AnswerFault, PlaceAsked, Spot, Take } from '../../../../universe/address/faces';
import { placeKey, placeParts, type PlaceKey, type PlaceParts } from '../../../../universe/address/place-key';
import { NONE, type Common } from '../../../../universe/common';
import { places } from '../../../../universe/systems/orbits/orbit';
import { bodyOf, ownSeed, stars, type Body, type StarSystem } from '../../../../universe/systems/record';
import { steps, window, words, type Moment } from '../../../../universe/time/clock';
import type { AuroralOval } from '../../../cosmos/magnetism/records';
import type { WeatherSample } from '../../../land/weather/sky/column';
import {
  FUEL_PROFILES,
  ashPlumeLitFromBelowEmitter,
  buildFireEmitters,
  lavaEmittersFromEruption,
  lavaFissureEmitter,
  lavaFlowEmitter,
  lavaFountainEmitter,
  lavaLakeEmitter,
  lavaTubeSkylightEmitter,
  magmaWorldPatchEmitter,
  pillowLavaEmitter,
} from '../../fire';
import { livingLightEmittersAt, starLifeLightEmitters } from '../../../life/light';
import {
  brownDwarfEmitter,
  candleEmitter,
  decayInIceEmitter,
  directedBeamEmitter,
  engineNozzleEmitter,
  fluorescentMineralEmitter,
  forgeOrKilnEmitter,
  hotGiantNightsideEmitter,
  hydrothermalVentEmitter,
  isEmitterRecord,
  litWindowOrStreetEmitter,
  neonTubeEmitter,
  oilLanternEmitter,
  radiatorEmitter,
  reactorCerenkovEmitter,
  reentryPlasmaEmitter,
  screenEmitter,
  shockedStoneEmitter,
  sulphurFlameEmitter,
  warmWasteEmitter,
  weldingEmitter,
  type EmitterDrivers,
  type EmitterRecord,
} from '../adapters/emit';
import type { LampFeed } from '../gives';
import type { Vec3 } from '../records';
import type { CandidateLightSource } from '../sources/records';
import { extractHotBodies, type HotThingRecord } from './doctor';

export interface PlacedEmitter {
  readonly record: EmitterRecord;
  readonly positionAt: Vec3;
  readonly radiusM?: number;
  readonly drivers?: EmitterDrivers;
}

export interface GlowFeedNote {
  readonly face: string;
  readonly state: 'read' | 'off' | 'not-in-yet' | 'nothing-there';
  readonly says: string;
}

export interface GatheredWorldGlow {
  readonly address: PlaceKey;
  readonly moment: Moment;
  readonly emitters: readonly PlacedEmitter[];
  readonly systemEmitters: readonly PlacedEmitter[];
  readonly directCandidates: readonly CandidateLightSource[];
  readonly notes: readonly GlowFeedNote[];
  readonly hotThings: readonly HotThingRecord[];
}

export interface WeatherSampleLampsInput {
  readonly address: string;
  readonly seed: number;
  readonly direction: Vec3;
  readonly areaM2: number;
  readonly radiusM: number;
  readonly heightM: number;
  readonly sample: WeatherSample;
  readonly o2Share: number;
  readonly co2Share?: number;
  readonly oval?: AuroralOval;
  readonly volcanic?: { readonly vei: number; readonly plumeHeightM: number; readonly ashOpticalDepthV: number };
}

export interface GatherGlowOptions {
  readonly spot: Spot;
  readonly how?: Common;
  readonly feeds?: readonly LampFeed[];
  readonly swimmerDisturbance01?: number;
  readonly inCave?: boolean;
  readonly includeSpace?: boolean;
  readonly weatherFromSample?: (input: WeatherSampleLampsInput) => readonly PlacedEmitter[];
}

const ICY_ROCKS = new Set(['polar-ice', 'blueIce', 'seaIce', 'oldIce', 'snow', 'oldSnow']);
const FLUORESCENT_ROCKS = new Set(['evaporite-basin', 'continental-granite', 'granite', 'limestone', 'salt']);

function noteFault(face: string, fault: AnswerFault): GlowFeedNote {
  if (fault.kind === 'off') return { face, state: 'off', says: `${face} is off (${fault.giver})` };
  if (fault.kind === 'part-not-in-yet') return { face, state: 'not-in-yet', says: `not in yet: ${fault.what}` };
  if (fault.kind === 'nothing-there') return { face, state: 'nothing-there', says: `nothing there: ${fault.what}` };
  return { face, state: 'not-in-yet', says: fault.kind };
}

function spaceEmittersForSystem(
  systemAddress: PlaceKey,
  system: StarSystem,
  moment: Moment,
): { readonly emitters: PlacedEmitter[]; readonly hotThings: HotThingRecord[] } {
  const parsed = placeParts(systemAddress);
  const parts = parsed.ok ? parsed.value : { galaxy: '0/0/0/0/0' };
  const posMap = places(system, moment);
  const emitters: PlacedEmitter[] = [];
  const auditedBodies = system.bodies.filter(body => !((body.kind === 'star' || body.make === 'star') && body.temperature >= 2400));
  const hotThings = extractHotBodies({ galaxy: parts.galaxy, star: parts.star }, auditedBodies);

  for (const body of auditedBodies) {
    const addr = placeKey({ galaxy: parts.galaxy, star: parts.star, body: body.id });
    const at = posMap.get(body.id) ?? [0, 0, 0];
    const seed = ownSeed(system, body);

    if ((body.kind === 'star' || body.make === 'star') && body.temperature > 0 && body.temperature < 2400 && !body.gone) {
      emitters.push({
        record: brownDwarfEmitter({ address: addr, radiusM: body.radius, temperatureK: body.temperature, seed }),
        positionAt: at,
        radiusM: body.radius,
      });
    } else if ((body.make === 'giant' || body.make === 'neptune' || body.make === 'cloud') && body.warmth > 700) {
      const nightK = Math.max(700, 0.85 * body.warmth);
      emitters.push({
        record: hotGiantNightsideEmitter({ address: addr, radiusM: body.radius, nightTemperatureK: nightK, seed }),
        positionAt: at,
        radiusM: body.radius,
      });
    } else if (body.warmth > 700 || ((body.make === 'rock' || body.make === 'soot') && (body.tide ?? 0) > 50)) {
      const magma = magmaWorldPatchEmitter({
        address: addr,
        seed,
        areaM2: 4 * Math.PI * body.radius * body.radius,
        startMoment: moment - steps(3600),
        eruptK: Math.max(1450, body.warmth),
        ambientK: Math.max(300, body.warmth * 0.7),
      }, moment);
      if (magma.ok) {
        emitters.push({ record: magma.value, positionAt: at, radiusM: body.radius });
      }
    }
  }

  return { emitters, hotThings };
}

export interface CrustSpotInput {
  readonly parts: PlaceParts;
  readonly seed: number;
  readonly direction: Vec3;
  readonly normal: Vec3;
  readonly surfacePos: Vec3;
  readonly heightM: number;
  readonly cellAreaM2: number;
  readonly moment: Moment;
  readonly ambientK: number;
  readonly o2Share: number;
  readonly nearVent: boolean;
  readonly heatWm2: number;
  readonly edge: string;
}

export interface CrustSpotResult {
  readonly emitters: readonly PlacedEmitter[];
  readonly hotThings: readonly HotThingRecord[];
  readonly volcanic?: WeatherSampleLampsInput['volcanic'];
}

export function crustEmittersAt(input: CrustSpotInput): CrustSpotResult {
  const { parts, seed, direction, normal, surfacePos, heightM, cellAreaM2, moment, ambientK, o2Share, nearVent, heatWm2, edge } = input;
  const emitters: PlacedEmitter[] = [];
  const hotThings: HotThingRecord[] = [];
  let volcanic: WeatherSampleLampsInput['volcanic'];

  if (nearVent || heatWm2 > 2.0) {
    if (heightM < -20) {
      const ventId = placeKey({ ...parts, thing: 'hydrothermal-vent' });
      emitters.push({
        record: hydrothermalVentEmitter({
          address: ventId,
          seed,
          areaM2: Math.min(25, Math.max(0.5, cellAreaM2 * 0.001)),
          thicknessM: Math.min(10, Math.abs(heightM)),
          normal,
        }),
        positionAt: surfacePos,
      });
      if (heatWm2 > 5) {
        const pillowId = placeKey({ ...parts, thing: 'pillow-lava' });
        const pillow = pillowLavaEmitter({
          address: pillowId,
          seed: seed ^ 7,
          areaM2: Math.min(400, cellAreaM2 * 0.02),
          startMoment: moment - steps(600),
          waterDepthM: Math.abs(heightM),
          normal,
        }, moment);
        if (pillow.ok) {
          emitters.push({ record: pillow.value, positionAt: surfacePos });
          hotThings.push({ address: pillowId, name: 'Underwater pillow lava', temperatureK: 1400, source: 'crust nearVent' });
        }
      }
    } else {
      const ventSeed = byName(seed, 'place', `${Math.round(direction[0] * 1e3)}:${Math.round(direction[1] * 1e3)}:${Math.round(direction[2] * 1e3)}`);
      const win = window(moment, steps(30 * 86400));
      const [lo, hi] = words(win.number);
      const activeDraw = draw(ventSeed ^ lo ^ hi, 'crust.eruption');
      const eruptStart = win.number * steps(30 * 86400);
      const lavaAreaM2 = Math.min(cellAreaM2 * 0.25, Math.max(40, heatWm2 * 80));
      const lavaId = placeKey({ ...parts, thing: 'volcanic-lava' });

      if (heatWm2 > 12) {
        const erupted = lavaEmittersFromEruption({
          id: lavaId,
          address: lavaId,
          seed: ventSeed,
          start: eruptStart,
          end: eruptStart + steps(2 * 86400),
          vei: Math.min(5, Math.max(1, Math.round(Math.log2(heatWm2)))),
          ambientK,
          normal,
        }, moment);
        if (erupted.ok) {
          for (const [idx, rec] of erupted.value.entries()) {
            const canonical = idx === 0 ? lavaId : placeKey({ ...parts, thing: 'volcanic-ash-plume' });
            emitters.push({
              record: { ...rec, id: canonical, address: canonical },
              positionAt: idx === 0 ? surfacePos : add(surfacePos, direction, 1500),
            });
          }
          if (erupted.value.length) {
            hotThings.push({ address: lavaId, name: erupted.value[0]!.label ?? 'Volcanic eruption', temperatureK: 1440, source: 'crust nearVent' });
            volcanic = { vei: 3, plumeHeightM: 3500, ashOpticalDepthV: 2.5 };
          }
        }
      } else {
        const made = activeDraw < 0.2
          ? lavaFountainEmitter({ address: lavaId, seed: ventSeed, areaM2: lavaAreaM2, startMoment: eruptStart, ambientK, normal }, moment)
          : activeDraw < 0.4
            ? lavaFissureEmitter({ address: lavaId, seed: ventSeed, areaM2: lavaAreaM2, startMoment: eruptStart, ambientK, normal }, moment)
            : activeDraw < 0.65
              ? lavaLakeEmitter({ address: lavaId, seed: ventSeed, areaM2: lavaAreaM2, startMoment: eruptStart, ambientK, normal }, moment)
              : activeDraw < 0.85
                ? lavaFlowEmitter({ address: lavaId, seed: ventSeed, areaM2: lavaAreaM2, startMoment: eruptStart, ambientK, normal }, moment)
                : lavaTubeSkylightEmitter({ address: lavaId, seed: ventSeed, areaM2: Math.min(40, lavaAreaM2), startMoment: eruptStart, ambientK, normal }, moment);
        if (made.ok) {
          emitters.push({ record: made.value, positionAt: surfacePos });
          hotThings.push({ address: lavaId, name: made.value.label ?? 'Volcanic lava', temperatureK: 1420, source: 'crust nearVent' });
        }
        if (activeDraw < 0.4) {
          const plume = ashPlumeLitFromBelowEmitter({ address: lavaId, seed: ventSeed, areaM2: lavaAreaM2, startMoment: eruptStart, ambientK, normal }, moment);
          if (plume.ok) {
            const plumeId = placeKey({ ...parts, thing: 'volcanic-ash-plume' });
            emitters.push({ record: { ...plume.value, id: plumeId, address: plumeId }, positionAt: add(surfacePos, direction, 1500) });
          }
          volcanic = { vei: 2, plumeHeightM: 2000, ashOpticalDepthV: 1.8 };
        }
      }

      if (heatWm2 > 4 && o2Share > 0.05) {
        const sulphurId = placeKey({ ...parts, thing: 'sulphur-vent' });
        emitters.push({
          record: sulphurFlameEmitter({ address: sulphurId, seed: ventSeed ^ 3, areaM2: Math.min(8, lavaAreaM2 * 0.05), normal }),
          positionAt: surfacePos,
        });
      }
    }
  } else if (edge !== 'interior' && heatWm2 > 1.2 && heightM >= 0) {
    const shockId = placeKey({ ...parts, thing: 'shocked-stone' });
    emitters.push({
      record: shockedStoneEmitter({ address: shockId, seed: seed ^ 13, areaM2: 0.05, normal }),
      positionAt: surfacePos,
    });
  }

  return { emitters, hotThings, volcanic };
}

export async function gatherWorldGlow(
  take: Take,
  asked: PlaceAsked,
  options: GatherGlowOptions,
): Promise<Answer<GatheredWorldGlow>> {
  const parsed = placeParts(asked.address);
  if (!parsed.ok || placeKey(parsed.value) !== asked.address) {
    return failed({ kind: 'outside-law', law: 'Light', says: 'Give a canonical world address to gather local glow sources.' });
  }
  const parts = parsed.value;
  const bodyId = parts.body;
  if (!bodyId) {
    return failed({ kind: 'outside-law', law: 'Light', says: 'Give a canonical world address to gather local glow sources.' });
  }

  const requested = options.feeds ? new Set(options.feeds) : null;
  const wantFire = !requested || requested.has('fire');
  const wantWeather = !requested || requested.has('weather');
  const wantLife = !requested || requested.has('life');
  const wantPeoples = !requested || requested.has('networks');
  const wantWorks = !requested || requested.has('works');

  const how = options.how ?? NONE;
  const spot = options.spot;
  const dir = unit(spot.direction);
  const cellAreaM2 = Math.max(1, spot.cellM * spot.cellM);
  const emitters: PlacedEmitter[] = [];
  const systemEmitters: PlacedEmitter[] = [];
  const directCandidates: CandidateLightSource[] = [];
  const notes: GlowFeedNote[] = [];
  const hotThings: HotThingRecord[] = [];

  const starAddress = placeKey({ galaxy: parts.galaxy, star: parts.star });
  const worldAsked: PlaceAsked = { ...asked, address: placeKey({ galaxy: parts.galaxy, star: parts.star, body: bodyId }) };
  let radiusM = 6.371e6;
  let worldSeed = 1;
  let o2Share = 0;
  let co2Share = 0;
  let worldBody: Body | undefined;
  let system: StarSystem | undefined;

  const agesFace = await take('ages');
  if (agesFace.ok) {
    const dated = await agesFace.value.of({ address: starAddress, moment: asked.moment });
    if (dated.ok && dated.value.system) {
      system = dated.value.system.system;
      worldBody = bodyOf(system, bodyId);
      if (worldBody) {
        radiusM = worldBody.radius;
        worldSeed = ownSeed(system, worldBody);
        o2Share = worldBody.mix?.gases.o2 ?? 0;
        co2Share = worldBody.mix?.gases.co2 ?? 0;
      }
      if (options.includeSpace) {
        const space = spaceEmittersForSystem(starAddress, system, asked.moment);
        systemEmitters.push(...space.emitters);
        hotThings.push(...space.hotThings);
      }
      notes.push({ face: 'ages', state: 'read', says: 'Read system and world record from ages' });
    } else if (!dated.ok) {
      notes.push(noteFault('ages', dated.error));
    }
  } else {
    notes.push(noteFault('ages', agesFace.error));
  }

  let heightM = spot.heightM ?? 0, riseM = 0;
  let normal: Vec3 = dir;
  let rockId = '';
  const groundFace = await take('ground');
  if (groundFace.ok) {
    const gOpened = await groundFace.value.of(worldAsked);
    if (gOpened.ok) {
      radiusM = gOpened.value.radiusM;
      const gAt = gOpened.value.at(spot);
      if (gAt.ok) {
        heightM = gAt.value.reliefM;
        riseM = gAt.value.figureRiseM;
        normal = [...gAt.value.normal];
        rockId = gAt.value.rockId;
        notes.push({ face: 'ground', state: 'read', says: `Ground rock ${rockId} at ${Math.round(heightM)} m` });
      } else {
        notes.push(noteFault('ground', gAt.error));
      }
    } else {
      notes.push(noteFault('ground', gOpened.error));
    }
  } else {
    notes.push(noteFault('ground', groundFace.error));
  }

  const surfacePos = scale(dir, radiusM + riseM + heightM);
  let weatherSample: WeatherSample | undefined;
  let weatherFault: AnswerFault | undefined;
  let oval: AuroralOval | undefined;

  const magFace = await take('magnetism');
  if (magFace.ok) {
    const mOpened = await magFace.value.of(worldAsked);
    if (mOpened.ok && mOpened.value.kind === 'world') {
      oval = mOpened.value.oval;
      notes.push({ face: 'magnetism', state: 'read', says: `Aurora ${oval.present ? oval.kind : 'none'}` });
    } else if (!mOpened.ok) {
      notes.push(noteFault('magnetism', mOpened.error));
    }
  } else {
    notes.push(noteFault('magnetism', magFace.error));
  }

  let volcanicContext: WeatherSampleLampsInput['volcanic'];
  let crustFault: AnswerFault | undefined;
  let crustRead = false;
  let weatherLampsRead = false;

  const weatherFace = await take('weather');
  if (weatherFace.ok) {
    const wOpened = await weatherFace.value.of(worldAsked);
    if (wOpened.ok) {
      const wSpot = { ...spot, heightM: Math.max(0, heightM) };
      const wAt = wOpened.value.at(wSpot, undefined, wantWeather || wantFire ? 'lightning' : undefined);
      if (wAt.ok) {
        weatherSample = wAt.value;
        const rainMmH = wAt.value.sky.precipitation.groundRateMmH;
        const strokeCount = wAt.value.strokes?.filter(s => s.relativeLight > 0).length ?? 0;
        notes.push({
          face: 'weather',
          state: 'read',
          says: `Surface ${Math.round(wAt.value.surfaceTemperatureK)} K, wind ${wAt.value.wind.speed10mMS.toFixed(1)} m/s, rain ${rainMmH.toFixed(1)} mm/h, strokes=${strokeCount}`,
        });
      } else {
        weatherFault = wAt.error;
        notes.push(noteFault('weather', wAt.error));
      }
      if (wantWeather && wOpened.value.lamps) {
        const fromFace = wOpened.value.lamps(wSpot, { seed: worldSeed, o2Share, co2Share, oval });
        if (fromFace.ok) {
          weatherLampsRead = true;
          for (const candidate of fromFace.value) {
            if (typeof candidate.address !== 'string' && isEmitterRecord(candidate.address) && typeof candidate.positionAt !== 'function') {
              emitters.push({ record: candidate.address, positionAt: candidate.positionAt, radiusM: candidate.emittingRadiusM });
            } else {
              directCandidates.push(candidate);
            }
          }
        } else {
          weatherFault = fromFace.error;
          notes.push(noteFault('weather', fromFace.error));
        }
      }
    } else {
      weatherFault = wOpened.error;
      notes.push(noteFault('weather', wOpened.error));
    }
  } else {
    weatherFault = weatherFace.error;
    notes.push(noteFault('weather', weatherFace.error));
  }

  if (requested?.has('weather') && !weatherSample && !weatherLampsRead && weatherFault) {
    return failed(weatherFault);
  }

  const ambientK = weatherSample?.surfaceTemperatureK ?? worldBody?.warmth ?? 288;
  if (wantFire) {
    const crustFace = await take('crust');
    if (crustFace.ok) {
      const cOpened = await crustFace.value.of(worldAsked);
      if (cOpened.ok) {
        const cAt = cOpened.value.at(spot);
        if (cAt.ok) {
          crustRead = true;
          const { nearVent, heatWm2, edge } = cAt.value;
          notes.push({ face: 'crust', state: 'read', says: `Crust edge ${edge}, heat ${heatWm2.toFixed(2)} W/m^2, vent=${nearVent}` });
          const fromCrust = crustEmittersAt({
            parts,
            seed: worldSeed,
            direction: dir,
            normal,
            surfacePos,
            heightM,
            cellAreaM2,
            moment: asked.moment,
            ambientK,
            o2Share,
            nearVent,
            heatWm2,
            edge,
          });
          emitters.push(...fromCrust.emitters);
          hotThings.push(...fromCrust.hotThings);
          if (fromCrust.volcanic) volcanicContext = fromCrust.volcanic;
        } else {
          crustFault = cAt.error;
          notes.push(noteFault('crust', cAt.error));
        }
      } else {
        crustFault = cOpened.error;
        notes.push(noteFault('crust', cOpened.error));
      }
    } else {
      crustFault = crustFace.error;
      notes.push(noteFault('crust', crustFace.error));
    }

    if (ICY_ROCKS.has(rockId) && oval?.present) {
      const iceId = placeKey({ ...parts, thing: 'radiolytic-ice' });
      emitters.push({
        record: decayInIceEmitter({ address: iceId, seed: worldSeed ^ 29, areaM2: Math.min(cellAreaM2, 100), temperatureK: ambientK, normal }),
        positionAt: surfacePos,
      });
    }
    if (FLUORESCENT_ROCKS.has(rockId) && (weatherSample?.solarElevationDeg ?? -10) > 5) {
      const uvId = placeKey({ ...parts, thing: 'uv-mineral' });
      emitters.push({
        record: fluorescentMineralEmitter({ address: uvId, seed: worldSeed ^ 31, areaM2: Math.min(cellAreaM2 * 0.005, 5), uvIrradianceWm2: 8, temperatureK: ambientK, normal }),
        positionAt: surfacePos,
      });
    }
  }

  if (wantWeather && weatherSample && !weatherLampsRead && options.weatherFromSample) {
    emitters.push(...options.weatherFromSample({
      address: worldAsked.address,
      seed: worldSeed,
      direction: dir,
      areaM2: cellAreaM2,
      radiusM,
      heightM: riseM + Math.max(0, heightM),
      sample: weatherSample,
      o2Share,
      co2Share,
      oval,
      volcanic: volcanicContext,
    }));
  }

  let lifeFault: AnswerFault | undefined;
  let lifeRead = false;
  if (wantLife || wantFire) {
    const lifeFace = await take('life');
    if (lifeFace.ok) {
      const lOpened = await lifeFace.value.of(worldAsked);
      if (lOpened.ok) {
        const web = lOpened.value.web(spot);
        if (web.ok) {
          lifeRead = true;
          const solarDeg = weatherSample?.solarElevationDeg ?? -15;
          const windMS = weatherSample?.wind.speed10mMS ?? 3;
          let livingCount = 0;

          if (wantLife) {
            const living = livingLightEmittersAt({
              address: worldAsked.address,
              seed: worldSeed,
              web: web.value,
              areaM2: cellAreaM2,
              windMS,
              solarElevationDeg: solarDeg,
              temperatureK: ambientK,
              swimmerDisturbance01: options.swimmerDisturbance01,
              inCave: options.inCave,
              imaginedEnabled: how.imagined > 0,
              normal,
            });
            livingCount = living.length;
            for (const rec of living) {
              const tag = rec.id.split('/').at(-1) ?? 'living-glow';
              const canonical = placeKey({ ...parts, thing: tag });
              emitters.push({ record: { ...rec, id: canonical, address: canonical }, positionAt: surfacePos });
            }
          }

          if (wantFire && weatherSample) {
            const dry = web.value.place.dry;
            const rainMmH = weatherSample.sky.precipitation.groundRateMmH;
            if (dry) {
              // source: a tenth of a living body is carbon, nearly half of a tree's (Bar-On, Phillips & Milo 2018)
              const livingKgCM2 = web.value.species.reduce(
                (sum, sp) => sum + (sp.biomassKgKm2 / 1e6) * (sp.record.role === 'producer' && sp.record.body.heightM.value > 0.3 ? 0.45 : 0.1),
                0,
              );
              const fuelProfile = web.value.cover.heightM >= 2 || livingKgCM2 > 4
                ? FUEL_PROFILES.wood
                : dry.wetness > 0.6
                  ? FUEL_PROFILES.peat
                  : FUEL_PROFILES.grass;
              if (
                livingKgCM2 > 0.2 &&
                dry.oxygenShare >= fuelProfile.minOxygenShare &&
                rainMmH < fuelProfile.rainQuenchMmH &&
                weatherSample.relativeHumidity < fuelProfile.humidityQuench
              ) {
                const fireWin = window(asked.moment, steps(7 * 86400));
                const [lo, hi] = words(fireWin.number);
                const fSeed = byName(
                  worldSeed ^ lo ^ hi,
                  'stand',
                  `wildfire:${Math.round(dir[0] * 1e3)}:${Math.round(dir[1] * 1e3)}:${Math.round(dir[2] * 1e3)}`,
                );
                const hasLightning = (weatherSample.strokes?.length ?? 0) > 0;
                const dryness = Math.max(0, fuelProfile.humidityQuench - weatherSample.relativeHumidity);
                const ignites = hasLightning || draw(fSeed, 'fire.ignition') < 0.08 * dryness;
                if (ignites) {
                  const fireId = placeKey({ ...parts, thing: 'wildfire' });
                  const built = buildFireEmitters({
                    address: fireId,
                    seed: fSeed,
                    areaM2: Math.min(cellAreaM2 * 0.15, 2500),
                    fuel: fuelProfile,
                    fuelKgM2: livingKgCM2 * 2.2,
                    windMS,
                    rainMmH,
                    relativeHumidity: weatherSample.relativeHumidity,
                    oxygenShare: dry.oxygenShare,
                    ambientK,
                    startMoment: asked.moment - steps(600),
                    normal,
                  }, asked.moment);
                  if (built.ok && built.value.state.active) {
                    emitters.push({ record: built.value.fire, positionAt: surfacePos, drivers: { windMS } });
                    hotThings.push({ address: fireId, name: fuelProfile.label, temperatureK: built.value.state.flameTemperatureK, source: 'life.web + weather' });
                    if (built.value.smokePlume) {
                      const plumeId = placeKey({ ...parts, thing: 'wildfire-plume' });
                      emitters.push({ record: { ...built.value.smokePlume, id: plumeId, address: plumeId }, positionAt: add(surfacePos, dir, 40) });
                    }
                  }
                }
              }
            }
          }
          notes.push({ face: 'life', state: 'read', says: `Biosphere stage ${web.value.stage}, ${livingCount} living glow records` });
        } else {
          lifeFault = web.error;
          notes.push(noteFault('life', web.error));
        }
      } else {
        lifeFault = lOpened.error;
        notes.push(noteFault('life', lOpened.error));
      }
    } else {
      lifeFault = lifeFace.error;
      notes.push(noteFault('life', lifeFace.error));
    }
  }

  if (requested?.has('life') && !lifeRead && lifeFault) {
    return failed(lifeFault);
  }
  if (requested?.has('fire') && !crustRead && !lifeRead) {
    if (crustFault) return failed(crustFault);
    if (lifeFault) return failed(lifeFault);
  }

  if (wantLife && how.imagined > 0) {
    const slFace = await take('star-life');
    if (slFace.ok) {
      const host = system ? stars(system)[0] : undefined;
      const slOpened = await slFace.value.of({ address: starAddress, moment: asked.moment });
      if (slOpened.ok && host) {
        const starPos: Vec3 = system ? (places(system, asked.moment).get(host.id) ?? [0, 0, 0]) : [0, 0, 0];
        const slEmitters = starLifeLightEmitters({
          address: starAddress,
          seed: worldSeed,
          starRadiusM: host.radius,
          face: slOpened.value,
          imaginedEnabled: true,
        });
        for (const rec of slEmitters) {
          const tag = rec.id.split('/').at(-1) ?? 'star-life';
          const canonical = placeKey({ galaxy: parts.galaxy, star: parts.star, body: host.id, thing: tag });
          systemEmitters.push({ record: { ...rec, id: canonical, address: canonical }, positionAt: starPos, radiusM: host.radius });
        }
        notes.push({ face: 'star-life', state: 'read', says: `Star life cover ${(slOpened.value.coverMean * 100).toFixed(1)}%` });
      } else if (!slOpened.ok) {
        notes.push(noteFault('star-life', slOpened.error));
      }
    } else {
      notes.push(noteFault('star-life', slFace.error));
    }
  } else {
    notes.push({ face: 'star-life', state: 'off', says: 'star-life and imagined life are off by default' });
  }

  if (how.peoples > 0) {
    if (wantPeoples) {
      const peoplesFace = await take('peoples');
      if (peoplesFace.ok) {
        const pOpened = await peoplesFace.value.of(worldAsked);
        if (pOpened.ok) {
          const sites = pOpened.value.sites(spot, Math.max(5000, spot.cellM), 8);
          if (sites.ok) {
            const isNight = (weatherSample?.solarElevationDeg ?? -10) < 0;
            for (const [idx, site] of sites.value.entries()) {
              const siteAreaM2 = Math.PI * site.urbanRadiusM ** 2;
              const siteSeed = worldSeed ^ idx;
              const lampW = isNight ? Math.max(500, site.populationCount * 35) : 0;
              if (lampW > 0) {
                const siteId = placeKey({ ...parts, thing: `settlement-${idx}` });
                emitters.push({
                  record: litWindowOrStreetEmitter({ address: siteId, powerW: lampW, areaM2: siteAreaM2, seed: siteSeed, axis: normal }),
                  positionAt: surfacePos,
                  radiusM: site.urbanRadiusM,
                });
                if (site.populationCount < 250) {
                  emitters.push({
                    record: candleEmitter({ address: placeKey({ ...parts, thing: `settlement-${idx}-candles` }), seed: siteSeed ^ 1 }),
                    positionAt: surfacePos,
                  });
                  emitters.push({
                    record: oilLanternEmitter({ address: placeKey({ ...parts, thing: `settlement-${idx}-lanterns` }), seed: siteSeed ^ 2 }),
                    positionAt: surfacePos,
                  });
                } else {
                  emitters.push({
                    record: neonTubeEmitter({ address: placeKey({ ...parts, thing: `settlement-${idx}-signs` }), powerW: Math.min(5000, lampW * 0.04), seed: siteSeed ^ 3 }),
                    positionAt: surfacePos,
                  });
                  emitters.push({
                    record: screenEmitter({ address: placeKey({ ...parts, thing: `settlement-${idx}-screens` }), powerW: Math.min(2000, lampW * 0.02), seed: siteSeed ^ 4, axis: normal }),
                    positionAt: surfacePos,
                  });
                }
              }
              if (site.populationCount >= 100) {
                const forgeId = placeKey({ ...parts, thing: `settlement-${idx}-forge` });
                emitters.push({
                  record: forgeOrKilnEmitter({ address: forgeId, seed: siteSeed ^ 5, axis: normal }),
                  positionAt: surfacePos,
                });
                hotThings.push({ address: forgeId, name: 'Settlement forge/kiln', temperatureK: 1450, source: 'peoples.sites' });
                emitters.push({
                  record: warmWasteEmitter({ address: placeKey({ ...parts, thing: `settlement-${idx}-waste` }), powerW: site.populationCount * 400, areaM2: Math.max(100, siteAreaM2 * 0.05), seed: siteSeed ^ 6, axis: normal }),
                  positionAt: surfacePos,
                });
              }
            }
            notes.push({ face: 'peoples', state: 'read', says: `Read ${sites.value.length} settlement sites` });
          } else {
            notes.push(noteFault('peoples', sites.error));
          }
        } else {
          notes.push(noteFault('peoples', pOpened.error));
        }
      } else {
        notes.push(noteFault('peoples', peoplesFace.error));
      }
    }

    if (wantWorks) {
      const worksFace = await take('works');
      if (worksFace.ok) {
        const wOpened = await worksFace.value.of({ address: starAddress, moment: asked.moment });
        if (wOpened.ok) {
          for (const [idx, st] of wOpened.value.stations.entries()) {
            if (!(st.activeHeatOutW > 0)) continue;
            const pos: Vec3 = [
              st.orbitState.systemPositionM[0] ?? 0,
              st.orbitState.systemPositionM[1] ?? 0,
              st.orbitState.systemPositionM[2] ?? 0,
            ];
            const rec = radiatorEmitter({
              address: st.record.address,
              powerW: st.activeHeatOutW,
              temperatureK: st.record.thermal.radiatorTempK,
              areaM2: st.record.thermal.radiatorAreaM2,
            });
            systemEmitters.push({ record: rec, positionAt: pos });
            if (st.record.thermal.radiatorTempK > 700) {
              hotThings.push({ address: st.record.address, name: 'Station radiator', temperatureK: st.record.thermal.radiatorTempK, source: 'works.stations' });
            }
            if (idx === 0 && st.activeHeatOutW > 1e6) {
              const stParts = placeParts(st.record.address);
              const base = stParts.ok ? stParts.value : parts;
              systemEmitters.push({
                record: reactorCerenkovEmitter({ address: placeKey({ ...base, thing: 'station-reactor' }), powerW: st.activeHeatOutW }),
                positionAt: pos,
              });
              systemEmitters.push({
                record: weldingEmitter({ address: placeKey({ ...base, thing: 'station-dock-weld' }), arcActive: false, weldAgeS: 4 }),
                positionAt: pos,
              });
              systemEmitters.push({
                record: engineNozzleEmitter({ address: placeKey({ ...base, thing: 'station-thruster' }), thrustPowerW: st.activeHeatOutW * 0.2 }),
                positionAt: pos,
              });
              systemEmitters.push({
                record: reentryPlasmaEmitter({ address: placeKey({ ...base, thing: 'station-ferry-reentry' }), powerW: st.activeHeatOutW * 0.05 }),
                positionAt: pos,
              });
              systemEmitters.push({
                record: directedBeamEmitter({ address: placeKey({ ...base, thing: 'station-beacon-beam' }), powerW: Math.min(5000, st.activeHeatOutW * 1e-4) }),
                positionAt: pos,
              });
            }
          }
          notes.push({ face: 'works', state: 'read', says: `Read ${wOpened.value.stations.length} space works` });
        } else {
          notes.push(noteFault('works', wOpened.error));
        }
      }
    }
  } else {
    notes.push({ face: 'peoples', state: 'off', says: 'peoples and built works are off by default' });
  }

  return succeeded({ address: asked.address, moment: asked.moment, emitters, systemEmitters, directCandidates, notes, hotThings });
}

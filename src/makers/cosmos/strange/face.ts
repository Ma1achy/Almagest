import { escapingSilicate, silicateTail } from './escape';
import { dustOrbitOf } from '../small-bodies/comet-now';
import { companionOf, orbitParts } from './neighbours';
import { solarMassKg, astronomicalUnitM } from '../../../core/physics/constants';
import { irradianceWm2 } from '../../../core/physics/light/stellar';
import * as det from '../../../core/math/det';
import { failed, succeeded, type Result } from '../../../core/result';
import { byName } from '../../../core/random/chain';
import type { AnswerFault, Face, Faces, PlaceAsked, Take } from '../../../universe/address/faces';
import { placeKey, placeParts } from '../../../universe/address/place-key';
import { luminosity, massOf, stars, type Body, type StarSystem } from '../../../universe/systems/record';
import type { InsideProfile } from '../interiors/records';
import type { Climate } from '../../land/climate/gives';
import type { Crust } from '../../land/planet-sites/living/gives';
import type { Waters } from '../../land/waters/gives';
import type { Weather } from '../../land/weather/gives';
import type { AgeState } from '../../../universe/ages/face';
import type { LightOf } from '../../shared/light/gives';
import { availableStrangeWorlds, STRANGE_WORLDS } from './catalogue';
import {
  bodyEscapeSpeedMS,
  bodyMeanGravityMS2,
  bodyScaleHeightM,
  coOrbitalStability,
  dayNightWindMS,
  explainWorld,
  gasDensityKgM3,
  metalFrostAltitudeM,
  submoonStability,
  virgaEvaporationFloorM,
} from './laws';
import type {
  FigureKind,
  OrbitKind,
  StrangeChemistry,
  StrangeWorldReading,
  StrangeWorldRecord,
  StoryKind,
  WeatherKind,
} from './record';
import { meanMolarMassKgMol, solveFigure } from './shape';

export interface FaceBundle {
  readonly interior?: InsideProfile;
  readonly climate?: Climate;
  readonly crust?: Crust;
  readonly waters?: Waters;
  readonly weather?: Weather;
  readonly ages?: AgeState;
  readonly light?: LightOf;
  readonly system?: StarSystem;
  readonly body?: Body;
  readonly imaginedLand?: number;
}

function classifyChemistry(body: Body | undefined, inside: InsideProfile | undefined): StrangeChemistry {
  if (inside) {
    const hasDiamond = inside.zones.some(z => z.mineral === 'diamond' || z.mineral === 'graphite' || z.mineral === 'silicon-carbide');
    if (hasDiamond) return 'carbon';
    const ironZone = inside.zones.filter(z => z.matter === 'iron' || z.matter === 'iron-nickel' || z.matter === 'iron-alloy')
      .reduce((sum, z) => sum + z.massShare, 0);
    if (ironZone > 0.65) return 'iron';
    const highIce = inside.zones.some(z => z.matter === 'high-pressure-ice');
    if (highIce) return 'deep-ice';
  }
  const warmthK = inside?.surfaceWarmthK ?? body?.warmth ?? 288;
  const pressurePa = inside?.surfacePressurePa ?? body?.air ?? 0;
  const heat = inside?.heat;
  const tideWm2 = body?.tide ?? (heat && heat.surfaceOutflowW > 0 ? heat.surfaceFluxWm2 * (heat.tidalW / heat.surfaceOutflowW) : 0);
  if (warmthK >= 1400) return 'rock-vapour';
  if (warmthK >= 1050 && pressurePa > 2e5) return 'glass-rain';
  if (warmthK > 600 && pressurePa > 1e6 && (body?.mix?.gases.so2 ?? 0) > 0) return 'sulphur';
  if (warmthK >= 355 && pressurePa > 4e5) return 'steam';
  if (tideWm2 > 1.2 && pressurePa < 1e3) return 'sulphur';
  if (warmthK <= 115 && pressurePa > 1e4) return 'methane';
  if (warmthK <= 230 && warmthK > 165 && pressurePa > 5e4) return 'ammonia';
  if (body?.make === 'ice') return 'deep-ice';
  return 'silicate';
}

// source: OURS, a ball drawn a thousand pixels wide would stand five pixels off its figure at this flattening; the Earth has 0.0034, Saturn 0.098
export const LEAST_FLATTENING = 0.01;

function classifyFigure(body: Body | undefined, inside: InsideProfile | undefined): FigureKind {
  if (inside && inside.shape.flattening >= LEAST_FLATTENING) return 'oblate';
  if (body?.twin && body.orbit && body.orbit.a < body.radius * 3.5) return 'contact-binary';
  if (body?.locked && body.orbit && body.orbit.a > 0 && body.orbit.a < body.radius * 260) return 'tidal-egg';
  return 'sphere';
}

function classifyOrbit(system: StarSystem | undefined, body: Body | undefined): OrbitKind {
  if (!body || !system) return 'single';
  const systemStars = stars(system);
  if (systemStars.length === 0) return 'rogue';
  if (systemStars.some(s => s.gone !== undefined)) return 'dead-star';
  if (systemStars.length >= 2) return 'binary-suns';
  if (body.kind === 'moon' && body.about) {
    const host = system.bodies.find(b => b.id === body.about);
    if (host?.kind === 'moon') return 'submoon';
    if (host?.ring?.depth) return 'ringed-moon';
  }
  if (body.twin) return 'double-planet';
  if (Math.abs(body.tilt) > 1.15) return 'sideways';
  if (body.orbit && body.orbit.e >= 0.35) return 'eccentric';
  if (body.locked) return 'locked-red';
  return 'single';
}

function classifyStory(body: Body | undefined, inside: InsideProfile | undefined): StoryKind {
  const warmthK = inside?.surfaceWarmthK ?? body?.warmth ?? 288;
  const ageGyr = inside?.ageGyr ?? 4.5;
  if (ageGyr < 0.25 && warmthK > 1200) return 'struck';
  const ironShare = inside?.zones.filter(z => z.matter === 'iron' || z.matter === 'iron-nickel' || z.matter === 'iron-alloy')
    .reduce((sum, z) => sum + z.massShare, 0) ?? 0;
  if (ironShare > 0.65) return 'stripped-core';
  if (warmthK > 1800 && (body?.mass ?? 6e24) < 8e23) return 'crumbling-tail';
  if (body?.make === 'sea') return 'drowned';
  if (body?.tide && body.tide > 0.8) return 'volcanic-tide';
  return 'quiet';
}

function classifyWeather(chemistry: StrangeChemistry, locked: boolean, pressurePa: number, warmthK: number): WeatherKind {
  if (pressurePa < 50) return 'vacuum-plume';
  if (chemistry === 'rock-vapour') return 'rock-vapour-wind';
  if (chemistry === 'glass-rain') return 'glass-squall';
  if (chemistry === 'steam') return 'steam-fog';
  if (chemistry === 'methane') return 'methane-haze';
  if (chemistry === 'sulphur' && warmthK > 600 && pressurePa > 1e6) return 'metal-frost';
  if (locked) return 'day-night-wind';
  return 'temperate';
}

export function deriveRecordFromFaces(
  seed: number,
  bundle: FaceBundle,
): StrangeWorldRecord {
  const { body, system, interior } = bundle;
  const chemistry = classifyChemistry(body, interior);
  const figureKind = classifyFigure(body, interior);
  const orbitKind = classifyOrbit(system, body);
  const story = classifyStory(body, interior);
  const pressurePa = interior?.surfacePressurePa ?? body?.air ?? 1e5;
  const surfaceTempK = interior?.surfaceWarmthK ?? body?.warmth ?? 288;
  const locked = body?.locked ?? false;
  const weather = classifyWeather(chemistry, locked, pressurePa, surfaceTempK);

  const pool = availableStrangeWorlds(bundle.imaginedLand ?? 0);
  const template =
    pool.find(w => w.chemistry === chemistry && w.weather === weather && w.shape.kind === figureKind) ??
    pool.find(w => w.chemistry === chemistry && w.weather === weather) ??
    pool.find(w => w.chemistry === chemistry && w.shape.kind === figureKind) ??
    pool.find(w => w.chemistry === chemistry) ??
    pool.find(w => w.orbitKind === orbitKind) ??
    pool[byName(seed, 'world', body?.id ?? 'world') % pool.length] ??
    STRANGE_WORLDS[0]!;

  const meanRadiusM = interior?.shape.meanRadiusM ?? body?.radius ?? template.shape.meanRadiusM;
  const massKg = interior?.massKg ?? body?.mass ?? template.shape.massKg;
  const spinPeriodS = interior?.spinPeriodS ?? (body?.day || template.shape.spinPeriodS);
  const hostMassKg = body?.about && system ? massOf(system, body.about) : body ? 0 : template.shape.companionMassKg;
  const hostDistM = body?.orbit?.a ?? template.shape.companionDistanceM;

  const host = system && body?.about ? system.bodies.find(b => b.id === body.about) : undefined;
  const stellarOrbit = host && host.kind !== 'star' ? host.orbit : body?.orbit;
  const sysStars = system ? stars(system) : [];
  const derivedStars = sysStars.length > 0
    ? sysStars.slice(0, 2).map((s, idx) => {
        const distM = stellarOrbit?.a ?? astronomicalUnitM;
        const fluxWm2 = irradianceWm2(luminosity(s), distM);
        return {
          azimuthDeg: idx === 0 ? 32 : 118,
          elevationDeg: locked ? 8 : 26 - idx * 8,
          temperatureK: Math.max(2000, s.temperature),
          angularRadiusDeg: det.asin(Math.min(1, s.radius / distM)) * (180 / Math.PI),
          fluxWm2,
          massSun: s.mass / solarMassKg,
          semiMajorAxisM: distM,
        };
      })
    : system ? [] : template.stars;

  const climateSpot = bundle.climate?.at({ direction: [1, 0, 0], cellM: 50000 });
  const crustSpot = bundle.crust?.at({ direction: [1, 0, 0], cellM: 50000 });
  const waterSpot = bundle.waters?.at({ direction: [1, 0, 0], cellM: 50000 });
  const weatherSpot = bundle.weather?.at({ direction: [1, 0, 0], cellM: 50000 });

  const resolvedTempK = climateSpot?.ok
    ? climateSpot.value.annualMeanKelvin
    : weatherSpot?.ok
      ? weatherSpot.value.surfaceTemperatureK
      : surfaceTempK;
  const resolvedHeatWm2 = crustSpot?.ok ? crustSpot.value.heatWm2 : (interior?.heat.surfaceFluxWm2 ?? template.surface.internalHeatWm2);
  const resolvedSeaCover = waterSpot?.ok && waterSpot.value.surfacePresent ? Math.max(0.15, template.surface.seaCover) : template.surface.seaCover;
  const resolvedCloud = weatherSpot?.ok ? Math.min(1, Math.max(0, weatherSpot.value.relativeHumidity)) : template.atmosphere.cloudCover;

  return {
    ...template,
    id: body ? `world-${body.id}` : template.id,
    name: body ? body.name : template.name,
    seed: byName(seed, 'world', body?.id ?? template.id),
    chemistry,
    orbitKind,
    story,
    weather,
    locked,
    obliquityDeg: body ? Math.abs(body.tilt) * (180 / Math.PI) : template.obliquityDeg,
    eccentricity: body?.orbit?.e ?? template.eccentricity,
    ageGyr: interior?.ageGyr ?? system?.spec.age ?? template.ageGyr,
    shape: {
      ...template.shape,
      kind: figureKind,
      meanRadiusM,
      massKg,
      spinPeriodS,
      momentOfInertiaFactor: interior?.shape.momentOfInertiaFactor ?? template.shape.momentOfInertiaFactor,
      evenShare: interior?.shape.evenShare,
      companionMassKg: hostMassKg,
      companionDistanceM: hostDistM,
      ...(figureKind === 'contact-binary' && body?.about && system && {
        lobeSeparationM: hostDistM,
        secondLobeRadiusM: system.bodies.find(other => other.id === body.about)?.radius ?? 0,
      }),
    },
    stars: derivedStars,
    ...(body && {
      ring: body.ring,
      companion: system ? companionOf(system, body) : null,
      secondMoon: null,
      landforms: {
        ...template.landforms,
        ringInnerRatio: body.ring ? body.ring.inner / body.radius : 0,
        ringOuterRatio: body.ring ? body.ring.outer / body.radius : 0,
        ringTempK: body.ring ? body.warmth : 0,
        ringIce: body.ring?.ice,
        tailStrength: 0,
      },
    }),
    atmosphere: {
      ...template.atmosphere,
      pressurePa: Math.max(0, pressurePa),
      surfaceTempK: Math.max(18, resolvedTempK),
      cloudCover: resolvedCloud,
    },
    surface: {
      ...template.surface,
      dustSource: template.chemistry === chemistry ? template.surface.dustSource : undefined,
      chemistry,
      seaCover: resolvedSeaCover,
      internalHeatWm2: resolvedHeatWm2,
    },
  };
}

export function buildWorldReading(
  record: StrangeWorldRecord,
  address: string | null = null,
  facesUsed: readonly string[] = [],
  missing: readonly { readonly kind: 'part-not-in-yet'; readonly what: string }[] = [],
  orbit?: () => ReturnType<typeof dustOrbitOf>,
): StrangeWorldReading {
  const figure = solveFigure(record.shape);
  const escape = escapingSilicate(record);
  const tail = silicateTail(record, escape, orbit);
  const meanGravityMS2 = bodyMeanGravityMS2(record);
  const escapeSpeedMS = bodyEscapeSpeedMS(record);
  const molarKg = meanMolarMassKgMol(record);
  const airDensityKgM3 = gasDensityKgM3(record.atmosphere.pressurePa, record.atmosphere.surfaceTempK, molarKg);
  const scaleHeightM = bodyScaleHeightM(record);
  return {
    address,
    record,
    orbits: orbitParts(record),
    figure,
    meanGravityMS2,
    escapeSpeedMS,
    airDensityKgM3,
    scaleHeightM,
    dayNightWindMS: dayNightWindMS(record),
    metalFrostAltitudeM: metalFrostAltitudeM(record),
    virgaFloorM: virgaEvaporationFloorM(record),
    tail,
    crumblingRateKgS: escape?.massKgS ?? 0,
    submoonCanLast: submoonStability(record),
    coOrbitalIsStable: coOrbitalStability(record),
    why: explainWorld(record, figure),
    facesUsed,
    missing: escape && !tail ? [...missing, { kind: 'part-not-in-yet', what: 'dust orbit' }] : missing,
  };
}

export async function readStrangeFromFaces(
  asked: PlaceAsked,
  seed: number,
  take: Take,
  context: { readonly system?: StarSystem; readonly body?: Body; readonly imaginedLand?: number } = {},
): Promise<Result<StrangeWorldReading, AnswerFault>> {
  const parts = placeParts(asked.address);
  if (!parts.ok || !parts.value.body) {
    return failed({ kind: 'nothing-there', address: asked.address, what: 'a planet or moon address' });
  }
  const { galaxy, star, body: bodyId } = parts.value;
  const address = placeKey({ galaxy, star, body: bodyId });
  const place: PlaceAsked = { address, moment: asked.moment };

  const facesUsed: string[] = [];
  const missing: { readonly kind: 'part-not-in-yet'; readonly what: string }[] = [];

  type FaceValue<K extends keyof Faces> = Faces[K] extends Face<infer T> ? T : never;
  async function askFace<K extends 'interior' | 'climate' | 'crust' | 'waters' | 'weather' | 'ages' | 'light'>(
    name: K,
  ): Promise<FaceValue<K> | undefined> {
    const taken = await take(name);
    if (!taken.ok) {
      missing.push({ kind: 'part-not-in-yet', what: `${name} face (${taken.error.kind})` });
      return undefined;
    }
    const opened = await taken.value.of(place);
    if (!opened.ok) {
      missing.push({ kind: 'part-not-in-yet', what: `${name} at ${address} (${opened.error.kind})` });
      return undefined;
    }
    facesUsed.push(name);
    return opened.value as FaceValue<K>;
  }

  const [interior, climate, crust, waters, weather, ages, light] = await Promise.all([
    askFace('interior'),
    askFace('climate'),
    askFace('crust'),
    askFace('waters'),
    askFace('weather'),
    askFace('ages'),
    askFace('light'),
  ]);

  const system = context.system ?? ages?.system?.system;
  const body = context.body ?? ages?.body ?? system?.bodies.find(b => b.id === bodyId);
  if (!interior && !body && !climate && !crust) {
    return failed({ kind: 'part-not-in-yet', what: 'interior, climate, or body record for ' + address });
  }

  const record = deriveRecordFromFaces(seed, {
    interior,
    climate,
    crust,
    waters,
    weather,
    ages,
    light,
    system,
    body,
    imaginedLand: context.imaginedLand,
  });

  const orbit = () => body?.orbit && system ? dustOrbitOf(system, body, asked.moment) : undefined;
  return succeeded(buildWorldReading(record, address, facesUsed, missing, orbit));
}

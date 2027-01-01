import { astronomicalUnitM, gravityM3KgS2, lightSpeedMS, parsecM, solarMassKg } from '../../../../core/physics/constants';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Vector3 } from '../../../../core/math/vec';
import { draw } from '../../../../core/random/chain';
import type { FlatSpace } from '../../../../engine/render/debug-picture/scene';
import type { Sphere } from '../../../../engine/simulate/worlds/scene';
import type { StarLook } from '../../../../makers/cosmos/magnetism/star/look';
import { slack } from '../../../../makers/cosmos/magnetism/star/spots';
import { sunLaws } from '../../../../makers/cosmos/magnetism/star/sun-rows';
import type { StarLifeFace } from '../../../../makers/life/star-life/face';
import type { AgeState } from '../../../../universe/ages/face';
import { gassyOf } from '../../../../universe/systems/air/gassy';
import { spinPower, type CompactLook } from '../../../../universe/systems/stars/compact';
import type { FeedingLook } from '../../../../universe/systems/stars/feeding/look';
import { apart } from '../../../../universe/systems/stars/feeding/record';
import type { GasStarLook } from '../../../../universe/systems/stars/gas-star-look';
import { shellPower, shellRadius, type ShellLook } from '../../../../universe/systems/stars/nova';
import { DAY } from '../../../../universe/systems/record';
import { seconds, type Moment } from '../../../../universe/time/clock';
import { gasReach } from '../gas/reach';
import { sunLike, sunStar } from '../sun/sunspots';
import { stellarVariability, type VariabilityReading } from '../variability';

export interface PulsarWebTrait {
  readonly seed: number;
  readonly ageKy: number;
  readonly spinPowerW: number;
  readonly radiusPc: number;
  readonly axis: Vector3;
  readonly stretch: number;
  readonly count: number;
  readonly split: number;
  readonly shockFrac: number;
}

export interface StarLifeTrait {
  readonly coverMean: number;
  readonly stage: StarLifeFace['stage'];
  readonly ageYears: number;
  readonly rotationTurn01: number;
  readonly patternSeed: number;
  readonly petrovaPowerW: number;
  readonly petrovaPowerOutW: number;
  readonly petrovaPowerBackW: number;
  readonly outboundCellsPerS: number;
  readonly inboundCellsPerS: number;
  readonly flightDurationS: number;
  readonly shellTemperatureK: number;
  readonly quarryOrbitAu?: number;
  readonly quarryAngleRad?: number;
}

export interface FeedingCompanion {
  readonly id: string;
  readonly positionM: Vec3;
  readonly radiusM: number;
  readonly temperatureK: number;
}

export interface StarTraits {
  readonly photosphere?: {
    readonly look: StarLook;
    readonly convective: boolean;
    readonly reliefMm: number;
  };
  readonly giant?: {
    readonly look: StarLook;
  };
  readonly gas?: GasStarLook;
  readonly compact?: CompactLook;
  readonly feeding?: {
    readonly look: FeedingLook;
    readonly companion: FeedingCompanion;
  };
  readonly shell?: ShellLook;
  readonly pulsarWeb?: PulsarWebTrait;
  readonly starLife?: StarLifeTrait;
}

export interface StarPictureRecord {
  readonly address: string;
  readonly galaxyAddress: string;
  readonly id: string;
  readonly positionM: Vec3;
  readonly radiusM: number;
  readonly temperatureK: number;
  readonly meanRadiusM: number;
  readonly meanTemperatureK: number;
  readonly massKg: number;
  readonly seed: number;
  readonly axes: readonly number[];
  readonly dayS: number;
  readonly moment: Moment;
  readonly reachRadii: number;
  readonly variability: VariabilityReading;
  readonly traits: StarTraits;
}

export interface StarSpace extends FlatSpace {
  stars?: StarPictureRecord[];
}

export interface StarRecordExtras {
  readonly ageGyr?: number;
  readonly starLife?: StarLifeFace;
  readonly companion?: FeedingCompanion;
  readonly webOverride?: PulsarWebTrait;
  readonly whiteCoronaOcculter?: readonly [number, number];
  readonly preserveCepheidBeat?: boolean;
}

// source: cloud/stars-look-3 sun.ts, 0.35 Mm solar granule relief height
const SOLAR_RELIEF_MM = 0.35;

// source: cloud/compact-look-4 wind.py + Crab/Vela PWN scaling (young spin-down pulsars < 50 kyr)
const PWN_FIELD_OVER_DAY2_MIN = 1.7e11;
const PWN_SPIN_POWER_MIN_W = 1e29;
const PWN_MAX_AGE_KY = 50;

const IDENTITY_AXES: readonly number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function unitAxis(x: number, y: number, z: number): Vector3 {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

export function pulsarWebFromCompact(compact: CompactLook, ageGyr: number | undefined, moment: Moment): PulsarWebTrait | undefined {
  const star = compact.star;
  if (star.kind !== 'neutron star') return undefined;
  if (star.field / (compact.day * compact.day) <= PWN_FIELD_OVER_DAY2_MIN) return undefined;
  const powerW = spinPower(compact.day, star.field);
  if (powerW < PWN_SPIN_POWER_MIN_W) return undefined;
  const baseAgeKy = ageGyr !== undefined ? Math.max(0.15, ageGyr * 1e6) : 1.0 + Math.max(0, seconds(moment - compact.since) / (3.15576e10));
  if (baseAgeKy > PWN_MAX_AGE_KY) return undefined;
  // source: Chevalier (2005) PWN expansion scaling R ~ (E_dot t / rho)^(1/5), anchored to Crab 1.7 pc at 1 kyr
  const radiusPc = Math.min(4.5, Math.max(0.35, 1.7 * ((powerW / 4.5e31) ** 0.2) * ((baseAgeKy / 1.0) ** 0.6)));
  const s = compact.seed;
  const stretch = 1.15 + 0.35 * draw(s, 'pwn.stretch', 0);
  // source: tools/studies/nebula-lab/net.py Crab PWN uses count=130, split=4
  const count = Math.round(105 + 45 * draw(s, 'pwn.count', 0));
  const split = Math.round(3 + 2 * draw(s, 'pwn.split', 0));
  const axis = unitAxis(
    Math.sin(star.lean) * Math.cos(star.leanAt),
    Math.sin(star.lean) * Math.sin(star.leanAt),
    Math.cos(star.lean),
  );
  return {
    seed: s,
    ageKy: baseAgeKy,
    spinPowerW: powerW,
    radiusPc,
    axis,
    stretch,
    count,
    split,
    shockFrac: 0.082,
  };
}

function starLifeTraitFromFace(face: StarLifeFace | undefined, starSeed: number): StarLifeTrait | undefined {
  if (!face || !face.suitability.imaginedEnabled || face.coverMean <= 0) return undefined;
  const petrovaPowerW = face.arc.petrovaPowerOutW + face.arc.petrovaPowerBackW;
  const originSeed = face.origin?.originSeed ?? 0;
  const patternSeed = (originSeed ^ starSeed) >>> 0;
  return {
    coverMean: face.coverMean,
    stage: face.stage,
    ageYears: face.ageYears,
    rotationTurn01: face.rotationTurn01,
    patternSeed,
    petrovaPowerW,
    petrovaPowerOutW: face.arc.petrovaPowerOutW,
    petrovaPowerBackW: face.arc.petrovaPowerBackW,
    outboundCellsPerS: face.arc.outboundCellsPerS,
    inboundCellsPerS: face.arc.inboundCellsPerS,
    flightDurationS: face.arc.flightDurationS,
    shellTemperatureK: face.arc.shellTemperatureK,
    ...(face.sourceWorld && {
      quarryOrbitAu: face.sourceWorld.orbitAu,
      quarryAngleRad: 2 * Math.PI * draw(patternSeed, 'star-life.quarry-angle', 0),
    }),
  };
}

function estimateMassKg(sphere: Sphere): number {
  if (sphere.compact) return sphere.compact.mass;
  if (sphere.gassy) return sphere.gassy.mass;
  if (sphere.star) return (sphere.star.gravity * sphere.radiusM * sphere.radiusM) / gravityM3KgS2;
  if (sphere.eats) return sphere.eats.feeds.eater.mass * solarMassKg;
  return solarMassKg;
}

function extractAxes(sphere: Sphere): readonly number[] {
  if (sphere.star) return sphere.star.axes;
  if (sphere.gassy) return sphere.gassy.axes;
  if (sphere.compact) return sphere.compact.axes;
  if (sphere.eats) return sphere.eats.axes;
  if (sphere.shell) return sphere.shell.axes;
  if (sphere.spin?.axes) return sphere.spin.axes;
  return IDENTITY_AXES;
}

function extractSeed(sphere: Sphere): number {
  if (sphere.star) return sphere.star.seed >>> 0;
  if (sphere.gassy) return sphere.gassy.seed >>> 0;
  if (sphere.compact) return sphere.compact.seed >>> 0;
  if (sphere.eats) return sphere.eats.seed >>> 0;
  if (sphere.shell) return sphere.shell.seed >>> 0;
  let hash = 2166136261;
  for (let i = 0; i < sphere.id.length; i++) {
    hash = Math.imul(hash ^ sphere.id.charCodeAt(i), 16777619);
  }
  return hash >>> 0;
}

function extractDayS(sphere: Sphere): number {
  if (sphere.star) return sphere.star.day;
  if (sphere.gassy) return sphere.gassy.day;
  if (sphere.compact) return sphere.compact.day;
  if (sphere.eats) return sphere.eats.period;
  if (sphere.spin) return sphere.spin.periodS;
  return 25.38 * DAY;
}

function computeReachRadii(sphere: Sphere, traits: StarTraits): number {
  let reach = 1.05;
  if (traits.photosphere) reach = Math.max(reach, 14.0);
  if (traits.giant) reach = Math.max(reach, 6.5);
  if (traits.gas) reach = Math.max(reach, gasReach(sphere, traits.gas.gas));
  if (traits.compact) {
    // source: compact-look-4 pulsar wind reaches 14 light-cylinder radii, magnetar halo up to 50 R_*
    const lightCylinderM = lightSpeedMS * traits.compact.day / (2 * Math.PI);
    reach = Math.max(reach, 50, (14 * lightCylinderM) / Math.max(sphere.radiusM, 1));
  }
  if (traits.feeding) {
    reach = Math.max(reach, (1.7 * apart(traits.feeding.look.feeds)) / Math.max(sphere.radiusM, 1));
  }
  if (traits.shell) {
    reach = Math.max(reach, (1.35 * shellRadius(traits.shell)) / Math.max(sphere.radiusM, 1));
  }
  if (traits.pulsarWeb) {
    reach = Math.max(reach, (1.45 * Math.sqrt(1.35) * traits.pulsarWeb.radiusPc * parsecM) / Math.max(sphere.radiusM, 1));
  }
  if (traits.starLife?.quarryOrbitAu && traits.starLife.petrovaPowerW > 0) {
    reach = Math.max(reach, (1.15 * traits.starLife.quarryOrbitAu * astronomicalUnitM) / Math.max(sphere.radiusM, 1));
  }
  return reach;
}

export function starRecordFromSphere(
  sphere: Sphere,
  address: string,
  galaxyAddress: string,
  moment: Moment,
  extras: StarRecordExtras = {},
): StarPictureRecord {
  const seed = extractSeed(sphere);
  const massKg = estimateMassKg(sphere);
  const dayS = extractDayS(sphere);
  const variability = stellarVariability({
    make: 'star',
    mass: massKg,
    radius: sphere.radiusM,
    temperature: sphere.temperatureK,
    day: dayS,
    ...(sphere.compact && { compact: sphere.compact.star }),
    ...(sphere.eats && { feeds: { to: sphere.id, rate: sphere.eats.feeds.rate / 1e3 } }),
  }, seed, moment);

  const skipCepheidScale = !!extras.preserveCepheidBeat && variability.classes.includes('Classical Cepheid');
  const radiusM = skipCepheidScale ? sphere.radiusM : sphere.radiusM * variability.radiusScale;
  const drawsItsSpots = !!sphere.star;
  const temperatureK = skipCepheidScale ? sphere.temperatureK : sphere.temperatureK * variability.temperatureScale / (drawsItsSpots ? variability.spotTemperatureScale : 1);
  const giant = sphere.star && sphere.temperatureK < 5000 && slack(sphere.star.gravity) > 0.5 ? { look: sphere.star } : undefined;
  const convective = sphere.star ? sunLike(sphere) || sunLaws(sunStar(sphere)).convective > 0.5 : false;
  const photosphere = sphere.star && !giant && !sphere.gassy && !sphere.compact && !sphere.eats
    ? { look: sphere.star, convective, reliefMm: SOLAR_RELIEF_MM }
    : undefined;
  const pulsarWeb = extras.webOverride ?? (sphere.compact ? pulsarWebFromCompact(sphere.compact, extras.ageGyr, moment) : undefined);
  const starLife = starLifeTraitFromFace(extras.starLife, seed);
  const feeding = sphere.eats && extras.companion ? { look: sphere.eats, companion: extras.companion } : undefined;

  const traits: StarTraits = {
    ...(photosphere && { photosphere }),
    ...(giant && { giant }),
    ...(sphere.gassy && { gas: sphere.gassy }),
    ...(sphere.compact && { compact: sphere.compact }),
    ...(feeding && { feeding }),
    ...(sphere.shell && { shell: sphere.shell }),
    ...(pulsarWeb && { pulsarWeb }),
    ...(starLife && { starLife }),
  };

  const variedSphere: Sphere = { ...sphere, radiusM, temperatureK };
  return {
    address,
    galaxyAddress,
    id: sphere.id,
    positionM: [sphere.position[0], sphere.position[1], sphere.position[2]],
    radiusM,
    temperatureK,
    meanRadiusM: sphere.radiusM,
    meanTemperatureK: sphere.temperatureK,
    massKg,
    seed,
    axes: extractAxes(sphere),
    dayS,
    moment,
    reachRadii: computeReachRadii(variedSphere, traits),
    variability,
    traits,
  };
}

export function starRecordFromAge(
  age: AgeState,
  address: string,
  galaxyAddress: string,
  positionM: Vec3,
  moment: Moment,
  extras: StarRecordExtras = {},
): StarPictureRecord | undefined {
  const body = age.body;
  if (!body || body.kind !== 'star') return undefined;
  const radiusM = body.radius;
  const temperatureK = body.temperature;
  const massKg = body.mass;
  const gravity = gravityM3KgS2 * massKg / Math.max(radiusM * radiusM, 1);
  const dayS = Math.abs(body.day) || 25.38 * DAY;
  const seed = (body.seed ?? 1) >>> 0;
  const axes = [...IDENTITY_AXES];
  const shell: ShellLook | undefined = body.shell
    ? { ...body.shell, power: shellPower(body.shell.years), axes }
    : undefined;
  if (body.compact) {
    const compact: CompactLook = { star: body.compact, seed, day: dayS, mass: massKg, axes, still: axes, since: 0n };
    const rubble = body.gas ?? gassyOf(body, seed);
    const synthetic: Sphere = {
      id: body.id,
      position: [positionM[0], positionM[1], positionM[2]],
      radiusM,
      temperatureK,
      compact,
      ...(rubble && { gassy: { gas: rubble, seed: body.pattern?.seed ?? seed, axes, mass: massKg, day: dayS, t: body.pattern?.t ?? 0, since: 0n } }),
      ...(shell && { shell }),
    };
    return starRecordFromSphere(synthetic, address, galaxyAddress, moment, {
      ...extras,
      ageGyr: extras.ageGyr ?? age.ageGyr ?? undefined,
    });
  }
  const gas = body.gas ?? gassyOf(body, seed);
  if (gas) {
    const synthetic: Sphere = {
      id: body.id,
      position: [positionM[0], positionM[1], positionM[2]],
      radiusM,
      temperatureK,
      gassy: { gas, seed: body.pattern?.seed ?? seed, axes, mass: massKg, day: dayS, t: body.pattern?.t ?? 0, since: 0n },
      ...(shell && { shell }),
    };
    return starRecordFromSphere(synthetic, address, galaxyAddress, moment, {
      ...extras,
      ageGyr: extras.ageGyr ?? age.ageGyr ?? undefined,
    });
  }
  const look: StarLook = {
    seed,
    day: dayS,
    gravity,
    axes,
  };
  const synthetic: Sphere = {
    id: body.id,
    position: [positionM[0], positionM[1], positionM[2]],
    radiusM,
    temperatureK,
    star: look,
    ...(shell && { shell }),
  };
  return starRecordFromSphere(synthetic, address, galaxyAddress, moment, {
    ...extras,
    ageGyr: extras.ageGyr ?? age.ageGyr ?? undefined,
  });
}

export function sphereFromRecord(record: StarPictureRecord): Sphere {
  return {
    id: record.id,
    position: [record.positionM[0], record.positionM[1], record.positionM[2]],
    radiusM: record.radiusM,
    temperatureK: record.temperatureK,
    ...(record.traits.photosphere && { star: record.traits.photosphere.look }),
    ...(record.traits.giant && { star: record.traits.giant.look }),
    ...(record.traits.gas && { gassy: record.traits.gas }),
    ...(record.traits.compact && { compact: record.traits.compact }),
    ...(record.traits.feeding && { eats: record.traits.feeding.look }),
    ...(record.traits.shell && { shell: record.traits.shell }),
  };
}

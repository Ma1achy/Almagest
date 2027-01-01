import { astronomicalUnitM, gravityM3KgS2, solarLuminosityW } from '../../../../core/physics/constants';
import { exitanceWm2, temperatureKFromFlux } from '../../../../core/physics/light/stellar';
import { liquidSpanK, meltVapourPa, solvents, type Solvent } from '../../../../core/physics/matter/solvents';
import { EARTH_KG, EARTH_M } from '../../../../universe/systems/record';
import { HOLDS, type Family, type Verdict } from '../family';
import type { Cause, Handles, NumberHandle, Original, Span, Where } from '../form';
import { worldSketch } from '../sketch/world';
import rawWorlds from '../../atlas-worlds.json';
import { byDegrees, byFactor, KELVIN } from './near';

export interface AtlasStar {
  readonly kind: string;
  readonly mass: number;
  readonly lum: number;
  readonly teff: number;
  readonly far: number;
}
export interface AtlasPart {
  readonly kind: string;
  readonly size: number;
  readonly n: number;
}
export interface AtlasWorldBody {
  readonly v: number;
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly seed: number;
  readonly group: string;
  readonly honesty: string;
  readonly sources: readonly string[];
  readonly idea: string;
  readonly body: {
    readonly kind: string;
    readonly made: string;
    readonly mass: number;
    readonly radius: number;
    readonly day: number;
    readonly locked: boolean;
    readonly tilt: number;
    readonly ecc: number;
    readonly age: number;
    readonly inner: number;
    readonly albedo: number;
  };
  readonly stars: readonly AtlasStar[];
  readonly host?: {
    readonly mass: number;
    readonly radius: number;
    readonly far: number;
    readonly rings: boolean;
    readonly glow?: number;
  };
  readonly moons: readonly { readonly mass: number; readonly radius: number; readonly far: number }[];
  readonly rings: boolean;
  readonly air: { readonly p: number; readonly mix: Readonly<Record<string, number | undefined>> };
  readonly T: number;
  readonly swing: number;
  readonly wind: number;
  readonly liquid: { readonly what: string; readonly cover: number };
  readonly ground: string;
  readonly weather: string;
  readonly sky: string;
  readonly life: null | {
    readonly chem: string;
    readonly feeds: string;
    readonly stand: number;
    readonly gets?: number;
    readonly plans: string;
    readonly web: string;
    readonly moves: string;
  };
  readonly people: null | {
    readonly who: string;
    readonly state: string;
    readonly power: number;
    readonly high: string;
    readonly build: string;
    readonly why: string;
    readonly ruins: string;
  };
  readonly see: string;
  readonly later: string;
  readonly stand: { readonly where: string; readonly when: string };
  readonly look: {
    readonly land: AtlasPart;
    readonly ground: string;
    readonly grow: readonly AtlasPart[];
    readonly beasts: readonly AtlasPart[];
    readonly build: readonly AtlasPart[];
    readonly sky: readonly string[];
  };
  readonly uses: readonly string[];
  readonly needs: readonly string[];
  readonly lends: readonly string[];
  readonly asks: Readonly<Record<string, { readonly on: string; readonly T?: readonly number[]; readonly p?: readonly number[] } | undefined>>;
  readonly broken: readonly { readonly rule: string; readonly why: string }[];
}

export interface AtlasWorldBuilt {
  readonly land: {
    readonly radiusM: number;
    readonly gravityMS2: number;
    readonly densityKgM3: number;
    readonly dayS: number;
    readonly locked: boolean;
    readonly pressurePa: number;
    readonly warmthK: number;
    readonly swingK: number;
    readonly wet: number;
    readonly windMS: number;
    readonly solvent: string;
    readonly terrainKind: string;
    readonly groundKind: string;
    readonly albedo: number;
  };
  readonly climate: {
    readonly bareK: number;
    readonly meanK: number;
    readonly swingK: number;
    readonly pressurePa: number;
    readonly windMS: number;
    readonly liquid: { readonly what: string; readonly cover: number };
    readonly skyTags: readonly string[];
  };
  readonly life: null | {
    readonly chem: string;
    readonly feeds: string;
    readonly standingKgM2: number;
    readonly growParts: readonly AtlasPart[];
    readonly beastParts: readonly AtlasPart[];
  };
  readonly people: null | {
    readonly who: string;
    readonly state: string;
    readonly powerW: number;
    readonly buildParts: readonly AtlasPart[];
  };
  readonly sky: {
    readonly stars: readonly AtlasStar[];
    readonly host?: AtlasWorldBody['host'];
    readonly moons: AtlasWorldBody['moons'];
    readonly rings: boolean;
    readonly skyTags: readonly string[];
  };
}

// source: solar irradiance at 1 AU (IAU 2015 B3: L_sun / (4 pi AU^2))
const SOLAR_FLUX_WM2 = solarLuminosityW / (4 * Math.PI * astronomicalUnitM ** 2);
const NO_SOLID = new Set(['cloud', 'ring', 'built', 'star', 'compact']);
const DENSITY_BOUNDS: Readonly<Record<string, readonly [number, number]>> = {
  rock: [2300, 9500],
  iron: [5500, 15000],
  ice: [700, 4200],
  gas: [40, 9000],
  other: [100, 20000],
};

function gravityMS2(massEarth: number, radiusEarth: number): number {
  const radiusM = radiusEarth * EARTH_M;
  return gravityM3KgS2 * massEarth * EARTH_KG / (radiusM * radiusM);
}

function densityKgM3(massEarth: number, radiusEarth: number): number {
  const radiusM = radiusEarth * EARTH_M;
  return massEarth * EARTH_KG / (4 / 3 * Math.PI * radiusM * radiusM * radiusM);
}

function starFluxWm2(world: AtlasWorldBody): number {
  return world.stars.reduce((sum, s) => sum + (s.far > 0 ? s.lum / (s.far * s.far) : 0), 0) * SOLAR_FLUX_WM2;
}

function bareWarmthK(world: AtlasWorldBody): number {
  const host = world.host;
  const hostFlux = host?.glow ? exitanceWm2(host.glow) * ((host.radius * EARTH_M) / (host.far * 1e6)) ** 2 / 4 : 0;
  const absorbed = starFluxWm2(world) * (1 - world.body.albedo) / 4 + world.body.inner + hostFlux + 3e-6;
  return temperatureKFromFlux(absorbed);
}

function whereOf(world: AtlasWorldBody): Where {
  if (world.body.kind === 'star') return 'star';
  if (world.body.kind === 'giant' || (world.body.kind === 'planet' && world.look.land.kind === 'clouds')) return 'cloud';
  if (world.body.kind === 'cloud' || world.body.kind === 'ring' || world.body.kind === 'built') return 'space';
  return 'ground';
}

const roundSpan = (x: number, best: number, most: number): Span => [x / most, x / best, x * best, x * most];

function causesOf(world: AtlasWorldBody): Partial<Record<Cause, Span>> {
  const where = whereOf(world);
  const warmthK = Math.max(1, world.T + KELVIN);
  const pullMs2 = gravityMS2(world.body.mass, world.body.radius);
  const airPa = world.air.p * 1e5;
  const lightWm2 = starFluxWm2(world);
  if (where === 'space') return { time: [0, 0.1, 14, 15] };
  if (where === 'star') return { warmth: [Math.max(1500, warmthK * 0.5), warmthK * 0.75, warmthK * 1.4, Math.max(12000, warmthK * 2)], time: [0, 0.1, 14, 15] };
  if (where === 'cloud') return { pull: [Math.max(0.05, pullMs2 / 8), Math.max(0.2, pullMs2 / 3), Math.max(10, pullMs2 * 3), Math.max(60, pullMs2 * 8)], time: [0, 0.1, 14, 15] };
  const swing = Math.max(25, world.swing);
  const askT = world.asks.ground?.T;
  const bestLowK = askT ? Math.min(Math.max(0, warmthK - swing), Math.max(0, askT[0]! + KELVIN)) : Math.max(0, warmthK - swing);
  const bestHighK = askT && askT[1]! < 5000 ? Math.max(warmthK + swing, askT[1]! + KELVIN) : warmthK + swing;
  const warmth: Span = [Math.max(0, bestLowK * 0.4 - 40), bestLowK, bestHighK, Math.max(bestHighK * 2 + 80, askT && askT[1]! >= 5000 ? 1e4 : 0)];
  const pull: Span = world.body.kind === 'small'
    ? [0, 0, Math.max(0.5, pullMs2 * 10), Math.max(3, pullMs2 * 50)]
    : roundSpan(pullMs2, 2, 6);
  const air: Span = airPa < 5e3
    ? [-1, 0, Math.max(5e3, airPa * 5), Math.max(5e4, airPa * 20)]
    : roundSpan(airPa, 3, 30);
  return {
    warmth,
    pull,
    air,
    ...world.life?.feeds === 'light' && lightWm2 > 0 ? { light: roundSpan(lightWm2, 2.5, 10) } : {},
  };
}

function checkDensity(body: AtlasWorldBody, original: AtlasWorldBody): Verdict<AtlasWorldBody> {
  if (NO_SOLID.has(body.body.kind) || original.broken.some(b => b.rule === 'density')) return HOLDS;
  const bounds = DENSITY_BOUNDS[body.body.made];
  if (!bounds) return HOLDS;
  const rho = densityKgM3(body.body.mass, body.body.radius);
  if (rho >= bounds[0] && rho <= bounds[1]) return HOLDS;
  const origRho = densityKgM3(original.body.mass, original.body.radius);
  if (origRho < bounds[0] || origRho > bounds[1]) return HOLDS;
  return { holds: false, why: `density ${Math.round(rho)} kg/m3 outside ${body.body.made} bounds` };
}

function checkSpin(body: AtlasWorldBody, original: AtlasWorldBody): Verdict<AtlasWorldBody> {
  if (NO_SOLID.has(body.body.kind) || !(body.body.day > 0) || original.broken.some(b => b.rule === 'spin')) return HOLDS;
  const omega = 2 * Math.PI / (body.body.day * 3600);
  const g = gravityMS2(body.body.mass, body.body.radius);
  const held = 1 - omega * omega * (body.body.radius * EARTH_M) / g;
  if (held > 0) return HOLDS;
  return { holds: false, why: 'spin throws off surface material' };
}

const SOLVENT_MAP: Readonly<Record<string, Solvent | undefined>> = solvents;

function checkLiquid(body: AtlasWorldBody, original: AtlasWorldBody): Verdict<AtlasWorldBody> {
  if (!(body.liquid.cover > 0) || original.broken.some(b => b.rule === 'liquid')) return HOLDS;
  const solvent = SOLVENT_MAP[body.liquid.what];
  if (!solvent) return HOLDS;
  const nativeMelt = body.liquid.what === body.body.made;
  const vapourPa = nativeMelt ? meltVapourPa(solvent, body.T + KELVIN) : 0;
  const span = liquidSpanK(solvent, Math.max(body.air.p, vapourPa / 1e5));
  const origSolvent = SOLVENT_MAP[original.liquid.what];
  const origNative = original.liquid.what === original.body.made;
  const origVapour = origNative && origSolvent ? meltVapourPa(origSolvent, original.T + KELVIN) : 0;
  const origSpan = origSolvent ? liquidSpanK(origSolvent, Math.max(original.air.p, origVapour / 1e5)) : null;
  if (!origSpan || original.T + original.swing < origSpan[0] - KELVIN - 3 || original.T - original.swing > origSpan[1] - KELVIN) return HOLDS;
  if (!span) return { holds: false, why: `${body.liquid.what} cannot stay liquid at ${body.air.p} bar` };
  const tK = body.T + KELVIN;
  if (tK + body.swing >= span[0] - 3 && tK - body.swing <= span[1]) return HOLDS;
  const clampedK = Math.min(span[1], Math.max(span[0], tK));
  if (Math.abs(clampedK - tK) <= 18) {
    return { holds: false, why: `warmth adjusted for liquid ${body.liquid.what}`, mended: { ...body, T: Number((clampedK - KELVIN).toPrecision(4)) } };
  }
  return { holds: false, why: `${body.liquid.what} is outside its liquid span` };
}

const bulk = { group: 'bulk', hangs: 1 };
const climateGroup = { group: 'climate', hangs: 0.7 };
const ATLAS_PARTS: Handles['parts'] = {
  ground: { fits: 'world-ground' },
  air: { fits: 'world-air' },
  sky: { fits: 'world-sky' },
  life: { fits: 'world-life' },
  people: { fits: 'world-people' },
};

function handles(world: AtlasWorldBody): Handles {
  const numbers: Record<string, NumberHandle> = {
    mass: byFactor(world.body.mass, [['body', 'mass']], 'M_earth', { by: 1.4, ...bulk }),
    radius: byFactor(world.body.radius, [['body', 'radius']], 'R_earth', { by: Math.cbrt(1.4), ...bulk }),
    warmth: { scale: 'even', at: [['T']], unit: 'C', range: [Math.max(-272, world.T - 12), world.T + 12], ...climateGroup },
    albedo: { scale: 'even', at: [['body', 'albedo']], unit: 'share', range: [Math.max(0.03, world.body.albedo - 0.08), Math.min(0.95, world.body.albedo + 0.08)] },
  };
  if (!world.body.locked && world.body.day > 0) numbers.day = byFactor(world.body.day, [['body', 'day']], 'h', { by: 1.4 });
  if (!world.body.locked) numbers.tilt = byDegrees(world.body.tilt, [['body', 'tilt']], 0, 90);
  if (world.air.p > 0) numbers['air pressure'] = byFactor(world.air.p, [['air', 'p']], 'bar', { by: 1.5, ...climateGroup });
  if (world.wind > 0) numbers.wind = byFactor(world.wind, [['wind']], 'm/s', { by: 1.4 });
  if (world.liquid.cover > 0) numbers.wetness = byFactor(world.liquid.cover, [['liquid', 'cover']], 'share', { by: 1.3, most: 1 });
  if (world.stars.length > 0 && world.stars[0]!.far > 0) {
    numbers['sun distance'] = byFactor(world.stars[0]!.far, [['stars', 0, 'far']], 'au', { by: 1.2, group: 'climate', hangs: -0.6 });
  }
  return { numbers, choices: {}, parts: ATLAS_PARTS };
}

function lent(body: AtlasWorldBody, slot: string, donor: AtlasWorldBody): AtlasWorldBody {
  switch (slot) {
    case 'ground': return { ...body, ground: donor.ground, look: { ...body.look, land: donor.look.land, ground: donor.look.ground } };
    case 'air': return { ...body, air: donor.air, T: donor.T, swing: donor.swing, wind: donor.wind, weather: donor.weather, liquid: donor.liquid, look: { ...body.look, sky: donor.look.sky } };
    case 'sky': return { ...body, stars: donor.stars, ...donor.host ? { host: donor.host } : {}, moons: donor.moons, rings: donor.rings, sky: donor.sky, look: { ...body.look, sky: donor.look.sky } };
    case 'life': return { ...body, life: donor.life, look: { ...body.look, grow: donor.look.grow, beasts: donor.look.beasts } };
    case 'people': return { ...body, people: donor.people, look: { ...body.look, build: donor.look.build } };
    default: return body;
  }
}

function build(world: AtlasWorldBody): AtlasWorldBuilt {
  const radiusM = world.body.radius * EARTH_M;
  const g = gravityMS2(world.body.mass, world.body.radius);
  const rho = densityKgM3(world.body.mass, world.body.radius);
  const warmthK = world.T + KELVIN;
  const pressurePa = world.air.p * 1e5;
  return {
    land: {
      radiusM,
      gravityMS2: g,
      densityKgM3: rho,
      dayS: world.body.day * 3600,
      locked: world.body.locked,
      pressurePa,
      warmthK,
      swingK: world.swing,
      wet: world.liquid.cover,
      windMS: world.wind,
      solvent: world.liquid.what,
      terrainKind: world.look.land.kind,
      groundKind: world.look.ground,
      albedo: world.body.albedo,
    },
    climate: {
      bareK: bareWarmthK(world),
      meanK: warmthK,
      swingK: world.swing,
      pressurePa,
      windMS: world.wind,
      liquid: { what: world.liquid.what, cover: world.liquid.cover },
      skyTags: world.look.sky,
    },
    life: world.life ? {
      chem: world.life.chem,
      feeds: world.life.feeds,
      standingKgM2: world.life.stand,
      growParts: world.look.grow,
      beastParts: world.look.beasts,
    } : null,
    people: world.people ? {
      who: world.people.who,
      state: world.people.state,
      powerW: world.people.power,
      buildParts: world.look.build,
    } : null,
    sky: {
      stars: world.stars,
      ...world.host ? { host: world.host } : {},
      moons: world.moons,
      rings: world.rings,
      skyTags: world.look.sky,
    },
  };
}

const WORLDS: readonly AtlasWorldBody[] = rawWorlds;

export const atlasWorlds: Family<AtlasWorldBody, AtlasWorldBuilt> = {
  name: 'atlas world',
  kind: 'world',
  laws: [
    { name: 'Density matches material', judge: checkDensity },
    { name: 'Spin holds the ground', judge: checkSpin },
    { name: 'Liquid stays within its span', judge: checkLiquid },
  ],
  originals: (): readonly (Original & { readonly body: AtlasWorldBody })[] => WORLDS.map(world => ({
    id: `world:${world.id}`,
    name: world.name,
    author: 'owner' as const,
    body: world,
    goesWith: [world.body.kind, world.body.made, world.liquid.what, world.group],
    causes: causesOf(world),
    where: whereOf(world),
    ...world.people ? { imagined: 'peoples' as const } : world.life ? { imagined: 'life' as const } : {},
  })),
  handles,
  lent,
  named: (world, id, name) => ({
    ...world,
    id,
    name,
    title: '',
    idea: '',
    see: '',
    later: '',
    ground: '',
    weather: '',
    sky: '',
    stand: { where: '', when: '' },
    lends: [],
    needs: [],
    uses: [],
    sources: [],
    broken: [],
    ...world.life ? { life: { ...world.life, plans: '', web: '', moves: '' } } : {},
    ...world.people ? { people: { ...world.people, who: '', high: '', build: '', why: '', ruins: '' } } : {},
  }),
  build,
  rough: world => worldSketch({
    radiusM: world.body.radius * EARTH_M,
    warmthK: world.T + KELVIN,
    wet: world.liquid.cover,
    airPa: world.air.p * 1e5,
    starK: world.stars[0]?.teff ?? 5772,
  }),
};

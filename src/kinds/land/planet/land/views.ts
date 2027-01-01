import { add, cross, dot, scale, sub, unit } from '../../../../core/math/vec';
import { gasConstantJMolK } from '../../../../core/physics/constants';
// source: cloud/planet-land-2 planet-surfaces/sheets.ts
import views from '../../../../makers/land/terrain/views/index.json';
import dry from '../../../../makers/land/terrain/views/dry.json';
import fire from '../../../../makers/land/terrain/views/fire.json';
import kinds from '../../../../makers/land/terrain/views/kinds.json';
import lava from '../../../../makers/land/terrain/views/lava.json';
import faults from '../../../../makers/land/terrain/views/faults.json';
import crags from '../../../../makers/land/terrain/views/crags.json';
import earth from '../../../../makers/land/terrain/views/earth.json';
import water from '../../../../makers/land/terrain/views/water.json';
import { PC_PER_KM, childFrame } from '../../../../core/physics/frames/coordinates';
import { SUN_POSITION, MILKY_WAY_KPC_PER_UNIT, galacticDirection } from '../../../../makers/cosmos/galaxy/catalogue/milky-way';
import { sceneFrame } from '../../../../universe/time/scene-frames';
import { thinAir } from '../../../../makers/land/planet-sites/air';
import { AIR } from '../../../../makers/land/surfaces/air';
import { AU_M, SUN_RADIUS_M, type BodyScene } from '../../../../engine/simulate/worlds/scene';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { meanRadiusM } from '../../../../core/physics/dynamics/figure';
import { JUPITER, WORLDS as LIVING, airOf, type Planet } from '../../../../makers/land/planet-sites/living/record';
import { hasCloud } from '../../../../makers/land/terrain/cloud';
import { geologyOf, oldWorld, sortOf, type MadeKind } from '../../../../makers/land/planet-sites/made';
import { broken } from '../../../../core/result';
import { handMetered } from './hand-meter';
import { siteOf } from '../../../../makers/land/planet-sites/site-place';

export interface LandView {
  id: string; name: string; made: MadeKind;
  eye: Vector3; fwd: Vector3; up: Vector3; sun: Vector3; fov: number;
  hours?: number; ev?: number;
  behind?: { way: Vector3; rad: number; giant?: true };
  second?: { way: Vector3; rad: number; share: number };
}
// source: cloud/planet-clouds-4, planet-land-2, planet-lava, planet-geology, landforms-dry/water
const SHEETS: Readonly<Record<string, Partial<BodyScene>>> = {
  'lava-night': { exposed: Math.log2(2e5) }, 'lava-orbit': { share: .97 }, 'lava-ground': { share: .99 }, 'lava-field': { exposed: Math.log2(24.5) }, 'lava-air': { exposed: Math.log2(24.5) },
  'land-delta': { exposed: Math.log2(7.5) }, 'land-valley': { share: .9 }, 'land-river': { share: .9 }, 'land-meanders': { share: .9 },
  'io-day': { greyAt: 300 }, 'io-plume': { greyAt: 170 }, 'io-night': { greyAt: .02 }, 'magma-day': { greyAt: 8e6 }, 'magma-crescent': { greyAt: 9e5 }, 'magma-night': { greyAt: 700 }, young: { greyAt: 9e4 },
  'water-coast-air': { exposed: Math.log2(4.677) }, 'water-coast-low': { exposed: Math.log2(6.7) }, 'water-falls-air': { exposed: Math.log2(3.532) }, 'water-falls-low': { exposed: Math.log2(3.195) },
};
function oldPicture(v: LandView): Partial<BodyScene> {
  const own = SHEETS[v.id] ?? {}, site = siteOf(v.made);
  if (v.made === 'first-earth') return { seenIn: 'eye', white: 'star', film: 'planet-clouds', drew: 'brightness', ...(v.ev === undefined ? {} : { exposed: v.ev }) };
  if (v.made === 'io' || v.made === 'magma' || v.made === 'young') return { film: 'planet-lava', white: 'screen', ...own };
  if (geologyOf(v.made)) return { film: 'planet-geology', exposed: 0 };
  if (!site) return own;
  if (v.id.startsWith('water-')) return { film: 'landforms-water', ...own };
  // source: cloud/land-kinds land-kinds/draw.ts, its worlds without air are metered by the beam alone
  const air = site.air ?? (site.site.startsWith('kind-') ? 'none' : undefined);
  // source: cloud/landforms-dry landforms/draw.ts, its pictures are metered by their own brightest twentieth; the makers after it hold a card
  if (v.id.startsWith('dry-')) return { film: 'landforms', ...own };
  const exposed = air === 'earth' || air === 'dusty' || air === 'none' ? handMetered(site.site, air, v.eye, v.sun) : undefined;
  return { film: 'landforms', ...(exposed === undefined ? {} : { exposed }), ...own };
}
interface RawView {
  id: string; name: string; made: unknown;
  eye: number[]; fwd: number[]; up: number[]; sun: number[]; fov: number;
  hours?: number; ev?: number;
  behind?: { way: number[]; rad: number; giant?: boolean };
  second?: { way: number[]; rad: number; share: number };
}
const isMadeKind = (m: unknown): m is MadeKind =>
  typeof m === 'string' || (typeof m === 'object' && m !== null && ('geology' in m || 'site' in m || 'grown' in m));
const vec3 = (v: readonly number[]): Vector3 => {
  if (v.length !== 3) broken('Land view vector needs three numbers');
  return [v[0]!, v[1]!, v[2]!];
};
function toLandView(v: RawView): LandView {
  if (!isMadeKind(v.made)) broken(`Invalid land view kind for ${v.id}`);
  return {
    id: v.id, name: v.name, made: v.made,
    eye: vec3(v.eye), fwd: vec3(v.fwd), up: vec3(v.up), sun: vec3(v.sun), fov: v.fov,
    ...(v.hours === undefined ? {} : { hours: v.hours }),
    ...(v.ev === undefined ? {} : { ev: v.ev }),
    ...(v.behind ? { behind: { way: vec3(v.behind.way), rad: v.behind.rad, ...(v.behind.giant ? { giant: true as const } : {}) } } : {}),
    ...(v.second ? { second: { way: vec3(v.second.way), rad: v.second.rad, share: v.second.share } } : {}),
  };
}
const RAW_VIEWS: readonly RawView[] = [...views, ...dry, ...water, ...fire, ...kinds, ...lava, ...faults, ...crags, ...earth];
export const LAND_VIEWS: readonly LandView[] = RAW_VIEWS.map(toLandView);
export const worldName = (m: MadeKind) => typeof m === 'string' ? m : 'geology' in m ? m.geology : 'site' in m ? m.site : m.grown;
const OPEN = { ...LIVING.wet, gravity: 9.81, rivers: false } as const;
const SEA = { ...LIVING.wet, gravity: 9.81, clouds: 'off', rivers: false } as const;
const TAR = { ...LIVING.thick, gravity: 1.352, warmth: 94, pressure: 1.5e5, gases: { ch4: 0.05 }, haze: 0.76 } as const;
const DIM = { ...LIVING.thick, gravity: 8.87, warmth: 330, pressure: 1.9e5, gases: { co2: 0.96 }, haze: 1.8, hazeKind: 'tar' } as const;
const atmosphereOf = (planet: Planet) => ({ air: airOf(planet)!, gases: planet.gases, recipe: planet });
// source: cloud/land-kinds planet-surfaces/air.ts and lands/dry.ts, haze of 6e-6 and 1.4e-5 per metre at the ground, 1300 m deep
const HAZE_DEEP_M = 1300, CLEAN_HAZE = 6e-6 * HAZE_DEEP_M, DUSTY_HAZE = 1.4e-5 * HAZE_DEEP_M;
const siteAir = { earth: atmosphereOf({ ...SEA, haze: CLEAN_HAZE }) };
const atmospheres = {
  earth: atmosphereOf(SEA), dusty: atmosphereOf({ ...SEA, haze: DUSTY_HAZE, hazeKind: 'dust' }),
  titan: atmosphereOf(TAR), thick: atmosphereOf(DIM), mars: { air: thinAir, gases: LIVING.dry.gases, recipe: LIVING.dry },
  // source: planet-surfaces air.ts, a clear day on Mars, the depth of its dust straight up
  'clear mars': { air: { ...thinAir, dust: { ...thinAir.dust, depth: AIR.mars!.mie * AIR.mars!.hm } }, gases: LIVING.dry.gases, recipe: LIVING.dry },
};
// source: makers/land/terrain/landforms/water/channels/scenes.ts (ior); K
const METHANE = { index: 1.28, freezes: 90.7 };
// source: NASA Jupiter fact sheet, equatorial radius; albedo ESTIMATE; the turn about its pole as the old scenes had it
const JUPITER_EQUATOR_M = 7.15e7;
// source: ESTIMATE, these moons travel in the plane of Jupiter's equator, so its bands lie across the way to it; its pole leans from the picture's up by its own tilt
function jupiterAt(id: string, from: (way: Vector3, farM: number) => Vector3, way: Vector3, { up, fwd }: Pick<LandView, 'up' | 'fwd'>, farM: number) {
  const right = unit(cross(fwd, up)), level = unit(sub(up, scale(way, dot(up, way))));
  const pole = add(scale(level, Math.cos(JUPITER.tilt)), right, Math.sin(JUPITER.tilt));
  return { id, position: from(way, farM), radiusM: meanRadiusM(JUPITER_EQUATOR_M, JUPITER.flattening), temperatureK: 0, albedo: 0.45, gravity: JUPITER.gravity, inertia: 20000, planet: JUPITER, spin: { pole, periodS: JUPITER.day } };
}
export function landScene(v: LandView): BodyScene {
  const w = oldWorld(v.made), far = Math.sin(w.star.radius), dir = galacticDirection(75, 18), k = 4.1 / (1e3 * MILKY_WAY_KPC_PER_UNIT), radiusM = SUN_RADIUS_M * (w.star.T < 5000 ? 0.72 : w.star.T < 5500 ? 0.86 : 1), at: Vector3 = [radiusM / far, 0, 0];
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: v.id, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as Vector3, radius: 40 * AU_M });
  const from = (p: Vector3, s = 1) => at.map((x, i) => x + s * p[i]!) as Vector3;
  const site = siteOf(v.made), lakes = site?.wet && site.air === 'titan' ? { planet: { ...TAR, gravity: w.g, clouds: 'off' as const, rivers: false, water: 0, liquid: METHANE } } : null, sea = !lakes && ( geologyOf(v.made)?.geology === 'terra' || v.made === 'earth' || site?.wet);
  const atmosphere = site?.air ? { ...atmospheres, ...siteAir }[site.air]
    : sortOf(v.made) === 'mars' ? atmospheres['clear mars'] : geologyOf(v.made)?.geology === 'rust' ? atmospheres.mars
    : geologyOf(v.made)?.geology === 'terra' || sortOf(v.made) === 'earth' || v.made === 'first-earth' ? atmospheres.earth : undefined;
  const trace = site && !atmosphere && hasCloud(site.site) ? { pressurePa: 1e-7, temperatureK: 15000 * 0.04 * w.g / gasConstantJMolK, molarKg: 0.04, rayleighM2: 1e-31, dust: { ...thinAir.dust, depth: 0 } } : undefined;
  const giant = v.id === 'io-day' ? [jupiterAt('giant', from, v.fwd, v, 4.217e8)] : [];
  const b = v.behind, FAR_OFF = 3e8, behind = !b ? [] : b.giant ? [jupiterAt('behind', from, b.way, v, JUPITER_EQUATOR_M / Math.sin(b.rad))] : [{ id: 'behind', position: from(b.way, FAR_OFF), radiusM: FAR_OFF * Math.sin(b.rad), temperatureK: 0, albedo: 0.4, gravity: 10, inertia: 20000 }];
  const s2 = v.second, twin = s2 ? [{ id: 'sun b', position: from(s2.way, 2 * radiusM / Math.sin(s2.rad)), radiusM: 2 * radiusM, temperatureK: w.star.T * (s2.share * (far / Math.sin(s2.rad)) ** 2) ** .25 }] : [];
  return { frame, detailed: twin.length ? 2 : 1, time: 0n, look: { eye: from(v.eye), fwd: v.fwd, up: v.up, fov: v.fov }, ...(v.hours === undefined ? {} : { hours: v.hours }), ...oldPicture(v), spheres: [
    { id: 'sun a', position: from(v.sun, radiusM / far), radiusM, temperatureK: w.star.T },
    { id: 'world', position: at, radiusM: w.R, temperatureK: 0, albedo: sortOf(v.made) === 'ice' ? 0.6 : v.made === 'first-earth' ? 0.3 : 0.12, gravity: w.g, ...(lakes ?? {}), ...(sea ? { planet: { ...(v.id.startsWith('world-') ? OPEN : SEA), gravity: w.g } } : {}), land: { seed: w.seed, gravity: w.g, oldestGyr: w.age, made: v.made }, 
      groundDesign: { gases: atmosphere?.gases, wetSurface: !!(sea || lakes || site?.wet), ...atmosphere && { airRecipe: { ...atmosphere.recipe, gravity: w.g } } },
      air: atmosphere?.air ?? trace,
      ...(v.made === 'first-earth' ? { planet: { ...LIVING.wet, seed: w.seed, gravity: w.g, clouds: 'off' as const, weather: 'first-earth' as const } } : v.made === 'io' ? { thrown: 'plumes' as const } : v.made === 'young' ? { thrown: 'disc' as const } : {}) }, ...giant, ...behind, ...twin,
  ] };
}

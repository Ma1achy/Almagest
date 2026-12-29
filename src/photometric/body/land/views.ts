/** Scenes of the old made worlds, each from the camera and under the light of its picture (cloud/planet-land-2, planet-surfaces/sheets.ts; views.json is written from that list). */
import views from '../../../land-makers/views.json';
import dry from '../../../land-makers/views-dry.json';
import fire from '../../../land-makers/views-fire.json';
import kinds from '../../../land-makers/views-kinds.json';
import lava from '../../../land-makers/views-lava.json';
import faults from '../../../land-makers/views-faults.json';
import crags from '../../../land-makers/views-crags.json';
import minerals from '../../../land-makers/views-minerals.json';
import small from '../../../land-makers/views-small.json';
import water from '../../../land-makers/views-water.json';
import { PC_PER_KM, childFrame } from '../../../core/frames';
import { SUN_POSITION, MILKY_WAY_KPC_PER_UNIT, galacticDirection } from '../../milky-way';
import { sceneFrame } from '../../scene/frames';
import { thinAir } from '../air';
import { AU_M, SUN_RADIUS_M, type BodyScene } from '../scene';
import type { V3 } from '../light';
import { WORLDS as LIVING, airOf } from '../living/record';
import { hasCloud } from '../../../land-makers/cloud';
import { geologyOf, oldWorld, siteOf, onOld, type MadeKind } from './made';

/** `eye`, `fwd`, `up`, `sun`: on the world's own old axes, m from its middle; `fov`: degrees from the picture's bottom to its top. */
export interface LandView { id: string; name: string; made: MadeKind; eye: V3; fwd: V3; up: V3; sun: V3; fov: number; /** Of the weather's clock, for a world with clouds of its own. */ hours?: number; /** Of its picture, stops. */ ev?: number; /** A world in its sky: the way to it, how wide half of it stands there (radians), and whether it has bands of cloud. */ behind?: { way: V3; rad: number; giant?: true }; /** A second sun: the way to it, half its width, radians, and its light as a share of the first one's. */ second?: { way: V3; rad: number; share: number } }
/**
 * How the old picture of each scene was developed (films: graph/looks.ts OLD_FILMS), and where that stands in the old programs (photoreal/tools/objects):
 * first-earth       cloud/planet-clouds-4: exposure planet-clouds/sheets3.sh, third number of the picture's line (low-orbit .5, plane .1, globe-full 0), over the key 1.30 / 28000 of develop.py line 18;
 *                   white planet-clouds/src/render.rs, the last line of Air::load, a white card in open space; drew render.rs, Scene::draw, lines 173 to 178: the mean brightness of a pixel's rays;
 *                   film develop.py lines 14 to 18, in place of "eye" while the scene is seen in that look.
 * mars moon ice     cloud/planet-land-2, planet-surfaces/draw.ts and sheets.ts: the look `world` itself. lava too, with the shares and exposures of SHEETS below.
 * io magma young    cloud/planet-lava, planet-lava/draw.ts lines 103 to 110: `mid`, the light shown as middle grey; the screen's own white (develop.ts).
 * geology           cloud/planet-geology: one exposure for all.
 * mineral-*         cloud/planet-elements, planet-elements/sheets.py: all asteroids at one exposure, `e=2.4`; the round worlds by the key that stands in its table W.
 * dry-* water-*     cloud/landforms-dry, cloud/landforms-water: the light of a grey card at the place, by draw.ts line 48 and view.ts `light`.
 */
const SHEETS: Readonly<Record<string, Partial<BodyScene>>> = {
  // sheets.ts lines 95, 90, 110; DARK of lines 65 and 66 is 2.6 / whiteCard(1, .45, 0), 24.5.
  'lava-night': { exposed: Math.log2(2e5) }, 'lava-orbit': { share: .97 }, 'lava-ground': { share: .99 }, 'lava-field': { exposed: Math.log2(24.5) }, 'lava-air': { exposed: Math.log2(24.5) },
  'io-day': { greyAt: 300 }, 'io-plume': { greyAt: 170 }, 'io-night': { greyAt: .02 }, 'magma-day': { greyAt: 8e6 }, 'magma-crescent': { greyAt: 9e5 }, 'magma-night': { greyAt: 700 }, young: { greyAt: 9e4 },
  // .42 / .18 over the light at the place, for a card above the air.
  'water-coast-air': { exposed: Math.log2(4.677) }, 'water-coast-low': { exposed: Math.log2(6.7) }, 'water-falls-air': { exposed: Math.log2(3.532) }, 'water-falls-low': { exposed: Math.log2(3.195) },
};
const MINERAL_KEYS: Readonly<Record<string, number>> = { 'mineral-mercury': .45, 'mineral-mars': .34, 'mineral-sulphur': .45, 'mineral-carbon': .42, 'mineral-metal': .45 };
function oldPicture(v: LandView): Partial<BodyScene> {
  const own = SHEETS[v.id] ?? {}, site = siteOf(v.made);
  if (v.made === 'first-earth') return { seenIn: 'eye', white: 'star', film: 'planet-clouds', drew: 'brightness', ...(v.ev === undefined ? {} : { exposed: v.ev }) };
  if (v.made === 'io' || v.made === 'magma' || v.made === 'young') return { film: 'planet-lava', white: 'screen', ...own };
  if (typeof v.made === 'string' && v.made.startsWith('mineral-')) { const key = MINERAL_KEYS[v.id]; return { film: 'planet-elements', ...(v.made.startsWith('mineral-asteroid') ? { exposed: Math.log2(2.4) } : key ? { key } : {}) }; }
  if (geologyOf(v.made)) return { film: 'planet-geology', exposed: 0 };
  return site ? { film: v.id.startsWith('water-') ? 'landforms-water' : 'landforms', ...own } : own;
}
export const LAND_VIEWS = [...views, ...dry, ...water, ...fire, ...kinds, ...lava, ...faults, ...crags, ...minerals, ...small] as unknown as readonly LandView[];
/** What the worlds of one maker have in common, for lists that show each world once. */
export const worldName = (m: MadeKind) => typeof m === 'string' ? m : 'geology' in m ? m.geology : 'small' in m ? 'small' : m.site;
/** The sea of planet-geology's wet world: the engine's own, without clouds, as its pictures were. */
const SEA = { ...LIVING.wet, gravity: 9.81, clouds: 'off', rivers: false } as const;
/** Air of the old landforms' worlds: the Earth's; thick and orange over cold ice (its depth thinned as theirs was, so that the ground shows from some km); thin and dusty. */
const TAR = { ...LIVING.thick, gravity: 1.352, warmth: 94, pressure: 1.5e5, gases: { ch4: 0.05 }, haze: 0.76 } as const;
/** The lowest air of a world under cloud that never opens: the old pictures had an even orange sky and a sixth of the light as a beam. Its real weight is past what the air's tables hold. */
const DIM = { ...LIVING.thick, gravity: 8.87, warmth: 330, pressure: 1.9e5, gases: { co2: 0.96 }, haze: 1.8, hazeKind: 'tar' } as const;
/** Liquid methane: it bends light as the old scene of its rivers had it (landforms-water/water/scenes.ts, ior), and freezes at 90.7 K. */
const METHANE = { index: 1.28, freezes: 90.7 };
export function landScene(v: LandView): BodyScene {
  const sort = typeof v.made === 'string' ? v.made.replace(/^(first|mineral)-/, '') : '';
  const w = oldWorld(v.made), far = Math.sin(w.star.radius), dir = galacticDirection(75, 18), k = 4.1 / (1e3 * MILKY_WAY_KPC_PER_UNIT), radiusM = SUN_RADIUS_M * (w.star.T < 5000 ? 0.72 : w.star.T < 5500 ? 0.86 : 1), at: V3 = [radiusM / far, 0, 0];
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: v.id, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as V3, radius: 40 * AU_M });
  const from = (p: V3, s = 1) => { const q = onOld(p); return at.map((x, i) => x + s * q[i]!) as V3; };
  const site = siteOf(v.made), lakes = site?.wet && site.air === 'titan' ? { planet: { ...TAR, gravity: w.g, clouds: 'off' as const, rivers: false, water: 0, liquid: METHANE } } : null, sea = !lakes && ( geologyOf(v.made)?.geology === 'terra' || site?.wet);
  const siteAir = site?.air === 'earth' ? airOf(SEA)! : site?.air === 'dusty' ? airOf({ ...SEA, haze: 0.1, hazeKind: 'dust' })! : site?.air === 'titan' ? airOf(TAR)! : site?.air === 'thick' ? airOf(DIM)! : site?.air === 'mars' ? thinAir : undefined;
  // The march of the air is what draws thrown gas: where there is no air it gets a trace that nobody sees, deep enough for the gas.
  const trace = site && !siteAir && hasCloud(site.site) ? { pressurePa: 1e-7, temperatureK: 15000 * 0.04 * w.g / 8.314, molarKg: 0.04, rayleighM2: 1e-31, dust: { ...thinAir.dust, depth: 0 } } : undefined;
  // Io by day has its giant behind it, as wide as it stands in Io's sky.
  const giant = v.id === 'io-day' ? [{ id: 'giant', position: from(v.fwd, 4.217e8), radiusM: 7.15e7, temperatureK: 0, albedo: 0.45, gravity: 24.8, inertia: 20000, planet: LIVING.giant, spin: { pole: [-0.03, 0.02, 1] as V3, periodS: 35730 } }] : [];
  const b = v.behind, FAR_OFF = 3e8, behind = b ? [{ id: 'behind', position: from(b.way, FAR_OFF), radiusM: FAR_OFF * Math.sin(b.rad), temperatureK: 0, albedo: 0.4, gravity: 10, inertia: 20000, ...(b.giant ? { planet: LIVING.giant, spin: { pole: [-0.03, 0.02, 1] as V3, periodS: 35730 } } : {}) }] : [];
  const s2 = v.second, twin = s2 ? [{ id: 'sun b', position: from(s2.way, 2 * radiusM / Math.sin(s2.rad)), radiusM: 2 * radiusM, temperatureK: w.star.T * (s2.share * (far / Math.sin(s2.rad)) ** 2) ** .25 }] : [];
  return { frame, detailed: twin.length ? 2 : 1, time: 0n, look: { eye: from(v.eye), fwd: onOld(v.fwd), up: onOld(v.up), fov: v.fov }, ...(v.hours === undefined ? {} : { hours: v.hours }), ...oldPicture(v), spheres: [
    { id: 'sun a', position: from(v.sun, radiusM / far), radiusM, temperatureK: w.star.T },
    { id: 'world', position: at, radiusM: w.R, temperatureK: 0, albedo: sort === 'ice' ? 0.6 : v.made === 'first-earth' ? 0.3 : 0.12, gravity: w.g, ...(lakes ?? {}), ...(sea ? { planet: { ...SEA, gravity: w.g } } : {}), land: { seed: w.seed, gravity: w.g, oldestGyr: w.age, made: v.made }, ...(siteAir ?? trace ? { air: (siteAir ?? trace)! } : sort === 'mars' || geologyOf(v.made)?.geology === 'rust' ? { air: thinAir } : geologyOf(v.made)?.geology === 'terra' ? { air: airOf(SEA)! } : v.made === 'first-earth' ? { air: airOf(LIVING.wet)!, planet: { ...LIVING.wet, seed: w.seed, gravity: w.g, clouds: 'off' as const, weather: 'first-earth' as const } } : v.made === 'io' ? { thrown: 'plumes' as const } : v.made === 'young' ? { thrown: 'disc' as const } : {}) }, ...giant, ...behind, ...twin,
  ] };
}

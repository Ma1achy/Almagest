/**
 * A star system: spheres that shine and spheres that are lit (docs/planet-architecture.md, step 1). Positions are metres in
 * the system's own frame, on scene axes, in double precision. Colours are not stored: every band's light comes from a temperature.
 */
import type { AuroraOver } from '../../kinds/aurora/index';
import type { OrbitWay } from '../way';
import type { Fell } from '../../core/matter/ejecta';
import type { SenseObs } from '../camera/senses/sense';
import type { LookId, OldFilmId } from '../camera/graph/looks';
import { phase, rate, type Moment } from '../../universe/time/clock';
import type { StarPlace } from '../../universe/address';
import { PC_PER_KM, childFrame, type Frame } from '../../core/camera/frames';
import { LADDERS } from '../../kinds/small/ladder';
import { onSheet, smallFrame, wayTo, type SmallThing } from '../../kinds/small/thing';
import type { FlightFrames } from '../../core/camera/state';
import { galacticDirection, SUN_POSITION, MILKY_WAY_KPC_PER_UNIT } from '../../makers/galaxy/catalogue/milky-way';
import { sceneFrame } from '../../universe/time/scene-frames';
import { thinAir, type Air } from './air';
import { radiance } from '../../core/light/planck';
import type { V3 } from '../../core/light/sunlight';
import type { Lamp } from './light/lamp';
import type { StarLook } from '../../kinds/star/index';
import type { CompactLook } from '../../kinds/star/neutron';
import type { ShellLook } from '../../universe/systems/stars/nova';
import type { FeedingLook } from '../../universe/systems/stars/feeding-look';
import type { GasStarLook } from '../../universe/systems/stars/gas-star-look';
import { DISC_RG, FEEDING } from '../../universe/systems/stars/hole';
import { gravityM, SHADOW_RG, thinDisc, type HoleDisc } from '../../universe/systems/stars/hole-disc';
import { BELTS, type BeltKind } from '../../universe/systems/discs/belts';
import { FIELDS, isField, type FieldKind } from '../../universe/systems/discs/field';
import { BIRTH_KINDS, birthOf, type Birth, type BirthKind } from '../../kinds/young-disc/record';
import type { SystemDust } from './system/dust';
import type { Bent } from '../light/lens/view/scene';
import type { Ring } from '../../universe/systems/record';
import type { Tilted } from '../../kinds/ring/tilted';
import { finestLevel } from '../../core/math/cube';
import { waitsForPlace } from '../../kinds/planet/land/made/placed';
import { drawnHeight, heldHeight, heldWhole, type Drawn } from '../../kinds/planet/land/ground/held';
import { inWorker } from '../../kinds/planet/land/made';
import { endsOf, groundHeight, unevenOf, world, type Land } from '../../kinds/planet/land/ground/relief';
import { airOf, landOf, type Planet } from '../../kinds/planet/living/record';
import { waitsForMap } from '../../kinds/planet/living/ground/relief';

export interface Sphere {
  moon?: boolean;
  id: string;
  position: V3;
  radiusM: number;
  /** Of a star. A lit sphere has a temperature at every place, from the light it takes (warm.ts). */
  temperatureK: number;
  /** Of a star: what covers it, drawn where it is wide enough (star.ts). Without it a star is an even disc. */
  star?: StarLook;
  /** Of a neutron star or a white dwarf: its field, heat and what falls on it (neutron.ts). */
  compact?: CompactLook;
  /** What an old nova on it threw off. */
  shell?: ShellLook;
  /** What falls on it from a star beside it (feeding.ts). */
  eats?: FeedingLook;
  /** Of a star whose look is its gas or dust (gas-star.ts). */
  gassy?: GasStarLook;
  /** Of a black hole with a disc of gas (kinds/black-hole/layer.ts). `axes`: the disc's own, right-handed as one sees them, as rows on the scene's axes; its pole last, and its gas turns from the first to the second. */
  hole?: { disc: HoleDisc; axes: number[] };
  /** Of a young star: the disc in which its planets form (kinds/young-disc/layer.ts). `axes`: as of a hole. `since`: the moment its record holds for. */
  birth?: { disc: Birth | 'boiled' | BeltKind | FieldKind; axes: number[]; since: Moment };
  /** Share of light a lit sphere sends back, the same in all directions and bands. A sphere without it is a star. */
  albedo?: number;
  /** Thermal inertia of a lit sphere without ground, J m-2 K-1 s-1/2; as the Moon's soil when absent. */
  inertia?: number;
  /** Share of light sent back by wavelength (um), straight lines between; `albedo` then counts for its warmth only. */
  reflects?: readonly (readonly [um: number, share: number])[];
  /** Its ground: made of real substances, whose light and heat replace `albedo`. */
  land?: Land;
  /** Its air, held by this gravity (m s-2). */
  air?: Air; gravity?: number;
  /** What people or lava light there: on where the sun is down (lamps.ts). */
  lamps?: readonly Lamp[];
  /** A living planet: sea, weather, thick air or belts, all from this record (living/). One is drawn at a time; `land` and `air` follow from it (kinds/planet/living/scenes.ts). */
  planet?: Planet;
  /** Flat rings about its equator, with the temperature of their grains (ring.ts). */
  ring?: Ring & { kelvin: number };
  /** Rings that need not lie flat: tilted, warped, oval, through one another (kinds/ring/tilted.ts). */
  tilted?: Tilted;
  /** Aurora over it (src/kinds/aurora). */
  aurora?: AuroraOver;
  /** What a world of planet-lava has thrown up: the plumes of its vents, or the disc of a giant impact (thrown.ts); or what a fallen stone threw up over a world with air (fall.ts). */
  thrown?: 'plumes' | 'disc' | Fell;
  /** Turning about `pole` (system axes) once in `periodS`. */
  spin?: { pole: V3; periodS: number; /** Its own axes now, as rows on the system's: given where the clock alone does not say them (system.ts). */ axes?: number[]; /** Which way it turns about them: the sign of `Day.spin`. */ way?: 1 | -1 };
}
/** Things of a whole scene that an old maker laid (src/makers/made): plain words, made in a worker by the kind they name. */
export interface LaidRecord { kind: string; /** What the maker is asked. */ line: string; /** The sphere they stand on or over. */ body: string; /** Where the scene's origin lies, m from the sphere's middle on the axes of its ground, and how its axes lie there (engine/level/stand.ts). */ offset: V3; turn: readonly [number, number, number, number]; /** Words of the pool it may use where all of it is near; absent: as any other. */ poolWords?: number; /** It goes round its world (engine/way.ts), in the world's frame that does not turn with it. */ way?: OrbitWay; /** That way is round the system's sun, in the system's own frame; `body` is then only the world that is asked for it, the nearest. */ alone?: true; /** A small find of a world (src/guide/nods/stand.ts): its place on the ground is sought by the kind that makes it; `offset` and `turn` say nothing. */ find?: { id: string; address: string } }
export interface BodyScene {
  /** Where its star stands in the galaxy; absent for a system somebody set up. */
  of?: StarPlace;
  omittedBalls?: number;
  omittedGrounds?: number;
  omittedAir?: number;
  laid?: readonly LaidRecord[];
  frame: Frame;
  /** The moment shown, on the universe's clock: what repeats asks for its phase, never for seconds in a double. After a change the camera must `ride` to it (core/camera/state.ts). */
  time: Moment;
  spheres: Sphere[];
  /** Sources whose disc is cut finely: the strongest in the bands in use. The others get few strips. */
  detailed: number;
  /** Dust between the planets, a record for each star that has any (zodiac.ts). */
  dust?: SystemDust[];
  /** From where it is first seen: m and directions on the system's axes, degrees from the picture's bottom to its top. Absent: beside its first world. */
  look?: { eye: V3; fwd: V3; up: V3; fov: number };
  /** What bends its light, or how fast the eye flies in it (engine/light/lens/view/scene.ts). */
  bent?: Bent;
  /** Things of the small world: a leaf or a drop whose picture goes on down to atoms (small.ts). */
  small?: SmallThing[];
  /** The camera look its first picture was made in (engine/camera/graph/looks.ts): opening the scene puts it on, unless the visitor has chosen one. Absent: `world` for a scene with a world, else the look in use stays. */
  seenIn?: LookId;
  /** Its picture is made by another sense than sight (senses/): opening the scene asks for that, and leaving takes it back. */
  sensed?: SenseObs;
  /** Exposure of its first picture, stops over the old programs' own (engine/camera/meter/scene-exposure.ts); it holds in the look `seenIn`. Absent: the meter's. */
  exposed?: number;
  /** The same as the light that its first picture showed as middle grey, .18 before the film's curve, cd m-2. */
  greyAt?: number;
  /** The share of the pixels under the film's key, where its first picture had another than the film's usual one (looks.ts OldFilm.meter). */
  share?: number;
  /** What its first picture showed as white, in place of the look's own: `star`, a white card in its sun; a black body, K; or the screen's own. It holds in the look `seenIn`. Absent: the look's. */
  white?: number | 'star' | 'screen';
  /** The development of its first picture by the old program's own numbers (looks.ts OLD_FILMS), in place of the look's; it holds in the look `seenIn`. Absent: the look's. */
  film?: OldFilmId;
  /** Its first picture was drawn in brightness, every place as bright as it is; our light is counted a pixel, and a flat picture loses some toward its corners (45 degrees wide: a quarter). Set it only with the line
   * of the old program that shows it (kinds/planet/land/views.ts). It holds in the look `seenIn`. Absent: a pixel's light. */
  drew?: 'brightness';
  /** Hours of the made weather at the scene's moment, where a scene fixes them. */
  hours?: number;
  /** Heat maps are made again only when a sun's light has changed by more than this share (warm.ts). Absent: at every watt. */
  calm?: number;
}

export const AU_M = 149597870700;
export const SUN_RADIUS_M = 6.957e8;
/**
 * Linear limb darkening of a grey atmosphere in radiative balance: the disc shows the layer at optical depth mu, where
 * T^4 = 3/4 Teff^4 (mu + 2/3). At 0.55 um it gives the Sun 0.67 (seen: about 0.6), at 10 um 0.23.
 */
export const limbDarkening = (teffK: number, um: number, z = 0): number =>
  1 - radiance(teffK * 0.5 ** 0.25, um, z) / radiance(teffK * 1.25 ** 0.25, um, z);

/** The ball a fed hole is among the others: as wide as its shadow, as warm as makes up for all the disc sends out. */
export function livingSphere(p: Planet, id: string, position: V3, radiusM: number): Sphere {
  const land = landOf(p), air = airOf(p);
  return { id, position, radiusM, temperatureK: 0, albedo: p.giant ? 0.45 : 0.3, gravity: p.gravity, planet: p, spin: { pole: [-Math.sin(p.tilt) * Math.sin(p.lean ?? 0), Math.sin(p.tilt) * Math.cos(p.lean ?? 0), Math.cos(p.tilt)], periodS: p.day }, ...(land ? { land } : {}), ...(air ? { air } : {}), ...(p.giant ? { inertia: 20000 } : {}) };
}
export function holeSphere(id: string, position: V3, disc: HoleDisc, axes: number[]): Sphere {
  const radiusM = SHADOW_RG * gravityM(disc.massSun), watts = disc.eddington * 1.257e31 * disc.massSun;
  return { id, position, radiusM, temperatureK: (watts / (4 * Math.PI * radiusM ** 2 * 5.670374e-8)) ** .25, hole: { disc, axes } };
}
/** A hole with its thin disc alone, the pole toward the galaxy's north. 4.5e10 suns: gas round so heavy a one is no warmer than a star's skin, so it glows orange. */
export function fedHole(massSun = 4.5e10, eddington = FEEDING, seed = 1): BodyScene {
  const disc = thinDisc(massSun, eddington, DISC_RG, seed), frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: 'fed-hole', kind: 'system', unitPc: PC_PER_KM / 1e3, offset: [0, 0, 0], radius: 1e4 * gravityM(massSun) });
  return { frame, time: 0n, detailed: 2, spheres: [holeSphere('hole', [0, 0, 0], disc, [1, 0, 0, 0, -1, 0, 0, 0, 1])] };
}

/** Radius of a star of so many suns of light and this heat, m. */
export const starRadius = (lum: number, kelvin: number) => Math.sqrt(lum) * (5772 / kelvin) ** 2 * SUN_RADIUS_M;
/** A disc by its name: a record of its own, or a name whose record its march holds. */
export type DiscKind = BirthKind | 'boiled' | BeltKind | FieldKind;
export const isDisc = (x: unknown): x is DiscKind => x === 'boiled' || (BIRTH_KINDS as readonly unknown[]).includes(x) || typeof x === 'string' && Object.hasOwn(BELTS, x) || isField(x);
export const youngDisc = (kind: DiscKind, params: Readonly<Record<string, number>> = {}) => (BIRTH_KINDS as readonly string[]).includes(kind) ? birthOf(kind as BirthKind, params) : kind as 'boiled' | BeltKind | FieldKind;
/** Light (suns) and heat of its star. That of the boiled one is not known: its light in the picture is a point of its own (kinds/young-disc/belts/boiled.ts). */
export const starOf = (d: ReturnType<typeof youngDisc>): { lum: number; teff: number } => d === 'boiled' ? { lum: 1, teff: 4000 } : isField(d) ? FIELDS[d] : typeof d === 'string' ? BELTS[d] : d;
/** One young star with its disc, near the Sun, the disc's pole toward the galaxy's north. */
export function birthScene(kind: DiscKind, params: Readonly<Record<string, number>> = {}): BodyScene {
  const disc = youngDisc(kind, params), star = starOf(disc), k = 1 / (1e3 * MILKY_WAY_KPC_PER_UNIT), frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: 'young-disc', kind: 'system', unitPc: PC_PER_KM / 1e3, offset: [SUN_POSITION[0] + k, SUN_POSITION[1], SUN_POSITION[2] + k], radius: 2e5 * AU_M });
  return { frame, time: 0n, detailed: 2, spheres: [{ id: 'star', position: [0, 0, 0], radiusM: starRadius(star.lum, star.teff), temperatureK: star.teff, birth: { disc, axes: [1, 0, 0, 0, -1, 0, 0, 0, 1], since: 0n } }] };
}

export { sentAt } from './light/reflect';

/** Within this many radii of a sphere's centre a camera turns with its ground. */
const GROUND = 1.05;

/** A sphere's own frame, metres from its centre on the system's axes. It ends well before the next sphere's begins. */
function sphereFrame(scene: BodyScene, s: Sphere): Frame {
  const next = Math.min(...scene.spheres.filter(o => o !== s).map(o => Math.hypot(...o.position.map((x, i) => x - s.position[i]!))), 1e3 * s.radiusM);
  return childFrame(scene.frame, { id: `${scene.frame.id}/${s.id}`, kind: 'body', unitPc: scene.frame.unitPc, offset: [...s.position], radius: 0.4 * next });
}

/** The frame inside it that turns with the sphere: the ground stands still there. Scene axes are
 * left-handed, so a turn that runs anticlockwise seen from above the pole has a negative angle in them. */
function groundFrame(scene: BodyScene, s: Sphere, own: Frame): Frame {
  const { pole, periodS } = s.spin ?? { pole: [0, 0, 1], periodS: Infinity }, t = -2 * Math.PI * phase(scene.time, rate(periodS));
  const reachM = s.land && unevenOf(s.land, s.radiusM)
    ? Math.max(GROUND * s.radiusM, 1.15 * (s.radiusM + endsOf(s.land, s.radiusM).top))
    : GROUND * s.radiusM;
  if (s.spin?.axes) return childFrame(own, { id: `${own.id}/ground`, kind: 'body', unitPc: own.unitPc, radius: Math.min(reachM, own.radius), rotation: s.spin.axes });
  const [x, y, z] = pole.map(v => v / Math.hypot(...pole)) as V3, c = Math.cos(t), n = Math.sin(t), k = 1 - c;
  const turned = [c + k * x * x, k * x * y + n * z, k * x * z - n * y, k * x * y - n * z, c + k * y * y, k * y * z + n * x, k * x * z + n * y, k * y * z - n * x, c + k * z * z];
  return childFrame(own, { id: `${own.id}/ground`, kind: 'body', unitPc: own.unitPc, radius: Math.min(reachM, own.radius), rotation: s.planet ? onPole([x, y, z], turned) : turned });
}

/** The same turning ground with its third axis on the pole it turns about: a living planet's climate goes by latitude, and latitude is told from that axis. Without it the ice
 * and the winds of the made worlds went round the true pole once a day. The cratered ground of others knows no latitude and keeps its axes. */
function onPole(p: V3, turned: readonly number[]): number[] {
  const l = Math.hypot(1 - p[0] * p[0], p[0] * p[1], p[0] * p[2]), a: V3 = l > 1e-6 ? [(1 - p[0] * p[0]) / l, -p[0] * p[1] / l, -p[0] * p[2] / l] : [0, 1, 0], b: V3 = [p[1] * a[2] - p[2] * a[1], p[2] * a[0] - p[0] * a[2], p[0] * a[1] - p[1] * a[0]];
  return [a, b, p].flatMap(r => [0, 1, 2].map(j => r[0] * turned[j]! + r[1] * turned[3 + j]! + r[2] * turned[6 + j]!));
}

const heights = new WeakMap<Land, (d: V3) => number>();
/** Where only a worker can say it, from the pages that came. */
const heightOf = (land: Land, radiusM: number): (d: V3) => number => {
  let fn = heights.get(land);
  if (!fn) {
    let resolved: ((d: V3) => number) | undefined;
    fn = d => (resolved ??= inWorker(land) ? heldHeight(land, radiusM) : groundHeight(world(land, radiusM), finestLevel(radiusM)))(d);
    heights.set(land, fn);
  }
  return fn;
};

const drawns = new WeakMap<Land, ReturnType<typeof drawnHeight>>();
/** The ground as it is drawn now (kinds/planet/land/ground/held.ts), and whether the page itself knows the true height. Null while no page of it is there. */
export function drawnOf(land: Land, radiusM: number, d: V3): Drawn & { known: boolean } | null {
  const f = drawns.get(land) ?? drawns.set(land, drawnHeight(land, radiusM)).get(land)!, p = f(d); return p && { ...p, known: !inWorker(land) };
}

/** Every frame a camera may enter in this system now, and its solid spheres. */
export function systemFrames(scene: BodyScene): Required<Pick<FlightFrames, 'known' | 'solid'>> & Pick<FlightFrames, 'near'> {
  const solid = scene.spheres.filter(s => s.albedo !== undefined).map(s => {
    const frame = sphereFrame(scene, s);
    const waits = !!s.land && (waitsForMap(s.land, s.radiusM) || waitsForPlace(s.land) || inWorker(s.land) && !heldWhole(s.land, s.radiusM));
    const uneven = !!s.land && unevenOf(s.land, s.radiusM);
    const top = uneven ? endsOf(s.land, s.radiusM).top + 0.05 * s.radiusM : undefined;
    return { frame, ground: groundFrame(scene, s, frame), radius: s.radiusM, ...top !== undefined ? { top } : {}, ...waits ? { waits } : { height: s.land && heightOf(s.land, s.radiusM) } };
  });
  const sheets = (scene.small ?? []).flatMap(thing => {
    const s = solid.find(s => s.frame.id === `${scene.frame.id}/${thing.on}`), l = Math.hypot(...thing.up), up = thing.up.map(x => x / l) as V3;
    return s ? [{ thing, frame: smallFrame(s.ground, thing, s.radius + ('height' in s ? s.height?.(up) ?? 0 : 0)) }] : [];
  });
  return { known: [scene.frame, ...solid.flatMap(s => [s.frame, s.ground]), ...sheets.map(s => s.frame)], solid, ...sheets.length ? { near: sheets.map(({ thing, frame }) => ({ frame, way: (p: V3) => wayTo(thing.id, onSheet(p)), least: LADDERS[thing.id].least * 0.2 })) } : {} };
}

/**
 * One dry, cratered world like Mars, with its thin and dusty air, and a moon under two suns. The suns are invented; they stand where alpha Centauri is.
 */
export function twoSuns(): BodyScene {
  const pc = 1.3459, dir = galacticDirection(315.734, -0.681), k = pc / (1e3 * MILKY_WAY_KPC_PER_UNIT);
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id: 'two-suns', kind: 'system', unitPc: PC_PER_KM / 1e3,
    offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as V3, radius: 40 * AU_M });
  const world: V3 = [1.7 * AU_M, 0, 0], a: V3 = [0.09 * AU_M, 0.1 * AU_M, 0], b: V3 = [-0.18 * AU_M, -0.2 * AU_M, 0];
  // On the line to the first sun: its shadow falls on the world.
  const to = a.map((x, i) => x - world[i]!), d = Math.hypot(...to);
  return { frame, detailed: 2, time: 0n, spheres: [
    { id: 'sun a', position: a, radiusM: 1.2 * SUN_RADIUS_M, temperatureK: 6500 },
    { id: 'sun b', position: b, radiusM: 1.9 * SUN_RADIUS_M, temperatureK: 4300 },
    { id: 'world', position: world, radiusM: 3.3895e6, temperatureK: 0, albedo: 0.2, air: thinAir, gravity: 3.71,
      land: { seed: 4, gravity: 3.71, oldestGyr: 3.85 }, spin: { pole: [0, 0.4, 0.917], periodS: 86164 } },
    { id: 'moon', moon: true, position: world.map((x, i) => x + to[i]! / d * 4e8 + (i === 2 ? 1.5e6 : 0)) as V3, radiusM: 1.7374e6, temperatureK: 0, albedo: 0.12,
      // One face always towards the world.
      spin: { pole: [0, 0, 1], periodS: 7.7e6 } },
  ] };
}

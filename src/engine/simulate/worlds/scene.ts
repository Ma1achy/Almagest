import { standingOn } from '../../../makers/land/planet-sites/land/ground/datum';
import { temperatureKFromPower } from '../../../core/physics/light/stellar';
import { astronomicalUnitM, parsecM, solarRadiusM } from '../../../core/physics/constants';
import type { CandelaPerM2, Degrees, Kelvin, Metres, MetresPerSecond2, ThermalInertiaJPerM2KRootS } from '../../../core/units';
import type { StoredFlowPlacement } from '../../../makers/cosmos/jets/record';
import type { AuroraOver } from '../../../makers/cosmos/aurora/curtains';
import type { LaidRecord } from '../../../makers/shared/records/things';
import type { Fell } from '../../../makers/land/planet-sites/ejecta';
import type { LookId, SenseObs } from '../../../makers/cosmos/galaxy/obs';
import type { OldFilmId } from '../../run/config/films';
import { phase, rate, type Moment } from '../../../universe/time/clock';
import type { StarPlace } from '../../../universe/address';
import { PC_PER_KM, childFrame, type Frame } from '../../../core/physics/frames/coordinates';
import { LADDERS } from '../../../makers/shared/small/ladder';
import { onSheet, smallFrame, wayTo, type SmallThing } from '../../../makers/shared/small/thing';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import { galacticDirection, SUN_POSITION, MILKY_WAY_KPC_PER_UNIT } from '../../../makers/cosmos/galaxy/catalogue/milky-way';
import { sceneFrame } from '../../../universe/time/scene-frames';
import { thinAir, type Air } from '../../../makers/land/planet-sites/air';
import { radiance } from '../../../core/physics/light/planck';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { rotate } from '../../../core/math/vec';
import type { Quat } from '../../../core/physics/matter/types';
import type { Lamp } from './light/lamp';
import type { StarLook } from '../../../makers/cosmos/magnetism/star/look';
import type { CompactLook } from '../../../universe/systems/stars/compact';
import type { ShellLook } from '../../../universe/systems/stars/nova';
import type { FeedingLook } from '../../../universe/systems/stars/feeding/look';
import type { SpreadArrival } from '../../../makers/life/star-life/growth/spread';
import type { StarHost } from '../../../makers/life/star-life/spread/host';
import type { GasStarLook } from '../../../universe/systems/stars/gas-star-look';
import { DISC_RG, FEEDING } from '../../../universe/systems/stars/hole';
import { gravityM, SHADOW_RG, thinDisc, type HoleDisc } from '../../../universe/systems/stars/feeding/hole-disc';
import { BELTS, type BeltKind, type Belts } from '../../../universe/systems/discs/belts';
import { laidByLaw, middleK, rimOf } from '../../../universe/births/grains';
import { SUN_KG } from '../../../universe/systems/record';
import { YOUNG_DISCS } from '../../../universe/systems/stars/young';
import { FIELDS, isField, type FieldDisc, type FieldKind } from '../../../universe/systems/discs/field';
import { BIRTH_KINDS, birthOf, birthParameter, gasShareOf, stirringOf, type Birth, type BoiledFront, type BirthKind } from '../../../makers/cosmos/discs/planet-forming-disc';
import type { SystemDust } from './system/dust';
import type { Bent } from '../light/lens/scene';
import type { RingWorld } from '../../../makers/built/made/core';
import type { Plume } from '../../../makers/built/made/plumes/plume';
import type { Ring, Tilted } from '../../../universe/systems/record';
import { finestLevel } from '../../../core/math/geometry/cube';
import { waitsForPlace } from '../../../makers/land/planet-sites/made/placed';
import { drawnHeight, heldHeight, heldWhole, type Drawn } from '../../../makers/land/planet-sites/land/ground/held';
import { inWorker } from '../../../makers/land/planet-sites/made';
import { endsOf, groundHeight, unevenOf, world, type Land } from '../../../makers/land/planet-sites/land/ground/relief';
import { airOf, landOf, type Planet } from '../../../makers/land/planet-sites/living/record';
import type { TailAsk } from '../../../makers/cosmos/small-bodies/tails/axes';
import { waitsForMap } from '../../../makers/land/planet-sites/living/ground/relief';

export interface StarLived { readonly arrival: SpreadArrival; readonly host: StarHost; readonly epoch: Moment; readonly orbitAngleAtEpochRad: number }
export type Outflow = Omit<StoredFlowPlacement, 'centreUnit'> & { readonly unitM: number; readonly veiledTauV: number; readonly speedMs?: number; readonly root?: Pick<StoredFlowPlacement, 'piece' | 'lengthUnit' | 'lineLuminosityW'> };
export interface Sphere {
  smoke?: { readonly line: string; readonly x: Vector3; readonly y: Vector3; readonly up: Vector3 } | { readonly flight: string };
  moon?: boolean;
  id: string;
  position: Vector3;
  radiusM: number;
  temperatureK: number;
  sends?: number;
  star?: StarLook;
  compact?: CompactLook;
  shell?: ShellLook;
  eats?: FeedingLook;
  gassy?: GasStarLook;
  life?: StarLived;
  hole?: { disc: HoleDisc; axes: number[] };
  birth?: { disc: YoungDisc; axes: number[]; since: Moment };
  albedo?: number;
  // source: lunar soil for the default thermal inertia
  inertia?: ThermalInertiaJPerM2KRootS;
  reflects?: readonly (readonly [um: number, share: number])[];
  land?: Land;
  groundDesign?: { gases?: Planet['gases']; wetSurface: boolean; airRecipe?: Planet };
  air?: Air; gravity?: MetresPerSecond2;
  // source: OURS, a solid world whose record holds no gas at all; a thin one has an air to be solved, though none that bends the ground's light
  airless?: true;
  lamps?: readonly Lamp[];
  planet?: Planet;
  ring?: Ring & { kelvin: number };
  studio?: { klmM2Sr: number };
  ringWorld?: RingWorld & { axes: readonly [Vector3, Vector3, Vector3] };
  tilted?: Tilted;
  aurora?: AuroraOver;
  outflow?: Outflow;
  thrown?: 'plumes' | 'disc' | Fell;
  spin?: { pole: Vector3; periodS: number; axes?: number[];   way?: 1 | -1 };
}
export interface CometInScene {
  readonly id: string;
  readonly position: Vector3;
  readonly tail: TailAsk;
  readonly axes: readonly Readonly<Vector3>[];
  readonly star: { readonly kelvin: Kelvin; readonly radiusM: number; readonly watts: number };
  readonly brightM: number;
}
export interface Ride { id: string; on: string; offset: Vector3; rotation: number[] }
export interface Fire { readonly id: string; readonly on: string; readonly rides?: string; readonly offset: Vector3; readonly turn: Quat; readonly plumes: readonly Plume[] }
export interface BodyScene {
  comets?: readonly CometInScene[];
  rides?: readonly Ride[];
  fires?: readonly Fire[];
  of?: StarPlace;
  designed?: readonly Frame[];
  omittedBalls?: number;
  omittedGrounds?: number;
  omittedAir?: number;
  laid?: readonly LaidRecord[];
  frame: Frame;
  time: Moment;
  spheres: Sphere[];
  detailed: number;
  dust?: SystemDust[];
  look?: { eye: Vector3; fwd: Vector3; up: Vector3; fov: Degrees };
  bent?: Bent;
  small?: SmallThing[];
  piecesOwed?: true;
  seenIn?: LookId;
  sensed?: SenseObs;
  exposed?: number;
  // source: initial picture, middle grey at 0.18 before the film curve
  greyAt?: CandelaPerM2;
  share?: number;
  sunlitStops?: number;
  white?: Kelvin | 'star' | 'screen';
  film?: OldFilmId;
  drew?: 'brightness';
  hours?: number;
  calm?: number;
}

export const AU_M = astronomicalUnitM;
export const SUN_RADIUS_M = solarRadiusM;
export const limbDarkening = (teffK: number, um: number, z = 0): number =>
  1 - radiance(teffK * 0.5 ** 0.25, um, z) / radiance(teffK * 1.25 ** 0.25, um, z);

export function livingSphere(p: Planet, id: string, position: Vector3, radiusM: number): Sphere {
  const land = landOf(p), air = airOf(p);
  return {
    id,
    position,
    radiusM,
    temperatureK: 0,
    albedo: p.giant ? 0.45 : 0.3,
    gravity: p.gravity,
    planet: p,
    spin: { pole: [-Math.sin(p.tilt) * Math.sin(p.lean ?? 0), Math.sin(p.tilt) * Math.cos(p.lean ?? 0), Math.cos(p.tilt)], periodS: p.day },
    ...(land ? { land } : {}),
    ...(air ? { air } : {}),
    ...(p.giant ? { inertia: 20000 } : {}) };
}
export function holeSphere(id: string, position: Vector3, disc: HoleDisc, axes: number[]): Sphere {
  const radiusM = SHADOW_RG * gravityM(disc.massSun), watts = disc.eddington * 1.257e31 * disc.massSun;
  return { id, position, radiusM, temperatureK: temperatureKFromPower(watts, radiusM), hole: { disc, axes } };
}
export function fedHole(massSun = 4.5e10, eddington = FEEDING, seed = 1): BodyScene {
  const disc = thinDisc(massSun, eddington, DISC_RG, seed),
    frame = childFrame(
      sceneFrame(MILKY_WAY_KPC_PER_UNIT),
      { id: `fed-hole@${seed}:${massSun}:${eddington}`, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: [0, 0, 0], radius: 1e4 * gravityM(massSun) }
    );
  return { frame, time: 0n, detailed: 2, spheres: [holeSphere('hole', [0, 0, 0], disc, frame.rotation)] };
}

export const starRadius = (lum: number, kelvin: Kelvin): Metres => Math.sqrt(lum) * (5772 / kelvin) ** 2 * SUN_RADIUS_M;
export type DiscKind = BirthKind | 'boiled' | BeltKind | FieldKind;
export const isDisc = (x: unknown): x is DiscKind => x === 'boiled' || (BIRTH_KINDS as readonly unknown[]).includes(x) || typeof x === 'string' && Object.hasOwn(BELTS, x) || isField(x);
export type YoungDisc = Birth | Belts | FieldDisc;
// source: Lynden-Bell & Pringle 1974 and Andrews et al. 2009, a disc that spreads thins as exp(-r / R); half of its dust lies within as many au as with the steeper edge that the named ones were drawn with, whose largest grains keep their reach
const SPREADS = .66;
// source: ESTIMATE, the named discs have no age: discs with rings are seen from half a million years to some six million (arXiv:2001.05007), those that gas still falls on are younger
const yearsOf = (kind: BirthKind) => kind === 'young' || kind === 'infall' ? 2e5 : 1e6;
function laidNamed(kind: BirthKind): Readonly<Record<string, number>> {
  const [, light, , suns] = YOUNG_DISCS[kind]!, drawn = birthOf(kind), at = (name: string) => birthParameter(drawn, name), gasKg = gasShareOf(kind) * suns * SUN_KG, rd = SPREADS * at('rd');
  // source: ESTIMATE, a hundredth of the gas is dust, as between the stars
  return { rd, taper: 1, sandr: at('sandr') / SPREADS, ...laidByLaw({ hostKg: suns * SUN_KG, kelvinAt: au => middleK(light, au), dustKg: .01 * gasKg, gasKg, mostGrainMm: at('mostmm'), scaleAu: at('rs'), bendAu: rd, taper: 1, alpha: stirringOf(kind), years: yearsOf(kind) }) };
}
// source: 5e7786bb6 kinds/cosmos/birth-disc/belts/boiled.ts after photoreal/tools/objects/planet-discs-3/proplyd.py, the nearest of its ten; the hot star is told by the axes of the disc. Its light is that of 10^49 photons a second .047 pc away, as universe/births/disc.ts has it
const BOILED: BoiledFront = { frontAu: 210, tailAu: 1500, discAu: 88, toHotStar: [.7676057, 0, .64092237], photonsM2S: 1e49 / (4 * Math.PI * (.047 * parsecM) ** 2), seed: 5 };
function boiledDisc(params: Readonly<Record<string, number>>): Birth {
  const [, light, kelvin] = YOUNG_DISCS.boiled!, disc = birthOf('snow', { ...laidNamed('snow'), snowd: 0, rs: BOILED.discAu / 2, rd: BOILED.discAu, taper: 5, sandr: 1, ...params });
  return { ...disc, lum: light, teff: kelvin, front: BOILED };
}
// source: ../../../kinds/cosmos/birth-disc/rust/src/field.rs, where its column bends down
const FIELD_BEND = 2;
export function youngDisc(kind: DiscKind, params: Readonly<Record<string, number>> = {}): YoungDisc {
  if (!(BIRTH_KINDS as readonly string[]).includes(kind) && kind !== 'boiled' && !isField(kind)) return BELTS[kind as BeltKind];
  const [, light, , suns] = YOUNG_DISCS[kind]!, hostKg = suns * SUN_KG, field = isField(kind) ? FIELDS[kind] : undefined, disc = field ?? (kind === 'boiled' ? boiledDisc(params) : birthOf(kind as BirthKind, { ...laidNamed(kind as BirthKind), ...params }));
  return { ...disc, rim: rimOf({ light, hostKg, gasKg: gasShareOf('kind' in disc ? disc.kind : kind === 'age-1' ? 'main' : 'young') * hostKg, bendAu: 'kind' in disc ? birthParameter(disc, 'rd') : disc.p[FIELD_BEND]! }) };
}
export const starOf = (d: YoungDisc): {
  lum: number;
  teff: number } => d;
export function birthScene(kind: DiscKind, params: Readonly<Record<string, number>> = {}): BodyScene {
  const disc = youngDisc(kind, params),
    star = starOf(disc),
    k = 1 / (1e3 * MILKY_WAY_KPC_PER_UNIT),
    frame = childFrame(
      sceneFrame(MILKY_WAY_KPC_PER_UNIT),
      {
        id: `young-disc@${kind}:${JSON.stringify(Object.keys(params).sort().map(key => [key, params[key]]))}`,
        kind: 'system',
        unitPc: PC_PER_KM / 1e3,
        offset: [SUN_POSITION[0] + k, SUN_POSITION[1], SUN_POSITION[2] + k],
        radius: 2e5 * AU_M }
    );
  return {
    frame,
    time: 0n,
    detailed: 2,
    spheres: [{ id: 'star', position: [0, 0, 0], radiusM: starRadius(star.lum, star.teff), temperatureK: star.teff, birth: { disc, axes: frame.rotation, since: 0n } }] };
}

export { sentAt } from './light/reflect';

const GROUND_RADII = 1.05;

function sphereFrame(scene: BodyScene, s: Sphere): Frame {
  const next = Math.min(...scene.spheres.filter(o => o !== s).map(o => Math.hypot(...o.position.map((x, i) => x - s.position[i]!))), 1e3 * s.radiusM);
  return childFrame(scene.frame, { id: `${scene.frame.id}/${s.id}`, kind: 'body', unitPc: scene.frame.unitPc, offset: [...s.position], radius: 0.4 * next });
}

function groundFrame(scene: BodyScene, s: Sphere, own: Frame): Frame {
  const { pole, periodS } = s.spin ?? { pole: [0, 0, 1], periodS: Infinity }, t = 2 * Math.PI * phase(scene.time, rate(periodS)) * (s.spin?.way ?? 1);
  const reachM = s.land && unevenOf(s.land, s.radiusM)
    ? Math.max(GROUND_RADII * s.radiusM, 1.15 * (s.radiusM + endsOf(s.land, s.radiusM).top))
    : GROUND_RADII * s.radiusM;
  if (s.spin?.axes) return childFrame(own, { id: `${own.id}/ground`, kind: 'body', unitPc: own.unitPc, radius: Math.min(reachM, own.radius), rotation: s.spin.axes });
  const [x, y, z] = pole.map(v => v / Math.hypot(...pole)) as Vector3, c = Math.cos(t), n = Math.sin(t), k = 1 - c;
  const turned = [c + k * x * x, k * x * y + n * z, k * x * z - n * y, k * x * y - n * z, c + k * y * y, k * y * z + n * x, k * x * z + n * y, k * y * z - n * x, c + k * z * z];
  return childFrame(own, { id: `${own.id}/ground`, kind: 'body', unitPc: own.unitPc, radius: Math.min(reachM, own.radius), rotation: s.planet ? onPole([x, y, z], turned) : turned });
}

export const turnedFrame = (scene: BodyScene, sphere: Sphere): Frame => groundFrame(scene, sphere, sphereFrame(scene, sphere));

function onPole(p: Vector3, turned: readonly number[]): number[] {
  const l = Math.hypot(1 - p[0] * p[0], p[0] * p[1], p[0] * p[2]),
    a: Vector3 = l > 1e-6 ? [(1 - p[0] * p[0]) / l, -p[0] * p[1] / l, -p[0] * p[2] / l] : [0, 1, 0],
    b: Vector3 = [p[1] * a[2] - p[2] * a[1], p[2] * a[0] - p[0] * a[2], p[0] * a[1] - p[1] * a[0]];
  return [a, b, p].flatMap(r => [0, 1, 2].map(j => r[0] * turned[j]! + r[1] * turned[3 + j]! + r[2] * turned[6 + j]!));
}

const heights = new WeakMap<Land, (d: Vector3) => number>();
const heightOf = (land: Land, radiusM: number): (d: Vector3) => number => {
  let fn = heights.get(land);
  if (!fn) {
    let resolved: ((d: Vector3) => number) | undefined;
    fn = d => (resolved ??= inWorker(land) ? heldHeight(land, radiusM) : groundHeight(world(land, radiusM), finestLevel(radiusM)))(d);
    heights.set(land, fn);
  }
  return fn;
};

const drawns = new WeakMap<Land, ReturnType<typeof drawnHeight>>();
export function drawnOf(land: Land, radiusM: number, d: Vector3): Drawn & { known: boolean } | null {
  const f = drawns.get(land) ?? drawns.set(land, drawnHeight(land, radiusM)).get(land)!, p = f(d); return p && { ...p, known: !inWorker(land) };
}

// source: OURS, a craft of some hundred metres and room to fly round it
const RIDE_M = 500;
function rideFrames(scene: BodyScene, frameOf: (body: string) => Frame | undefined): Frame[] {
  return (scene.rides ?? []).flatMap(({ id, on, offset, rotation }) => {
    const parent = frameOf(on);
    if (!parent) return [];
    const own = childFrame(parent, { id: `${parent.id}/${id}`, kind: 'body', unitPc: parent.unitPc, offset: [...offset], radius: RIDE_M });
    return [own, childFrame(own, { id: `${own.id}/turned`, kind: 'body', unitPc: own.unitPc, rotation })];
  });
}

const AXES: readonly Vector3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
export function fireFrame(scene: BodyScene, { id, on, rides, offset, turn }: Fire): Frame | undefined {
  const sphere = scene.spheres.find(s => s.id === on);
  if (!sphere) return;
  const parent = rides === undefined ? turnedFrame(scene, sphere) : rideFrames(scene, () => sphereFrame(scene, sphere)).find(frame => frame.id.endsWith(`/${rides}/turned`));
  return parent && childFrame(parent, { id: `${parent.id}/fire/${id}`, kind: 'body', unitPc: parent.unitPc, offset: [...offset], rotation: AXES.flatMap(axis => rotate(turn, axis)) });
}

export function systemFrames(scene: BodyScene): Required<Pick<FlightFrames, 'known' | 'solid'>> & Pick<FlightFrames, 'near'> {
  const solid = scene.spheres.filter(s => s.albedo !== undefined).map(s => {
    const frame = sphereFrame(scene, s);
    const waits = !!s.land && (waitsForMap(s.land, s.radiusM) || waitsForPlace(s.land) || inWorker(s.land) && !heldWhole(s.land, s.radiusM));
    const uneven = !!s.land && unevenOf(s.land, s.radiusM);
    const top = uneven ? endsOf(s.land, s.radiusM).top + 0.05 * s.radiusM : undefined;
    return { frame, ground: groundFrame(scene, s, frame), radius: s.radiusM, ...top !== undefined ? { top } : {}, levelM: standingOn(s)?.riseM, ...waits ? { waits } : { height: s.land && heightOf(s.land, s.radiusM) } };
  });
  const sheets = (scene.small ?? []).flatMap(thing => {
    const s = solid.find(s => s.frame.id === `${scene.frame.id}/${thing.on}`), l = Math.hypot(...thing.up), up = thing.up.map(x => x / l) as Vector3;
    return s ? [{ thing, frame: smallFrame(s.ground, thing, s.radius + (('height' in s ? s.height : undefined)?.(up) ?? s.levelM?.(up) ?? 0)) }] : [];
  });
  return {
    known: [scene.frame, ...solid.flatMap(s => [s.frame, s.ground]), ...sheets.map(s => s.frame), ...rideFrames(scene, on => solid.find(s => s.frame.id === `${scene.frame.id}/${on}`)?.frame)],
    solid,
    ...sheets.length ? { near: sheets.map(({ thing, frame }) => ({ frame, way: (p: Vector3) => wayTo(thing.id, onSheet(p)), least: LADDERS[thing.id].least * 0.2 })) } : {} };
}

export function twoSuns(): BodyScene {
  const pc = 1.3459, longitudeDeg = 315.734, latitudeDeg = -0.681;
  const dir = galacticDirection(longitudeDeg, latitudeDeg), k = pc / (1e3 * MILKY_WAY_KPC_PER_UNIT);
  const offset = SUN_POSITION.map((x, i) => x + dir[i]! * k) as Vector3;
  const parent = sceneFrame(MILKY_WAY_KPC_PER_UNIT);
  const frame = childFrame(parent, { id: `two-suns@${parent.id}:${longitudeDeg},${latitudeDeg},${pc}pc`, kind: 'system', unitPc: PC_PER_KM / 1e3,
    offset, radius: 40 * AU_M });
  const world: Vector3 = [1.7 * AU_M, 0, 0], a: Vector3 = [0.09 * AU_M, 0.1 * AU_M, 0], b: Vector3 = [-0.18 * AU_M, -0.2 * AU_M, 0];
  const to = a.map((x, i) => x - world[i]!), d = Math.hypot(...to);
  return { frame, detailed: 2, time: 0n, spheres: [
    { id: 'sun a', position: a, radiusM: 1.2 * SUN_RADIUS_M, temperatureK: 6500 },
    { id: 'sun b', position: b, radiusM: 1.9 * SUN_RADIUS_M, temperatureK: 4300 },
    { id: 'world', position: world, radiusM: 3.3895e6, temperatureK: 0, albedo: 0.2, air: thinAir, gravity: 3.71,
      land: { seed: 4, gravity: 3.71, oldestGyr: 3.85 }, spin: { pole: [0, 0.4, 0.917], periodS: 86164 } },
    { id: 'moon', moon: true, position: world.map((x, i) => x + to[i]! / d * 4e8 + (i === 2 ? 1.5e6 : 0)) as Vector3, radiusM: 1.7374e6, temperatureK: 0, albedo: 0.12,
      spin: { pole: [0, 0, 1], periodS: 7.7e6 } },
  ] };
}

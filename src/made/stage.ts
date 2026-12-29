/** The makers' own pictures as scenes of the engine: their things, their sun, the worlds round them, first seen from their eye. src/made/views.json holds their numbers (tests/unit/made/views.test.ts writes it), so that a list can be read before the core has come. */
import views from './views.json';
import { PC_PER_KM, childFrame } from '../core/frames';
import { inFrame, standing } from '../engine/stand';
import type { Quat } from '../engine/kind';
import { AU_M, SUN_RADIUS_M, type BodyScene, type LaidRecord, type Sphere } from '../photometric/body/scene';
import type { V3 } from '../photometric/body/light';
import { WORLDS, airOf } from '../photometric/body/living/record';
import { MILKY_WAY_KPC_PER_UNIT, SUN_POSITION, galacticDirection } from '../photometric/milky-way';
import { sceneFrame } from '../photometric/scene/frames';
import { PICTURES } from './pictures';
import { RELATED, shipAsk, stationAsk } from '../craft/asked';
import { shipOf } from '../kinds/space-ship/index';
import { stationOf } from '../kinds/space-station/index';

interface View { eye: number[]; look: number[]; up: number[]; lensMm: number; suns: { at: number[]; radiusM: number; kelvin: number; share: number; mirrors: boolean }[]; worlds: { middle: number[]; radiusM: number; kind: string }[] }
export const VIEWS = views as unknown as Readonly<Record<string, View>>;
/** Megabytes of the pool for scenes that are more than the common 32 at 1890 pixels of height (tests/unit/made/load.test.ts). */
const ROOM: Readonly<Record<string, number>> = { moon: 128, city: 128, swarm: 96, 'wheel-3-day': 128, 'two-ships': 96, 'two-ships-head': 128, 'among-the-rods': 128, 'behind-the-rods': 128 };
/** Pictures with ground of their own and no world under it: a bare ball of the Moon's size lies this far below, m. */
const UNDER = 2000, MOON_M = 1.7374e6, FREE = 5e8;

const add = (a: V3, b: readonly number[]): V3 => [a[0] + b[0]!, a[1] + b[1]!, a[2] + b[2]!], scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k], long = (a: readonly number[]) => Math.hypot(...a);
/** Whether its numbers are in views.json. */
export const PICTURED = (name: string): boolean => name in VIEWS || !!relatedOf(name);
/** Another station or ship of the same makers by its number, `mars-spin~7`: seen as the first is. */
function relatedOf(name: string): { of: string; ask: string } | null {
  const [, of = '', n = ''] = /^(.+)~(\d{1,9})$/.exec(name) ?? [], is = RELATED[of]; if (!is) return null;
  return { of, ask: is === 'station' ? stationAsk(stationOf(+n)) : shipAsk({ ...shipOf(+n), pushing: of.endsWith('push') }) };
}
export function madeStage(name: string, livingSphere: (id: string, at: V3, radiusM: number) => Sphere): BodyScene {
  const kin = relatedOf(name), of = kin?.of ?? name, v = VIEWS[of], own = PICTURES.find(p => p[0] === of)?.[1], line = kin && own ? `${own.replace(/ set\.state\.cold=1/, '')} ${kin.ask}` : own;
  if (!v || !line) throw new Error(`No view of '${name}'`);
  const turn: Quat = standing([0.48, 0.36, 0.8], 0), way = (p: readonly number[]): V3 => [...inFrame(turn, p as V3)], origin: V3 = [0, 0, 0];
  const id = stageId(name), dir = galacticDirection(75, 18), k = 4.1 / (1e3 * MILKY_WAY_KPC_PER_UNIT);
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as V3, radius: 40 * AU_M });
  const still = { pole: [0, 0, 1] as V3, periodS: 1e15, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, spheres: Sphere[] = [];
  const main = v.suns.find(s => !s.mirrors) ?? v.suns[0];
  // The scene's sun, at its place; without one a sun far off, which gives nearly nothing.
  if (main) spheres.push({ id: 'sun a', position: way(main.at), radiusM: main.radiusM, temperatureK: main.kelvin });
  else spheres.push({ id: 'sun a', position: way([0, 3000 * AU_M, 0]), radiusM: SUN_RADIUS_M, temperatureK: 5772 });
  const near = v.worlds.map(w => ({ ...w, high: long(w.middle) - w.radiusM })).sort((a, b) => a.high - b.high), ground = near[0] && near[0].high < 1e8 ? near[0] : null;
  if (ground) {
    const at = way(ground.middle);
    spheres.push({ ...ground.high < 100 ? { id: 'world', position: at, radiusM: ground.radiusM, temperatureK: 0, albedo: 0.3, gravity: 9.8, air: airOf(WORLDS.wet)! } : ground.kind === 'living' ? livingSphere('world', at, ground.radiusM) : { id: 'world', position: at, radiusM: ground.radiusM, temperatureK: 0, albedo: ground.kind === 'ice' ? 0.6 : 0.12, gravity: 1.6 }, spin: still });
  } else spheres.push({ id: 'world', position: way([0, 0, -(MOON_M + (GROUNDED.has(name) ? UNDER : FREE))]), radiusM: MOON_M, temperatureK: 0, albedo: 0.11, gravity: 1.62, spin: still });
  near.filter(w => w !== ground).forEach((w, i) => spheres.push({ ...w.kind === 'living' ? livingSphere(`far ${i + 1}`, way(w.middle), w.radiusM) : { id: `far ${i + 1}`, position: way(w.middle), radiusM: w.radiusM, temperatureK: 0, albedo: 0.12, gravity: 1.6 }, spin: still }));
  const world = spheres[1]!, offset = scale(world.position, -1), fwd = add(v.look as unknown as V3, v.eye.map(x => -x)), l = long(fwd);
  const laid: LaidRecord = { kind: 'made-thing', line, body: 'world', offset, turn, ...ROOM[name] ? { poolWords: ROOM[name] * 2 ** 18 } : {} };
  return { frame, detailed: 1, time: 0n, laid: [laid], look: { eye: add(origin, way(v.eye)), fwd: scale(way(fwd), 1 / l), up: way(v.up), fov: 2 * Math.atan(18 / v.lensMm * 9 / 16) * 180 / Math.PI }, spheres };
}
/** Pictures whose ground is laid by the maker, on worlds without air. */
const GROUNDED: ReadonlySet<string> = new Set(['moon', 'others-2', 'pole', 'vault-1-whole', 'vault-2-dock', 'vault-3-day', 'vault-4-night', 'arches', 'far-ice']);
/** Names for the list of what can be opened (src/ui/listed.ts). All open by `made ` and their own name. */
export const LISTED: readonly (readonly [name: string, title: string])[] = [
  ['coast', 'Shuttle over a coast'], ['station', 'Space station'], ['station-sun', 'Space station, wings to the sun'], ['mars-spin', 'Ship with turning cabins'], ['mars-spin-push', 'Ship with turning cabins, under push'], ['dock', 'Docking'], ['moon', 'Moon landing'], ['launch-dawn', 'Launch at dawn'], ['pad-dawn', 'Rocket on its pad'], ['row-ours', 'Rockets to scale'], ['landed', 'Landed stage'], ['wreck', 'Wreck in the dunes'],
  ['sail', 'Solar sail'], ['beyond-1', 'Ship over ice'], ['long-home', 'Ship between stars'], ['city', 'City in space'], ['inside', 'Inside a turning city'], ['ring', 'Ring world'], ['belts', 'Ring world from outside'], ['swarm', 'Mirror swarm'], ['pole', 'Moon pole base'], ['sea', 'Sea base'], ['wing', 'Orbital wing'],
  ['wheel-1-whole', 'Garden wheel'], ['wheel-3-day', 'Garden wheel, inside'], ['pair-1-whole', 'Pair of cylinders'], ['pair-4-night', 'Terrace with lanterns'], ['bag-1-whole', 'Bag city'], ['bag-3-day', 'Bag city, inside'], ['raft-2-dock', 'Raft in the clouds'], ['vault-1-whole', 'Vault town'], ['cycler-1-whole', 'Ship on a round'],
  ['yard', 'Shipyard in orbit'], ['others-1', 'Squat rocket on its pad'], ['others-2', 'Moon landing of other builders'], ['beyond-2', 'Grown ship over its world'], ['entry', 'Falling into air'], ['part', 'Stages part'], ['sea-rise', 'Rocket rising from the sea'], ['winged-up', 'Winged rocket climbs'],
  ['methane-dusk', 'Launch after dusk'], ['traffic', 'Traffic round a world'], ['row-ours-grey', 'Rockets to scale, grey'], ['row-theirs', 'Rockets of other builders to scale'], ['row-theirs-grey', 'Rockets of other builders to scale, grey'], ['row-space', 'Ships of open space to scale'], ['builders yard', 'Yard of a city in space'], ['span', 'Span over a world'],
  ['cold', 'Station of a cold people'], ['water', 'Station of a water people'], ['thick', 'Dense mirror swarm'], ['wheel-2-dock', 'Garden wheel, dock'], ['wheel-4-night', 'Garden wheel by night'], ['pair-2-dock', 'Pair of cylinders, dock'], ['pair-3-day', 'Inside a cylinder by day'], ['bag-2-dock', 'Bag city, dock'],
  ['bag-4-night', 'Bag city by night'], ['raft-1-whole', 'Raft in the clouds, whole'], ['raft-3-day', 'Raft in the clouds by day'], ['raft-4-night', 'Raft in the clouds by night'], ['vault-2-dock', 'Vault town, dock'], ['vault-3-day', 'Vault town by day'], ['vault-4-night', 'Vault town by night'], ['cycler-2-dock', 'Ship on a round, dock'],
  ['cycler-3-day', 'Hall of the ship on a round'], ['cycler-4-night', 'Hall of the ship by night'], ['stations yard', 'Yard of the stations'], ['left-1-whole', 'Ship left alone for 300 years'], ['left-2-hall', 'Hall left alone for 300 years'], ['sight', 'Midsummer sight line'], ['conch', 'Stone horn'], ['crown', 'Crown at the pole'],
  ['kite', 'Telescope above the cloud'], ['well', 'Bowl of cold'], ['dusk', 'Craft crossing the dusk'], ['long', 'Craft crossing the dusk, long exposure'],
  ['arches', 'Rock arches of a little moon'], ['scrapyard', 'Scrapyard of the little engineers'], ['far-ice', 'Far ice moon'], ['morning-launch', 'Morning launch, with a crowd'], ['crew-stays', 'The rocket leaves, the crew stays'], ['turned-round', 'Launch that turned round'], ['short-visit', 'A short visit to the sky'], ['small-station', 'Small station of the little engineers'], ['crew-face', 'Three little engineers'],
  ['crew-line-up', 'Little engineers before their rocket'], ['crew-window', 'Two windows of one cabin'], ['crew-flag', 'Flag on grey dust'], ['crew-tree', 'Pilot on a bough'], ['crew-table', 'Plan upside down'], ['crew-outside', 'Outside by one mitten'], ['crew-faces', 'Seven faces'], ['crew-kin', 'Twenty-four kin'], ['crew-dials', 'Courage and foolishness'],
  ['peak', 'Observatories at dusk'], ['valley', 'Radio dish in a valley'], ['mirror', 'Telescope mirror'], ['probe', 'Probe'],
];
export const stageId = (name: string): string => `made ${name}`;

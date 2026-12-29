/** Named places of star life. They open always; out in the universe it is met only where the setting for imagined life is above 0. Astrophage and the Petrova line come from Project Hail Mary, the novel by Andy Weir and its film. */
import { PC_PER_KM, childFrame } from '../core/frames';
import { galacticDirection, MILKY_WAY_KPC_PER_UNIT, SUN_POSITION } from '../photometric/milky-way';
import { sceneFrame } from '../photometric/scene/frames';
import type { V3 } from '../photometric/body/light';
import type { BodyScene } from '../photometric/body/scene';
import { AU } from './old/cell';
import { KEPT_STAR, onOrbit, solAt, type StarLife } from './life';
import { MAT } from './mat';
import type { Stage } from './old/rules';
import { ROOMS, type RoomId } from './cell/rooms';
import { axesFor } from './quarry';

/** The first pass's flight from a star to its carbon world (star-life/clips.py `fly`), 288 frames: where frame 148 stood, which the owner's picture of the line shows. Radii of the star, the study's axes. */
const EYE: V3 = [61.9159040913125, -28.13133688816295, 13.818132819102985], AHEAD: V3 = [0.7906298116958347, -0.5930582394657178, -0.15227089498532778], UP: V3 = [0.1218103646101899, -0.09137100488210313, 0.9883387954241034];
/** The camera there, at the size of the old film. */
export const APPROVED = { rows: [[-0.6000556106989933, -0.7999582889555293, 0] as V3, UP, AHEAD] as [V3, V3, V3], focal: 640 / Math.tan(22 * Math.PI / 180), width: 1280, height: 720 };
const NO_ARC = { out: 0, back: 0, flight: 1, powerOut: 0, powerBack: 0, push: 0 };
/** 44 degrees across a picture of 16 to 9. */
const FOV = 2 * Math.atan(Math.tan(22 * Math.PI / 180) * 9 / 16) * 180 / Math.PI;
const mirrored = (v: V3, k = 1): V3 => [v[0] * k, -v[1] * k, v[2] * k];
export const PETROVA_LINE = 'petrova-line';
/** A star with life on it and the world it quarries, at a stage of its course: the first pass's own star, twelfth of its seeds, at .42 of its cycle of spots and three days (infected.py `sun`). */
function starWithLife(id: string, stage: Stage, cover: number, rest: Partial<BodyScene>, life: Partial<StarLife> = {}): BodyScene {
  const dir = galacticDirection(40, 12), k = 3.2 / (1e3 * MILKY_WAY_KPC_PER_UNIT), R = KEPT_STAR.radiusM, record = cover ? solAt(stage, cover) : null;
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as V3, radius: 40 * AU });
  return onOrbit({ frame, detailed: 1, time: 0n, ...rest,
    life: { star: 'star', world: 'world', cover: record?.cover ?? 0, arc: record?.arc ?? NO_ARC, hours: 40666.125, growth: MAT.seed, ...(record ? { course: { seed: 77, year: record.year } } : {}), seed: 1, strands: 1500, veils: true, orbit: { angle: -.55, au: .7233, days: 224.7 }, field: 'kept', from: 0n, ...life },
    spheres: [{ id: 'star', position: [0, 0, 0], radiusM: R, temperatureK: KEPT_STAR.kelvin, star: { seed: 12, gravity: 274 / (R / 6.957e8) ** 2, day: 25.4 * 86400, axes: [1, 0, 0, 0, -1, 0, 0, 0, 1], cycle: .42, since: 0n, kept: true } }, { id: 'world', position: [0, 0, 0], radiusM: 6.052e6, temperatureK: 0, albedo: .76, spin: { pole: [0, 0, 1], periodS: 4.4 * 86400 } }] });
}
export const petrovaLine = (): BodyScene => starWithLife(PETROVA_LINE, 'bloom', .36, { look: { eye: mirrored(EYE, KEPT_STAR.radiusM), fwd: mirrored(AHEAD), up: mirrored(UP), fov: FOV }, filter: 'petrova' }, { veils: false });
/** The line near by, a third of the way out: over the stream, from its side, and among its sheets. */
const veils = (id: string, eye: V3, fwd: V3, up: V3, fov: number) => (): BodyScene => starWithLife(id, 'bloom', .36, { look: { eye: mirrored(eye, KEPT_STAR.radiusM), fwd: mirrored(fwd), up: mirrored(up), fov }, filter: 'petrova' });
/** The four stages of the first pass's sheet (sheet_star.py): nine radii from the middle, 17.5 degrees across a square, one exposure for all, the middle of the clean disc 1.75 stops over middle grey. */
const FROM: V3 = [9 / Math.sqrt(1.13), 1.8 / Math.sqrt(1.13), 2.7 / Math.sqrt(1.13)];
const sheet = (id: string, stage: Stage, cover: number) => (): BodyScene => starWithLife(id, stage, cover, { look: { eye: mirrored(FROM, KEPT_STAR.radiusM), fwd: mirrored(FROM, -1 / 9), up: [0, 0, 1], fov: 17.5 }, seenIn: 'world', film: 'stars-look', white: 'screen', greyAt: GREY });
/** cd m-2: the middle of the star's disc, over 2^1.75. */
const GREY = 7.038e8;
/** The bloom close to the surface (scene_near.py): .26 radii over the widest group of spots, leaning, 44 degrees across a picture of 8 to 5; 1.55 stops and a harder film. */
const closeBy = (): BodyScene => starWithLife('astrophage-near', 'bloom', .36, { look: { eye: mirrored([1.093255, -0.463905, 0.139544], KEPT_STAR.radiusM), fwd: mirrored([-0.813623, 0.295491, 0.500703]), up: mirrored([0.438913, -0.252603, 0.862292]), fov: 28.3437 }, seenIn: 'world', film: 'stars-look-hard', white: 'screen', greyAt: GREY * 2 ** .2 });
/** Astrophage cell by cell: a room of them where the growth floats, half way between its two decks. The star's middle prints as white as the old picture had it (scenes_cell.py, VIEWS), and white is the star. */
export function cellsRoom(id: string, room: RoomId): BodyScene {
  // Its unit of light: the middle of the star's disc; in the clouds of the quarried world a white card in the star's light there (cells.ts).
  const R = ROOMS[room], over = R.around.star > 0, unit = GREY * 2 ** 1.75 * (over ? 1 : .786 * (KEPT_STAR.radiusM / (.7233 * AU)) ** 2);
  const s = starWithLife(id, 'bloom', .36, { seenIn: 'world', film: R.contrast > 1.12 ? 'cells-look' : R.contrast > 1.07 ? 'cells-look-mid' : 'cells-look-soft', white: over ? KEPT_STAR.kelvin : 'star', drew: 'brightness', greyAt: unit * R.light * R.white / 2 ** R.stops, small: [{ id: room === 'swarm' ? 'swarm' : 'cells', on: over ? 'star' : 'world', up: [1, 0, 0], aboveM: over ? .007 * KEPT_STAR.radiusM : 5.5e4, front: [0, 1, 0], top: [1, 0, 0], room }] });
  // Beside a cell the growth round it is the room itself.
  delete s.life!.growth; return s;
}
/** The quarried world from orbit as the infection grows (quarry.py, orbit): 5.2 of its radii off, 26 degrees across a square; a white card in the star's light prints 1.75 stops over middle grey. */
const quarried = (id: string, stage: Stage, cover: number) => (): BodyScene => {
  const s = starWithLife(id, stage, cover, { seenIn: 'world', film: 'cells-look', white: 'star', greyAt: GREY * .786 * (KEPT_STAR.radiusM / (.7233 * AU)) ** 2, drew: 'brightness' }, { quarry: true, veils: false }), world = s.spheres.find(b => b.id === 'world')!, P = world.position, R = axesFor([-P[0], P[1], -P[2]]), sys = (v: V3): V3 => mirrored([0, 1, 2].map(k => v.reduce((t, x, i) => t + x * R[i]![k]!, 0)) as V3), l = Math.hypot(1, .10), e = sys([0, -1 / l, .10 / l]);
  world.spin = { ...world.spin!, pole: sys([0, 0, 1]) }; s.look = { eye: P.map((x, i) => x + 5.2 * world.radiusM * e[i]!) as V3, fwd: e.map(x => -x) as V3, up: sys([0, 0, 1]), fov: 26 }; return s;
};
export const STAR_LIFE_PLACES: readonly { id: string; name: string; make: () => BodyScene }[] = [
  { id: PETROVA_LINE, name: 'Petrova line', make: petrovaLine },
  { id: 'petrova-veils', name: 'Petrova line, over the stream', make: veils('petrova-veils', [33.696458, -30.995692, 12.343651], [0.495199, 0.839212, -0.224725], [0.856646, -0.514745, -0.034578], 29.3950) },
  { id: 'petrova-veils-side', name: 'Petrova line, from the side', make: veils('petrova-veils-side', [35.969739, -27.111765, 10.844548], [0.502065, 0.847210, -0.173681], [0.029639, -0.017810, 0.999402], 37.3489) },
  { id: 'petrova-veils-inside', name: 'Petrova line, among its veils', make: veils('petrova-veils-inside', [38.117117, -20.352236, 6.798868], [0.830389, -0.174275, 0.529228], [0.029639, -0.017810, 0.999402], 46.6921) },
  { id: 'petrova-sparks', name: 'Inside the Petrova line', make: veils('petrova-sparks', [40.108144, -20.090306, 8.845744], [0.980444, -0.181721, -0.075543], [0.029639, -0.017810, 0.999402], 42.9957) },
  { id: 'astrophage-none', name: 'Star before Astrophage', make: sheet('astrophage-none', 'none', 0) }, { id: 'astrophage-early', name: 'Star with Astrophage, early', make: sheet('astrophage-early', 'early', .012) },
  { id: 'astrophage-bloom', name: 'Star with Astrophage, bloom', make: sheet('astrophage-bloom', 'bloom', .36) },   { id: 'astrophage-near', name: 'Astrophage close over the star', make: closeBy }, { id: 'astrophage-collapse', name: 'Star with Astrophage, collapse', make: sheet('astrophage-collapse', 'collapse', .12) },
  { id: 'quarry-none', name: 'World of carbon dioxide before Astrophage', make: quarried('quarry-none', 'none', 0) }, { id: 'quarry-first', name: 'World quarried by Astrophage, first swarms', make: quarried('quarry-first', 'early', .0004) },
  { id: 'quarry-early', name: 'World quarried by Astrophage, early', make: quarried('quarry-early', 'early', .012) }, { id: 'quarry-bloom', name: 'World quarried by Astrophage, bloom', make: quarried('quarry-bloom', 'bloom', .36) },
];

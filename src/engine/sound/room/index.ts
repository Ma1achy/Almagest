import { astronomicalUnitM } from '../../../core/physics/constants';
import { positionAt, type Frame } from '../../../core/physics/frames/coordinates';
import { failed, succeeded, type Result } from '../../../core/result';
import { BAND_HZ, bandsOf } from '../../../makers/shared/sound/wave/bands';
import type { Relief } from '../../simulate/solid/ground/triangles';
import { group, Space } from '../../simulate/solid/space';
import type { Box } from '../../simulate/solid/geometry/shapes';
import type { Turn, Vector3 } from '../../simulate/solid/geometry/vec';
import { solidNamed, type GroundState, type NoSuchMaterial } from '../../simulate/matter/surface/solid';
import { TailCells } from './cells';
import type { Ears, Metres, Source } from './faces';
import type { GasPlace } from '../medium/index';
import { solveSound, type Solved } from './solve';
import { sharesOf, surfaceOf } from './surface';
import { ringsFor } from '../mix/tail';
import { worldFromSpace, type SoundWorld } from '../world';

export interface Room { readonly longM: Metres; readonly wideM: Metres; readonly highM: Metres; readonly walls: string; readonly floor: string; readonly ceiling: string }
const THICK_M = 0.5, FAR_BELOW_M = 1000, LEVEL: Turn = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], BALL_M = 6e6;
// source: a metre in parsecs, IAU 2012.
const METRE_PC = Math.PI / 648000 / astronomicalUnitM;
// source: PRIOR: 48 rays a cell and 2 s of late sound: some 100 000 rays for a room of bare iron, a tenth of that for soft walls.
const LATE = { rays: 48, horizonS: 2, stepS: 0.02, maxBounces: 300 };
export const standingFrame = (id: string): Frame => ({ id, kind: 'body', parent: null, unitPc: METRE_PC, cellSize: 0, cell: [0, 0, 0], offset: [0, 0, 0], rotation: LEVEL.flat(), radius: 0 });
const BARE: Relief = { radiusM: BALL_M, most: 1, least: -1, cellM: 1, block: 4, heights: (_face, _level, _x, _y, n) => new Float64Array((n + 1) ** 2), top: () => 0 };

export function roomWorld(room: Room, air: Omit<GasPlace, 'up'>, ground?: GroundState): { world: SoundWorld; middle: Vector3 } {
  const middle: Vector3 = [0, 0, BALL_M + FAR_BELOW_M], size = [room.longM, room.wideM, room.highM].map(x => x / 2), frame = standingFrame('room');
  const wall = (axis: number, side: number, what: string): Box => {
    const c: Vector3 = [...middle], half: Vector3 = [size[0]! + 2 * THICK_M, size[1]! + 2 * THICK_M, size[2]! + 2 * THICK_M];
    c[axis]! += side * (size[axis]! + THICK_M); half[axis] = THICK_M;
    return { form: 'box', what, c, turn: LEVEL, half };
  };
  const walls = [0, 1].flatMap(axis => [wall(axis, -1, room.walls), wall(axis, 1, room.walls)]);
  return { world: worldFromSpace(new Space({ relief: BARE, groups: [group('room', [...walls, wall(2, -1, room.floor), wall(2, 1, room.ceiling)])] }), frame, { air, ground }), middle };
}

const ONE_WATT: Pick<Source, 'power' | 'make'> = { power: bandsOf(() => 1), make: { law: 'animal-call', numbers: {}, seed: 1 } };
export interface HeardRoom { readonly solved: Solved; readonly world: SoundWorld; readonly ears: Ears; readonly report: object }
export function hearRoom(room: Room, air: Omit<GasPlace, 'up'>, seed: number, ground?: GroundState, gives = ONE_WATT): Result<HeardRoom, NoSuchMaterial> {
  const faces: Record<string, object> = {};
  const { world, middle } = roomWorld(room, air, ground), medium = world.medium(middle);
  for (const name of new Set([room.walls, room.floor, room.ceiling])) {
    const solid = solidNamed(name, ground);
    if (!solid.ok) return failed({ kind: 'no-such-material', name });
    if (medium) faces[name] = BAND_HZ.map(f => ({ hz: f, ...sharesOf(medium, surfaceOf(solid.value), f, 0.7, THICK_M) }));
  }
  const ears: Ears = { place: positionAt(world.frame, [middle[0] + room.longM / 5, middle[1] - room.wideM / 7, middle[2]]), velocity: [0, 0, 0], facing: { forward: [1, 0, 0], up: [0, 0, 1] }, body: { headRadiusM: 0.0875, earDistanceM: 0.175 } };
  const solved = solveSound(world, [{ ...gives, address: 'room/voice', kind: 'voices', place: positionAt(world.frame, [middle[0] - room.longM / 5, middle[1] + room.wideM / 9, middle[2]]), velocity: [0, 0, 0], reach: 1e4 }], ears, { cells: new TailCells(seed), bounces: { maxOrder: 2 }, tail: LATE });
  return succeeded({ solved, world, ears, report: { room, bandHz: BAND_HZ, ringsForS: ringsFor(solved.tail), freeWayM: solved.tail.size, faces, untold: solved.untold,
    paths: solved.paths.map(({ order, way, delay, gain, stuffs, why }) => ({ order, way, delayS: delay, gainDb: gain.map(g => 10 * Math.log10(g)), stuffs, why })) } });
}

/** What a craft is put together from: a piece is one mesh at a place on it, or a plain body that stands for a part from afar. */
import { mat3ToQuat } from '../../core/camera';
import type { LevelMesh, Made, PieceGroup, Quat } from '../../engine/kind';
import type { V3 } from '../../core/matter-types';
import { long, type Frame3 } from './solid';
import type { Stuff } from './stuff';

/** `half`: half its size along its own x, y, z, m; 0 for a made mesh. `round`: a drum along z, else a box. `turns`: goes round with what turns on the craft, about its z. */
export interface Piece { at: V3; turn: Quat; half: V3; stuff: Stuff; round: boolean; turns?: boolean }
export const PIECE_ROW = { fixed: { at: 'vec3f', stuff: 'u32', turn: 'quat', half: 'vec3f', round: 'u32', turns: 'u32' } } as const;
export const pieceValues = (p: Piece) => ({ ...p, round: Number(p.round), turns: Number(!!p.turns) });
const placed = (t: Frame3) => ({ at: t.p, turn: mat3ToQuat([0, 1, 2].flatMap(i => [t.x[i]!, t.y[i]!, t.z[i]!])) as unknown as Quat });
export const madeAt = (t: Frame3): Piece => ({ ...placed(t), half: [0, 0, 0], stuff: 0, round: false });
export const body = (t: Frame3, size: V3, stuff: Stuff, round = false): Piece => ({ ...placed(t), half: [size[0] / 2, size[1] / 2, size[2] / 2], stuff, round });
/** Corners of a body: a drum of 6 sides, or a box. */
export const BODY_CORNERS = 72;

/** Pieces of one mesh, and a ball that holds them. */
export interface Part { mesh: number; at: V3; reachM: number; pieces: readonly Piece[] }
export const assembled = (parts: readonly Part[]): { pieces: Piece[]; groups: PieceGroup[]; reachM: number } => ({
  pieces: parts.flatMap(p => p.pieces), groups: parts.map(({ mesh, at, reachM, pieces }) => ({ mesh, at, reachM, count: pieces.length })), reachM: Math.max(...parts.map(p => long(p.at) + p.reachM)) });
/** The meshes of a level of a kind whose mesh 0 is its plain bodies and the others jobs named by mesh and level. */
export const meshesOf = (names: readonly string[], level: number): { own: LevelMesh; more: LevelMesh[] } =>
  level ? { own: { corners: 0 }, more: names.map(n => ({ needs: { job: `${n}${level}` } })) } : { own: { corners: BODY_CORNERS }, more: names.map(() => ({ corners: 0 })) };
export const jobsOf = <R>(names: readonly string[], off: readonly number[], estimateMs: number, make: (r: R, name: string, off: number) => Made) =>
  Object.fromEntries(names.flatMap(n => off.slice(1).map((o, i) => [`${n}${i + 1}`, { estimateMs: Math.ceil(estimateMs / (off.length - 1 - i)), run: (r: R) => make(r, n, o) }])));

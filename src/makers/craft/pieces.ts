import { mat3ToQuat } from '../../core/camera/state';
import type { PieceGroup } from '../records/things';
import type { Quat } from '../../core/matter/types';
import type { Vector3 } from '../../core/matter/types';
import { long, type Frame3 } from './solid';
import type { Stuff } from './stuff';

/** `half`: half its size along its own x, y, z, m; 0 for a made mesh. `round`: a drum along z, else a box. `turns`: goes round with what turns on the craft, about its z. */
export interface Piece { at: Vector3; turn: Quat; half: Vector3; stuff: Stuff; round: boolean; turns?: boolean }
export const PIECE_ROW = { fixed: { at: 'vec3f', stuff: 'u32', turn: 'quat', half: 'vec3f', round: 'u32', turns: 'u32' } } as const;
export const pieceValues = (p: Piece) => ({ ...p, round: Number(p.round), turns: Number(!!p.turns) });
const placed = (t: Frame3) => ({ at: t.p, turn: mat3ToQuat([0, 1, 2].flatMap(i => [t.x[i]!, t.y[i]!, t.z[i]!])) as unknown as Quat });
export const madeAt = (t: Frame3): Piece => ({ ...placed(t), half: [0, 0, 0], stuff: 0, round: false });
export const body = (t: Frame3, size: Vector3, stuff: Stuff, round = false): Piece => ({ ...placed(t), half: [size[0] / 2, size[1] / 2, size[2] / 2], stuff, round });
export const BODY_CORNERS = 72;

export interface Part { mesh: number; at: Vector3; reachM: number; pieces: readonly Piece[] }
export const assembled = (parts: readonly Part[]): { pieces: Piece[]; groups: PieceGroup[]; reachM: number } => ({
  pieces: parts.flatMap(p => p.pieces), groups: parts.map(({ mesh, at, reachM, pieces }) => ({ mesh, at, reachM, count: pieces.length })), reachM: Math.max(...parts.map(p => long(p.at) + p.reachM)) });

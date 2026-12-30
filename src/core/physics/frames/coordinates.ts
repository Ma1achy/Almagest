import { astronomicalUnitKm } from '../constants';
import type { Vector3 as Triple } from '../../math/vec';
import { broken } from '../../result';
export type Vec3 = Triple;
type V = Readonly<Triple>;
export type FrameKind = 'universe' | 'galaxy' | 'system' | 'body';

export const PC_PER_KPC = 1e3;
export const PC_PER_AU = Math.PI / 648000;
export const PC_PER_KM = PC_PER_AU / astronomicalUnitKm;
export const UNIVERSE_CELL_PC = 1e6;

type ParentToFrameRowMajor = number[];
export interface Frame {
  id: string;
  kind: FrameKind;
  parent: Frame | null;
  unitPc: number;
  cellSize: number;
  cell: Vec3;
  offset: Vec3;
  rotation: ParentToFrameRowMajor;
  radius: number;
}
export interface FramePosition { frame: Frame; cell: Vec3; offset: Vec3 }

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const turn = (R: readonly number[], v: V): Vec3 => [
  R[0]! * v[0] + R[1]! * v[1] + R[2]! * v[2],
  R[3]! * v[0] + R[4]! * v[1] + R[5]! * v[2],
  R[6]! * v[0] + R[7]! * v[1] + R[8]! * v[2]];
export const turnBack = (R: readonly number[], v: V): Vec3 => [
  R[0]! * v[0] + R[3]! * v[1] + R[6]! * v[2],
  R[1]! * v[0] + R[4]! * v[1] + R[7]! * v[2],
  R[2]! * v[0] + R[5]! * v[1] + R[8]! * v[2]];

export function universeFrame(id = 'universe'): Frame {
  return { id, kind: 'universe', parent: null, unitPc: 1, cellSize: UNIVERSE_CELL_PC, cell: [0, 0, 0], offset: [0, 0, 0],
    rotation: IDENTITY, radius: Infinity };
}

export function childFrame(parent: Frame, o: {
  id: string; kind: FrameKind; unitPc: number; cell?: Vec3; offset?: Vec3; rotation?: number[]; radius?: number;
}): Frame {
  if (!(o.unitPc > 0 && Number.isFinite(o.unitPc))) broken('Invalid frame unit', RangeError);
  const at = normalise({ frame: parent, cell: o.cell ?? [0, 0, 0], offset: o.offset ?? [0, 0, 0] });
  return { id: o.id, kind: o.kind, parent, unitPc: o.unitPc, cellSize: 0, cell: at.cell, offset: at.offset,
    rotation: o.rotation ?? IDENTITY, radius: o.radius ?? 0 };
}

export const positionAt = (frame: Frame, offset: V, cell: V = [0, 0, 0]): FramePosition =>
  normalise({ frame, cell: [...cell], offset: [...offset] });

export function normalise(p: FramePosition): FramePosition {
  const s = p.frame.cellSize;
  if (!s) {
    if (p.cell.some(c => c !== 0)) broken(`Frame ${p.frame.id} has no cells`, RangeError);
    return p;
  }
  const carry = p.offset.map(x => Math.round(x / s)) as Vec3;
  if (carry.every(c => c === 0)) return p;
  return { frame: p.frame, cell: p.cell.map((c, i) => c + carry[i]!) as Vec3, offset: p.offset.map((x, i) => x - carry[i]! * s) as Vec3 };
}

export const move = (p: FramePosition, d: V): FramePosition =>
  normalise({ frame: p.frame, cell: p.cell, offset: [p.offset[0] + d[0], p.offset[1] + d[1], p.offset[2] + d[2]] });

function toParent(p: FramePosition): FramePosition {
  const f = p.frame, up = f.parent!;
  const k = f.unitPc / up.unitPc, v = turnBack(f.rotation, p.offset);
  return normalise({ frame: up, cell: [...f.cell], offset: [f.offset[0] + v[0] * k, f.offset[1] + v[1] * k, f.offset[2] + v[2] * k] });
}

const sub = (b: FramePosition, a: FramePosition): Vec3 => [0, 1, 2].map(i =>
  (b.cell[i]! - a.cell[i]!) * a.frame.cellSize + (b.offset[i]! - a.offset[i]!)) as Vec3;

function toChild(p: FramePosition, f: Frame): FramePosition {
  const d = sub(p, { frame: p.frame, cell: f.cell, offset: f.offset });
  const v = turn(f.rotation, d), k = p.frame.unitPc / f.unitPc;
  return normalise({ frame: f, cell: [0, 0, 0], offset: [v[0] * k, v[1] * k, v[2] * k] });
}

function path(f: Frame): Frame[] {
  const out: Frame[] = [];
  for (let g: Frame | null = f; g; g = g.parent) out.unshift(g);
  return out;
}
export const sameFrame = (a: Frame, b: Frame) => a === b || a.id === b.id;

export function commonFrame(a: Frame, b: Frame): Frame {
  const p = path(a), q = path(b);
  let n = 0;
  while (n < p.length && n < q.length && sameFrame(p[n]!, q[n]!)) n++;
  if (!n) broken(`Frames ${a.id} and ${b.id} share no root`, RangeError);
  return p[n - 1]!;
}

export function convert(p: FramePosition, to: Frame): FramePosition {
  if (sameFrame(p.frame, to)) return p;
  const c = commonFrame(p.frame, to);
  let q = p;
  while (!sameFrame(q.frame, c)) q = toParent(q);
  const down = path(to);
  for (const f of down.slice(down.findIndex(g => sameFrame(g, c)) + 1)) q = toChild(q, f);
  return q;
}

export function convertVector(v: V, from: Frame, to: Frame): Vec3 {
  let out: Vec3 = [...v];
  if (sameFrame(from, to)) return out;
  const c = commonFrame(from, to);
  for (let f = from; !sameFrame(f, c); f = f.parent!) out = turnBack(f.rotation, out);
  const down = path(to);
  for (const f of down.slice(down.findIndex(g => sameFrame(g, c)) + 1)) out = turn(f.rotation, out);
  const k = from.unitPc / to.unitPc;
  return [out[0] * k, out[1] * k, out[2] * k];
}

export function separationPc(from: FramePosition, to: FramePosition): Vec3 {
  const c = commonFrame(from.frame, to.frame);
  return sub(convert(to, c), convert(from, c)).map(x => x * c.unitPc) as Vec3;
}

export const LEAVE = 1.25;

export function settle(p: FramePosition, known: readonly Frame[] = []): FramePosition {
  let q = p;
  while (q.frame.parent && q.frame.radius > 0 && Math.hypot(...q.offset) > LEAVE * q.frame.radius) q = toParent(q);
  for (;;) {
    let best: FramePosition | null = null, depth = 1;
    for (const f of known) {
      if (!f.parent || !sameFrame(f.parent, q.frame) || !(f.radius > 0)) continue;
      const c = toChild(q, f), d = Math.hypot(...c.offset) / f.radius;
      if (d < depth) { best = c; depth = d; }
    }
    if (!best) return q;
    q = best;
  }
}

import { vectorSlots, WarpKind } from './vector-slots';
import { broken } from '../../../../../core/result';
// source: ADR 0003, 0006, 0010, vector placement.
import type { Params } from '../../lines/params';
import type { StructLayout } from '../../lines/galaxy/instance';
import {
  packVectors,
  type PackedVectors,
  type VectorLibrary,
} from '../../lines/vector';
import { PLATE, UNIT_SCALE, project, type Camera } from '../../lines/camera';
import { dimsLines } from './ribbons';
import { inclKeep } from './project-kernel';
import { wobbleAmplitude } from '../../lines/galaxy/warp';
import {
  describeParts,
  streamTilt,
  vectorRows,
  type PartPicks,
  type PartsDesc,
  type VectorRow,
} from '../../lines/parts';
import type { CompanionPick } from '../../lines/parts';
import { penWeights, type DrawingsMeta, type Variation } from '../../lines/variation';

const f = Math.fround;

export const DIM_ATLASES: ReadonlySet<string> = new Set(['arms', 'whole', 'env', 'rings', 'bars']);

const words = (name: string, fields: [string, 'u32' | 'f32' | 'vec2<f32>' | 'vec4<f32>'][]) => {
  let off = 0;
  const out = fields.map(([n, type]) => {
    const size = type === 'vec4<f32>' ? 16 : type === 'vec2<f32>' ? 8 : 4;
    const e = { name: n, type, offset: off, size };
    off += size;
    return e;
  });
  const align = Math.max(
    ...fields.map(([, t]) => (t === 'vec4<f32>' ? 16 : t === 'vec2<f32>' ? 8 : 4)),
  );
  return { name, size: off, align, fields: out };
};

export const VINST_LAYOUT: StructLayout = words('VInst', [
  ['m', 'vec4<f32>'],
  ['t', 'vec2<f32>'],
  ['ps', 'f32'],
  ['sc', 'f32'],
  ['w', 'vec4<f32>'],
  ['w2', 'vec4<f32>'],
  ['drawing', 'u32'],
  ['warp', 'u32'],
  ['cap_first', 'u32'],
  ['dot_first', 'u32'],
  ['blob_first', 'u32'],
  ['pad0', 'u32'],
  ['pad1', 'u32'],
  ['pad2', 'u32'],
]);
export const VINST_WORDS = VINST_LAYOUT.size / 4;

export const STREAM_SEG_LAYOUT: StructLayout = words('StreamSeg', [
  ['p0', 'vec2<f32>'],
  ['p1', 'vec2<f32>'],
  ['slot_first', 'u32'],
  ['n', 'u32'],
  ['index', 'u32'],
  ['pad0', 'u32'],
]);
export const STREAM_SEG_WORDS = STREAM_SEG_LAYOUT.size / 4;

export const streamMarkIndex = (q: number, j: number, m: number) =>
  ((q << 24) | (j << 12) | (m & 0xfff)) >>> 0;

export interface VectorDesc {
  lib: PackedVectors;
  parts: PartsDesc;
  drawings: number[];
  warps: number[];
  capFirst: number[];
  dotFirst: number[];
  blobFirst: number[];
  nInst: number;
  nCapSlots: number;
  nDots: number;
  nBlobs: number;
  penLine: number;
  penDot: number;
  streamKeep: number;
  companions?: readonly CompanionPick[];
  dynamic?: boolean;
  tide?: number;
  hatchTiles?: number[];
}

const libCache = new WeakMap<object, PackedVectors>();

export function packedLibrary(vectors: Partial<VectorLibrary> | undefined): PackedVectors {
  if (!vectors) return packVectors({});
  let p = libCache.get(vectors);
  if (!p) libCache.set(vectors, (p = packVectors(vectors)));
  return p;
}

export function drawingOf(lib: PackedVectors, row: Pick<VectorRow, 'atlas' | 'tile'>): number {
  return lib.first[row.atlas] + row.tile;
}

export function describeVectors(
  P: Params,
  V: Variation,
  meta: DrawingsMeta,
  incl: number,
  picks?: PartPicks,
  companions?: readonly CompanionPick[],
  tide?: number,
  hatchTiles?: readonly number[],
): VectorDesc {
  const lib = packedLibrary(meta.vectors);
  const parts = describeParts(P, V, meta, incl, picks);
  const rows = vectorRows(
    P,
    V,
    meta,
    parts,
    {
      incl,
      az: P.az || 0,
      pa: P.pa,
      winding: P.winding,
      zoom: 1,
    },
    companions,
  );
  const slots = vectorSlots(lib);
  for (const r of rows) {
    const d = drawingOf(lib, r);
    const w =
      tide !== undefined
        ? WarpKind.tide
        : r.lensK !== undefined
          ? WarpKind.lens
          : r.warp
            ? WarpKind.rewind
            : WarpKind.none;
    slots.add(d, w);
  }
  if (tide !== undefined && hatchTiles)
    for (const tile of hatchTiles) slots.add(lib.first.penlines + tile, WarpKind.tide);
  const pen = penWeights(P.pen);
  return {
    lib,
    parts,
    ...slots.packed(),
    penLine: pen.line,
    penDot: pen.dot,
    streamKeep: 0.55 + 0.45 * P.streams,
    ...(companions?.length ? { companions } : {}),
    ...(tide !== undefined ? { tide } : {}),
    ...(tide !== undefined && hatchTiles ? { hatchTiles: [...hatchTiles] } : {}),
  };
}

export interface VectorView {
  rows: VectorRow[];
  inst: ArrayBuffer;
  nStreamSegs: number;
  nStreamSlots: number;
  streamSegs: ArrayBuffer;
  uniform: Record<string, number>;
}

export function streamSegments(
  parts: PartsDesc,
  zoom: number,
  world?: { cam: Camera; seed: number },
): { buf: ArrayBuffer; nSegs: number; nSlots: number } {
  const sc = UNIT_SCALE * zoom;
  const c = PLATE / 2;
  const segs: { p0: [number, number]; p1: [number, number]; n: number; index: number }[] = [];
  parts.streams.forEach((pts, q) => {
    for (let j = 1; j < pts.length; j++) {
      const a = pts[j - 1] ?? [0, 0];
      const b = pts[j] ?? [0, 0];
      let p0: [number, number] = [c + a[0] * sc, c + a[1] * sc];
      let p1: [number, number] = [c + b[0] * sc, c + b[1] * sc];
      if (world) {
        const t = streamTilt(world.seed, q);
        const lift = (p: readonly number[]): [number, number, number] => [
          p[0] ?? 0,
          (p[1] ?? 0) * Math.cos(t),
          (p[1] ?? 0) * Math.sin(t),
        ];
        p0 = project(lift(a), world.cam);
        p1 = project(lift(b), world.cam);
      }
      const n = Math.max(1, Math.round(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 2.4));
      segs.push({ p0, p1, n: Math.min(n, 4096), index: streamMarkIndex(q, j, 0) });
    }
  });
  const buf = new ArrayBuffer(Math.max(1, segs.length) * STREAM_SEG_LAYOUT.size);
  const fl = new Float32Array(buf);
  const u = new Uint32Array(buf);
  let slot = 0;
  segs.forEach((s, i) => {
    const o = i * STREAM_SEG_WORDS;
    fl[o] = f(s.p0[0]);
    fl[o + 1] = f(s.p0[1]);
    fl[o + 2] = f(s.p1[0]);
    fl[o + 3] = f(s.p1[1]);
    u[o + 4] = slot;
    u[o + 5] = s.n;
    u[o + 6] = s.index;
    slot += s.n;
  });
  return { buf, nSegs: segs.length, nSlots: slot };
}

export function vectorView(
  D: VectorDesc,
  P: Params,
  V: Variation,
  meta: DrawingsMeta,
  cam: Camera,
  key: number,
  nDotPool: number,
  r2 = 0,
  hatches: readonly VectorRow[] = [],
): VectorView {
  const rows = [...vectorRows(P, V, meta, D.parts, cam, D.companions), ...hatches];
  if (rows.length !== D.nInst) broken('the placed drawings changed with the view');
  const dimA = dimsLines(P) ? f(inclKeep(f(Math.cos((cam.incl * Math.PI) / 180)), false)) : 0;
  const inst = new ArrayBuffer(Math.max(1, rows.length) * VINST_LAYOUT.size);
  const fl = new Float32Array(inst);
  const u = new Uint32Array(inst);
  rows.forEach((r, i) => {
    const o = i * VINST_WORDS;
    fl.set(r.m.map(f), o);
    fl[o + 4] = f(r.x);
    fl[o + 5] = f(r.y);
    fl[o + 6] = f(r.ps);
    fl[o + 7] = f(Math.sqrt(Math.abs(r.m[0] * r.m[3] - r.m[1] * r.m[2])));
    if (D.tide !== undefined) {
      fl[o + 8] = D.tide;
      fl[o + 9] = f(r2);
    } else if (r.lensK !== undefined) {
      fl[o + 8] = f(r.lensK);
    } else if (r.warp) {
      fl[o + 8] = f(r.warp.dk);
      fl[o + 9] = r.warp.flip ? 1 : 0;
    }
    u[o + 16] = D.drawings[i] ?? 0;
    u[o + 17] = D.warps[i] ?? 0;
    u[o + 18] = D.capFirst[i] ?? 0;
    u[o + 19] = D.dotFirst[i] ?? 0;
    u[o + 20] = D.blobFirst[i] ?? 0;
    if (dimA > 0 && DIM_ATLASES.has(r.atlas)) fl[o + 22] = dimA;
  });
  const st = streamSegments(D.parts, cam.zoom, P.lineWorld > 0 ? { cam, seed: P.seed } : undefined);
  return {
    rows,
    inst,
    nStreamSegs: st.nSegs,
    nStreamSlots: st.nSlots,
    streamSegs: st.buf,
    uniform: {
      n_inst: D.nInst,
      n_cap_slots: D.nCapSlots,
      n_dots: D.nDots,
      n_blobs: D.nBlobs,
      n_stream_segs: st.nSegs,
      n_stream_slots: st.nSlots,
      key: key >>> 0,
      n_dot_pool: nDotPool,
      pen_line: f(D.penLine),
      wobble: wobbleAmplitude(P.distort),
      stream_keep: f(D.streamKeep),
      pen_dot: f(D.penDot),
    },
  };
}

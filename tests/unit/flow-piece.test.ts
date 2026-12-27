// The stored flow's library file and frame (engine/volume/flow.ts).
import { beforeAll, describe, expect, it } from 'vitest';
import { cameraFrame, cameraRotationMatrix, defaultCamera, mat3ToQuat, type CameraState } from '../../src/core/camera';
import { catalogueKey } from '../../src/engine/renderer';
import { clearance, flowPrim, flowRecord, type FlowPiece } from '../../src/engine/volume/flow';
import { flowPoint, placeFlow, seededJets, type FlowHead } from '../../src/engine/volume/placed-flow';
import { attachPrims } from '../../src/engine/volume/prims';
import { VtTree } from '../../src/engine/volume/tree';
import { defaultSessionState } from '../../src/session/renderer-session';
import { flowBytes, loadPiece, spec } from './flow-fixture';

let piece: FlowPiece, head: FlowHead;
beforeAll(async () => { piece = await loadPiece(); head = piece.head; });

describe('the library piece', () => {
  it('stays a small download', () => expect(flowBytes).toBeLessThan(5e6));
  const read = (l: number, c: number) => { // light of a level as the engine reads it: linear in the code, then decoded
    const [nx, ny, nz] = head.dims.map(n => n >> l) as [number, number, number], t = piece.levels[l]!;
    const to = (v: number, n: number) => Math.min(Math.max(v, 0), n - 1), at = (x: number, y: number, z: number) => t[4 * ((to(z, nz) * ny + to(y, ny)) * nx + to(x, nx)) + c]! / 255;
    let sum = 0;
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) for (let k = 0; k < 8; k++) {
      const s = [k & 1, k >> 1 & 1, k >> 2].map(b => b ? 1 : -1);
      let v = 0;
      for (let j = 0; j < 8; j++) v += (j & 1 ? .25 : .75) * (j & 2 ? .25 : .75) * (j & 4 ? .25 : .75) * at(x + (j & 1 ? s[0]! : 0), y + (j & 2 ? s[1]! : 0), z + (j & 4 ? s[2]! : 0));
      if (v > 0) sum += 10 ** ((v - 1) * head.decades);
    }
    return sum / 8 * 8 ** l;
  };
  it('gives the same light at every distance', () => {
    for (let c = 0; c < 3; c++) for (let l = 2; l < head.levels; l++) expect(read(l, c) * head.share[c]!, `line ${c}, level ${l}`).toBeCloseTo(1, 2);
  });
  it('skips only blocks that hold nothing within reach of a read', () => {
    const [nx, ny, nz] = head.dims, [bx, by, bz] = head.dims.map(n => n / 8) as [number, number, number], t = new Uint32Array(piece.levels[0]!.buffer);
    let clear = 0;
    for (let b = 0; b < bx * by * bz; b++) {
      const m = piece.map[b]!, r = m >> 4 ? 6 : m & 15 ? 3 : 0;
      if (!r) continue;
      clear++;
      if (b % 5) continue;
      const o = [b % bx, Math.floor(b / bx) % by, Math.floor(b / (bx * by))].map(v => 8 * v);
      for (let z = Math.max(0, o[2]! - r); z < Math.min(nz, o[2]! + 8 + r); z++) for (let y = Math.max(0, o[1]! - r); y < Math.min(ny, o[1]! + 8 + r); y++)
        for (let x = Math.max(0, o[0]! - r); x < Math.min(nx, o[0]! + 8 + r); x++) if (t[(z * ny + y) * nx + x]) throw new Error(`cell ${x},${y},${z} is lit within reach of a skipped block`);
    }
    expect(clear / (bx * by * bz)).toBeGreaterThan(.15);
  });
  it('keeps size, place and light when the finest level is left out', async () => {
    const half = await loadPiece(1), a = placeFlow(spec, head, 4), b = placeFlow(spec, half.head, 4);
    expect(half.levels[0]!.length * 8).toBe(piece.levels[0]!.length);
    expect(b.cell).toBeCloseTo(2 * a.cell, 12);
    flowPoint(a, head.star, [10, 20, 30]).forEach((x, i) => expect(Math.abs(x - flowPoint(b, half.head.star, [5, 10, 15])[i]!)).toBeLessThan(1e-9));
    expect(half.head.share[0] / b.cell ** 3 * b.cell ** 3 / 8).toBeCloseTo(head.share[0], 12);
    expect(half.map.length).toBe(half.head.dims.reduce((s, n) => s * Math.ceil(n / 8), 1));
  });
  it('measures clearance by the chessboard rule', () => {
    const d: [number, number, number] = [9, 7, 6], held = new Uint8Array(9 * 7 * 6), on = [[1, 1, 1], [7, 5, 4]];
    for (const [x, y, z] of on) held[(z! * 7 + y!) * 9 + x!] = 3;
    const m = clearance(held, d);
    for (let z = 0; z < 6; z++) for (let y = 0; y < 7; y++) for (let x = 0; x < 9; x++) {
      const far = Math.min(...on.map(q => Math.max(Math.abs(q[0]! - x), Math.abs(q[1]! - y), Math.abs(q[2]! - z))));
      expect(m[(z * 7 + y) * 9 + x]).toBe(far | Math.max(0, far - 1) << 4);
    }
  });
});

const camera = (from: number[], at: number[], fov = 40, extra: Partial<CameraState> = {}): CameraState => {
  const n = (v: number[]) => { const l = Math.hypot(...v); return v.map(x => x / l); }, X = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  const z = n(from.map((v, i) => v - at[i]!)), x = n(X([.1, .2, 1], z)), y = X(z, x);
  return { ...defaultCamera(1600, 900), sensorShortMm: undefined, focalLength_mm: undefined, orbitDistance: undefined, mode: 'fly', flyPos: from as [number, number, number], flyQuat: mat3ToQuat([...x, ...y, ...z]), fovYDeg: fov, ...extra };
};

describe('the frame of the box', () => {
  it('finds a point of the piece to a hundredth of a cell in single precision, anywhere in a galaxy', () => {
    const f = Math.fround, p = placeFlow(spec, head, 4.2);
    let naive = 0;
    for (const dist of [0.02, 0.3, 4, 60]) for (const q of [[5, 7, 9], [head.dims[0] - 3, 40, 60], [...head.star]]) {
      const w = flowPoint(p, head.star, q), length = p.cell * head.dims[0], from = p.centre.map((c, i) => c + [0.6, -0.7, 0.39][i]! * dist * length);
      const cam = camera(from, p.centre.map((c, i) => c + [0.2, 0.1, -0.15][i]! * length)), r = cameraRotationMatrix(cam), { eye, shift } = cameraFrame(cam);
      const v = [0, 1, 2].map(k => w.reduce((s, x, i) => s + (x - eye[i]!) * r[3 * k + i]!, 0)), depth = -v[2]!;
      if (depth <= 0) continue;
      const sx = f(v[0]! / depth), sy = f(v[1]! / depth), t = f(depth - shift), a = flowRecord(p, head, [0, 0, 0], cam, 0, true);
      const got = [0, 1, 2].map(i => { // as fl_ray and fl_step do, rounding after every operation
        const side = f(f(a[4 + i]! * sx) + f(a[8 + i]! * sy)), o = f(a[i]! + f(side * f(a[3]! + f(shift)))), d = f(side - a[12 + i]!);
        return f(o + f(d * f(t - a[3]!)));
      });
      got.forEach((x, i) => expect(Math.abs(x - q[i]!), `${dist} lengths, axis ${i}`).toBeLessThan(0.02));
      naive = Math.max(naive, ...eye.map(x => Math.abs(x - f(x)) / p.cell));
    }
    // What world coordinates in single precision would have cost, in cells.
    expect(naive).toBeGreaterThan(0.1);
  });
  it('turns, mirrors and sizes a piece from its seed alone', () => {
    const a = placeFlow(spec, head, 4), b = placeFlow({ ...spec }, head, 4), many = Array.from({ length: 40 }, (_, seed) => placeFlow({ piece: 'x', centre: [0, 0, 0], seed }, head, 4));
    expect(a).toEqual(b);
    const det = many.map(({ rows: [x, y, z] }) => x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0]));
    det.forEach(d => expect(Math.abs(d)).toBeCloseTo(1, 6));
    expect(new Set(det.map(Math.round))).toEqual(new Set([-1, 1]));
  });
  it('is a prim of every octree node it touches and of no other', () => {
    const tree = new VtTree();
    tree.addSystem({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0], aabbLo: [-6, -6, -1], aabbHi: [6, 6, 1], rootLevel: -2, maxLevel: 4, kpcPerUnit: 4, tableRow: 0, eyeRow: 0 });
    const roots = tree.count;
    for (let n = 0; n < roots; n++) tree.split(n);
    const q = flowPrim(placeFlow(spec, head, 4), head, 3), out = attachPrims(tree, 0, [q]);
    let held = 0;
    for (let n = 0; n < tree.count; n++) {
      const { lo, edge } = tree.box(n), touch = [0, 1, 2].every(a => q.lo[a]! < lo[a]! + edge && q.hi[a]! > lo[a]!);
      expect(tree.word(n, 8) >>> 20).toBe(touch ? 1 : 0);
      held += Number(touch);
    }
    expect(held).toBeGreaterThanOrEqual(2);
    expect(out[16]).toBe(3);
  });
});

it('places seeded jets in young clusters without touching the catalogue', () => {
  const anchors = [{ x: 1, y: 2, z: 0, radius: .01, kind: 1, logAge: 6.2 }, { x: 3, y: 2, z: 0, radius: .01, kind: 0, logAge: 10 }];
  const a = seededJets(anchors, 42, 30);
  expect(a).toHaveLength(30);
  expect(a).toEqual(seededJets(anchors, 42, 30));
  a.forEach(j => expect(Math.hypot(j.centre[0] - 1, j.centre[1] - 2, j.centre[2])).toBeLessThan(.011));
  const { params } = defaultSessionState(256, 256);
  expect(catalogueKey({ ...params, jets: 30, flows: a })).toBe(catalogueKey(params));
});


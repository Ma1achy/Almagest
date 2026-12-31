import { madeRecord } from '../../../core/loading/maker-request';
// source: cloud/alien-seas-2 alien/land.rs, dive/floor.rs
import type { LaidCopy, LaidMaterial, LaidMesh, LaidScene, Vector3 } from '../../shared/laid/scene';
import { reefBedM } from '../reef/places';
import { type SeaPlace, type SeaView, isAllSea, isReef, seaSeen } from './places';
import { put, reader, seasCore } from './core';

const held = new WeakMap<object, SeaPlace>();
const onFloor = <T>(
  view: SeaPlace,
  fn: (c: Parameters<Parameters<typeof seasCore.ask>[0]>[0]) => T,
): T => seasCore.ask(c => {
  if (held.get(c) !== view) {
     madeRecord(c.sea_land(put(c, view)), 'sea land');
    held.set(c, view);
  }
  return fn(c);
});

export const seaHigh = (view: SeaView, xM: number, yM: number): number => (
  isReef(view) ? reefBedM(view, xM, yM) : isAllSea(view) ? -seaSeen(view).depth : onFloor(view, c => {
  const heightM = c.sea_high(xM, yM);
  if (Number.isNaN(heightM)) madeRecord(-2, 'sea high');
  return heightM;
}) - seaSeen(view).under
);

export const seaTone = (
  view: SeaView,
  xM: number,
  yM: number,
  zM: number,
  slopeX: number,
  slopeY: number,
  footprintM: number,
): [number, number, number] => {
  // source: reef-life stuff.ts, coral sand at 610, 550 and 465 nm
  if (isReef(view)) return [0.60, 0.54, 0.44];
  if (isAllSea(view)) return [0.24, 0.2, 0.135];
  return onFloor(view, c => {
     madeRecord(c.sea_tone(xM, yM, zM + seaSeen(view).under, slopeX, slopeY, footprintM), 'sea tone');
    const rgb = new Float32Array(c.memory.buffer, c.at(), 3);
    return [rgb[0]!, rgb[1]!, rgb[2]!];
  });
};

const paint = (c: Vector3): number => c.reduce((n, v) => 256 * n + Math.round(255 * Math.sqrt(Math.min(Math.max(v, 0), 1))), 0);
const UNIT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const made = new Map<SeaPlace, LaidScene>();

export function rockScene(view: SeaPlace): LaidScene {
  const had = made.get(view);
  if (had) return had;
  const r = reader(seasCore.ask(c => {
    const n = madeRecord(c.sea_rock(put(c, view)), 'sea rock');
    return new Uint32Array(c.memory.buffer, c.at(), n).slice();
  }));
  const paints = Array.from({ length: 7 }, () => paint(r.three()));
  const [form, seed, cover, share, lake] = [r.one(), r.one(), r.one(), r.one(), r.one()];
  const materials: LaidMaterial[] = [{
    kind: 74,
    refl: [0.3, 0.3, 0.3],
    raw: [form, seed % 65536, ...paints, cover, share, lake],
  }];
  const copies: LaidCopy[] = [];
  const meshes = r.list((): LaidMesh => {
    const fine = r.one() < 0.2 ? 1 : 0;
    const corners = r.word();
    const triangles = r.word();
    const p = r.floats(3 * corners);
    const n = r.floats(3 * corners);
    const q = r.floats(3 * corners);
    const f = r.ints(3 * triangles);
    const t = new Float32Array(3 * corners);
    const c = new Float32Array(3 * corners);
    for (let i = 0; i < corners; i++) {
      t[3 * i] = q[3 * i]!;
      t[3 * i + 1] = q[3 * i + 1]!;
      t[3 * i + 2] = fine;
      c.fill(Math.max(q[3 * i + 2]!, 0.02), 3 * i, 3 * i + 3);
    }
    return { corners, triangles, p, n, t, c, f, m: new Uint32Array(triangles) };
  });
  meshes.forEach((_, mesh) => copies.push({ mesh, m: UNIT, tint: [1, 1, 1] }));
  const scene = { meshes, materials, copies };
  made.clear();
  made.set(view, scene);
  return scene;
}

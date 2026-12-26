/**
 * The floors of the alien seas (cloud/alien-seas-2, makers/alien-seas/core/planet-ocean/src/alien/land.rs and makers/alien-seas/core/planet-ocean/src/dive/floor.rs whole, in Rust: makers/alien-seas/core/src/floor.rs): their loose ground point by point, for the pages of the land, and as laid shapes
 * all that is hard: beds and ledges, caves, springs, towers, loose pieces, and ice from below. The relief finer than the shapes and the films that grow on them are laws of the surface (makers/craft/laid/seabed.wgsl).
 */
import type { LaidCopy, LaidMaterial, LaidMesh, LaidScene, V3 } from '../craft/laid/scene';
import { type SeaPlace, type SeaView, isAllSea, seaSeen } from './places';
import { put, reader, seasCore } from './seas';

/** A core that broke has forgotten which floor it held. */
const held = new WeakMap<object, SeaPlace>();
const onFloor = <T>(v: SeaPlace, f: (c: Parameters<Parameters<typeof seasCore.ask>[0]>[0]) => T): T => seasCore.ask(c => { if (held.get(c) !== v) { c.sea_land(put(c, v)); held.set(c, v); } return f(c); });
/** The loose floor, m from the mean sea. Of the all-sea world what lies far under every view: where a view has a floor, it is laid with what stands on it. */
export const seaHigh = (v: SeaView, x: number, y: number): number => isAllSea(v) ? -seaSeen(v).depth : onFloor(v, c => c.sea_high(x, y)) - seaSeen(v).under;
/** Its colour at 610, 550 and 465 nm; `gx`, `gy`: its slope; `fp`: width of what is asked for, m. */
export const seaTone = (v: SeaView, x: number, y: number, z: number, gx: number, gy: number, fp: number): [number, number, number] => isAllSea(v) ? [0.24, 0.2, 0.135] : onFloor(v, c => { c.sea_tone(x, y, z + seaSeen(v).under, gx, gy, fp); return [...new Float32Array(c.memory.buffer, c.at(), 3)] as [number, number, number]; });

const paint = (c: V3): number => c.reduce((n, v) => 256 * n + Math.round(255 * Math.sqrt(Math.min(Math.max(v, 0), 1))), 0);
const UNIT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const made = new Map<SeaPlace, LaidScene>();
/** On the maker's own axes. A corner: how much white mineral, and what it is of (floor.rs `Net`); its colour carries the share of the open water that it sees. */
export function rockScene(v: SeaPlace): LaidScene {
  const had = made.get(v); if (had) return had;
  const r = reader(seasCore.ask(c => { const n = c.sea_rock(put(c, v)); return new Uint32Array(c.memory.buffer, c.at(), n).slice(); })), paints = Array.from({ length: 7 }, () => paint(r.three())), [form, seed, cover, share, lake] = [r.one(), r.one(), r.one(), r.one(), r.one()];
  const materials: LaidMaterial[] = [{ kind: 74, refl: [0.3, 0.3, 0.3], raw: [form, seed % 65536, ...paints, cover, share, lake] }], copies: LaidCopy[] = [];
  const meshes = r.list((): LaidMesh => {
    const fine = r.one() < 0.2 ? 1 : 0, corners = r.word(), triangles = r.word(), p = r.floats(3 * corners), n = r.floats(3 * corners), q = r.floats(3 * corners), f = r.ints(3 * triangles), t = new Float32Array(3 * corners), c = new Float32Array(3 * corners);
    for (let i = 0; i < corners; i++) { t[3 * i] = q[3 * i]!; t[3 * i + 1] = q[3 * i + 1]!; t[3 * i + 2] = fine; c.fill(Math.max(q[3 * i + 2]!, 0.02), 3 * i, 3 * i + 3); }
    return { corners, triangles, p, n, t, c, f, m: new Uint32Array(triangles) };
  });
  meshes.forEach((_, mesh) => copies.push({ mesh, m: UNIT, tint: [1, 1, 1] }));
  const s = { meshes, materials, copies }; made.clear(); made.set(v, s); return s;
}

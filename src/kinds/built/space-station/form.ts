import { broken } from '../../../core/result';
// source: cloud/space-stations 1352827d9 (scenes.rs bolted)
import type { Made } from '../../../makers/shared/records/things';
import type { Vector3 } from '../../../core/physics/matter/types';
import { cells, plate } from '../../../makers/built/craft/budget';
import { arm, box, cooler, coolerLong, dish, hull, rail, tank, visitor, wing, wingLong } from '../../../makers/built/craft/parts';
import { assembled, body, madeAt, type Part, type Piece } from '../../../makers/built/craft/pieces';
import { Chance, HERE, Solid, TAU, add, frameAt, cross, face, moved, transformPoint, round, spun, times, unit, type Frame3 } from '../../../makers/built/craft/solid';
import { STUFF_INDEX } from '../../../makers/built/craft/stuff';

export interface Station {
  seed: number;
  crew: number;
  eachW: number; workW: number;
  sunWm2: number; shade: number; sinkK: number;
  cellShare: number; coolerK: number;
  pieceM: number;
  wingsRad: number | 'sun';
}
const HALF_M = 26, WING_M = 7.4, COOLER_M = 3.5;
export const areas = (s: Station) => { const powerW = s.crew * s.eachW + s.workW; return { powerW, cellsM2: cells(powerW, s.sunWm2, s.shade, s.cellShare), plateM2: plate(powerW, s.coolerK, s.sinkK) }; };

const X: Vector3 = [1, 0, 0], Y: Vector3 = [0, 1, 0], Z: Vector3 = [0, 0, 1], along = (p: Vector3): Frame3 => face(p, Y, Z), across = (p: Vector3, s = 1): Frame3 => face(p, [s, 0, 0], Z);
const hang = (s: Station) => { const r = s.pieceM / 2; return { r, z: -1.6 - r }; };
function wingFrames(s: Station): Frame3[] {
  const a = s.wingsRad === 'sun' ? 0 : s.wingsRad, y: Vector3 = [0, Math.cos(a), Math.sin(a)], out = cross(X, y);
  return [-HALF_M - 1.5, HALF_M + 1.5].flatMap(x => [-1, 1].map(sg => { const z = times(out, sg); return { x: cross(y, z), y, z, p: add([x, 0, 0], z, 2) }; }));
}
const coolerFrames = (): Frame3[] => [-13, 13].flatMap(x => [-1.95, 1.95].map(y => face([x, y, 1.9], Z, Y)));

export const MESHES = ['beam', 'wing', 'cooler', 'hulls', 'visitors'] as const;
export function parts(s: Station) {
  const a = areas(s), l = wingLong(a.cellsM2 / 4, WING_M), c = coolerLong(a.plateM2 / 4, COOLER_M), { r, z } = hang(s), wings = wingFrames(s), coolers = coolerFrames();
  const follows = s.wingsRad === 'sun', turning = (p: Piece): Piece => follows ? { ...p, turns: true } : p;
  const drum = (t: Frame3, r: number, long: number) => body(moved(t, [0, 0, long / 2]), [2 * r, 2 * r, long], STUFF_INDEX.blanket, true);
  const far = [
    body(frameAt([0, 0, 0]), [2 * HALF_M, 1.2, 1.2], STUFF_INDEX.alu), drum(along([0, -15, z]), 0.93 * r, 27), drum(across([r + 0.75, 9.4, z]), r, 10.6), drum(across([-r - 0.75, 9.4, z], -1), r, 7),
    body(frameAt([0, 14.5 + 1.9, z]), [3.4, 6.5, 3.4], STUFF_INDEX.white), body(frameAt([0, -18.8, z]), [2.7, 5, 2.7], STUFF_INDEX.blanket),
    ...wings.map(t => turning(body(moved(t, [0, 0, 1.38 + l / 2]), [WING_M, 0.02, l], STUFF_INDEX.cell))), ...coolers.map(t => body(moved(t, [0, 0, c / 2]), [COOLER_M, 0.04, c], STUFF_INDEX.cooler)),
  ];
  const wingR = Math.hypot(l / 2 + 1.9, WING_M / 2 + 0.2), coolR = Math.hypot(c / 2 + 0.5, COOLER_M / 2 + 0.4), one = (mesh: number, t: Frame3, mid: Vector3, reachM: number): Part => ({ mesh, at: transformPoint(t, mid), reachM, pieces: [madeAt(t)] });
  const near: Part[] = [
    { mesh: 1, at: [0, 0, 0], reachM: Math.hypot(HALF_M + 3.2, 3), pieces: [madeAt(HERE)] }, 
    ...wings.map((t): Part => follows ? { mesh: 2, at: [t.p[0], 0, 0], reachM: Math.hypot(2 + l / 2 + 0.6, 0) + wingR, pieces: [turning(madeAt(t))] } : one(2, t, [0, 0, l / 2 + 0.6], wingR)), ...coolers.map(t => one(3, t, [0, 0, c / 2], coolR)),
    { mesh: 4, at: [0, -1.4, z - 0.8], reachM: 1.2 * r + 18.5, pieces: [madeAt(HERE)] }, { mesh: 5, at: [0, -1.5, z], reachM: 24.5, pieces: [madeAt(HERE)] },
  ];
  return assembled([{ mesh: 0, at: [0, 0, 0], reachM: Math.max(...near.map(p => Math.hypot(...p.at) + p.reachM)), pieces: far }, ...near]);
}

function beam(m: Solid, s: Station): void {
  const q = new Chance(s.seed, 1), { z } = hang(s), r = s.pieceM / 2;
  m.truss([-HALF_M, 0, 0], [HALF_M, 0, 0], 2.6, 20, 0.055, Z, STUFF_INDEX.alu);
  for (let i = 0; i < 40; i++) {
    const x = -HALF_M + 1.3 + i * 1.33; if (x > HALF_M - 0.5) break;
    const side = q.i(4); if (q.u() >= 0.78) continue;
    const size: Vector3 = [q.r(0.6, 1.15), q.r(0.6, 1.3), q.r(0.3, 0.8)], t = spun(X, Math.PI / 2 * side); box(m, { ...t, p: add([x, 0, 0], transformPoint(t, [0, q.r(-0.4, 0.4), 1.36 + size[2] / 2])) }, size, q);
  }
  for (const [y, z, k, rr] of [[-0.7, 1.38, STUFF_INDEX.dark, 0.03], [-0.55, 1.38, STUFF_INDEX.blanket, 0.045], [0.9, 1.36, STUFF_INDEX.foil, 0.035], [1.38, -0.5, STUFF_INDEX.dark, 0.028], [1.38, -0.38, STUFF_INDEX.dark, 0.02], [-1.38, 0.2, STUFF_INDEX.blanket, 0.04]] as const)
    m.sweep(Array.from({ length: 41 }, (_, i): Vector3 => [-HALF_M + 2 * HALF_M * i / 40, y + 0.03 * q.g(), z + 0.02 * q.g()]), rr, 7, k);
  for (const y of [-1.15, 1.15]) m.beam([-HALF_M, 1.42, y], [HALF_M, 1.42, y], 0.09, 0.07, Y, STUFF_INDEX.alu);
  m.block(frameAt([9, 1.75, 0]), [2.2, 0.5, 2.7], 0.06, STUFF_INDEX.blanket);
  for (let i = 0; i < 26; i++) { const x = -HALF_M + 1 + i * 2; rail(m, HERE, [x, -1.36, 1], [x + 0.714, -1.36, 1], [0, -1, 0]); }
  for (const x of [-HALF_M - 1.5, HALF_M + 1.5]) { m.rod([x - 1.5, 0, 0], [x + 1.5, 0, 0], 0.85, 28, STUFF_INDEX.white); m.turned(face([x - 0.3, 0, 0], X, Y), [[0.85, 0], [1.05, 0.05], [1.05, 0.45], [0.85, 0.5]], 36, 0, TAU, 0.3, STUFF_INDEX.alu); }
  for (const x of [-13, 13]) { m.rod([x, 0, 1.2], [x, 0, 1.75], 0.5, 16, STUFF_INDEX.blanket); m.beam([x, -4, 1.6], [x, 4, 1.6], 0.4, 0.3, Z, STUFF_INDEX.alu); }
  m.truss([0, 0, -1.3], [0, 0, z + r], 1.8, 1, 0.05, Y, STUFF_INDEX.alu);
  for (const x of [5, -6]) { m.rod([x, -1.4, 0.9], [x, -2.2, 1.9], 0.05, 8, STUFF_INDEX.alu); dish(m, face([x, -2.2, 2.6], unit([0.3 * x, -0.4, 1]), X), 0.9); }
  for (const x of [16.5, -19.5]) tank(m, across([x, 0, -2.1]), 0.7, 2.6, STUFF_INDEX.foil);
}
function hulls(m: Solid, s: Station): void {
  const { r, z } = hang(s), none = [false, false] as const;
  hull(m, along([0, -2.6, z]), { r, long: 5.4, windows: 0, boxes: 3, ends: none, sides: [[2.7, Math.PI]] }, s.seed + 1); hull(m, along([0, 3.4, z]), { r, long: 8.6, windows: 1, boxes: 6, ends: [false, true], sides: [[6, Math.PI / 2], [6, -Math.PI / 2]] }, s.seed + 2);
  hull(m, along([0, -15, z]), { r: 0.93 * r, long: 11.8, windows: 2, boxes: 7, ends: [true, false], sides: [] }, s.seed + 3); hull(m, across([r + 0.75, 9.4, z]), { r, long: 10.6, windows: 2, boxes: 6, ends: [true, true], sides: [] }, s.seed + 4);
  hull(m, across([-r - 0.75, 9.4, z], -1), { r: 0.98 * r, long: 7, windows: 1, boxes: 5, ends: [true, true], sides: [] }, s.seed + 5);
  const t = face([0, 0.1, z - r - 0.35], [0, 0, -1], X), P = (a: number, k: number, h: number): Vector3 => transformPoint(t, add([0, 0, h], round(a), k));
  m.turned(t, [[1.35, -0.6], [1.45, 0.2], [1.45, 0.75]], 6, 0, TAU, 0.1, STUFF_INDEX.white); m.turned(t, [[1.45, 0.75], [1.4, 0.85]], 6, 0, TAU, 0.1, STUFF_INDEX.alu); m.turned(t, [[1.36, 0.85], [0.62, 1.5]], 6, 0, TAU, 0.1, STUFF_INDEX.glass); m.turned(t, [[0.55, 1.52], [0, 1.52]], 24, 0, TAU, 0.1, STUFF_INDEX.glass);
  for (let i = 0; i < 6; i++) { const a = TAU * i / 6; m.rod(P(a, 1.4, 0.85), P(a, 0.62, 1.52), 0.055, 8, STUFF_INDEX.alu); }
  m.ring(moved(t, [0, 0, 1.52]), 0.59, 0.045, 24, 8, STUFF_INDEX.alu);
  arm(m, [[8, 2.1, 0.4], [8.6, 3, 5.4], [5.4, 9.2, 4.2], [4.4, 10.2, -0.3]], 0.17);
}
export function build(s: Station, name: string, off: number): Made { const m = new Solid(off); draw(m, s, name); return m.made(); }
export function draw(m: Solid, s: Station, name: string): void {
  const a = areas(s), { z } = hang(s);
  switch (name) {
    case 'beam': beam(m, s); break;
    case 'wing': wing(m, HERE, a.cellsM2 / 4, WING_M, new Chance(s.seed, 2)); break;
    case 'cooler': cooler(m, HERE, a.plateM2 / 4, COOLER_M); break;
    case 'hulls': hulls(m, s); break;
    case 'visitors': visitor(m, face([0, 12.15 + 2.2 * 1.9 + 0.2, z], [0, -1, 0], X), 1.9, false, 5); visitor(m, face([0, -15.1 - 2.15 * 1.5, z], Y, X), 1.5, true, 6); break;
    default: broken(`No part '${name}' of a station`);
  }
}

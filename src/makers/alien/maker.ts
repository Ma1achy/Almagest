/** The old alien places as a maker of laid scenes (src/makers/craft/laid): their things as they are, and the solids that stand on their land, cut finer the nearer one is. */
import type { LaidCopy, LaidMaker, LaidScene, V3 } from '../craft/laid/scene';
import { laidMesh, times } from '../craft/laid/kit';
import { type Copy, type Laid, cutShape, shapesOf } from '../craft/laid/kind';
import { net } from './old/alien-lands/net.ts';
import type { Affine, Mesh, Scene } from './old/living-ground/kit.ts';
import { onePiece } from './old/studio-worlds/stage.ts';
import type { Rock, Shape as Solid } from './old/wild-worlds/solids.ts';
import { stuffOf } from './old/studio-life/grow.ts';
import { readPlace } from './old/studio-life/place.ts';
import { at as lawAt } from './stuff';
import { isWarm, warmed } from './warm';
import { type AlienScene, type AlienView, type OldView, alienScene, isLife } from './places';
import { isOther } from './others';
import type { Lamp } from '../../engine/surface/lamps';
import type { Mist } from '../../engine/surface/mist';
import type { Fog } from './old/living-ground/kit.ts';

const laid = new WeakMap<Scene, LaidScene>();
/** Of a view of living light: its resting share, and what has just touched it: place, reach, strength. */
type Waking = Readonly<Record<string, unknown>> | OldView;
/** How awake living light is at a place: a resting share, and more where something has just touched it (living-ground/draw more.rs `awake`). */
export function awake({ rest, touch }: Waking, x: number, y: number, z: number): number {
  let a = (rest as number | undefined) ?? 1; const t = (touch as number[] | undefined) ?? [];
  for (let k = 0; k + 4 < t.length; k += 5) a += t[k + 4]! * Math.exp(-((x - t[k]!) ** 2 + (y - t[k + 1]!) ** 2 + (z - t[k + 2]!) ** 2) / t[k + 3]! ** 2);
  return Math.min(a, 1);
}
/** Steps of waking that a whole copy can show. */
const WAKES = 8;
/** A Scene of kit.ts in the neutral form. */
export function laidScene(s: Scene, view: Waking = {}): LaidScene {
  let l = laid.get(s);
  if (!l) {
    const copies: LaidCopy[] = [], same = new Map<string, number>();
    // The old makers make the same stone anew each time they put it.
    const first = s.mesh.map((M, i) => { let a = M.nv, b = M.nt; for (let k = 0; k < 3 * M.nv; k += 1 + (M.nv >> 7)) { a = Math.fround(a * 0.61803 + M.p.a[k]!); b = Math.fround(b * 0.7549 + M.c.a[k]!); } const key = `${M.nv},${M.nt},${a},${b},${M.m[0]}`, had = same.get(key); if (had === undefined) same.set(key, i); return had ?? i; });
    // Bodies of cloud are mist, not things (`lifeMist`).
    const cloudy = s.mesh.map(M => s.mat[M.m[0]!]?.kind === 13);
    const meshes = s.mesh.map(laidMesh), materials = [...s.mat], dim = view.rest !== undefined, sleepy = new Map<string, number>(), mat = new Map<string, number>();
    // Light that sleeps: the same shape with weaker materials.
    const at = (mesh: number, m: Affine): number => {
      if (!dim || !Array.from(meshes[mesh]!.m).some(i => s.mat[i]!.held)) return mesh;
      const w = Math.max(1, Math.round(WAKES * awake(view, m[3]!, m[7]!, m[11]!))), key = `${mesh},${w}`; let n = sleepy.get(key);
      if (n === undefined) sleepy.set(key, n = meshes.push({ ...meshes[mesh]!, m: Array.from(meshes[mesh]!.m, i => { const o = s.mat[i]!; if (!o.held || !o.emit) return i; const k = `${i},${w}`; let q = mat.get(k); if (q === undefined) mat.set(k, q = materials.push({ ...o, emit: o.emit.map(e => e * w / WAKES) as [number, number, number] }) - 1); return q; }) }) - 1);
      return n;
    };
    s.copies((obj, m, tint) => { for (const p of s.obj[obj]!) if (p.mesh !== undefined && !cloudy[p.mesh]) { const t = p.tint ?? [1, 1, 1], own = times(m, p.m); copies.push({ mesh: at(first[p.mesh]!, own), m: own, tint: [tint[0] * t[0], tint[1] * t[1], tint[2] * t[2]] }); } });
    l = { meshes, materials, copies }; if (s.people && isWarm(s.people)) l = warmed(s.people, s, l);
    laid.set(s, l);
  }
  return l;
}

/** A box of one of the solids that stand on a land, by the name its maker gave it (`raise` of makers/alien/old/wild-worlds/solids.ts). `whole`: not cut into boxes, for one that must be looked at whole. */
interface Cut { view: AlienView; name: string; lo: V3; side: number; whole?: true }
const solids = new WeakMap<Scene, Map<string, { S: Solid; rock: Rock }>>();
function solid(view: AlienView, name: string): { S: Solid; rock: Rock } {
  const { scene } = alienScene(view); let m = solids.get(scene); if (!m) solids.set(scene, m = new Map());
  let s = m.get(name); if (!s) { const rock = scene.rocks.find(r => r.name === name); if (!rock) throw new Error(`No solid named ${name}`); m.set(name, s = { S: rock.shape(rock.stand.k), rock }); }
  return s;
}
/** Boxes a solid is cut into, across it, and cells along the side of a box at each level; of one that is cut whole. */
const BOXES = 4, FINE = [8, 24, 64, 150] as const, WHOLE = [14, 45, 130, 260] as const;
const fineOf = (c: Cut) => c.whole ? WHOLE : FINE;
/** Two cells over the box on its low sides, so that boxes of two levels leave no crack. */
function cut({ view, name, lo, side, whole }: Cut, n: number): Mesh {
  const { S, rock } = solid(view, name), c = side / n, M = net(S.f, { lo: whole ? S.lo : lo.map(x => x - 2 * c) as [number, number, number], hi: whole ? S.hi : lo.map(x => x + side + c) as [number, number, number], cell: c, steep: 1.5, rough: S.rough, mat: 0 });
  if (rock.one) onePiece(M);
  // `net` winds its triangles inward; only clear matter asks which side it is met from.
  if (rock.clear) for (let k = 0; k < M.nt; k++) { const b = M.f.a[3 * k + 1]!; M.f.a[3 * k + 1] = M.f.a[3 * k + 2]!; M.f.a[3 * k + 2] = b; }
  return M;
}
function boxes(view: AlienView, name: string): Cut[] {
  const { S, rock } = solid(view, name), wide = S.hi[0] - S.lo[0];
  if (rock.one || rock.clear) return [{ view, name, lo: S.lo, side: Math.max(wide, S.hi[1] - S.lo[1], S.hi[2] - S.lo[2]), whole: true }];
  const side = wide / BOXES, all: Cut[] = [];
  for (let z = S.lo[2]; z < S.hi[2]; z += side) for (let y = S.lo[1]; y < S.hi[1]; y += side) for (let i = 0; i < BOXES; i++) { const c: Cut = { view, name, lo: [S.lo[0] + i * side, y, z], side }; if (cut(c, 12).nt) all.push(c); }
  return all;
}
function rocksOf(view: AlienView, scene: Scene): Laid[] {
  const by = new Map<string, { mat: number; copies: Copy[] }>();
  for (const r of scene.rocks) {
    const s = r.stand, c = Math.cos(s.yaw) * s.R, e = Math.sin(s.yaw) * s.R, key = `${r.mat}|${r.name}`;
    (by.get(key) ?? by.set(key, { mat: r.mat, copies: [] }).get(key)!).copies.push({ m: [c, -e, 0, s.x, e, c, 0, s.y, 0, 0, s.R * s.tall, s.z], tint: [1, 1, 1] });
  }
  return [...by].flatMap(([key, { mat, copies }]) => boxes(view, key.slice(key.indexOf('|') + 1)).map(b => {
    const S = b.whole ? solid(view, b.name).S : null, lo = S ? S.lo : b.lo, hi = S ? S.hi : b.lo.map(x => x + b.side) as unknown as V3;
    return { shape: cutShape(b, fineOf(b).map(n => b.side / n), lo.map((x, i) => (x + hi[i]!) / 2) as unknown as V3, lo.map((x, i) => 0.5 * (hi[i]! - x) + (S ? 0 : 0.2 * b.side)) as unknown as V3, scene.mat[mat]!), copies };
  }));
}
/** All that a place holds but its ground, water and trees. */
export function alienLaid(view: AlienView): Laid[] { const { scene, view: old } = alienScene(view); return [...shapesOf(view, laidScene(scene, old)), ...rocksOf(view, scene)]; }
/** Fog of kit.ts as the engine's mist, at places of the land. */
export const mistOf = (f: Fog): Mist => { const at = [...f.c] as unknown as V3, q = f.q ?? []; return f.kind === 1 ? { is: 'fall', at, out: [q[0]!, q[1]!, 0], half: f.r[0]!, high: f.r[2]!, flow: f.dens, speed: f.size, pull: q[2]!, wind: [q[4]!, q[5]!], seed: f.seed } : f.kind === 2 ? { is: 'layer', at, half: f.r, loss: f.dens, lumps: f.size, seed: f.seed } : { is: 'puff', at, half: f.r, loss: f.dens, lumps: f.size, seed: f.seed, under: q[0] ?? 0 }; };
/** The even mist of a view, as far from its eye as the old program followed it: 160 m (living-ground/draw main.rs `beam`). */
export function hazeOf({ eye, mist, mistg }: OldView): Mist[] { const m = mist as number[] | undefined; return m ? [{ is: 'even', at: [...eye], half: [160, 160, 160], loss: (m[0]! + m[1]! + m[2]!) / 3, g: (mistg as number | undefined) ?? 0.72 }] : []; }
/** The cloud deck of a view: its floor and top, loss for each metre, width of its heaps, seed, colour of three, cover (wild-worlds/draw/wild.rs `Deck`), out to where the air has taken it. */
export function decksOf({ eye, deck }: OldView, radiusM: number): Mist[] {
  if (typeof deck !== 'string') return [];
  const [low, top, loss, lumps, seed, , , , cover] = deck.split(' ').map(Number) as [number, number, number, number, number, number, number, number, number];
  return [{ is: 'deck', at: [eye[0], eye[1], (low + top) / 2], half: [30000, 30000, (top - low) / 2], loss, lumps, seed, cover, radiusM }];
}
/** Its small lamps, as awake as they are in the picture. */
export const lampsIn = ({ scene, view }: AlienScene): Lamp[] => scene.lamps.map(l => { const a = awake(view, ...(l.p as unknown as [number, number, number])); return { p: l.p, r: l.r, i: l.i.map(x => x * a) as unknown as V3 }; });
/** Smoke that a place of other life built of balls, each with a substance of its own (makers/alien/old/other-life/land.ts `smoke`): each ball a body of mist, or a few neighbours as one that holds as much. The air has room for 64. */
const BALLS = 60;
function smokeOf(s: Scene): Mist[] {
  const balls: { lo: number[]; hi: number[]; loss: number }[] = [];
  s.copies((obj, m) => { for (const { mesh, m: own } of s.obj[obj]!) {
    const M = mesh === undefined ? undefined : s.mesh[mesh]; if (!M || s.mat[M.m[0]!]?.kind !== 13) continue;
    const a = times(m, own); let last = -1;
    for (let t = 0; t < M.nt; t++) {
      if (M.m[t] !== last) { last = M.m[t]!; const c = s.mat[last]!; balls.push({ lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], loss: c.refl[1] + (c.tran?.[1] ?? 0) }); }
      const b = balls.at(-1)!;
      for (let k = 0; k < 3; k++) { const v = 3 * M.f.a[3 * t + k]!; for (let c = 0; c < 3; c++) { const x = a[4 * c]! * M.p.a[v]! + a[4 * c + 1]! * M.p.a[v + 1]! + a[4 * c + 2]! * M.p.a[v + 2]! + a[4 * c + 3]!; b.lo[c] = Math.min(b.lo[c]!, x); b.hi[c] = Math.max(b.hi[c]!, x); } }
    }
  } });
  const many = Math.ceil(balls.length / BALLS), out: Mist[] = [], size = (b: { lo: number[]; hi: number[] }) => b.hi.reduce((v, x, c) => v * (x - b.lo[c]!), 1);
  for (let i = 0; i < balls.length; i += many) {
    const l = balls.slice(i, i + many), all = { lo: [0, 1, 2].map(c => Math.min(...l.map(b => b.lo[c]!))), hi: [0, 1, 2].map(c => Math.max(...l.map(b => b.hi[c]!))) }, half = all.hi.map((x, c) => (x - all.lo[c]!) / 2) as [number, number, number];
    out.push({ is: 'puff', at: all.lo.map((x, c) => x + half[c]!) as [number, number, number], half, loss: l.reduce((v, b) => v + b.loss * size(b), 0) / size(all), lumps: 0.7 * Math.min(...half), seed: 70 + i, under: 0 });
  }
  return out;
}
/** Clouds that a place of studio-life strewed as many puffs, each cloud as one body that holds as much. */
export function lifeMist(view: AlienView): Mist[] {
  const { id } = view; if (isOther(id)) return smokeOf(alienScene(view).scene);
  if (!isLife(id)) return [];
  const p = readPlace(id);
  return (p.mist ?? []).map((m, i): Mist => {
    const s = stuffOf(p.stuffs[m.stuff]!), loss = lawAt(s.scat, 0)[1]! + lawAt(s.lose, 0)[1]!, half = m.r.map(r => r + m.size) as [number, number, number], filled = Math.min(1, m.n * 0.6 * m.size ** 3 / (half[0] * half[1] * half[2]));
    return { is: 'puff', at: m.at, half, loss: loss * filled, lumps: 2 * m.size, seed: 90 + i, under: 0 };
  });
}
export const alienMaker: LaidMaker<AlienView> = { version: 'alien-1', scene: view => { const { scene, view: old } = alienScene(view); return laidScene(scene, old); }, cut: (c, level) => laidMesh(cut(c as Cut, fineOf(c as Cut)[level]!)) };

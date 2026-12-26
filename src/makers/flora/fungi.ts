/**
 * Fungi and the wood floors they stand in (cloud/fungi), and moss, lichen, algae and weeds on stone, shore, sand and snow (cloud/small-green): two programs run as wasm (fungi/, small-green/) behind one door, here only asked. A place is one scene of it with its keys, as its command line took them.
 * Metres on the scene's own axes; the program itself reckons in mm.
 */
import { wasmCore } from '../../core/wasm';
import { slow } from '../ground/slow';
import type { OldSky } from './sites/places';

/** Kinds of makers/flora/fungi/src/earth.rs `TWELVE`. */
const KNOWN = ['fly-agaric', 'belted-bracket', 'honey', 'cep', 'chanterelle', 'inkcap', 'comb-tooth', 'coral', 'puffball', 'morel', 'elf-cup', 'yellow-brain', 'turkey-tail', 'night-bonnet'];
/** Scenes by the name of the place: the words of the old command line. */
export const FUNGI = {
  'f-agaric': 'agaric', 'f-shelf': 'shelf', 'f-tuft': 'tuft', 'f-found': 'found', 'f-slime': 'coat', 'f-lichens': 'coat on=rock',
  ...Object.fromEntries(KNOWN.map(k => [`f-near-${k}`, `near kind=${k}`])) as Record<`f-near-${string}`, string>,
  // Imagined life: asked for by name, and each says so.
  'f-vaults': 'vaults imaginedLife=1', ...Object.fromEntries(['caller', 'comber', 'copper-weir', 'drifter', 'inn'].map(k => [`f-alien-${k}`, `alien kind=${k} imaginedLife=1`])) as Record<`f-alien-${string}`, string>,
  // Small green. Its skins are cut for a picture this large.
  ...Object.fromEntries(['boulder', 'pool', 'band', 'desert', 'snow'].map(k => [`m-${k}`, `${k} w=1500 h=1000`])) as Record<`m-${string}`, string>,
} satisfies Record<string, string>;
export type FungiId = `${'f' | 'm'}-${string}`;
export const FUNGI_IDS = Object.keys(FUNGI) as readonly FungiId[];
export const isImagined = (id: FungiId): boolean => FUNGI[id as keyof typeof FUNGI].includes('imaginedLife');
/** Way from x towards y and height, degrees, of the sun of each scene, and depth of haze straight up at 550 nm: the `Sky::new` of its own source, whose way counts as a compass does. The caller's was the full moon. */
export const FUNGI_LIGHT: Readonly<Record<string, readonly [number, number, number]>> = {
  'f-agaric': [142, 17, 0.14], 'f-shelf': [212, 33, 0.14], 'f-tuft': [324, 34, 0.14], 'f-found': [260.479, 24, 0.16], 'f-slime': [165, 32, 0.14], 'f-lichens': [218, 32, 0.14],
  ...Object.fromEntries(KNOWN.map(k => [`f-near-${k}`, [['yellow-brain', 'comb-tooth', 'night-bonnet'].includes(k) ? 218 : 152, k === 'elf-cup' ? 34 : 24, 0.14] as const])),
  'f-vaults': [38, 47, 0.09], 'f-alien-caller': [155, 38, 0.2], 'f-alien-comber': [190, 22, 0.2], 'f-alien-copper-weir': [155, 22, 0.2], 'f-alien-drifter': [76, 22, 0.2], 'f-alien-inn': [170, 22, 0.2],
  'm-boulder': [188, 24, 0.14], 'm-pool': [150, 33, 0.12], 'm-band': [188, 24, 0.14], 'm-desert': [165, 11, 0.07], 'm-snow': [150, 20, 0.05],
};
/** The same as the places where things grow have it. */
export const fungiSky = (id: FungiId): OldSky => { const [az, el, haze] = FUNGI_LIGHT[id]!; return { sun: [az, el], haze }; };
/** How far such a place goes, m: the trees of a wood floor stand to 30 m. */
export const FUNGI_REACH = 40;

interface Core { memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number; scene(): void; light(): void; about(): void; parts(): void; copies(): void; ground(n: number): void; made(part: number, level: number): void }
const core = wasmCore<Core>('fungi', () => new URL('./fungi.wasm', import.meta.url), '346436305feb');
const green = wasmCore<Core>('small-green', () => new URL('./small-green.wasm', import.meta.url), '57a94464dbfe');
export const FUNGI_MAKER = `${core.version}.${green.version}`;
const apart = slow<FungiTable>('fungi');
/** On the page the first question has the scene built elsewhere. */
export const fungiHere = (id: FungiId, onHere?: () => void): boolean => apart.here(id, onHere);
/** The soil for the page: heights in squares of `n` by `n` points, each square four times as wide as the last, about the middle of the scene; it only has to keep a camera above the ground. */
export interface FungiTable { n: number; wide: number[]; z: Float32Array[]; view: FungiView }
export function fungiTable(id: FungiId): FungiTable { const n = 129, wide = [1.5, 6, 24, 96]; return { n, wide, view: fungiView(id), z: wide.map(w => { const p: number[] = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) p.push((i / (n - 1) - 0.5) * w, (j / (n - 1) - 0.5) * w); const g = fungiGround(id, p); return Float32Array.from({ length: n * n }, (_, k) => g[4 * k]!); }) }; }
function fromTable({ n, wide, z }: FungiTable, points: ArrayLike<number>): Float32Array {
  const out = new Float32Array(points.length * 2);
  for (let i = 0; i < points.length / 2; i++) {
    const x = points[2 * i]!, y = points[2 * i + 1]!, r = 2 * Math.max(Math.abs(x), Math.abs(y)), k = Math.max(0, wide.findIndex(w => r < w)), l = r < wide[wide.length - 1]! ? k : wide.length - 1, w = wide[l]!, g = z[l]!, u = Math.min(n - 1.001, Math.max(0, (x / w + 0.5) * (n - 1))), v = Math.min(n - 1.001, Math.max(0, (y / w + 0.5) * (n - 1))), a = Math.floor(u), b = Math.floor(v), p = u - a, q = v - b, o = b * n + a;
    out[4 * i] = (g[o]! * (1 - p) + g[o + 1]! * p) * (1 - q) + (g[o + n]! * (1 - p) + g[o + n + 1]! * p) * q;
  }
  return out;
}
/** `whole`: with all that lies and stands there; else only its camera and soil. */
function asked(id: FungiId, whole: boolean, points: ArrayLike<number> | null, f: (c: Core) => void): ArrayBuffer {
  const words = FUNGI[id as keyof typeof FUNGI];
  return (id.startsWith('m-') ? green : core).ask(c => {
    // Asking for room may move the memory: its buffer is taken after.
    const put = (v: ArrayLike<number>) => { const at = c.room(v.length); new Float32Array(c.memory.buffer, at, v.length).set(v); };
    put([...words].map(l => l.charCodeAt(0))); if (whole) c.scene(); else c.light();
    if (points) put(points);
    f(c); const at = c.at(), n = c.size(); return c.memory.buffer.slice(at, at + 4 * n) as ArrayBuffer;
  });
}
const rows = <T>(b: ArrayBuffer, n: number, f: (at: (k: number) => number) => T): T[] => { const v = new Float32Array(b); return Array.from({ length: v.length / n }, (_, i) => f(k => v[i * n + k]!)); };
type V3 = [number, number, number];
export interface FungiView { eye: V3; look: V3; fov: number; /** The sun's height, and its way from x, degrees. */ sun: { heightDeg: number; fromXDeg: number }; /** Haze, scattering a metre. */ haze: number }
const views = new Map<FungiId, FungiView>();
export function fungiView(id: FungiId): FungiView { const got = apart.got(id); if (got) return got.view; let v = views.get(id); if (!v) { const a = new Float32Array(asked(id, false, null, c => c.about())), m = (k: number) => a[k]! / 1000; views.set(id, v = { eye: [m(0), m(1), m(2)], look: [m(3), m(4), m(5)], fov: a[6]!, sun: { heightDeg: a[7]!, fromXDeg: a[8]! }, haze: a[12]! * 1000 }); } return v; }
/** A run of triangles of one mesh. mm on the mesh's own axes. `offMm`: by how much the three levels before its own are off. */
export interface FungiPart { mesh: number; mid: V3; half: V3; offMm: V3; triangles: number; sent: V3 }
/** A copy of a mesh: rows of its matrix, mm; how much pigment; how far its own light is lit; share of the sky over it. */
export interface FungiCopy { mesh: number; m: readonly number[]; tint: number; lamp: number; open: number }
const known = new Map<FungiId, { parts: FungiPart[]; copies: FungiCopy[] }>();
export function fungiThings(id: FungiId): { parts: FungiPart[]; copies: FungiCopy[] } {
  let k = known.get(id);
  if (!k) known.set(id, k = {
    parts: rows(asked(id, true, null, c => c.parts()), 14, a => ({ mesh: a(0), mid: [a(1), a(2), a(3)], half: [a(4), a(5), a(6)], offMm: [a(7), a(8), a(9)], triangles: a(10), sent: [a(11), a(12), a(13)] })),
    copies: rows(asked(id, true, null, c => c.copies()), 16, a => ({ mesh: a(0), m: Array.from({ length: 12 }, (_, i) => a(1 + i)), tint: a(13), lamp: a(14), open: a(15) })),
  });
  return k;
}
/** The soil at points x, y, m: height, m, and light sent back at 610, 550 and 465 nm, four numbers each. */
export function fungiGround(id: FungiId, points: ArrayLike<number>): Float32Array { const got = apart.got(id); if (got) return fromTable(got, points); const v = new Float32Array(asked(id, false, Array.from(points, x => x * 1000), c => c.ground(points.length / 2))); for (let i = 0; i < v.length; i += 4) v[i]! /= 1000; return v; }
/** A part at level 0 to 3, the last its maker's own mesh (makers/flora/fungi/src/door.rs `made`). */
export function fungiMesh(id: FungiId, part: number, level: number): { index: Uint32Array<ArrayBuffer>; words: Uint32Array<ArrayBuffer> } { const w = new Uint32Array(asked(id, true, null, c => c.made(part, level))), n = w[0]!; return { index: w.slice(1, 1 + n), words: w.slice(1 + n) }; }

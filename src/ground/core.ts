/**
 * The ground close by and all that lies on it, by makers in Rust run as wasm: that of cloud/ground-close, whole (core/), and the glacial valley and the old beech wood of cloud/photo-real (valley/).
 * Both answer the same questions. This file only asks them.
 * Places are level pieces of land of their own, in metres: x and y along the ground from their middle, z up. Build: see core/Cargo.toml, then copy ground.wasm here.
 */
/** The places it knows, in the order of core/src/door.rs, and how far each goes, m (`rings_on` in core/src/places2.rs). */
/** Those of cloud/ground-close from number 4 of its door on. */
const OTHERS = { titan: 4000, europa: 4000, io: 9000, 'river-bed': 300, shingle: 500, pavement: 3000, clay: 900, salt: 6000, karst: 700, honeycomb: 400, columns: 3000, tor: 900, glacier: 900, snow: 1200, obsidian: 320, slate: 280, cinder: 120, 'scree-middle': 260, 'kinds-a': 40, 'kinds-b': 40, minerals: 10 } as const;
type Other = keyof typeof OTHERS;
export const MAKERS = ['mars', 'moon', 'valley', 'beech wood', ...Object.keys(OTHERS) as Other[]] as const, REACH: Readonly<Record<string, number>> = { mars: 5000, moon: 9000, valley: 9000, 'beech wood': 210, 'wide mars': Infinity, 'wide moon': Infinity, ...OTHERS };
/** The dry and the airless ground without end and without hills: for worlds that have hills of their own (photometric/body/land/strewn.ts). */
export const WIDE = ['wide mars', 'wide moon'] as const;
export type Wide = (typeof WIDE)[number];
/** A place, or ground without end. */
export type Maker = (typeof MAKERS)[number] | Wide;
type Named = (typeof MAKERS)[number];
/** Numbers of a place. `eye`, `look`: of its picture; `fov`: degrees across. */
export interface About { shapes: number; dust: number; dustSent: [number, number, number]; eye: [number, number, number]; look: [number, number, number]; fov: number; /** Level of its open water, m; null: none. */ water: number | null; /** How many bodies were put down by hand. */ hand: number; /** Way to the sun of its picture; the valley and the wood do not say it. */ sun: [number, number, number] | null }
/** Numbers for each point of `ground`: height, m; light sent back at 610, 550 and 465 nm; dullness; what it is (core/src/land.rs, G); two numbers of that. */
export const GROUND = 8;
/** Words for each of `pieces`: place 3, width, its three axes 9, all floats; shape, own number, whole; tone, half axes 3 (its width 1), mean colour 3, floats. */
export const PIECE = 22;
/** Numbers for each point of `skin`: place 3 and outward side 3, on the body's axes, its width 1; light sent back 3, without the dust that lies on level faces; dullness; shelter; wear of the edge. */
export const SKIN = 12;
/** Widest of each class of pieces, m, and how many shapes a kind of rock has in the core's count. */
export const classM = (l: number) => 8 * 0.5 ** l, EACH = 48;
/** Bodies are made in four sizes, by width: over 1.2 m, 0.25 m, 5 cm, and finer (core/src/lay.rs). A kind has 12 numbers for each; so many of them are used. */
export const VARIANTS = 12, USED = [6, 8, 12, 12] as const;

/** Version of what makes a body: hash of ground.wasm. Work kept between visits goes by it; a test fails when the file changes and this does not. */
export const GROUND_MAKER = '690e73469322';
/** The same of valley.wasm. */
export const VALLEY_MAKER = '0833d48a51f5';

interface Core {
  memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number;
  about(maker: number): void; base(maker: number, n: number): void; ground(maker: number, n: number, sample: number): void;
  /** Not the valley. */ hand?(maker: number): void;
  pieces(maker: number, l: number, x0: number, y0: number, x1: number, y1: number): void; skin(maker: number, shape: number, n: number, across: number): void;
  /** Of Mars and the Moon alone. */ cast?(maker: number, shape: number, cells: number): void;
  /** Of the wood alone. */ things?(): void; bunches?(what: number, shape: number): void; made?(what: number, number: number, level: number): void;
  /** Of the valley alone. */ walls?(): void; wall?(k: number, s0: number, z0: number, ds: number, dz: number, ns: number, nz: number, sample: number): void;
}
type File = 'ground' | 'valley';
const fileOf = (m: Maker): File => m === 'valley' || m === 'beech wood' ? 'valley' : 'ground', url = (f: File) => f === 'valley' ? new URL('./valley.wasm', import.meta.url) : new URL('./ground.wasm', import.meta.url);
const held: Record<File, { core?: Core; code?: ArrayBuffer; coming?: Promise<void> }> = { ground: {}, valley: {} };
/** A page may not stand still for a file, a worker may (fauna/core.ts). */
const waits = () => typeof document !== 'undefined';
/** Whether that maker can be asked now. On the page the first question sends for it. */
export function groundHere(onHere: () => void = () => {}, m: Maker = 'mars'): boolean {
  const f = fileOf(m), h = held[f];
  if (h.code || !waits()) return true;
  h.coming ??= fetch(url(f)).then(r => { if (!r.ok) throw new Error(`The maker of the ground did not come: ${r.status}`); return r.arrayBuffer(); }).then(b => { h.code = b; }, e => { h.coming = undefined; throw e; });
  h.coming.then(onHere, (e: unknown) => console.error(e));
  return false;
}
/** Until it is here. */
export async function groundSoon(m: Maker = 'mars'): Promise<void> { if (!groundHere(undefined, m)) await held[fileOf(m)].coming; }
function bytes(f: File): ArrayBuffer {
  const h = held[f];
  if (h.code) return h.code;
  if (waits()) throw new Error('The maker of the ground is not here yet');
  if (typeof XMLHttpRequest === 'undefined') {
    const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(u: URL): Uint8Array } } }).process.getBuiltinModule('fs'), b = fs.readFileSync(url(f));
    return h.code = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }
  const ask = new XMLHttpRequest(); ask.open('GET', url(f), false); ask.responseType = 'arraybuffer'; ask.send();
  if (ask.status !== 200) throw new Error(`The maker of the ground did not come: ${ask.status}`);
  return h.code = ask.response as ArrayBuffer;
}
/** If it breaks its memory is not to be trusted: the next question starts a new one. */
function asked(m: Maker, points: ArrayLike<number> | null, f: (c: Core) => void): ArrayBuffer {
  const file = fileOf(m), h = held[file], c = h.core ?? new WebAssembly.Instance(new WebAssembly.Module(bytes(file)), {}).exports as unknown as Core; h.core = undefined;
  if (points) { const at = c.room(points.length); new Float32Array(c.memory.buffer, at, points.length).set(points); }
  f(c);
  const at = c.at(), made = c.memory.buffer.slice(at, at + 4 * c.size()); h.core = c;
  return made;
}
/** Its number in its own file. */
const of = (m: Maker) => m === 'valley' ? 0 : m === 'beech wood' ? 1 : m === 'wide mars' || m === 'wide moon' ? 2 + WIDE.indexOf(m) : m in OTHERS ? 4 + Object.keys(OTHERS).indexOf(m) : MAKERS.indexOf(m as Named), known = new Map<Maker, About>();
export function aboutPlace(m: Maker): About {
  let a = known.get(m);
  if (!a) { const v = new Float32Array(asked(m, null, c => c.about(of(m)))); known.set(m, a = { shapes: v[0]!, dust: v[1]!, dustSent: [v[2]!, v[3]!, v[4]!], eye: [v[5]!, v[6]!, v[7]!], look: [v[8]!, v[9]!, v[10]!], fov: v[11]!, water: v.length > 12 && Number.isFinite(v[12]) ? v[12]! : null, hand: v[13] ?? 0, sun: v.length > 17 ? [v[15]!, v[16]!, v[17]!] : null }); }
  return a;
}
/** Broad height at points x, y: what the pieces were laid on, without slabs, ripples and soil. */
export const baseAt = (m: Maker, points: ArrayLike<number>): Float32Array => new Float32Array(asked(m, points, c => c.base(of(m), points.length / 2)));
/** The ground at points x, y as samples `sample` m wide show it. Pieces over six samples wide are no part of it, but the soil banks against them. */
export const groundAt = (m: Maker, points: ArrayLike<number>, sample: number): Float32Array => new Float32Array(asked(m, points, c => c.ground(of(m), points.length / 2, sample)));
/** The pieces of one class whose place in the lattice is in the box, at rest. */
export const piecesIn = (m: Maker, l: number, box: readonly [number, number, number, number]): Uint32Array => m === 'beech wood' ? new Uint32Array(0) : new Uint32Array(asked(m, null, c => c.pieces(of(m), l, ...box)));
/** Bodies put down by hand, all of a place, in the words of `piecesIn`; their shapes are counted after all others. */
export const handLaid = (m: Maker): Uint32Array => aboutPlace(m).hand ? new Uint32Array(asked(m, null, c => c.hand!(of(m)))) : new Uint32Array(0);
/** A shape met along ways from its middle, whose points are about `across` of its width apart. */
export const skinOf = (m: Maker, shape: number, ways: ArrayLike<number>, across: number): Float32Array => new Float32Array(asked(m, ways, c => c.skin(of(m), shape, ways.length / 3, across)));
/** The maker's own mesh of a shape, `cells` along its long axis; null: this maker has only bodies met along ways. */
export function castOf(m: Maker, shape: number, cells: number): { corners: Float32Array; index: Uint32Array } | null {
  if (fileOf(m) !== 'ground') return null;
  const b = asked(m, null, c => c.cast!(of(m), shape, cells)), [nv, nt] = new Uint32Array(b, 0, 2) as unknown as [number, number];
  return { corners: new Float32Array(b, 8, SKIN * nv), index: new Uint32Array(b, 8 + 4 * SKIN * nv, 3 * nt) };
}
/** A wall of rock: its length and the height of its rock, m, the level of its foot, and the foot's course, 33 places x, y evenly along it. Its face is a sheet over way along and height, so that it is never stretched and may hang over. */
export interface Wall { long: number; top: number; foot: number; course: Float32Array }
const wallsKnown = new Map<Maker, readonly Wall[]>(), WALL = 69;
export function wallsOf(m: Maker): readonly Wall[] {
  if (m !== 'valley') return [];
  let w = wallsKnown.get(m);
  if (!w) { const v = new Float32Array(asked(m, null, c => c.walls!())); wallsKnown.set(m, w = Array.from({ length: v.length / WALL }, (_, k) => ({ long: v[k * WALL]!, top: v[k * WALL + 1]!, foot: v[k * WALL + 2]!, course: v.slice(k * WALL + 3, (k + 1) * WALL) }))); }
  return w;
}
/** Numbers for each point of `wallAt`: place 3, light sent back at 610, 550 and 465 nm, share of snow. */
export const WALL_POINT = 7;
/** `ns` by `nz` points of wall k, from `s0` along and `z0` up, `ds` and `dz` apart, one height after another. */
export const wallAt = (m: Maker, k: number, s0: number, z0: number, ds: number, dz: number, ns: number, nz: number, sample: number): Float32Array => new Float32Array(asked(m, null, c => c.wall!(k, s0, z0, ds, dz, ns, nz, sample)));
/** Of the beech wood (valley/src/things.rs): what stands and lies there, a row of ROW numbers each; where the bunches of sprays of a crown hang, four numbers each; and the mesh of a thing at a level from 1 to 5. */
export const ROW = 16;
export const woodThings = (): Float32Array => new Float32Array(asked('beech wood', null, c => c.things!()));
export const woodBunches = (what: number, shape: number): Float32Array => new Float32Array(asked('beech wood', null, c => c.bunches!(what, shape)));
export function woodMesh(what: number, number: number, level: number): { index: Uint32Array<ArrayBuffer>; words: Uint32Array<ArrayBuffer> } { const w = new Uint32Array(asked('beech wood', null, c => c.made!(what, number, level))), n = w[0]!; return { index: w.slice(1, 1 + n), words: w.slice(1 + n) }; }

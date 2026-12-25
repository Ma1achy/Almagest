/**
 * The ground close by and all that lies on it: the maker of cloud/ground-close, whole, in Rust (core/), run as wasm. This file only asks it.
 * Places are level pieces of land of their own, in metres: x and y along the ground from their middle, z up. Build: see core/Cargo.toml, then copy ground.wasm here.
 */
/** The places it knows, in the order of core/src/door.rs, and how far each goes, m (`rings_on` in core/src/places2.rs). */
export const MAKERS = ['mars', 'moon'] as const, REACH = { mars: 5000, moon: 9000 } as const;
export type Maker = (typeof MAKERS)[number];
/** Numbers of a place. `eye`, `look`: of its picture; `fov`: degrees across. */
export interface About { shapes: number; dust: number; dustSent: [number, number, number]; eye: [number, number, number]; look: [number, number, number]; fov: number }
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
export const GROUND_MAKER = '444d3b88c50e';

interface Core {
  memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number;
  about(maker: number): void; base(maker: number, n: number): void; ground(maker: number, n: number, sample: number): void;
  pieces(maker: number, l: number, x0: number, y0: number, x1: number, y1: number): void; skin(maker: number, shape: number, n: number, across: number): void;
}
let core: Core | undefined, code: ArrayBuffer | undefined, coming: Promise<void> | undefined;
const url = () => new URL('./ground.wasm', import.meta.url);
/** A page may not stand still for a file, a worker may (fauna/core.ts). */
const waits = () => typeof document !== 'undefined';
/** Whether it can be asked now. On the page the first question sends for it. */
export function groundHere(onHere: () => void = () => {}): boolean {
  if (code || !waits()) return true;
  coming ??= fetch(url()).then(r => { if (!r.ok) throw new Error(`The maker of the ground did not come: ${r.status}`); return r.arrayBuffer(); }).then(b => { code = b; }, e => { coming = undefined; throw e; });
  coming.then(onHere, (e: unknown) => console.error(e));
  return false;
}
/** Until it is here. */
export async function groundSoon(): Promise<void> { if (!groundHere()) await coming; }
function bytes(): ArrayBuffer {
  if (code) return code;
  if (waits()) throw new Error('The maker of the ground is not here yet');
  if (typeof XMLHttpRequest === 'undefined') {
    const fs = (globalThis as unknown as { process: { getBuiltinModule(n: string): { readFileSync(u: URL): Uint8Array } } }).process.getBuiltinModule('fs'), b = fs.readFileSync(url());
    return code = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }
  const ask = new XMLHttpRequest(); ask.open('GET', url(), false); ask.responseType = 'arraybuffer'; ask.send();
  if (ask.status !== 200) throw new Error(`The maker of the ground did not come: ${ask.status}`);
  return code = ask.response as ArrayBuffer;
}
/** If it breaks its memory is not to be trusted: the next question starts a new one. */
function asked(points: ArrayLike<number> | null, f: (c: Core) => void): ArrayBuffer {
  const c = core ?? new WebAssembly.Instance(new WebAssembly.Module(bytes()), {}).exports as unknown as Core; core = undefined;
  if (points) { const at = c.room(points.length); new Float32Array(c.memory.buffer, at, points.length).set(points); }
  f(c);
  const at = c.at(), made = c.memory.buffer.slice(at, at + 4 * c.size()); core = c;
  return made;
}
const of = (m: Maker) => MAKERS.indexOf(m), known = new Map<Maker, About>();
export function aboutPlace(m: Maker): About {
  let a = known.get(m);
  if (!a) { const v = new Float32Array(asked(null, c => c.about(of(m)))); known.set(m, a = { shapes: v[0]!, dust: v[1]!, dustSent: [v[2]!, v[3]!, v[4]!], eye: [v[5]!, v[6]!, v[7]!], look: [v[8]!, v[9]!, v[10]!], fov: v[11]! }); }
  return a;
}
/** Broad height at points x, y: what the pieces were laid on, without slabs, ripples and soil. */
export const baseAt = (m: Maker, points: ArrayLike<number>): Float32Array => new Float32Array(asked(points, c => c.base(of(m), points.length / 2)));
/** The ground at points x, y as samples `sample` m wide show it. Pieces over six samples wide are no part of it, but the soil banks against them. */
export const groundAt = (m: Maker, points: ArrayLike<number>, sample: number): Float32Array => new Float32Array(asked(points, c => c.ground(of(m), points.length / 2, sample)));
/** The pieces of one class whose place in the lattice is in the box, at rest. */
export const piecesIn = (m: Maker, l: number, box: readonly [number, number, number, number]): Uint32Array => new Uint32Array(asked(null, c => c.pieces(of(m), l, ...box)));
/** A shape met along ways from its middle, whose points are about `across` of its width apart. */
export const skinOf = (m: Maker, shape: number, ways: ArrayLike<number>, across: number): Float32Array => new Float32Array(asked(ways, c => c.skin(of(m), shape, ways.length / 3, across)));

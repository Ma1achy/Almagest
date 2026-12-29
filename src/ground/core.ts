/**
 * The ground close by and all that lies on it, by makers in Rust run as wasm: that of cloud/ground-close, whole (core/), and the glacial valley and the old beech wood of cloud/photo-real (valley/).
 * Both answer the same questions. This file only asks them.
 * Places are level pieces of land of their own, in metres: x and y along the ground from their middle, z up. Build: see core/Cargo.toml, then copy ground.wasm here.
 */
import { heldFile, wasmCore, type WasmCore } from '../engine/wasm';

/** The places it knows, in the order of core/src/door.rs, and how far each goes, m (`rings_on` in core/src/places2.rs). */
/** Those of cloud/ground-close from number 4 of its door on. */
const OTHERS = { titan: 4000, europa: 4000, io: 9000, 'river-bed': 300, shingle: 500, pavement: 3000, clay: 900, salt: 6000, karst: 700, honeycomb: 400, columns: 3000, tor: 900, glacier: 900, snow: 1200, obsidian: 320, slate: 280, cinder: 120, 'scree-middle': 260, 'kinds-a': 40, 'kinds-b': 40, minerals: 10, /* what lies loose on the lava of lava-places/skin.ts, and no place of its own */ 'lava cinder': 120 } as const;
type Other = keyof typeof OTHERS;
/** Rivers, falls and lakes of cloud/rivers-lakes, in the order of rivers/src/door.rs, and how far the ground of each is made, m. Each stands at the camera of its old picture. */
const RIVERS = { 'river gravel': 700, 'river torrent': 700, 'river lowland': 700, 'river flood': 700, 'river braided': 5000, 'river peat': 700, 'river dry': 700, 'river frozen': 700, 'lake trough': 6000, 'lake tarn': 6000, 'lake salt': 9000, 'lake crater': 5000, 'lake pond': 700, 'lake bog': 700, 'falls plunge': 700, 'falls curtain': 700, 'falls cascade': 700, 'falls stepped': 700, 'river titan': 3000, 'river mars': 700, 'river hot': 700, 'river canyon': 5000, 'river marsh': 1500, 'river delta': 900000,
  /* the planet's own river, whose land is a file of its own */ 'river planet': 900000, 'river planet low': 900000, 'river planet hand': 900000, 'river planet drone': 900000, 'river planet plane': 900000, 'river planet high': 900000, 'river planet orbit': 900000 } as const;
type River = keyof typeof RIVERS;
export const isRiver = (m: string): m is River => m in RIVERS;
/** What lies loose on places that are worlds of their own (engine/made-land.ts): no place to go to. */
export const LOADS = ['lava cinder'] as const;
type Load = (typeof LOADS)[number];
export const MAKERS = ['mars', 'moon', 'valley', 'beech wood', ...(Object.keys(OTHERS) as Other[]).filter((m): m is Exclude<Other, Load> => !(LOADS as readonly string[]).includes(m)), ...Object.keys(RIVERS) as River[], 'mountain lake'] as const, REACH: Readonly<Record<string, number>> = { mars: 5000, moon: 9000, valley: 9000, 'beech wood': 210, 'mountain lake': 9000, 'wide mars': Infinity, 'wide moon': Infinity, ...OTHERS, ...RIVERS };
/** The dry and the airless ground without end and without hills: for worlds that have hills of their own (photometric/body/land/strewn.ts). */
export const WIDE = ['wide mars', 'wide moon'] as const;
export type Wide = (typeof WIDE)[number];
/** A place, or ground without end. */
export type Maker = (typeof MAKERS)[number] | Wide | Load;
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

interface Core {
  memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number;
  about(maker: number): void; base(maker: number, n: number): void; ground(maker: number, n: number, sample: number): void;
  /** Of the rivers alone. */ land?(bytes: number): void; bank?(maker: number, n: number): void; level?(maker: number, n: number): void; bed?(maker: number, n: number, sample: number): void; water?(maker: number): void; flow?(maker: number): void; wide?(maker: number, n: number, sideM: number): void; waves?(maker: number): void; lace?(): void; beaten?(maker: number): void; fall?(maker: number, n: number, seconds: number): void; look?(maker: number, n: number, sample: number, seconds: number, care: number): void; net?(maker: number, n: number, x: number, y: number, step: number, seconds: number): void;
  /** Not the valley. */ hand?(maker: number): void;
  pieces(maker: number, l: number, x0: number, y0: number, x1: number, y1: number): void; skin(maker: number, shape: number, n: number, across: number): void;
  /** Of Mars and the Moon alone. */ cast?(maker: number, shape: number, cells: number): void;
  /** Of the wood alone. */ things?(): void; bunches?(what: number, shape: number, size: number): void; made?(what: number, number: number, level: number): void;
  /** Of the valley, the lake and the falls. */ walls?(maker: number): void; wall?(maker: number, ...numbers: number[]): void; /** Of the lake alone (valley/src/lake.rs). */ shore?(): void; forms?(): void; ripples?(): void; rippled?(n: number, sx: number, sy: number): void; /** Of the valley alone. */ tufts?(x0: number, y0: number, x1: number, y1: number, thin: number): void;
}
/** The rivers' core once more, with the solved land of the planet's own river, which only its places need (rivers/src/planet.rs; written by the test there, from course.ts of cloud/rivers-lakes). */
const RIVER_LAND = heldFile('planet river', () => new URL('./rivers/planet.bin', import.meta.url));
function withLand(core: WasmCore<Core>): WasmCore<Core> {
  const fed = new WeakSet<Core>(), feed = (c: Core): Core => { if (!fed.has(c)) { const b = new Uint8Array(RIVER_LAND.bytes()), at = c.room(Math.ceil(b.length / 4)); new Uint8Array(c.memory.buffer, at, b.length).set(b); c.land!(b.length); fed.add(c); } return c; };
  return { version: core.version, drop: core.drop, own: () => feed(core.own()), here: on => { const a = core.here(on), b = RIVER_LAND.here(on); return a && b; }, soon: async () => { await Promise.all([core.soon(), RIVER_LAND.soon()]); }, ask: f => core.ask(c => f(feed(c))) };
}
const riversCore = () => wasmCore<Core>('rivers', () => new URL('./rivers.wasm', import.meta.url), 'a0a33c7a1ce5');
const CORES = {
  ground: wasmCore<Core>('ground', () => new URL('./ground.wasm', import.meta.url), '098f2bff34d6'),
  rivers: riversCore(),
  planet: withLand(riversCore()),
  valley: wasmCore<Core>('valley', () => new URL('./valley.wasm', import.meta.url), '95963bca3aeb'),
};
/** Versions of what makes a body. Work kept between visits goes by them. */
export const GROUND_MAKER = `${CORES.ground.version}.${CORES.rivers.version}`, VALLEY_MAKER = CORES.valley.version;
const coreOf = (m: Maker) => m === 'valley' || m === 'beech wood' || m === 'mountain lake' ? CORES.valley : m.startsWith('river planet') ? CORES.planet : isRiver(m) ? CORES.rivers : CORES.ground;
/** Whether that maker can be asked now. On the page the first question sends for it. */
export const groundHere = (onHere: () => void = () => {}, m: Maker = 'mars'): boolean => coreOf(m).here(onHere);
/** Until it is here. */
export const groundSoon = (m: Maker = 'mars'): Promise<void> => coreOf(m).soon();
const asked = (m: Maker, points: ArrayLike<number> | null, f: (c: Core) => void): ArrayBuffer => coreOf(m).ask(c => {
  if (points) { const at = c.room(points.length); new Float32Array(c.memory.buffer, at, points.length).set(points); }
  f(c);
  const at = c.at(); return c.memory.buffer.slice(at, at + 4 * c.size());
});
/** Its number in its own file. */
const of = (m: Maker) => m === 'valley' ? 0 : m === 'beech wood' ? 1 : m === 'mountain lake' ? 2 : m === 'wide mars' || m === 'wide moon' ? 2 + WIDE.indexOf(m) : isRiver(m) ? Object.keys(RIVERS).indexOf(m) : m in OTHERS ? 4 + Object.keys(OTHERS).indexOf(m) : MAKERS.indexOf(m as Named), known = new Map<Maker, About>();
export function aboutPlace(m: Maker): About {
  let a = known.get(m);
  if (!a) { const v = new Float32Array(asked(m, null, c => c.about(of(m)))); known.set(m, a = { shapes: v[0]!, dust: v[1]!, dustSent: [v[2]!, v[3]!, v[4]!], eye: [v[5]!, v[6]!, v[7]!], look: [v[8]!, v[9]!, v[10]!], fov: v[11]!, water: v.length > 12 && Number.isFinite(v[12]) ? v[12]! : null, hand: v[13] ?? 0, sun: v.length > 17 ? [v[15]!, v[16]!, v[17]!] : null }); }
  return a;
}
/** Broad height at points x, y: what the pieces were laid on, without slabs, ripples and soil. */
export const baseAt = (m: Maker, points: ArrayLike<number>): Float32Array => new Float32Array(asked(m, points, c => c.base(of(m), points.length / 2)));
/** The ground at points x, y as samples `sample` m wide show it. Pieces over six samples wide are no part of it, but the soil banks against them. */
export const groundAt = (m: Maker, points: ArrayLike<number>, sample: number): Float32Array => new Float32Array(asked(m, points, c => c.ground(of(m), points.length / 2, sample)));
/** Level of a river's water at points x, y, m, or below -1e8 where none is near. It falls along the river. */
export const levelAt = (m: Maker, points: ArrayLike<number>): Float32Array => new Float32Array(asked(m, points, c => c.level!(of(m), points.length / 2)));
/** Numbers for each point of `bedAt`: height with the water, m; the colour of what lies there, under water as it is lit there; depth of the water, m; share of the ground that is water, where the river is narrower than a sample. */
export const BED = 6;
export const bedAt = (m: Maker, points: ArrayLike<number>, sample: number): Float32Array => new Float32Array(asked(m, points, c => c.bed!(of(m), points.length / 2, sample)));
/** What is in a river's water and how it moves (rivers/src/door.rs, water). `takes`: 1/m, `deep`: what deep water sends back, in the maker's three colours. */
export interface Stream { index: number; takes: V3; deep: V3; gravity: number; tension: number; rough: number; wind: number; paws: number; foam: number; depth: number; speed: number; way: number; at: [number, number]; wide: number }
type V3 = [number, number, number];
const streams = new Map<Maker, Stream>();
export function streamOf(m: Maker): Stream {
  let s = streams.get(m);
  if (!s) { const v = [...new Float32Array(asked(m, null, c => c.water!(of(m))))], at = (i: number): V3 => [v[i]!, v[i + 1]!, v[i + 2]!]; streams.set(m, s = { index: v[0]!, takes: at(1), deep: at(4), gravity: v[7]!, tension: v[8]!, rough: v[9]!, wind: v[10]!, paws: v[11]!, foam: v[12]!, depth: v[13]!, speed: v[14]!, way: v[15]!, at: [v[16]!, v[17]!], wide: v[18]! }); }
  return s;
}
/** For plants, at points x, y: ground without stones, m; how much turf holds it, 0 to 1; its height over the water, m. */
export const bankAt = (m: Maker, points: ArrayLike<number>): Float32Array => new Float32Array(asked(m, points, c => c.bank!(of(m), points.length / 2)));
/** Maps of a river's surface, seconds of work: the current about the eye of its picture (points a side, metres apart, low corner; then depth, speed x and y, rise of steady waves, foam, air, slack), the current far around it, the foam's map, and light from water with air in it with the drops of a fall (rivers/src/door.rs). */
export interface RiverMaps { flow: Float32Array<ArrayBuffer>; wide: Float32Array<ArrayBuffer>; lace: Float32Array<ArrayBuffer>; beaten: Float32Array<ArrayBuffer>; /** at the flow map's points, m of water over the ground without its stones, on which the net of light falls */ open: Float32Array<ArrayBuffer> }
export const riverMaps = (m: Maker, n: number, sideM: number): RiverMaps => { const all = (f: (c: Core) => void) => new Float32Array(asked(m, null, f)); const flow = all(c => c.flow!(of(m))), side = flow[0]!, dx = flow[1]!, points = Float32Array.from({ length: 2 * side * side }, (_, i) => i & 1 ? flow[3]! + Math.floor((i >> 1) / side) * dx : flow[2]! + (i >> 1) % side * dx); return { flow, open: bankAt(m, points).filter((_, i) => i % 3 === 2).map(z => -z), wide: all(c => c.wide!(of(m), n, sideM)), lace: all(c => c.lace!()), beaten: all(c => c.beaten!(of(m))) }; };
/** The waves its four tiles are the sum of: sides, m; how long patches live, s; seeds; then six numbers a wave. */
export interface Waves { sides: number[]; lives: number[]; seeds: [number, number]; list: Float32Array }
export function wavesOf(m: Maker): Waves { const v = new Float32Array(asked(m, null, c => c.waves!(of(m)))); return { sides: [...v.slice(0, 4)], lives: [...v.slice(4, 8)], seeds: [v[8]!, v[9]!], list: v.slice(10) }; }
/** The drops of a fall, from the top down: the middle of each lip on the place's axes, m, half its width, how far it falls, its flow a metre, m2/s, speed there, and the pull (rivers/src/waters.rs). */
export interface Drop { lip: V3; half: number; high: number; flow: number; speed: number; pull: number }
export function dropsOf(m: Maker): Drop[] { const v = new Float32Array(asked(m, null, c => c.beaten!(of(m)))).slice(48); return Array.from({ length: v.length / 8 }, (_, i) => { const [x, y, half, top, foot, speed, flow, pull] = v.subarray(8 * i, 8 * i + 8) as unknown as number[]; return { lip: [x!, y!, top!], half: half!, high: top! - foot!, flow: flow!, speed: speed!, pull: pull! }; }); }
/** The old falling water at places x, y, z, for checks: loss a metre, and how solid it is. */
export const fallOf = (m: Maker, places: ArrayLike<number>, seconds: number): Float32Array => new Float32Array(asked(m, places, c => c.fall!(of(m), places.length / 3, seconds)));
/** The old program's own surface at points x, y, for checks: height over the level, foam, air, spread of slopes not drawn, lumps, slopes of its ripples x and y. */
export const lookOf = (m: Maker, points: ArrayLike<number>, sample: number, seconds: number, care: 0 | 1): Float32Array => new Float32Array(asked(m, points, c => c.look!(of(m), points.length / 2, sample, seconds, care)));
/** The old program's own net of sunlight on the bed, `n` by `n` points from a low corner, for checks. */
export const netOf = (m: Maker, n: number, at: readonly [number, number], step: number, seconds: number): Float32Array => new Float32Array(asked(m, null, c => c.net!(of(m), n, at[0], at[1], step, seconds)));
/** The pieces of one class whose place in the lattice is in the box, at rest. */
export const piecesIn = (m: Maker, l: number, box: readonly [number, number, number, number]): Uint32Array => m === 'beech wood' ? new Uint32Array(0) : new Uint32Array(asked(m, null, c => c.pieces(of(m), l, ...box)));
/** Bodies put down by hand, all of a place, in the words of `piecesIn`; their shapes are counted after all others. */
export const handLaid = (m: Maker): Uint32Array => aboutPlace(m).hand ? new Uint32Array(asked(m, null, c => c.hand!(of(m)))) : new Uint32Array(0);
/** A shape met along ways from its middle, whose points are about `across` of its width apart. */
export const skinOf = (m: Maker, shape: number, ways: ArrayLike<number>, across: number): Float32Array => new Float32Array(asked(m, ways, c => c.skin(of(m), shape, ways.length / 3, across)));
/** The maker's own mesh of a shape, `cells` along its long axis; null: this maker has only bodies met along ways. */
export function castOf(m: Maker, shape: number, cells: number): { corners: Float32Array; index: Uint32Array } | null {
  if (coreOf(m) === CORES.valley) return null;
  const b = asked(m, null, c => c.cast!(of(m), shape, cells)), [nv, nt] = new Uint32Array(b, 0, 2) as unknown as [number, number];
  return { corners: new Float32Array(b, 8, SKIN * nv), index: new Uint32Array(b, 8 + 4 * SKIN * nv, 3 * nt) };
}
/** A wall of rock: its length and the height of its rock, m, the level of its foot, and the foot's course, 33 places x, y evenly along it. Its face is a sheet over way along and height, so that it is never stretched and may hang over. */
export interface Wall { long: number; top: number; foot: number; course: Float32Array }
const wallsKnown = new Map<Maker, readonly Wall[]>(), WALL = 69;
export function wallsOf(m: Maker): readonly Wall[] {
  if (m !== 'valley' && m !== 'mountain lake' && !(isRiver(m) && m.startsWith('falls'))) return [];
  let w = wallsKnown.get(m);
  if (!w) { const v = new Float32Array(asked(m, null, c => c.walls!(of(m)))); wallsKnown.set(m, w = Array.from({ length: v.length / WALL }, (_, k) => ({ long: v[k * WALL]!, top: v[k * WALL + 1]!, foot: v[k * WALL + 2]!, course: v.slice(k * WALL + 3, (k + 1) * WALL) }))); }
  return w;
}
/** Numbers for each point of `wallAt`: place 3, light sent back at 610, 550 and 465 nm, share of snow. */
export const WALL_POINT = 7;
/** `ns` by `nz` points of wall k, from `s0` along and `z0` up, `ds` and `dz` apart, one height after another. */
export const wallAt = (m: Maker, k: number, s0: number, z0: number, ds: number, dz: number, ns: number, nz: number, sample: number): Float32Array => new Float32Array(asked(m, null, c => c.wall!(of(m), k, s0, z0, ds, dz, ns, nz, sample)));
/** Of the beech wood (valley/src/things.rs): what stands and lies there, a row of ROW numbers each; where the bunches of sprays of a crown hang, four numbers each; and the mesh of a thing at a level from 1 to 5. */
export const ROW = 16;
export const woodThings = (): Float32Array => new Float32Array(asked('beech wood', null, c => c.things!()));
export const woodBunches = (what: number, shape: number, size: number): Float32Array => new Float32Array(asked('beech wood', null, c => c.bunches!(what, shape, size)));
export function woodMesh(what: number, number: number, level: number): { index: Uint32Array<ArrayBuffer>; words: Uint32Array<ArrayBuffer> } { const w = new Uint32Array(asked('beech wood', null, c => c.made!(what, number, level))), n = w[0]!; return { index: w.slice(1, 1 + n), words: w.slice(1 + n) }; }
/** Of the mountain lake (valley/src/lake.rs): a row of SHORE_ROW numbers for each tree, bush, boulder and trunk across its water; the forms of its trees; and the old water at points x, y, footprint, for checks: height, slopes, their spread, and the net of light on a bed that deep. */
export const SHORE_ROW = 15;
export const shoreRows = (): Float32Array => new Float32Array(asked('mountain lake', null, c => c.shore!()));
export const shoreForms = (): Uint32Array<ArrayBuffer> => new Uint32Array(asked('mountain lake', null, c => c.forms!()));
export const lakeWaves = (): Float32Array => new Float32Array(asked('mountain lake', null, c => c.ripples!()));
export const lakeRipples = (points: ArrayLike<number>, sun: readonly [number, number]): Float32Array => new Float32Array(asked('mountain lake', points, c => c.rippled!(points.length / 3, ...sun)));
/** A tuft of grass: its foot, m; radians about the upright; its height, m; 0 old straw to 1 new grass; its tone, about 1; a number of its own, 0 to 1. */
export interface Tuft { x: number; y: number; z: number; turn: number; high: number; green: number; tone: number; own: number }
/** The tufts whose foot is in the box, one in `thin` and larger for it. */
export function tuftsIn(m: Maker, box: readonly [number, number, number, number], thin: number): Tuft[] {
  if (m !== 'valley') return [];
  const v = new Float32Array(asked(m, null, c => c.tufts!(...box, thin)));
  return Array.from({ length: v.length / 8 }, (_, i) => { const o = 8 * i; return { x: v[o]!, y: v[o + 1]!, z: v[o + 2]!, turn: v[o + 3]!, high: v[o + 4]!, green: v[o + 5]!, tone: v[o + 6]!, own: v[o + 7]! }; });
}

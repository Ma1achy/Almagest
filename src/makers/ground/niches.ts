/** The made-up lands of cloud/niches: heights, water and colours in nested maps, and each plant that stands there, all from the conditions of the place. Its own program, run as wasm (niches/); here it is only asked. */
import { wasmCore } from '../../core/wasm';
import { slow } from './slow';

/** The lands it knows (makers/ground/niches/src/lands.rs `NAMES`). */
export const LANDS = ['pavement', 'rocks', 'pan', 'seep', 'gorge', 'sink', 'fog', 'dome', 'springs', 'cave', 'pasture', 'line', 'bog', 'tufa', 'boulders', 'drifts', 'flows', 'clouds'] as const;
export type LandName = (typeof LANDS)[number];
/** Way from x towards y, and height, degrees, of the sun of each picture: the last two numbers of its `view` (makers/ground/niches/src/lands.rs), here for those who may not wait for the land. */
export const LAND_SUNS: Readonly<Record<LandName, readonly [number, number]>> = {
  pavement: [150, 40], rocks: [215, 40], pan: [205, 32], seep: [262, 50], gorge: [235, 56], sink: [215, 62], fog: [140, 48], dome: [205, 38], springs: [140, 46],
  cave: [300, 34], pasture: [160, 35], line: [200, 33], bog: [150, 26], tufa: [230, 52], boulders: [20, 36], drifts: [210, 44], flows: [215, 44], clouds: [120, 58],
};
/** A map of `n` by `n` cells of `dx` m from x0, y0. Of each cell: height; colour 3 and its dullness; level of standing water or not a number; share under trees. */
export interface Level { n: number; dx: number; x0: number; y0: number; h: Float32Array; c: Float32Array; water: Float32Array; tree: Float32Array }
export interface Grower { name: string; layer: string; /** What draws it, and how much larger. */ shape: string; scale: number; rad: number; h: number }
/** Twelve numbers of a plant: which kind; its foot 3; size; turn; slope east and north; how crowded; a number of its own; warmth, C; how much sits on it. */
export const PLANT_WORDS = 12;
export interface Solved { levels: Level[]; /** Underside of the rock over the finest map, m, or not a number. */ roof: Float32Array; plants: Float32Array; /** Eye x, y and height over the ground; the way it looks and how far up; degrees across; the sun's way and height. Ways in degrees from x. */ view: number[]; star: number; kinds: Grower[] }

interface Core { memory: WebAssembly.Memory; at(): number; size(): number; room(n: number): number; land(): void; head(): void }
const core = wasmCore<Core>('niches', () => new URL('./niches.wasm', import.meta.url), 'bae92041c611');
export const NICHE_MAKER = core.version;
/** The land that a place is, or null. */
export const nicheOf = (maker: string): LandName | null => maker.startsWith('n-') ? maker.slice(2) as LandName : null;
const apart = slow<Solved>('niches');
/** On the page the first question has the land worked out elsewhere. */
export const nicheHere = (name: LandName, onHere?: () => void): boolean => apart.here(name, onHere);
let held: { name: LandName; land: Solved } | undefined;
export function solved(name: LandName): Solved {
  const got = apart.got(name); if (got) return got;
  if (held?.name === name) return held.land;
  const [buf, head] = core.ask(c => {
    const at = c.room(name.length); new Uint32Array(c.memory.buffer, at, name.length).set([...name].map(l => l.charCodeAt(0)));
    c.land(); const words = c.memory.buffer.slice(c.at(), c.at() + 4 * c.size()) as ArrayBuffer;
    c.head(); return [words, String.fromCharCode(...new Uint32Array(c.memory.buffer, c.at(), c.size()))] as const;
  });
  let o = 0; const u = (): number => new Uint32Array(buf, 4 * o++, 1)[0]!, f = (n: number): Float32Array => { const v = new Float32Array(buf, 4 * o, n); o += n; return v; };
  const levels = Array.from({ length: u() }, (): Level => { const n = u(), [dx, x0, y0] = f(3), l = { n, dx: dx!, x0: x0!, y0: y0!, h: f(n * n), c: f(4 * n * n), water: f(n * n), tree: f(n * n) }; f(4 * n * n); return l; });
  const n = levels[levels.length - 1]!.n, roof = f(n * n), np = u(), plants = f(PLANT_WORDS * np), { view, star, kinds } = JSON.parse(head) as Pick<Solved, 'view' | 'star' | 'kinds'>;
  held = { name, land: { levels, roof, plants, view: view.map(Number), star, kinds } };
  return held.land;
}

/**
 * Bodies grown from records of measured bones and flesh, with coats, walks and bends: the makers of cloud/dinosaurs (body, reptiles, animals-2, creature-generator, feathers, dinosaurs),
 * whole, in Rust (core/), run as wasm. A cast is a text that says who stands where and does what; one animal of it at a moment is asked for at a time.
 */
import { wasmCore } from '../../engine/wasm';
import { Mesh, Scene, type Affine, type Material, type V3 } from '../plans/kit';
import { CASTS } from './casts';
import { landOf, placeOf } from './land';
import { BRED } from './bred';
import { SIZES } from './sizes';

interface Core { memory: WebAssembly.Memory; room(n: number): number; at(): number; grow(text: number, numbers: number): number; furred(text: number, numbers: number): number; read(name: number): number; breed(text: number): number; stand(text: number): number; aloft(text: number): number; swims(text: number): number; crawls(text: number): number; cousin(text: number, numbers: number): number; seats(of: number, n: number, seed: number, lo: number, hi: number): number }
export type Seat = Float32Array
/** The laws of movement in it can ask for a ground; these makers bring their own. */
const core = wasmCore<Core>('cast', () => new URL('./cast.wasm', import.meta.url), '791e46af56b6', { env: { land: () => 0 } });
/** Pictures a second of a film. */
export const FPS = 24;
export const CAST = core.version, castCore = core;

/** One animal of a cast. `t`: seconds since the cast's own moment; `pull`: of its world, m/s2. */
export interface InCast { file: string; name: string; t?: number; pull?: number; /** Moves for so many seconds from that moment, FPS pictures a second. */ film?: number; /** Instead of the file of that name. */ text?: string }
export interface Grown { scene: Scene; /** Of a film: where each bone stands at each moment. */ film?: { frames: number; bones: number; at: Float32Array }; /** Where the cast puts it. */ m: Affine; mass: number; points: number; /** Of the cast's camera, if it aims at this one: from and to. */ seen?: readonly [V3, V3] }

/** The text of a record or a cast by its name, `hell-creek.cast`. */
export const textOf = (name: string): string | null => core.ask(c => {
  const b = new TextEncoder().encode(name), to = c.room(b.length); new Uint8Array(c.memory.buffer, to, b.length).set(b);
  if (!c.read(b.length)) return null;
  const at = c.at(), n = new Uint32Array(c.memory.buffer, at, 1)[0]!; return new TextDecoder().decode(new Uint8Array(c.memory.buffer, at + 4, n).slice());
});
/** `px`: how fine its skin is cut, m; `fine`: cells of the body it is grown with, over the record's own. `land`: heights as a cast's land file has them: x0, y0, step, count, then rows; left out: those of its place, if this engine has it. */
export function grown(a: InCast, o: { px: number; fine?: number; /** Of a pelt: hairs, over the cast's own. */ hairs?: number; land?: Float32Array }): Grown {
  const text = a.text ?? CASTS[a.file]?.text ?? textOf(`${a.file}.cast`); if (!text) throw new Error(`No cast '${a.file}'`);
  const ask = new TextEncoder().encode(`animal=${a.name} px=${o.px} fine=${o.fine ?? 1} hairs=${o.hairs ?? 1} t=${a.t ?? 0} g=${a.pull ?? 9.81}${a.film ? ` film=${a.film},${FPS}` : ''}\n${text}`), place = a.text ? undefined : placeOf(a.file), land = o.land ?? (place ? landOf(place) : new Float32Array(0));
  const w = core.ask(c => { const at = c.room(ask.length + 4 * land.length), b = new Uint8Array(c.memory.buffer, at, ask.length + 4 * land.length); b.set(ask); b.set(new Uint8Array(land.buffer, land.byteOffset, land.byteLength), ask.length); const n = CASTS[a.file]?.pelts ? c.furred(ask.length, land.length) : c.grow(ask.length, land.length); return new Uint32Array(c.memory.buffer, c.at(), n).slice(); });
  return readGrown(w);
}
/** What the core says of a film from word `i` on: its bones at each moment, and which of them hold each point. */
export function filmed(w: Uint32Array, i: number, scene: Scene): NonNullable<Grown['film']> {
  const frames = w[i]!, bones = w[i + 1]!, at = new Float32Array(w.buffer).slice(i + 2, i + 2 + 12 * frames * bones), b = new Uint8Array(w.buffer); i += 2 + at.length;
  for (const M of scene.mesh) for (let k = 0; k < M.nv; k++, i += 2) for (let j = 0; j < 4; j++) M.hold.push(b[4 * i + j]!, b[4 * i + 4 + j]! / 255);
  return { frames, bones, at };
}
/** An answer of the core in one shape for all makers of flesh. */
function readGrown(w: Uint32Array): Grown {
  const f = new Float32Array(w.buffer), scene = new Scene(); let i = 13; const yaw = f[3]!, cos = Math.cos(yaw), sin = Math.sin(yaw), v3 = (o: number): V3 => [f[o]!, f[o + 1]!, f[o + 2]!];
  for (let n = w[i++]!; n > 0; n--, i += 16) scene.mat.push({ kind: f[i]!, refl: v3(i + 1), tran: v3(i + 4), rough: f[i + 7]!, f0: f[i + 8]!, vein: f[i + 9]!, nv: f[i + 10]!, bump: f[i + 12]!, moss: f[i + 13]!, spot: f[i + 14]!, lichen: f[i + 15]! } satisfies Material);
  for (let n = w[i++]!; n > 0; n--) {
    const nv = w[i++]!, nt = w[i++]!, M = new Mesh(), c = new Uint8Array(w.buffer), uv = i + 6 * nv, col = uv + 2 * nv, tri = col + nv, mat = tri + 3 * nt;
    for (let k = 0; k < nv; k++) { const q = 4 * (col + k); M.vert(v3(i + 3 * k), v3(i + 3 * (nv + k)), f[uv + 2 * k]!, f[uv + 2 * k + 1]!, [c[q]! / 128, c[q + 1]! / 128, c[q + 2]! / 128], c[q + 3]! / 128); }
    for (let k = 0; k < nt; k++) M.tri(w[tri + 3 * k]!, w[tri + 3 * k + 1]!, w[tri + 3 * k + 2]!, w[mat + k]!);
    scene.add(M); i = mat + nt;
  }
  for (let n = w[i++]!; n > 0; n--) {
    const many = w[i++]!, mat = w[i++]!, r = { n: many, p: new Float32Array(12 * many), w: new Float32Array(many), tip: new Float32Array(many), c: new Uint8Array(8 * many), hold: new Float32Array(8 * many), mat }, b = new Uint8Array(w.buffer);
    for (let k = 0; k < many; k++, i += 16) { r.p.set(f.subarray(i, i + 12), 12 * k); r.w[k] = f[i + 12]!; r.tip[k] = f[i + 13]!; r.c.set(b.subarray(4 * (i + 14), 4 * (i + 16)), 8 * k); r.hold[8 * k + 1] = 1; }
    scene.rods.push(r);
  }
  const film = i < w.length ? filmed(w, i, scene) : undefined;
  return { scene, ...film && { film }, m: [cos, -sin, 0, f[0]!, sin, cos, 0, f[1]!, 0, 0, 1, f[2]!], mass: f[4]!, points: w[5]!, ...w[6] && { seen: [v3(7), v3(10)] as const } };
}
/** Swimmers of cloud/earth-animals (sea.rs): one body of a school of herring or a great whale or a turtle, as they lie before an eye at 0,0,0. `words`: of the old program. */
export interface OfSea { is: 'school' | 'sea'; words?: Readonly<Record<string, number>>; part: number }
const askSea = (a: Omit<OfSea, 'part'>, part?: number): Uint32Array => {
  const ask = new TextEncoder().encode([`is=${a.is}`, ...Object.entries(a.words ?? {}).map(([k, v]) => `${k}=${v}`), ...part === undefined ? [] : [`part=${part}`]].join(' '));
  return core.ask(c => { const to = c.room(ask.length); new Uint8Array(c.memory.buffer, to, ask.length).set(ask); const n = c.swims(ask.length); return new Uint32Array(c.memory.buffer, c.at(), n).slice(); });
};
/** Its silver, fins and eyes have laws of their own in being.wgsl: 62, 63, 64. */
export function seaBody(a: OfSea): Scene { const { scene } = readGrown(askSea(a, a.part)); for (const m of scene.mat) m.kind = ({ 11: 62, 10: 63, 12: 64 } as Record<number, number>)[m.kind] ?? m.kind; return scene; }
/** Every body of it: which shape, where. */
export function seaPlaces(a: Omit<OfSea, 'part'>): { part: number; m: Affine }[] { const w = askSea(a), f = new Float32Array(w.buffer); return Array.from({ length: w[1]! }, (_, i) => ({ part: w[2 + 13 * i]!, m: Array.from(f.subarray(3 + 13 * i, 15 + 13 * i)) as unknown as Affine })); }
/** An animal that a world of the creature generator (lyre, sel, vesper, terra, or `w` with a number) has for a seed. `t`: seconds after the moment its sheets show. */
export interface Bred { world: string; seed: number; t?: number; /** Of the generator's picture of an animal in its place with its kin: its words (life, fam, at, place, side ...) and which part: a number for an animal, `soil`, `leaves`. */ scene?: Readonly<Record<string, string | number>>; part?: string; /** One of its plants, by the seed of the sheets of plants. */ plant?: true;
  /** One of the groups that its maker set side by side, by number: twelve ways of life of a family; one way of life under three pulls and two airs; two families, mixed and with parts lent; the first walker of a world; a person beside them. */ group?: { is: 'family' | 'worlds' | 'mix' | 'walker' | 'person'; n?: number; fam?: number; life?: string; with?: string; /** kg, where its maker gave one. */ mass?: number };
  /** Goes over rough ground from x, y, m, at so many m/s (its maker's walk of twelve). */ go?: { v: number; x: number; y: number }; /** Moves for so many seconds from that moment, FPS pictures a second. */ film?: number }
/** Law of its skin: 50 in being.wgsl, by what the generator's own tracer has. `fine`: cells of its skin, over those of its sheets. */
const words = (o: Readonly<Record<string, string | number | undefined>>): string => Object.entries(o).map(([k, v]) => v === undefined ? '' : ` ${k}=${v}`).join('');
export function bred(a: Bred, o: { fine: number; hair?: number; /** On its bones at rest; `seen` then begins with its middle. */ rest?: true }): Grown {
  const ask = new TextEncoder().encode(a.scene ? Object.entries({ world: a.world, seed: a.seed, part: a.part ?? 0, fine: 1.5 * o.fine, ...a.film && { film: `${a.film},${FPS}` }, ...a.scene }).map(([k, v]) => `${k}=${v}`).join(' ') : `world=${a.world} seed=${a.seed} t=${a.t ?? 0} fine=${o.fine} hair=${o.hair ?? 0}${a.plant ? ' plant=1' : ''}${a.film ? ` film=${a.film},${FPS}` : ''}${words({ ...a.group && { group: a.group.is, n: a.group.n, fam: a.group.fam, life: a.group.life, with: a.group.with, mass: a.group.mass }, ...a.go && { go: a.go.v, x: a.go.x, y: a.go.y } })}${o.rest ? ' rest=1' : ''}`);
  const w = core.ask(c => { const to = c.room(ask.length); new Uint8Array(c.memory.buffer, to, ask.length).set(ask); const n = a.scene ? c.stand(ask.length) : c.breed(ask.length); return new Uint32Array(c.memory.buffer, c.at(), n).slice(); });
  const f = new Float32Array(w.buffer), scene = new Scene(), v3 = (o: number): V3 => [f[o]!, f[o + 1]!, f[o + 2]!]; let i = 13;
  for (let n = w[i++]!; n > 0; n--, i += 16) scene.mat.push({ kind: f[i]!, refl: v3(i + 1), tran: v3(i + 4), rough: f[i + 7]!, f0: f[i + 8]!, vein: f[i + 9]!, nv: f[i + 10]!, moss: f[i + 12]! });
  for (let n = w[i++]!, q = 0; n > 0; n--, q++) {
    const own = w[i++]!, nv = w[i++]!, nt = w[i++]!, M = new Mesh(), col = i + 6 * nv, more = col + 3 * nv, tri = more + (own ? 7 * nv : 0), mat = tri + 3 * nt, top: V3 = [1e-4, 1e-4, 1e-4];
    // Colours travel in bytes: over the brightest of the mesh, so that dark skins keep their steps.
    for (let k = 0; k < nv; k++) for (let c = 0; c < 3; c++) top[c] = Math.max(top[c]!, f[col + 3 * k + c]!);
    const m = scene.mat[q]!; m.refl = top; m.tran = top.map((v, c) => v * m.tran![c]!) as V3;
    for (let k = 0; k < nv; k++) M.vert(v3(i + 3 * k), v3(i + 3 * (nv + k)), 0, 0, [f[col + 3 * k]! / top[0], f[col + 3 * k + 1]! / top[1], f[col + 3 * k + 2]! / top[2]], 1);
    if (own) { M.rest = new Float32Array(3 * nv); M.aux = new Uint8Array(16 * nv); for (let k = 0; k < nv; k++) { const a = more + 7 * k; for (let c = 0; c < 3; c++) { M.rest[3 * k + c] = f[a + c]!; M.aux[16 * k + 8 + c] = Math.round((f[a + 3 + c]! + 1) * 127.5); } M.aux[16 * k] = Math.round(Math.min(1, f[a + 6]!) * 255); } }
    for (let k = 0; k < nt; k++) M.tri(w[tri + 3 * k]!, w[tri + 3 * k + 1]!, w[tri + 3 * k + 2]!, w[mat + k]!);
    scene.add(M); i = mat + nt;
  }
  i++; const film = i < w.length ? filmed(w, i, scene) : undefined;
  return { scene, ...film && { film }, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], mass: f[4]!, points: w[5]!, ...w[6] && { seen: [v3(7), v3(10)] as const } };
}
/** One grazer. `line`: as the old maker's casts say it, at nought; `h`: height of its back, `up`: of its crown, m; `net`: heights about it, as `land` of `grown`; `eye`: what it looks at. */
export interface Cousin { line: string; h: number; up: number; net: readonly number[]; eye: readonly number[] }
const COAT = 420000;
/** `cell`: over a skin as fine as a picture 3024 wide has at six metres. */
export function cousinBody(a: Cousin, cell: number, hairs: number): Scene {
  const ask = new TextEncoder().encode(`${a.eye.join(' ')} ${0.0018 * a.h * cell} ${hairs > 0 ? 1 : 0}\n${a.line}`), land = Float32Array.from(a.net);
  const w = core.ask(c => { const n = ask.length, to = c.room(n + 4 * land.length), b = new Uint8Array(c.memory.buffer, to, n + 4 * land.length); b.set(ask); b.set(new Uint8Array(land.buffer), n); const k = c.cousin(n, land.length); return new Uint32Array(c.memory.buffer, c.at(), k).slice(); });
  const { scene } = readGrown(w); for (const m of scene.mat) m.kind = ({ 6: 65, 7: 66 } as Record<number, number>)[m.kind] ?? m.kind; if (!hairs) scene.rods = [];
  // They laid a coat of a million and more on each; here every so many of them, as much wider as beasts are.
  scene.rods = scene.rods.map(r => {
    const n = Math.min(r.n, Math.round(COAT * hairs)), step = r.n / n, o = { ...r, n, p: new Float32Array(12 * n), w: new Float32Array(n), tip: new Float32Array(n), c: new Uint8Array(8 * n), hold: new Float32Array(8 * n) };
    for (let k = 0; k < n; k++) { const i = Math.floor(k * step); o.p.set(r.p.subarray(12 * i, 12 * i + 12), 12 * k); o.w[k] = r.w[i]! * Math.sqrt(step); o.c.set(r.c.subarray(8 * i, 8 * i + 8), 8 * k); o.hold[8 * k + 1] = 1; }
    return o;
  });
  return scene;
}
/** How far one of a cast goes in so many seconds, m along its own axes; none when its camera goes with it (`stands` in cast.rs). */
export function wayOf(a: InCast, s: number): V3 {
  const lines = linesOf(a.text ?? CASTS[a.file]?.text ?? ''), l = lines.find(l => l.kind === 'animal' && l.name === a.name); if (!l || lines.some(c => c.kind === 'camera' && c.opt.aim?.[0] === a.name)) return [0, 0, 0];
  const go = l.opt.go?.map(Number) ?? [0], move = l.opt.move?.map(Number) ?? [Number(l.opt.rest?.[0] ?? 0) > 0 ? 0 : go[0]! * Number(l.opt.size?.[0] ?? 1), 0]; return [move[0]! * s, 0, (move[1] ?? 0) * s];
}
/** The lines of a cast: kind, name, words, and what is said as `key=a,b`. */
export interface Line { kind: string; name: string; words: string[]; opt: Readonly<Record<string, string[]>> }
export const linesOf = (text: string): Line[] => text.split('\n').map(l => l.split('#')[0]!.trim()).filter(Boolean).map(l => { const [kind, ...w] = l.split(/\s+/) as [string, ...string[]], free = w.filter(x => !x.includes('=')); return { kind, name: free[0] ?? '', words: free.slice(1), opt: Object.fromEntries(w.filter(x => x.includes('=')).map(x => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1).split(',')]; })) }; });
/** The bodies of a cast by name: its animals, and its nests as the core calls them. */
export const bodiesOf = (text: string): Line[] => { let nests = 0; return linesOf(text).filter(l => l.kind === 'animal' || l.kind === 'nest').map(l => l.kind === 'nest' ? { ...l, name: `nest:${nests++}` } : l); };
export const bredKey = (a: Bred) => a.scene ? `${a.world} ${a.scene.life ?? 'grazer'} ${a.scene.fam ?? 0} ${a.seed} ${a.part ?? 0}${a.film ? ' film' : ''}` : a.group ? [a.world, a.seed, a.group.is, a.group.n ?? 0, a.group.fam ?? 0, a.group.life ?? '', a.group.with ?? '', a.group.mass ?? '', a.film ? 'film' : ''].join(' ').trim().replace(/ +/g, ' ') : `${a.world}${a.plant ? ' plant' : ''} ${a.seed}${a.film ? ' film' : ''}`;
export const sizeOfBred = (a: Bred) => { const k = bredKey(a), s = BRED[k]; if (!s) throw new Error(`The size of ${k} is not known: tools/fauna/bred.ts`); return s; };
/** Room and finest skin of an animal of a cast, without growing it: m. */
export const sizeOf = (a: InCast) => { const s = SIZES[`${a.file} ${a.name}`]; if (!s) throw new Error(`The size of '${a.name}' in '${a.file}' is not known: tools/fauna/sizes.ts`); return s; };

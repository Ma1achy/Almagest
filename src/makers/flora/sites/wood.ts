/** The trees and bushes of a site: where they stand, their light and which grown form each has are the old maker's (../old/place.ts); here they are asked for by box, in tiles that are kept. */
import type { Place } from '../old/grow';
import type { Species as TreeSpecies } from '../old/grow';
import { type Stem, life, shade, sharedForm, wood as stems } from '../old/place';
import type { Site } from './site';

export type { Stem };
/** Who may stand there. `young`, `bushy`: over the usual share of young trees and of bushes. `browse`: height eaten clean by animals, m. `large`: leaves out the young. `about`: trees in this circle also learn which side their light comes from. */
export interface Woods { trees: readonly string[]; bushes?: readonly string[]; dense?: number; young?: number; bushy?: number; browse?: number; large?: boolean; about?: readonly [number, number, number] }

/** The colour and loss of its leaves: 0 summer to 1 brown; share already down. */
export interface Turn { autumn: number; bare: number }
/** Without what sits on its boughs, which nobody draws yet: trees that differ in that alone are one form. */
const seen = <P extends Partial<Place>>({ ivy: _i, epi: _e, liana: _l, T: _t, ...rest }: P): Omit<P, 'ivy' | 'epi' | 'liana' | 'T'> => rest;
/** The grown tree that stands for a stem, and how much larger or smaller it is put. Few forms are shared by all of a kind (makers/flora/old/place.ts `shared`); a stem close to where the place is looked at from grows for its own spot. */
export function grownFor(s: Stem, browse: number | undefined, own: boolean, place: Partial<Place> = {}): { E: Place; variant: number; size: number; turn: number; far: number } {
  const t = sharedForm(s, 1, { browse, place }), far = t.far;
  if (own) return { E: { age: s.age, seed: s.id % 100003, crowd: s.crowd, side: s.side, lean: s.lean, ...life(s, browse), ...place }, variant: 0, size: 1, turn: 0, far };
  return { E: t.E, variant: t.v, size: t.f, turn: s.yaw, far };
}
const AGES = [0.12, 0.45, 0.8, 1.05] as const;
/** All shared forms of a kind, as they are seen from afar: what sits on their boughs is left out. */
export function sharedForms(S: TreeSpecies, bush: boolean, browse = 0): Place[] {
  if (bush) return [0, 1].map(v => ({ age: 0.8, seed: v * 37 + 1 + 5, crowd: 0 }));
  return [...AGES.flatMap((age, ag) => [0, 1].flatMap(cr => [0, 1, 2].map((v): Place => ({ age, seed: v * 37 + ag + 5, crowd: cr * 0.8, ...ag > 1 ? seen(life({ S, id: Math.imul(v * 7 + ag, 0x9E3779B1) >>> 0, age, T: 10, wet: 0.5, bush: false }, browse)) : {} })))), ...AGES.map((age): Place => ({ age, seed: 5, crowd: 0.8, snag: true }))];
}
/** Trees and bushes within a square (makers/flora/old/place.ts `wood`). */
export const wood = (site: Site, x0: number, y0: number, x1: number, y1: number, o: Woods): Stem[] => stems(site, [...o.trees], x0, y0, x1, y1, { ...o, bushes: o.bushes && [...o.bushes], about: o.about ? [...o.about] : [0, 0, -1] });

/** Ground asked for about each tile, m; how many tiles are kept. */
const ROUND = 48, KEPT = 120;
/** What stands on a square, and, where the maker has them, the logs it found and its own light under the trees. */
export interface Stand<L = never> { stems: Stem[]; fallen?: L[]; light?: (x: number, y: number) => number }
/** The same trees whoever asks: worked out in tiles, each with the ground about it, and kept. */
export class Stems<L extends { x: number; y: number } = never> {
  private readonly tiles = new Map<string, Stand<L>>();
  private lastLight?: { i: number; j: number; read: (x: number, y: number) => number };
  private readonly shade = new Map<string, (x: number, y: number) => number>();
  constructor(private readonly ask: (x0: number, y0: number, x1: number, y1: number) => Stand<L>, /** Width of a tile, m: wide ones ask for less ground twice. */ private readonly tileM = 96, /** Ground asked for about each tile, m, where the maker looks no farther. */ private readonly round = ROUND) {}
  private tile(i: number, j: number): Stand<L> {
    const k = `${i},${j}`, x = i * this.tileM, y = j * this.tileM, mine = (p: { x: number; y: number }) => Math.floor(p.x / this.tileM) === i && Math.floor(p.y / this.tileM) === j, had = this.tiles.get(k);
    if (had) return keep(this.tiles, k, had);
    const all = this.ask(x - this.round, y - this.round, x + this.tileM + this.round, y + this.tileM + this.round);
    return keep(this.tiles, k, { ...all, stems: all.stems.filter(mine), fallen: all.fallen?.filter(mine) });
  }
  private *over(x0: number, y0: number, x1: number, y1: number): Iterable<Stand<L>> { for (let j = Math.floor(y0 / this.tileM); j * this.tileM < y1; j++) for (let i = Math.floor(x0 / this.tileM); i * this.tileM < x1; i++) yield this.tile(i, j); }
  /** Those whose foot is in the box. */
  in(x0: number, y0: number, x1: number, y1: number): Stem[] {
    const out: Stem[] = [];
    for (const t of this.over(x0, y0, x1, y1)) for (const s of t.stems) if (s.x >= x0 && s.x < x1 && s.y >= y0 && s.y < y1) out.push(s);
    return out;
  }
  /** Logs whose middle is in the box. */
  fallen(x0: number, y0: number, x1: number, y1: number): L[] { const out: L[] = []; for (const t of this.over(x0, y0, x1, y1)) for (const s of t.fallen ?? []) if (s.x >= x0 && s.x < x1 && s.y >= y0 && s.y < y1) out.push(s); return out; }
  /** Share of the sky the trees leave open, one value a metre as the old maker has it (`shade`). */
  light(x: number, y: number): number {
    const i = Math.floor(x / this.tileM), j = Math.floor(y / this.tileM);
    if (this.lastLight?.i === i && this.lastLight.j === j) return this.lastLight.read(x, y);
    const k = `${i},${j}`, far = 14, X = i * this.tileM, Y = j * this.tileM;
    const read = this.shade.get(k) ?? this.tile(i, j).light ?? shade(this.in(X - far, Y - far, X + this.tileM + far, Y + this.tileM + far), X, Y, this.tileM);
    keep(this.shade, k, read);
    this.lastLight = { i, j, read };
    return read(x, y);
  }
}
/** The last used stay. */
function keep<T>(m: Map<string, T>, k: string, v: T): T { m.delete(k); m.set(k, v); if (m.size > KEPT) m.delete(m.keys().next().value!); return v; }

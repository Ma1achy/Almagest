import { putBounded } from '../../../../../core/memory/cache';
import { ledger } from '../../../../../core/memory/ledger';
import type { Place } from '../../growth/grow';
import type { Species as TreeSpecies } from '../../growth/grow';
import { type Stem, life, shade, shadeRadiusM, sharedForm, wood as stems } from '../../places/place';
import type { Site } from '../site';

export type { Stem };
type Metres = number;
export interface Woods {
  trees: readonly string[];
  bushes?: readonly string[];
  dense?: number;
  young?: number;
  bushy?: number;
  browse?: Metres;
  large?: boolean;
  about?: readonly [Metres, Metres, Metres];
}

export interface Turn { autumn: number; bare: number }
const seen = <P extends Partial<Place>>({ ivy: _i, epi: _e, liana: _l, T: _t, ...rest }: P): Omit<P, 'ivy' | 'epi' | 'liana' | 'T'> => rest;
export function grownFor(s: Stem, browse: number | undefined, own: boolean, place: Partial<Place> = {}): { E: Place; variant: number; size: number; turn: number; far: number } {
  const t = sharedForm(s, 1, { browse, place }), far = t.far;
  if (own) return { E: { age: s.age, seed: s.id % 100003, crowd: s.crowd, side: s.side, lean: s.lean, ...life(s, browse), ...place }, variant: 0, size: 1, turn: 0, far };
  return { E: t.E, variant: t.v, size: t.f, turn: s.yaw, far };
}
const AGES = [0.12, 0.45, 0.8, 1.05] as const;
export function sharedForms(S: TreeSpecies, bush: boolean, browse = 0): Place[] {
  if (bush) return [0, 1].map(v => ({ age: 0.8, seed: v * 37 + 1 + 5, crowd: 0 }));
  return [...AGES.flatMap((age, ag) => [0, 1].flatMap(cr => [0, 1, 2].map((v): Place => ({ age, seed: v * 37 + ag + 5, crowd: cr * 0.8, ...ag > 1 ? seen(life({ S, id: Math.imul(v * 7 + ag, 0x9E3779B1) >>> 0, age, T: 10, wet: 0.5, bush: false }, browse)) : {} })))), ...AGES.map((age): Place => ({ age, seed: 5, crowd: 0.8, snag: true }))];
}
export const wood = (site: Site, x0: number, y0: number, x1: number, y1: number, o: Woods): Stem[] => stems(site, [...o.trees], x0, y0, x1, y1, { ...o, bushes: o.bushes && [...o.bushes], about: o.about ? [...o.about] : [0, 0, -1] });

// source: measured with 1,100 and 5,200 trees of the rainforest, a tile's own with those that shade it
const TREE_BYTES = 450;
const ROUND_M = 48, KEPT = 120;
const LIT_M = 14;
export interface Stand<L = never> { stems: Stem[]; fallen?: L[]; light?: ((x: number, y: number) => number) & { within?(x0: number, y0: number, x1: number, y1: number): (x: number, y: number) => number } }
export class Stems<L extends { x: number; y: number } = never> {
  private readonly tiles = ledger.map<string, Stand<L>>('trees of the woods', ({ stems, fallen }) => TREE_BYTES * (stems.length + (fallen?.length ?? 0)));
  private lastLight?: { i: number; j: number; read: (x: number, y: number) => number };
  private readonly shade = new Map<string, (x: number, y: number) => number>();
  constructor(private readonly ask: (x0: number, y0: number, x1: number, y1: number) => Stand<L>,   private readonly tileM = 96, private readonly roundM = ROUND_M,
    private readonly asking?: (x0: number, y0: number, x1: number, y1: number) => Generator<undefined, Stand<L>>,
    private readonly crownRadiusM?: Metres) {}
  private about(i: number, j: number) { const x = i * this.tileM, y = j * this.tileM; return [x - this.roundM, y - this.roundM, x + this.tileM + this.roundM, y + this.tileM + this.roundM] as const; }
  private own(i: number, j: number, all: Stand<L>): Stand<L> {
    const { tileM } = this, mine = (p: { x: number; y: number }) => Math.floor(p.x / tileM) === i && Math.floor(p.y / tileM) === j, { light } = all;
    return this.tiles.set(`${i},${j}`, { stems: all.stems.filter(mine), fallen: all.fallen?.filter(mine), light: light?.within?.(i * tileM, j * tileM, (i + 1) * tileM, (j + 1) * tileM) ?? light });
  }
  private tile(i: number, j: number): Stand<L> {
    return this.tiles.get(`${i},${j}`) ?? this.own(i, j, this.ask(...this.about(i, j)));
  }
  *ready(x0: number, y0: number, x1: number, y1: number): Generator<undefined, void> {
    for (let j = Math.floor(y0 / this.tileM); j * this.tileM < y1; j++) for (let i = Math.floor(x0 / this.tileM); i * this.tileM < x1; i++) {
      if (this.tiles.has(`${i},${j}`)) continue;
      const all = this.asking ? yield* this.asking(...this.about(i, j)) : this.ask(...this.about(i, j));
      this.own(i, j, all);
      yield;
    }
  }
  *readyLight(x0: number, y0: number, x1: number, y1: number): Generator<undefined, void> {
    const sideM = this.lightSideM;
    for (let j = Math.floor(y0 / sideM); j * sideM < y1; j++) for (let i = Math.floor(x0 / sideM); i * sideM < x1; i++) {
      if (this.shade.has(`${i},${j}`)) continue;
      const x = i * sideM, y = j * sideM;
      yield* this.ready(...this.lightSources(x, y));
      this.light(x, y);
      yield;
    }
  }
  private *over(x0: number, y0: number, x1: number, y1: number): Iterable<Stand<L>> { for (let j = Math.floor(y0 / this.tileM); j * this.tileM < y1; j++) for (let i = Math.floor(x0 / this.tileM); i * this.tileM < x1; i++) yield this.tile(i, j); }
  in(x0: number, y0: number, x1: number, y1: number): Stem[] {
    const out: Stem[] = [];
    for (const t of this.over(x0, y0, x1, y1)) for (const s of t.stems) if (s.x >= x0 && s.x < x1 && s.y >= y0 && s.y < y1) out.push(s);
    return out;
  }
  fallen(x0: number, y0: number, x1: number, y1: number): L[] { const out: L[] = []; for (const t of this.over(x0, y0, x1, y1)) for (const s of t.fallen ?? []) if (s.x >= x0 && s.x < x1 && s.y >= y0 && s.y < y1) out.push(s); return out; }
  private get lightSideM(): Metres {
    return this.crownRadiusM === undefined ? this.tileM : this.tileM / 8;
  }
  private lightSources(x: Metres, y: Metres): [Metres, Metres, Metres, Metres] {
    const tileM = this.tileM, left = Math.floor(x / tileM) * tileM, top = Math.floor(y / tileM) * tileM;
    const sideM = this.lightSideM, padM = this.crownRadiusM === undefined ? LIT_M : shadeRadiusM(this.crownRadiusM);
    return [
      Math.max(left - LIT_M, x - padM),
      Math.max(top - LIT_M, y - padM),
      Math.min(left + tileM + LIT_M, x + sideM + padM),
      Math.min(top + tileM + LIT_M, y + sideM + padM),
    ];
  }
  light(x: number, y: number): number {
    const sideM = this.lightSideM, i = Math.floor(x / sideM), j = Math.floor(y / sideM);
    if (this.lastLight?.i === i && this.lastLight.j === j) return this.lastLight.read(x, y);
    const k = `${i},${j}`, left = i * sideM, top = j * sideM;
    const fromStand = () => this.crownRadiusM === undefined ? this.tile(i, j).light : undefined;
    const read = this.shade.get(k) ?? fromStand() ?? putBounded(this.shade, k, shade(this.in(...this.lightSources(left, top)), left, top, sideM), KEPT);
    this.lastLight = { i, j, read };
    return read(x, y);
  }
}

import * as det from '../../../../core/math/det';
import { treeDistanceM } from '../places/place';
import { leafColour, season } from '../../../../core/physics/light/colour/pigment';
import { type Vector3, mix, noise, sat, scale, smooth } from '../kit';
import { TREES } from '../trees/all';
import { closeWood } from './wood/close';
import { SHEDS } from '../herbs/litter';
import { Scene } from '../../alien/living-ground/kit';
import { type Borne, onLog, onTrees, stones } from './borne';
import { LAST, PLACES as OLD } from '../places/index';
import { VIEWS2 } from '../places/scenes';
import { type Setup, clearing, grassColour } from '../places/setup';
import { type Log, type Sprout, floor, litter, logs } from './wood/floor';
import { type Spot, denseAt } from './site';
import { type Stem, Stems, type Turn, grownFor, wood } from './wood';

const RECORDS: Readonly<Record<string, () => Setup>> = { ...Object.fromEntries(Object.entries(OLD).filter(([k]) => k !== 'p-kelp' && k !== 'p-reef')), ...Object.fromEntries(Object.entries(VIEWS2).map(([k, f]) => [`s-${k}`, f])) };
export const PLACES: Readonly<Record<string, () => Setup>> = { meadow: RECORDS['p-meadow']!, 'autumn wood': RECORDS['s-wood-autumn']!, ...RECORDS, 'close wood': closeWood };
export const CROWNS_M = [1.1, 2.8] as const;
const lerp = (a: Vector3, b: Vector3, t: number): Vector3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// source: kinds/land/standing-mist, docs/objects/living-places.md
type Kelvin = number;
type Degrees = number;
type Metres = number;
type PerMetre = number;
export interface OldSky {
  star?: [starK: Kelvin, lightOverSun: number];
  sun?: [azDeg: Degrees, elDeg: Degrees];
  haze?: number;
  thick?: number;
  mist?: PerMetre | readonly PerMetre[];
  mistg?: number;
  fog?: readonly number[];
}
export interface Living {
  readonly herbs: readonly string[];
  readonly autumn: number;
  readonly sheds: readonly string[];
  readonly view: { eye: Vector3; look: Vector3; fov: Degrees };
  readonly foot?: readonly [Metres, Metres];
  between?(): Scene;
  readonly sky: OldSky;
  open?(x: Metres, y: Metres): number;
  base(x: Metres, y: Metres): Metres;
  deep(x: Metres, y: Metres): Metres;
  surface?(xM: Metres, yM: Metres, sampleM: Metres): { z: Metres };
  ground(x: Metres, y: Metres, sampleM: Metres): { z: Metres; sent: Vector3 };
  trees(x0: Metres, y0: Metres, x1: Metres, y1: Metres, large?: boolean): Iterable<Grown>;
  plants(q: number, band: number, x0: Metres, y0: Metres, x1: Metres, y1: Metres, amount?: number): Iterable<Sprout>;
  borne(x0: Metres, y0: Metres, x1: Metres, y1: Metres, fine: boolean): Iterable<Borne>;
  litter(x0: Metres, y0: Metres, x1: Metres, y1: Metres): Iterable<Sprout & { tree: string }>;
  logs(x0: Metres, y0: Metres, x1: Metres, y1: Metres): Iterable<Log>;
}
export type Grown = { x: number; y: number; z: number; stem: Stem; look?: Turn } & ReturnType<typeof grownFor>;
export const ownSpot = (s: Stem, r: number): boolean => treeDistanceM(s, r, r) < 18;

export const turnOf = (l: { autumn?: number; bare?: number } | undefined): Turn | undefined => l && { autumn: Math.round(8 * (l.autumn ?? 0)) / 8, bare: l.bare ?? 0 };

const within = (stems: readonly Stem[], x0: number, y0: number, x1: number, y1: number) => stems.filter(s => s.x >= x0 && s.x < x1 && s.y >= y0 && s.y < y1);
function makesRoom(o: Setup, s: Stem): boolean {
  if (o.keep && !o.keep(s)) return false;
  if (o.high > 40) return true;
  const r = det.hypot(s.x - o.eye[0], s.y - o.eye[1]), planted = !!o.stems;
  const foot = r > s.S.D * 0.9 + (s.bush ? 1.4 : 0.7) || s.bush && planted;
  const crown = planted || r > 1.25 * s.R || s.age > 0.55 && !s.bush && r > 0.45 * s.R + 0.8;
  return foot && crown;
}
export class LivingPlace implements Living {
  readonly herbs: readonly string[]; readonly autumn: number; readonly sheds: readonly string[];
    readonly light: (x: number, y: number) => number;
  private readonly o: Setup; private readonly stems: Stems; private readonly big: Stems; private readonly grass: Vector3; private readonly crown: Vector3;
  constructor(id: string, record?: Setup, light?: (x: number, y: number) => number) {
    const r = record ?? PLACES[id]!();
    const o: Setup = this.o = { ...r, eye: r.open ? clearing(r.site, r.eye, r.open) : r.eye };
    const late = o.look?.autumn ?? 0;
    const of = (S: (typeof TREES)[string]): Vector3 => {
      const q = leafColour(season(S.pigment, S.evergreen ? 0 : late, S.red ?? 0));
      const band = (i: number) => (q.refl[i]! + 0.45 * q.tran[i]!) * 0.52;
      return [band(0), band(1), band(2)];
    };
    this.herbs = o.herbs; this.autumn = late; this.sheds = SHEDS.filter(t => o.trees.includes(t)); [this.stems, this.big] = [false, true].map(large => new Stems((x0, y0, x1, y1) => ({ stems: (o.stems ? within(o.stems, x0, y0, x1, y1) : wood(o.site, x0, y0, x1, y1, { ...o, about: [o.eye[0], o.eye[1], 60], large })).filter(s => makesRoom(o, s)) }), large ? 288 : undefined)) as [Stems, Stems];
    this.grass = o.grass ?? grassColour([...leafColour(season({ chl: 27, car: 9, ant: 0, brown: 0.05 }, Math.min(0.5, late), 0)).refl]);
    this.light = light ?? ((x, y) => this.stems.light(x, y));
    this.crown = !o.trees.length ? this.grass : lerp(of(TREES[o.trees[0]!]!), of(TREES[o.trees[1] ?? o.trees[0]!]!), 0.5);
  }
  get view(): { eye: Vector3; look: Vector3; fov: Degrees } {
    const { eye, high, to, fov = this.o.view?.fov as number | undefined ?? 62, site } = this.o;
    const z = site.at(...eye).z + high, a = to[0] * Math.PI / 180, e = to[1] * Math.PI / 180;
    return { eye: [0, 0, z], look: [det.cos(a) * det.cos(e), det.sin(a) * det.cos(e), z + det.sin(e)], fov };
  }
  get foot(): readonly [number, number] { return this.o.eye; }
  between(): Scene {
    const sc = new Scene(), { eye: [x, y], high, site, extra } = this.o; LAST.eye = [x, y, site.at(x, y).z + high];
    extra?.(sc, this.stems.in(x - 60, y - 60, x + 60, y + 60)); return sc;
  }
  get sky(): OldSky { return (this.o.view ?? {}) as OldSky; }
  open(x: number, y: number): number { return this.stems.light(x + this.o.eye[0], y + this.o.eye[1]); }
  private bed(x: number, y: number): number { return this.o.site.at(x + this.o.eye[0], y + this.o.eye[1]).z; }
  deep(x: number, y: number): number { return Math.max(0, (this.o.site.water ?? -Infinity) - this.bed(x, y)); }
  base(x: number, y: number): number { return Math.max(this.bed(x, y), this.o.site.water ?? -Infinity); }
  ground(x: Metres, y: Metres, sampleM: Metres): { z: Metres; sent: Vector3 } {
    const { eye, site } = this.o, X = x + eye[0], Y = y + eye[1], p = site.at(X, Y);
    const small = (m: number) => smooth(0.5 * m, 0.25 * m, sampleM);
    const z = p.z + (this.o.relief ?? 0.03) * (small(1 / 1.7) * noise(X * 1.7, Y * 1.7, 1, 5) + 0.5 * small(1 / 5.1) * noise(X * 5.1, Y * 5.1, 3, 6));
    const base = this.colour(X, Y, p, det.hypot(x, y), sampleM);
    return { z, sent: this.o.tint?.(X, Y, p, base) ?? base };
  }
  private colour(x: number, y: number, p: Spot, r: number, sample: number): Vector3 {
    const o = this.o, l = this.stems.light(x, y), bare = lerp(o.soil ?? [0.075, 0.054, 0.037], o.litterColour ?? [0.125, 0.078, 0.045], sat(1.35 - l * 1.4) * (o.litter ?? 1)), n = noise(x / 2.3, y / 2.3, 1, 9) + noise(x / 11, y / 11, 1, 10), slope = det.hypot(p.gx, p.gy);
    const green = (o.grass === null ? 0 : 1) * smooth(0.25, 0.9, l) * smooth(0.1, 0.35, p.wet) * smooth(0.02, 0.25, p.soil) * smooth(1.5, 0.8, slope), far = mix(0.30, 0.92, smooth(8, o.herb ?? 90, r));
    const c = lerp(lerp(bare, lerp(this.grass, scale(this.grass, 0.72), sat(0.5 + 0.5 * n)), green * far), [0.16, 0.15, 0.135], smooth(0.25, 0.05, p.soil)), w = smooth(...CROWNS_M, sample), near = scale(c, (1 + 0.18 * n) * (1 - 0.35 * smooth(0.8, 1, p.wet)));
    return w > 0 ? lerp(near, scale(this.crown, 1 + 0.3 * noise(x / 65, y / 65, 4, 19)), w * sat(denseAt(o.site, x, y, p, 1, sample) * 1.15)) : near;
  }
  *trees(x0: number, y0: number, x1: number, y1: number, large = false): Iterable<Grown> {
    const [a, b] = this.o.eye;
    for (const s of (large ? this.big : this.stems).in(x0 + a, y0 + b, x1 + a, y1 + b)) {
      const r = det.hypot(s.x - a, s.y - b);
      yield { x: s.x - a, y: s.y - b, z: s.z - 0.05, stem: s, look: turnOf(this.o.looks?.(s) ?? this.o.look), ...grownFor(s, this.o.browse, ownSpot(s, r), this.o.place) };
    }
  }
  *plants(q: number, band: number, x0: number, y0: number, x1: number, y1: number, amount = 1): Iterable<Sprout> {
    const [a, b] = this.o.eye;
    for (const s of floor(this.o.site, { ...this.o, herbs: this.o.herbs }, this.light, this.o.eye, q, band, x0 + a, y0 + b, x1 + a, y1 + b, amount)) { s.x -= a; s.y -= b; yield s; }
  }
  *borne(x0: number, y0: number, x1: number, y1: number, fine: boolean): Iterable<Borne> {
    if (fine) return;
    const [a, b] = this.o.eye, { site } = this.o;
    yield* onTrees(this.trees(x0, y0, x1, y1));
    for (const s of [...this.logs(x0, y0, x1, y1)].flatMap(l => onLog(site, TREES[l.species]!, l.x + a, l.y + b, l.turn, l.log.r, l.log.L, l.log.id)).concat(stones(site, this.o.stones ?? 0.3, x0 + a, y0 + b, x1 + a, y1 + b))) yield { ...s, at: [s.at[0] - a, s.at[1] - b, s.at[2]] };
  }
  *litter(x0: number, y0: number, x1: number, y1: number): Iterable<Sprout & { tree: string }> { const [a, b] = this.o.eye; for (const s of litter(this.o.site, this.stems, this.o.litter ?? 1, x0 + a, y0 + b, x1 + a, y1 + b)) { s.x -= a; s.y -= b; yield s; } }
  *logs(x0: number, y0: number, x1: number, y1: number): Iterable<Log> { const [a, b] = this.o.eye; for (const s of logs(this.o.site, this.stems, x0 + a, y0 + b, x1 + a, y1 + b)) if (det.hypot(s.x - a, s.y - b) > 0.5 * s.log.L + 0.5) { s.x -= a; s.y -= b; yield s; } }
}

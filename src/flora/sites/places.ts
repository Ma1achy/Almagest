/**
 * The finished places of living-ground/places.ts, one record each: who grows together, how thick, on what ground. A place's own axes start under the eye of its old
 * picture. Its ground's colour is the law of living-ground/scenes.ts `scene`; its trees, small plants and ground are asked for by box, the same whoever asks.
 */
import { leafColour, season } from '../../engine/matter/pigment';
import { type V3, mix, noise, sat, scale, smooth } from '../kit';
import { TREES } from '../trees/all';
import { BANDS, type Company, type Sprout, floor } from './floor';
import { type Site, type Spot, denseAt, gentle } from './site';
import { type Stem, Stems, type Woods, grownFor } from './wood';

interface PlaceRecord extends Company, Woods {
  site: Site; /** Where the eye of its picture stands on the site, m, and how high; which way it looks, degrees from x and up; degrees across. */ eye: readonly [number, number]; high: number; to: readonly [number, number]; fov: number;
  /** m; as far as the old picture draws small plants. */ herb: number; litter?: number; soil?: V3; litterColour?: V3; grass?: V3 | null;
}
const GRASS = ['sward', 'meadow', 'fescue', 'lawn'], FLOWERS = ['poppy', 'cornflower', 'daisy', 'knapweed', 'scabious', 'yarrow', 'harebell', 'cranesbill', 'vetch', 'plantain', 'sorrel', 'yellow-rattle', 'buttercup', 'orchid', 'clover', 'parsley', 'campion', 'ragged-robin'];
const PLACES = {
  // `eye`: what `clearing` finds from [6, -4] for a gap of 38 m.
  meadow: () => ({ site: gentle(23, { T: 11.5, wet: 0.49, relief: 2.6, cover: 0.85, open: 0.12, patch: 170 }), trees: ['oak', 'linden', 'ash', 'beech'], bushes: ['hazel', 'elder'], herbs: [...GRASS, ...FLOWERS],
    much: { sward: 1.5, meadow: 0.55, fescue: 1.3, poppy: 1.3, cornflower: 2, daisy: 4, knapweed: 2.2, yarrow: 1.6, buttercup: 2.5, scabious: 2, cranesbill: 1.6, vetch: 1.5, clover: 2, 'yellow-rattle': 1.2, orchid: 2 },
    clear: 0.95, eye: [-138.80956745728835, -50.19728534051604], high: 1.3, to: [100, -11], fov: 52, herb: 80 }),
} satisfies Record<string, () => PlaceRecord>;
export const LIVING = Object.keys(PLACES) as readonly LivingId[];
export type LivingId = keyof typeof PLACES;
/** How far a living place goes, m. */
export const LIVING_REACH = 1200;
/** Who sees ground this many metres wide in one texel looks from beyond the last tree drawn: crowns are then a colour of the ground. */
const CROWNS_M = [0.35, 0.9] as const;
const lerp = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

export class LivingPlace {
  readonly herbs: readonly string[]; readonly bands = BANDS.length;
  private readonly o: PlaceRecord; private readonly stems: Stems; private readonly grass: V3; private readonly crown: V3;
  constructor(id: LivingId) {
    const o: PlaceRecord = this.o = PLACES[id](), of = (S: (typeof TREES)[string]) => { const q = leafColour(season(S.pigment, 0, S.red ?? 0)); return [0, 1, 2].map(i => (q.refl[i]! + 0.45 * q.tran[i]!) * 0.52) as unknown as V3; };
    this.herbs = o.herbs; this.stems = new Stems(o.site, { ...o, about: [o.eye[0], o.eye[1], 60] });
    this.grass = o.grass ?? lerp(scale([...leafColour(season({ chl: 27, car: 9, ant: 0, brown: 0.05 }, 0, 0)).refl], 0.72), [0.17, 0.145, 0.075], 0.26);
    this.crown = lerp(of(TREES[o.trees[0]!]!), of(TREES[o.trees[1] ?? o.trees[0]!]!), 0.5);
  }
  /** Its old picture's eye and the point looked at, m, and degrees across. */
  get view(): { eye: V3; look: V3; fov: number } { const { eye, high, to, fov, site } = this.o, z = site.at(...eye).z + high, a = to[0] * Math.PI / 180, e = to[1] * Math.PI / 180; return { eye: [0, 0, z], look: [Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), z + Math.sin(e)], fov }; }
  base(x: number, y: number): number { return this.o.site.at(x + this.o.eye[0], y + this.o.eye[1]).z; }
  /** Height, m, and colour of the ground as samples `sample` m wide show it. */
  ground(x: number, y: number, sample: number): { z: number; sent: V3 } {
    const { eye, site } = this.o, X = x + eye[0], Y = y + eye[1], p = site.at(X, Y), small = (m: number) => smooth(0.5 * m, 0.25 * m, sample);
    return { z: p.z + 0.03 * (small(1 / 1.7) * noise(X * 1.7, Y * 1.7, 1, 5) + 0.5 * small(1 / 5.1) * noise(X * 5.1, Y * 5.1, 3, 6)), sent: this.colour(X, Y, p, Math.hypot(x, y), sample) };
  }
  private colour(x: number, y: number, p: Spot, r: number, sample: number): V3 {
    const o = this.o, l = this.stems.light(x, y), bare = lerp(o.soil ?? [0.075, 0.054, 0.037], o.litterColour ?? [0.125, 0.078, 0.045], sat(1.35 - l * 1.4) * (o.litter ?? 1)), n = noise(x / 2.3, y / 2.3, 1, 9) + noise(x / 11, y / 11, 1, 10), slope = Math.hypot(p.gx, p.gy);
    const green = (o.grass === null ? 0 : 1) * smooth(0.25, 0.9, l) * smooth(0.1, 0.35, p.wet) * smooth(0.02, 0.25, p.soil) * smooth(1.5, 0.8, slope), far = mix(0.30, 0.92, smooth(8, o.herb, r));
    const c = lerp(lerp(bare, lerp(this.grass, scale(this.grass, 0.72), sat(0.5 + 0.5 * n)), green * far), [0.16, 0.15, 0.135], smooth(0.25, 0.05, p.soil)), w = smooth(...CROWNS_M, sample), near = scale(c, (1 + 0.18 * n) * (1 - 0.35 * smooth(0.8, 1, p.wet)));
    return w > 0 ? lerp(near, scale(this.crown, 1 + 0.3 * noise(x / 65, y / 65, 4, 19)), w * sat(denseAt(o.site, x, y, p, 1, sample) * 1.15)) : near;
  }
  /** Trees and bushes in a box: where, what was grown for each, how large and which way round. */
  *trees(x0: number, y0: number, x1: number, y1: number): Iterable<{ x: number; y: number; z: number; stem: Stem } & ReturnType<typeof grownFor>> {
    const [a, b] = this.o.eye;
    for (const s of this.stems.in(x0 + a, y0 + b, x1 + a, y1 + b)) {
      const r = Math.hypot(s.x - a, s.y - b);
      // None that the eye of the picture would stand in (`scene`).
      if (r <= s.S.D * 0.9 + (s.bush ? 1.4 : 0.7) || r <= 1.25 * s.R && !(s.age > 0.55 && !s.bush && r > 0.45 * s.R + 0.8)) continue;
      const near = r * (s.bush ? 2.2 : sat(1 - 0.7 * s.R / Math.max(1, r)) + 0.02) * (0.86 + 0.28 * ((s.id >>> 3) & 255) / 255) < 18;
      yield { x: s.x - a, y: s.y - b, z: s.z - 0.05, stem: s, ...grownFor(s, this.o.browse, near) };
    }
  }
  /** Small plants of one sort in one band whose foot is in a box. */
  *plants(q: number, band: number, x0: number, y0: number, x1: number, y1: number, amount = 1): Iterable<Sprout> {
    const [a, b] = this.o.eye;
    for (const s of floor(this.o.site, this.o, (x, y) => this.stems.light(x, y), this.o.eye, q, band, x0 + a, y0 + b, x1 + a, y1 + b, amount)) { s.x -= a; s.y -= b; yield s; }
  }
}
const made = new Map<LivingId, LivingPlace>();
export function livingPlace(id: LivingId): LivingPlace { let p = made.get(id); if (!p) made.set(id, p = new LivingPlace(id)); return p; }

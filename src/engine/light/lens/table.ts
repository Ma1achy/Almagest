/**
 * The table of bent rays for one eye near a hole without spin (paths.ts), read on the page's side as the shaders read it (engine/light/lens/shaders/paths.wgsl, sky.wgsl, stars.wgsl): where a ray
 * comes from, and where a star behind the hole is seen. Angles from the hole as seen are `turn`; angles swept round the hole, from the eye's own place, are `round`.
 * Between rows the bend alone is read, not the whole angle.
 */
const HALF = 128, CROWD = 12, GAIN = 300, E = Math.exp(CROWD) - 1, LAST = HALF - 1.001;
export interface Image { /** Angle from the hole as seen. */ turn: number; /** Light over that of the star without the hole. */ gain: number }
export class RayTable {
  /** Angle of the shadow's edge as seen, and the clock's rate at the eye. */
  readonly edge: number; readonly lapse: number;
  /** `all`: angles swept, of paths(); r0: the eye's distance, GM/c^2. */
  constructor(readonly all: Float32Array, readonly r0: number) { this.lapse = Math.sqrt(1 - 2 / r0); this.edge = Math.asin(Math.min(5.196152 / r0 * this.lapse, 1)); }
  private turnOf(k: number) { return this.edge + (Math.PI - this.edge) * (Math.exp(CROWD * k / (HALF - 1)) - 1) / E; }
  /** Of a row: angle swept and angle seen together, pi for a straight ray. */
  row(i: number) { return this.all[HALF + i]! + this.turnOf(i); }
  private swept(k: number, near: number) { const i = Math.min(Math.floor(k), HALF - 2), a = this.row(i), t = this.turnOf(k); return a + (this.row(i + 1) - a) * (k - i) - t - near * Math.sin(t) / this.lapse; }
  /** Angle swept by the ray seen at `turn`; null: it falls in. For an eye at `r`, near the table's own place: angles from the hole go as one over the distance, the bend stays. */
  round(turn: number, r = this.r0): number | null {
    const own = Math.min(turn * r / this.r0, Math.PI);
    if (own < this.edge) return null;
    return this.swept(Math.min(Math.log(1 + (own - this.edge) / (Math.PI - this.edge) * E) / CROWD * (HALF - 1), LAST), 0) + own - turn;
  }
  /** The two images of a star that stands at the angle `round` from the eye, seen from the hole; `near`: the eye's distance from the hole over the star's. */
  images(round: number, near = 0): [Image, Image] {
    return [round, 2 * Math.PI - round].map(to => {
      let lo = 0, hi = LAST;
      for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (this.swept(m, near) > to) lo = m; else hi = m; }
      const k = (lo + hi) / 2, a = Math.max(k - .02, 0), b = Math.min(k + .02, LAST), turn = this.turnOf(k);
      // Wound round and round: thinner than anything that is drawn.
      if (k < .05) return { turn, gain: 0 };
      const slope = Math.abs((this.turnOf(b) - this.turnOf(a)) / (this.swept(b, near) - this.swept(a, near)));
      return { turn, gain: Math.min(Math.sin(turn) / Math.max(Math.abs(Math.sin(to)), 1e-6) * slope, GAIN) };
    }) as [Image, Image];
  }
  /** How far, at most, a star seen at `turn` or farther from the hole has been moved away from it, radians: to look that far past the picture's edge for stars. */
  moved(turn: number, r = this.r0): number { const round = this.round(turn, r); return round === null ? Math.PI : Math.max(0, round + turn - Math.PI); }
  /** The uniform StarBend of stars.wgsl: `hole` from the eye on the pass's view axes, in its units; `least`: cosine of the angle beyond which nothing is bent by a pixel (bend.ts, bentTo). */
  uniform(hole: readonly number[], least: number): Float32Array<ArrayBuffer> {
    const out = new Float32Array(140);
    out.set([hole[0]!, hole[1]!, hole[2]!, 1, this.r0, this.edge, this.lapse, least]); for (let i = 0; i < HALF; i++) out[12 + i] = this.row(i);
    return out;
  }
}

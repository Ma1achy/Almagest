const HALF = 128, CROWD = 12, GAIN = 300, E = Math.exp(CROWD) - 1, LAST = HALF - 1.001;
export interface Image {   turn: number;   gain: number }
export class RayTable {
  readonly edge: number; readonly lapse: number;
  /** `all`: angles swept, of paths(); r0: the eye's distance, GM/c^2. */
  constructor(readonly all: Float32Array, readonly r0: number) { this.lapse = Math.sqrt(1 - 2 / r0); this.edge = Math.asin(Math.min(5.196152 / r0 * this.lapse, 1)); }
  private turnOf(k: number) { return this.edge + (Math.PI - this.edge) * (Math.exp(CROWD * k / (HALF - 1)) - 1) / E; }
  row(i: number) { return this.all[HALF + i]! + this.turnOf(i); }
  private swept(k: number, near: number) { const i = Math.min(Math.floor(k), HALF - 2), a = this.row(i), t = this.turnOf(k); return a + (this.row(i + 1) - a) * (k - i) - t - near * Math.sin(t) / this.lapse; }
  round(turn: number, r = this.r0): number | null {
    const own = Math.min(turn * r / this.r0, Math.PI);
    if (own < this.edge) return null;
    return this.swept(Math.min(Math.log(1 + (own - this.edge) / (Math.PI - this.edge) * E) / CROWD * (HALF - 1), LAST), 0) + own - turn;
  }
  images(round: number, near = 0): [Image, Image] {
    return [round, 2 * Math.PI - round].map(to => {
      let lo = 0, hi = LAST;
      for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (this.swept(m, near) > to) lo = m; else hi = m; }
      const k = (lo + hi) / 2, a = Math.max(k - .02, 0), b = Math.min(k + .02, LAST), turn = this.turnOf(k);
      if (k < .05) return { turn, gain: 0 };
      const slope = Math.abs((this.turnOf(b) - this.turnOf(a)) / (this.swept(b, near) - this.swept(a, near)));
      return { turn, gain: Math.min(Math.sin(turn) / Math.max(Math.abs(Math.sin(to)), 1e-6) * slope, GAIN) };
    }) as [Image, Image];
  }
  /** How far, at most, a star seen at `turn` or farther from the hole has been moved away from it, radians: to look that far past the picture's edge for stars. */
  moved(turn: number, r = this.r0): number { const round = this.round(turn, r); return round === null ? Math.PI : Math.max(0, round + turn - Math.PI); }
  uniform(hole: readonly number[], least: number): Float32Array<ArrayBuffer> {
    const out = new Float32Array(140);
    out.set([hole[0]!, hole[1]!, hole[2]!, 1, this.r0, this.edge, this.lapse, least]); for (let i = 0; i < HALF; i++) out[12 + i] = this.row(i);
    return out;
  }
}

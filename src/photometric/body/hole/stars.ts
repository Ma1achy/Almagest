/** Twin of body/hole/stars.wgsl: the two images of a star behind a hole. `all`: angles swept, from paths.ts, for an eye `r0` GM/c^2 away. */
const HALF = 128, CROWD = 12, GAIN = 300, E = Math.exp(CROWD) - 1;
export interface StarImage { /** Angle from the hole as seen. */ turn: number; /** Light over that of the star without the hole. */ gain: number }
export function images(all: Float32Array, r0: number, round: number, near = 0): [StarImage, StarImage] {
  const edge = Math.asin(Math.min(5.196152 / r0 * Math.sqrt(1 - 2 / r0), 1)), lapse = Math.sqrt(1 - 2 / r0), turnOf = (k: number) => edge + (Math.PI - edge) * (Math.exp(CROWD * k / (HALF - 1)) - 1) / E;
  const swept = (k: number) => { const i = Math.min(Math.floor(k), HALF - 2), a = all[HALF + i]! + turnOf(i), b = all[HALF + i + 1]! + turnOf(i + 1); return a + (b - a) * (k - i) - turnOf(k); };
  return [round, 2 * Math.PI - round].map(to => {
    let lo = 0, hi = HALF - 1.001;
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (swept(m) - near * Math.sin(turnOf(m)) / lapse > to) lo = m; else hi = m; }
    const k = (lo + hi) / 2, a = Math.max(k - .02, 0), b = Math.min(k + .02, HALF - 1.001), turn = turnOf(k);
    if (k < .05) return { turn, gain: 0 };
    const slope = Math.abs((turnOf(b) - turnOf(a)) / (swept(b) - swept(a) - near * (Math.sin(turnOf(b)) - Math.sin(turnOf(a))) / lapse));
    return { turn, gain: Math.min(Math.sin(turn) / Math.max(Math.abs(Math.sin(to)), 1e-6) * slope, GAIN) };
  }) as [StarImage, StarImage];
}

/** The uniform StarBend of stars.wgsl: `hole` from the eye on the pass's view axes, in its units; `least`: cosine of the angle beyond which nothing is bent by a pixel (bentTo in layer.ts). */
export const STAR_BEND_FLOATS = 140;
export function starBend(all: Float32Array, r0: number, hole: readonly number[], pixel: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(STAR_BEND_FLOATS), edge = Math.asin(Math.min(5.196152 / r0 * Math.sqrt(1 - 2 / r0), 1));
  out.set([hole[0]!, hole[1]!, hole[2]!, 1, r0, edge, Math.sqrt(1 - 2 / r0), Math.cos(Math.min(4 / (r0 * pixel), Math.PI / 2))]);
  for (let i = 0; i < HALF; i++) out[12 + i] = all[HALF + i]! + edge + (Math.PI - edge) * (Math.exp(CROWD * i / (HALF - 1)) - 1) / E;
  return out;
}

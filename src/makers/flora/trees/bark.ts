import { type Skin, blotches } from '../bark';
import { type BarkSpec, relief } from '../growth/bark';

export function skinOf(b: BarkSpec, seed: number, damp = 1): (angleRad: number, heightM: number, halfWidthM: number) => Skin {
  return (t, l, w) => {
    const u = Math.max(1, Math.round(2 * Math.PI * w / b.cell)) * t / (2 * Math.PI);
    const r = relief(b, u, l / b.cell);
    const grown = blotches(t, l, r.w, (b.moss ?? 0) * damp, seed);
    return { d: b.depth * (r.h - 0.5), furrow: r.w, crust: r.odd, moss: grown.moss };
  };
}

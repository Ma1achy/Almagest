/** The wood of cloud/ground-close (wood.ts, places3.rs `forest`) as cloud/planet-effects stood in it: the living ground's own oaks, birches and maples on that ground, seen at a man's height. */
import type { Setup } from '../../places/setup';

/** The broad ground, the same in both its old makers. */
export const base = (x: number, y: number): number => 0.35 * Math.sin(x / 6.1 + 0.7) * Math.cos(y / 7.7) + 0.10 * Math.sin(x / 1.9 + y / 2.7) + 0.05 * Math.sin(y / 0.93 - x / 1.31 + 1.1);
const high = 1.55, to = [3, 10, 1.7] as const;
export const closeWood = (): Setup => ({
  site: { seed: 11, cover: 0.86, at(x: number, y: number) { const e = 0.1, z = base(x, y); return { z, gx: (base(x + e, y) - z) / e, gy: (base(x, y + e) - z) / e, T: 9.5, wet: 0.58, soil: 0.9 }; } },
  trees: ['oak', 'birch', 'maple'], bushes: ['hazel'], herbs: ['fern', 'moss', 'twigs', 'seedling', 'toadstool', 'bramble', 'fescue'], look: { autumn: 0.35 },
  // Two spots by the eye were kept free.
  keep: s => Math.hypot(s.x, s.y) > 2.2 && Math.hypot(s.x - 0.4, s.y - 2.5) > 1.4,
  eye: [0, 0], high, to: [Math.atan2(to[1], to[0]) * 180 / Math.PI, Math.atan2(base(to[0], to[1]) + to[2] - base(0, 0) - high, Math.hypot(to[0], to[1])) * 180 / Math.PI], fov: 64, reach: 75, herb: 30, stones: 0.3, litter: 2,
  // Black crumbly soil under brown broken leaves; no sward.
  soil: [0.062, 0.044, 0.030], litterColour: [0.155, 0.098, 0.052], grass: null, view: { sun: [118, 44], fov: 64, haze: 0.2 },
});

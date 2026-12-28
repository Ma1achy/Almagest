import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../../core/physics/light/sunlight';

// source: Light sent back by pale sand of beaches and deserts, round numbers (PRIOR).
export const QUARTZ = [[0.35, 0.08], [0.42, 0.13], [0.48, 0.19], [0.55, 0.27], [0.62, 0.34], [0.68, 0.38], [0.75, 0.41], [0.86, 0.45], [1.03, 0.5], [1.25, 0.54], [1.65, 0.58], [2.2, 0.55], [2.9, 0.08], [3.7, 0.2], [5, 0.09]] as const;
export const mean = (b: Bands, c: number, f: (um: number) => number) => { let s = 0, all = 0; for (const [um, w] of b.channels[c]!) { s += w * f(um / (1 + b.z)); all += w; } return all ? s / all : f(b.channels[c]![0]![0]); };
export const three = (b: Bands, f: (um: number) => number) => [0, 1, 2].map(c => mean(b, c, f)) as Vector3;
export const passes = (b: Bands, f: (um: number) => number, over: number) => three(b, um => Math.exp(-Math.min(f(um) * over, 60))).map(x => -Math.log(Math.max(x, 1e-26)) / over) as Vector3;

/** Light of melt as the engine keeps it: the temperature of the black body that has its colour, and how much of that body's light it is. So it is right in every band. */
import { planck } from '../planet-surfaces/materials.ts';
import { spectrum } from '../planet-lava/thermal.ts';

/** Heats a page (0) and a cloud's node (1) can say: `at` them the even steps of the logarithm from 600 K. The ground's own table ends at 4000 K; lightning in ash is bluer. */
const TOP = [6.5, 40], STEPS = 256;
export const kelvinOf = (code: number, wide = 0) => 600 * TOP[wide]! ** code;
/** Natural logarithms of the least light that is kept, and how far the most is over it: of steradians of the black body. */
export const LAMP = [{ low: -26, span: 30 }, { low: -44, span: 48 }] as const;
const tables = TOP.map((_, w) => Array.from({ length: STEPS }, (_, i) => spectrum(l => planck(l, kelvinOf(i / (STEPS - 1), w)))));
/** Step whose green to red is that of the light. */
function step(rgb: ArrayLike<number>, wide: number): number { const t = tables[wide]!, q = rgb[1]! / rgb[0]!; let a = 0, b = STEPS - 1; while (b - a > 1) { const m = (a + b) >> 1; if (t[m]![1] / t[m]![0] < q) a = m; else b = m; } return q - t[a]![1] / t[a]![0] < t[b]![1] / t[b]![0] - q ? a : b; }
/** Light that falls on a place: `heat` 0 to 1 is kelvinOf's code, `much` 0 to 1 the logarithm over LAMP; 0 is none. */
export interface Lamp { heat: number; much: number }
export function lampOf(rgb: ArrayLike<number>, wide: 0 | 1 = 0): Lamp {
  if (!(rgb[0]! > 0)) return { heat: 0, much: 0 };
  const i = step(rgb, wide), much = (Math.log(rgb[0]! / tables[wide]![i]![0]) - LAMP[wide].low) / LAMP[wide].span;
  return much <= 0 ? { heat: 0, much: 0 } : { heat: i / (STEPS - 1), much: Math.min(much, 1) };
}
/** The same of a body's own heat, K, and share of a black body's light, sr. */
export function lampAt(kelvin: number, share: number, wide: 0 | 1 = 0): Lamp { const much = (Math.log(share) - LAMP[wide].low) / LAMP[wide].span; return much > 0 ? { heat: Math.min(Math.max(Math.log(kelvin / 600) / Math.log(TOP[wide]!), 0), 1), much: Math.min(much, 1) } : { heat: 0, much: 0 }; }
/** What the shader sends out of melt: this share, and never less than 0.12, of a black body's light. */
const LEAST = 0.12;
export function heatOf(rgb: ArrayLike<number>): { kelvin: number; share: number } {
  if (!(rgb[0]! > 1e-9)) return { kelvin: 0, share: 0 };
  const t = tables[0]!; let i = step(rgb, 0); const much = rgb[0]! / t[i]![0];
  if (much < LEAST) { while (i > 0 && LEAST * t[i]![0] > rgb[0]!) i--; const f = i < STEPS - 1 ? Math.log(rgb[0]! / (LEAST * t[i]![0])) / Math.log(t[i + 1]![0] / t[i]![0]) : 0; return { kelvin: kelvinOf((i + Math.min(Math.max(f, 0), 1)) / (STEPS - 1)), share: 0 }; }
  return { kelvin: kelvinOf(i / (STEPS - 1)), share: Math.min((much - LEAST) / (1 - LEAST), 1) };
}

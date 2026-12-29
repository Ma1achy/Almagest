/** The opening of a lens in numbers: the row that opening.wgsl reads, and its twin for tests and for the page's drawing of the iris. */
export interface Opening { widthM: number; /** 1/m, 0 without end. */ sharp: number; focalPx: number; shut: number; blades: number; curve: number; turn: number; ring: number; cut: readonly [number, number]; rimPx: number; ratio: number }
export const OPENING_FLOATS = 12;
export const openingRow = (o: Opening): number[] => [o.widthM, o.sharp, o.focalPx, o.shut, o.blades, o.curve, o.turn, o.ring, ...o.cut, o.rimPx, o.ratio];
export const PINHOLE: Opening = { widthM: 0, sharp: 0, focalPx: 1, shut: 0, blades: 0, curve: 0, turn: 0, ring: 0, cut: [0, 0], rimPx: 0, ratio: 0 };
const flat = (n: number) => Math.sqrt(Math.PI / (n * Math.tan(Math.PI / n)));
/**
 * How angular an opening is at an f-number, 0 to 1. Wide open the round mount bounds it. As it closes the blades come in from their middles, and once their corners are inside the mount too it is a whole polygon:
 * with five blades that takes .4 of a stop, with nine .1.
 */
export function shutAt(blades: number, ratio: number, widest: number): number { if (blades < 3 || !(ratio > 0) || !(widest > 0)) return 0; const whole = flat(blades) / Math.cos(Math.PI / blades); return Math.min(1, Math.max(0, (ratio / widest - 1) / (whole - 1))); }
/** opening.wgsl `lens_out`. */
export function lensOut(o: Pick<Opening, 'shut' | 'blades' | 'curve' | 'turn'>, x: number, y: number): number {
  const l = Math.hypot(x, y), angular = o.shut * (1 - o.curve); if (o.blades < 3 || angular <= 0 || !l) return l;
  const one = 2 * Math.PI / o.blades, a = (Math.atan2(x, y) - o.turn) / one; return l * (1 - angular) + angular * l * Math.cos((a - Math.round(a)) * one) / flat(o.blades);
}
/** The outline, corner points included, for a drawing of the iris: 1 is the radius of the round opening with the same area. */
export function outline(o: Pick<Opening, 'shut' | 'blades' | 'curve' | 'turn'>, points = 120): [number, number][] { return Array.from({ length: points }, (_, i) => { const a = o.turn + 2 * Math.PI * i / points, x = Math.sin(a), y = Math.cos(a), r = 1 / lensOut(o, x, y); return [r * x, r * y]; }); }
/** Bright ways out of a bright point, by the straight edges of the opening: rad from downward, each one way. An odd number of blades gives twice as many as an even one; round blades none. As film.wgsl `wings` has them. */
export function spikesOf(o: Pick<Opening, 'shut' | 'blades' | 'curve' | 'turn'>): number[] {
  if (o.blades < 3 || o.shut * (1 - o.curve) <= 0) return []; const turn = 2 * Math.PI, all = Array.from({ length: o.blades }, (_, k) => o.turn + turn * k / o.blades).flatMap(a => [a, a + Math.PI]).map(a => ((a % turn) + turn) % turn).sort((a, b) => a - b);
  return all.filter((a, i) => (i ? a - all[i - 1]! : a + turn - all.at(-1)!) > 1e-6);
}

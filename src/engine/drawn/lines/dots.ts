/**
 * How the first engine laid its dots (kernels/stipple.ts, model/variation.ts dotSprite), as a mode (`dots: 'first'`): a fixed number of marks for a galaxy, dealt by chance, where the galaxy
 * has its light and not how bright the picture shows it; old stars fine, young ones large and crisp, a drawn star among every few dots, knots and sparkles on the arms. Its numbers are kept;
 * the places are this engine's anchors, so its own galaxy, with its clumps and lanes, stays out.
 */
import { unit } from '../placement/chance';

/** Its page: 9500 marks for a galaxy, pen 2.4, stars mixed in at 0.6, sparkle 0.35 (core/params.ts, with core/page-overrides.ts). */
export const FIRST = { marks: 9500, pen: .75 + .1 * 2.4, starMix: .6, sparkle: .35 } as const;
/** How many marks of 9500 a galaxy gets: the old pictures have about 5,400 for a plain elliptical, and more for one whose light is partly its shells', which have dots of their own. */
export const dealtTo = (p: { bulge: number; arms: number; tidalShells?: number }) => (p.tidalShells ?? 0) > .05 ? 12000 : p.bulge >= .8 && p.arms < .5 ? 5400 : FIRST.marks;
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const gauss = (n: number, lane: number) => Math.sqrt(-2 * Math.log(unit(n, lane))) * Math.cos(2 * Math.PI * unit(n, lane + 1));
/** The sheet of dots as the first engine had it: sizes in pixels of its scans, 2.9 a point (tools/drawn/intake), where ours are in points. */
export const firstDots = (m: { src: string[]; size: number[] }) => ({ src: m.src, size: m.size.map(v => 2.9 * v) });
/** Width of a dot's ink from the measured size of its drawing (dotSprite). A sprite was laid out for a cell of 40, and its cells are 32. */
export const dotWidth = (measured: number, k = 1) => 40 / 32 * Math.min(3.4, Math.max(1.9, 1.9 + .045 * Math.max(4, measured))) * FIRST.pen * k;

/** `part`: 0 bulge, 1 halo, 2 bar, 3 ring, 4 disc; `young`: on an arm's young stars; `r`: radius in scale lengths. Size on a page of 800. `order`: its place among all, 0 to 1. */
export function firstDot(id: number, part: number, young: boolean, r: number, measured: number, knots: number): { form: 0 | 1 | 2; size: number; order: number } {
  const order = unit(id, 75), u = (lane: number) => unit(id, lane), disc = part === 4 || young, y = part === 3 || young ? 1 : 0;
  if (part !== 1) { const kc = part === 0 ? .4 : part === 3 ? 1.6 : .85 + .5 * y, outer = (1 - .45 * ss(1.7, 2.5, r)) * (1 - ss(2.5, 3, r));
    if (u(76) < .34 * FIRST.starMix * kc * outer) return { form: 2, order, size: u(77) < .05 + .2 * y ? (9 + 12 * u(78) ** 3) * FIRST.pen : Math.exp(Math.log(4.6) + .55 * gauss(id, 79)) * FIRST.pen }; }
  if (young && u(81) < knots * .12) return { form: 1, order, size: (5 + 6 * u(82)) * FIRST.pen };
  if ((disc || part === 3) && u(81) > 1 - FIRST.sparkle * .012 * (.4 + y)) return { form: 2, order, size: 10 + 13 * u(82) };
  return { form: 0, order, size: dotWidth(measured, part === 0 ? .85 * .78 : part === 1 ? .78 : young ? 1.3 : 1) };
}

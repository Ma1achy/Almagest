/** How much light each substance sends back at each wavelength, and so how much it glows: 1 less that (Kirchhoff). Its numbers stand in the table of stuffs (makers/stuffs/land-light.ts). */
import { slab, type Pigment } from '../../../../core/light/pigment';
import { LAND_LIGHT as SUBSTANCES, LAND_UM as UM } from '../../../../makers/stuffs/land-light';

export { SUBSTANCES };
export type Substance = keyof typeof SUBSTANCES;

export function reflectance(name: Substance, um: number): number {
  const t = SUBSTANCES[name].sent, n = UM.length - 1;
  if (um <= UM[0]!) return t[0]!;
  if (um >= UM[n]!) return t[n]!;
  let i = 0;
  while (um > UM[i + 1]!) i++;
  return t[i]! + (t[i + 1]! - t[i]!) * Math.log(um / UM[i]!) / Math.log(UM[i + 1]! / UM[i]!);
}
/** Leaves of another make (kinds/planet/living/record.ts, `leaf`), as a wood of them sends light back: the green ones' own numbers, changed by as much as one leaf of theirs differs from one green leaf. Beyond 0.75 um water rules, not pigment; a dark plant of a red star takes some of that too. */
const GREEN: Pigment = { chl: 40, car: 10, ant: 1, brown: 0.02 };
function canopy(leaf: Pigment, um: number): number {
  const at = Math.min(Math.max(um, 0.4), 0.75) * 1000, one = slab(leaf, at)[0] / slab(GREEN, at)[0], much = um <= 0.75 ? 1 : Math.max(0, 1 - (um - 0.75) / 0.6);
  return Math.min(0.6, reflectance('leaves', um) * one ** (0.8 * much));
}
const OWN: ReadonlySet<Substance> = new Set(['leaves', 'snow']);
/** The same where a world's ground is given a colour (kinds/planet/living/record.ts, `ground`): that colour, a darker soil still darker by the root of what parts them. From 0.7 um on it goes over to the soil's own light, which it has from 1.6 um. */
export function groundSent(name: Substance, um: number, ground?: readonly [number, number, number], leaf?: Pigment): number {
  const own = reflectance(name, um);
  if (name === 'leaves' && leaf) return canopy(leaf, um);
  if (!ground || OWN.has(name)) return own;
  const [r, g, b] = ground, between = (x: number, a: number, z: number, p: number, q: number) => p + (q - p) * Math.min(1, Math.max(0, (x - a) / (z - a)));
  const colour = um < 0.55 ? between(um, 0.465, 0.55, b, g) : between(um, 0.55, 0.61, g, r), like = Math.min(0.95, colour * Math.sqrt(reflectance(name, 0.55) / 0.1));
  return between(um, 0.7, 1.6, like, own);
}
/** The share of all of a black body's light that is sent back. */
export function sentBack(name: Substance, temperatureK: number): number {
  let sum = 0, all = 0;
  for (let x = Math.log(0.1); x < Math.log(100); x += 0.05) {
    const um = Math.exp(x), b = um ** -4 / Math.expm1(14387.77 / (um * temperatureK));
    sum += b * reflectance(name, um); all += b;
  }
  return sum / all;
}

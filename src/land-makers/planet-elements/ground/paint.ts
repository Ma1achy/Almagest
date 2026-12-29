// How a place of these worlds is painted: planet-surfaces/render.ts of cloud/planet-elements, `ground`, the part before its skin is asked.
import { type V3, noise, shown } from '../../planet-surfaces/core.ts';
import { type Skin } from '../skin.ts';

const GROUND = { rough: 0, soil: false, surge: 0, width: 0 };
/** Reflectance of the ground in the skin's bands into `alb`; returns how rough the soil is by itself. p: from the middle, m; u: the way there; tan: of the slope; fp: width of a texel, m. */
export function paint(skin: Skin, p: V3, u: V3, alt: number, tan: number, ch: Float64Array, fp: number, alb: Float64Array): number {
  const s = skin.w.seed + 800;
  let mot = 0; { let l = 1.44e6, a = 0.55; for (let o = 0; o < 14; o++, l /= 3.1, a *= 0.92) { const q = shown(l, fp); if (q <= 0) break; mot += q * a * noise(p[0] / l, p[1] / l, p[2] / l, s + o); } }
  skin.paint(p, u, alt, tan, ch, fp, mot, alb, GROUND);
  return GROUND.rough;
}

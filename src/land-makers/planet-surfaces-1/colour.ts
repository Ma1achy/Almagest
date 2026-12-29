// What colour the ground is by the first version of the maker (cloud/planet-surfaces): `ground` and `albedoMap` of its picture maker (render.ts, class Scene), word for word.
// `mats` may be spectra on any wavelengths, or one unit vector a substance: every step is linear in them, so the answer is then the share of each.
import { type V3, clamp, mix, noise, sat, shown, smooth } from '../planet-surfaces/core.ts';
import type { Ground } from '../planet-surfaces/colour.ts';
import type { Material } from '../planet-surfaces/materials.ts';
import { C } from './height.ts';
import type { World } from './worlds.ts';

const GROUND: Ground = { rough: 0, soil: false, surge: 0, width: 0 };
export class FirstColour {
  /** With unit vectors for `mats` the answer is not a colour yet, and is not held between the darkest and the brightest. */ shares = false;
  constructor(readonly w: World, readonly n: number, readonly mats: Partial<Record<Material, Float64Array>>, readonly water: Float64Array[] = []) {}
  /** Reflectance of the ground at this place, and how rough and soil-like it is. */
  ground(p: V3, u: V3, alt: number, tan: number, ch: Float64Array, fp: number, alb: Float64Array): Ground {
    const w = this.w, m = this.mats, n = this.n, k = GROUND, s = w.seed + 800; k.soil = false; k.rough = 0.02; k.surge = 1.6; k.width = 0.06;
    let mot = 0; { let l = 1.44e6, a = 0.55; for (let o = 0; o < 14; o++, l /= 3.1, a *= 0.92) { const q = shown(l, fp); if (q <= 0) break; mot += q * a * noise(p[0] / l, p[1] / l, p[2] / l, s + o); } }
    const put = (x: Float64Array, q: number) => { for (let i = 0; i < n; i++) alb[i] = alb[i]! + (x[i]! - alb[i]!) * q; }, set = (x: Float64Array) => { for (let i = 0; i < n; i++) alb[i] = x[i]!; }, mul = (q: number) => { for (let i = 0; i < n; i++) alb[i]! *= q; };
    switch (w.kind) {
      case 'earth': {
        const T = ch[C.a]! - 273.15 - 0.0065 * Math.max(alt, 0) + 0.8 * mot, r = ch[C.b]! * (1 + 0.12 * mot), steep = smooth(0.62, 1.0, tan + 0.09 * mot), soft = 1 - steep;
        set(m.granite!); put(m.basalt!, sat(0.45 + 0.35 * noise(p[0] / 8e4, p[1] / 8e4, p[2] / 8e4, s + 20))); mul(0.62 + 0.1 * mot); put(m.soil!, 0.35 + 0.45 * soft);
        const dry = smooth(0.5, 0.15, r), grow = smooth(-3, 5, T);
        put(m.sand!, soft * dry * 0.55); put(m.dryGrass!, soft * grow * smooth(0.12, 0.3, r) * 0.85); put(m.grass!, soft * grow * smooth(0.26, 0.55, r + 0.04 * mot) * 0.9);
        const wood = soft * smooth(1, 7, T) * smooth(0.48, 0.85, r + 0.18 * mot) * smooth(3, 25, alt); put(m.forest!, wood * 0.93); k.rough = 0.02 + 0.22 * wood;
        put(m.sand!, Math.max(sat(ch[C.d]!) * dry, smooth(7, 2, alt + 1.5 * mot) * smooth(0.25, 0.08, tan) * 0.9)); const stone = sat(ch[C.e]!); put(m.granite!, stone * 0.9);
        const riv = sat(ch[C.c]!); if (riv > 0) { for (let i = 0; i < n; i++) alb[i] = mix(alb[i]!, 0.03 + 0.6 * this.water[2]![i]!, riv); k.rough *= 1 - riv; }
        const snow = smooth(-1.5, -6, T) * smooth(1.25, 0.65, tan) * smooth(0.02, 0.12, r + 0.1); put(m.snow!, snow * 0.97); k.rough = mix(k.rough, 0.015, snow); break;
      }
      case 'mars': {
        const dust = sat(0.72 + this.albedoMap(u, fp) + 0.05 * mot - 0.9 * smooth(0.32, 0.62, tan + 0.05 * mot));
        set(m.marsRock!); put(m.marsDust!, dust); put(m.marsSand!, sat(ch[C.d]!) * smooth(0.95, 0.55, dust)); put(m.marsRock!, sat(ch[C.c]!) * 0.65); const f = sat(ch[C.b]!); mul(1.12 - 0.18 * f);
        const cap = sat(ch[C.a]! * 1.3 - 0.4 * smooth(0.12, 0.3, tan)); put(m.co2Ice!, cap); k.soil = true; k.surge = 0.9; k.width = 0.07; k.rough = 0.05; break;
      }
      case 'moon': case 'rock': {
        set(m.highland!); put(m.mare!, sat(ch[C.a]!)); mul((w.kind === 'rock' ? 0.36 : 0.5) * (1 + 0.06 * mot + 0.09 * noise(u[0] * 5, u[1] * 5, u[2] * 5, s + 30))); put(m.fresh!, 0.6 * sat(ch[C.b]! * 0.65 + 0.3 * smooth(0.5, 0.75, tan) + 0.2 * sat(ch[C.c]!))); k.soil = true; k.rough = 0.06; break;
      }
      case 'ice': {
        set(m.oldIce!); mul(0.9 + 0.05 * mot); put(m.stain!, sat(ch[C.a]! * 0.95)); put(m.blueIce!, 0.25 * smooth(0.3, 0.7, tan)); const f = sat(ch[C.b]!); void f; k.soil = true; k.surge = 0.5; k.width = 0.02; k.rough = 0.03; break;
      }
      case 'lava': set(m.lavaRock!); put(m.ash!, sat(ch[C.d]!) * smooth(0.5, 0.2, tan) * (1 - sat(ch[C.c]! < 4 ? 1 : 0)) * 0.55 * (1 - sat(ch[C.b]! * 20))); mul(1 + 0.12 * mot); k.rough = 0.08; break;
      case 'ocean': set(m.seaIce!); break;
    }
    if (!this.shares) for (let i = 0; i < n; i++) alb[i] = clamp(alb[i]!, 0.005, 0.985);
    return k;
  }
  /** Dark plains and bright dust, streaked along the wind (east-west). */
  albedoMap(u: V3, fp: number): number {
    const s = this.w.seed + 821, x = u[0] + 0.12 * noise(u[0] * 4, u[1] * 4, u[2] * 9, s + 1), y = u[1] + 0.12 * noise(u[0] * 4, u[1] * 4 + 5, u[2] * 9, s + 2), z = u[2] + 0.03 * noise(u[0] * 6, u[1] * 6, u[2] * 6, s + 3);
    let v = 0.34 * noise(x * 1.4, y * 1.4, z * 2.6, s + 4), a = 0.085, f = 5; for (let o = 0; o < 6; o++, f *= 2.6, a *= 0.62) { const q = shown(this.w.R / f, fp); if (q <= 0) break; v += q * a * noise(x * f, y * f, z * f * 2, s + 5 + o); }
    return smooth(-0.6, 0.3, v) * 0.62 - 0.42;
  }
}

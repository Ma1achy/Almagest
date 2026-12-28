// source: cloud/planet-surfaces render.ts
import { type Vector3, clamp, mix, noise, sat, smooth } from '../planet-surfaces/core.ts';
import { type Ground, colourCommonGround, groundMottle, marsAlbedoMap } from '../planet-surfaces/colour.ts';
import type { Material } from '../planet-surfaces/materials.ts';
import { HEIGHT_CHANNELS } from './height.ts';
import type { World } from './worlds.ts';

const GROUND: Ground = { rough: 0, soil: false, surge: 0, width: 0 };

export class FirstColour {
  shares = false;
  constructor(
    readonly w: World,
    readonly n: number,
    readonly mats: Partial<Record<Material, Float64Array>>,
    readonly water: Float64Array[] = [],
  ) {}

  ground(p: Vector3, u: Vector3, alt: number, tan: number, ch: Float64Array, fp: number, alb: Float64Array): Ground {
    const w = this.w, m = this.mats, n = this.n, k = GROUND, s = w.seed + 800;
    k.soil = false; k.rough = 0.02; k.surge = 1.6; k.width = 0.06;
    const mot = groundMottle(p, fp, s);
    const put = (x: Float64Array, q: number) => { for (let i = 0; i < n; i++) alb[i] = alb[i]! + (x[i]! - alb[i]!) * q; };
    const set = (x: Float64Array) => { for (let i = 0; i < n; i++) alb[i] = x[i]!; };
    const mul = (q: number) => { for (let i = 0; i < n; i++) alb[i]! *= q; };
    switch (w.kind) {
      case 'earth': {
        const T = ch[HEIGHT_CHANNELS.a]! - 273.15 - 0.0065 * Math.max(alt, 0) + 0.8 * mot;
        const r = ch[HEIGHT_CHANNELS.b]! * (1 + 0.12 * mot);
        const steep = smooth(0.62, 1.0, tan + 0.09 * mot), soft = 1 - steep;
        set(m.granite!);
        put(m.basalt!, sat(0.45 + 0.35 * noise(p[0] / 8e4, p[1] / 8e4, p[2] / 8e4, s + 20)));
        mul(0.62 + 0.1 * mot);
        put(m.soil!, 0.35 + 0.45 * soft);
        const dry = smooth(0.5, 0.15, r), grow = smooth(-3, 5, T);
        put(m.sand!, soft * dry * 0.55);
        put(m.dryGrass!, soft * grow * smooth(0.12, 0.3, r) * 0.85);
        put(m.grass!, soft * grow * smooth(0.26, 0.55, r + 0.04 * mot) * 0.9);
        const wood = soft * smooth(1, 7, T) * smooth(0.48, 0.85, r + 0.18 * mot) * smooth(3, 25, alt);
        put(m.forest!, wood * 0.93);
        k.rough = 0.02 + 0.22 * wood;
        put(m.sand!, Math.max(sat(ch[HEIGHT_CHANNELS.d]!) * dry, smooth(7, 2, alt + 1.5 * mot) * smooth(0.25, 0.08, tan) * 0.9));
        put(m.granite!, sat(ch[HEIGHT_CHANNELS.e]!) * 0.9);
        const riv = sat(ch[HEIGHT_CHANNELS.c]!);
        if (riv > 0) {
          for (let i = 0; i < n; i++) alb[i] = mix(alb[i]!, 0.03 + 0.6 * this.water[2]![i]!, riv);
          k.rough *= 1 - riv;
        }
        const snow = smooth(-1.5, -6, T) * smooth(1.25, 0.65, tan) * smooth(0.02, 0.12, r + 0.1);
        put(m.snow!, snow * 0.97);
        k.rough = mix(k.rough, 0.015, snow);
        break;
      }
      case 'mars': {
        const dust = sat(0.72 + this.albedoMap(u, fp) + 0.05 * mot - 0.9 * smooth(0.32, 0.62, tan + 0.05 * mot));
        set(m.marsRock!);
        put(m.marsDust!, dust);
        put(m.marsSand!, sat(ch[HEIGHT_CHANNELS.d]!) * smooth(0.95, 0.55, dust));
        put(m.marsRock!, sat(ch[HEIGHT_CHANNELS.c]!) * 0.65);
        mul(1.12 - 0.18 * sat(ch[HEIGHT_CHANNELS.b]!));
        put(m.co2Ice!, sat(ch[HEIGHT_CHANNELS.a]! * 1.3 - 0.4 * smooth(0.12, 0.3, tan)));
        k.soil = true; k.surge = 0.9; k.width = 0.07; k.rough = 0.05;
        break;
      }
      case 'moon': case 'rock': case 'ice': case 'ocean':
        colourCommonGround(w, m, n, u, tan, ch, mot, s, alb, k); break;
      case 'lava':
        set(m.lavaRock!);
        put(m.ash!, sat(ch[HEIGHT_CHANNELS.d]!) * smooth(0.5, 0.2, tan) * (1 - sat(ch[HEIGHT_CHANNELS.c]! < 4 ? 1 : 0))
          * 0.55 * (1 - sat(ch[HEIGHT_CHANNELS.b]! * 20)));
        mul(1 + 0.12 * mot);
        k.rough = 0.08;
        break;
    }
    if (!this.shares) for (let i = 0; i < n; i++) alb[i] = clamp(alb[i]!, 0.005, 0.985);
    return k;
  }

  albedoMap(u: Vector3, fp: number): number { return marsAlbedoMap(this.w, u, fp); }
}

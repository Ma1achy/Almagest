import { type Vector3, clamp, dot, mix, noise, sat, shown, smooth } from './core.ts';
import { HEIGHT_CHANNELS } from './relief/height.ts';
import type { World } from './worlds.ts';
import type { Material } from './materials.ts';

export interface Ground { rough: number; soil: boolean; surge: number; width: number }
const GROUND: Ground = { rough: 0, soil: false, surge: 0, width: 0 };

export function groundMottle(p: Vector3, fp: number, seed: number): number {
  let mot = 0, l = 1.44e6, a = 0.55;
  for (let o = 0; o < 14; o++, l /= 3.1, a *= 0.92) {
    const q = shown(l, fp);
    if (q <= 0) break;
    mot += q * a * noise(p[0] / l, p[1] / l, p[2] / l, seed + o);
  }
  return mot;
}

// source: RELAB, two soils a few hundred metres apart on the rim of North Ray crater, 67960 and 67511, send back .219 and .416 at 0.55 um, 0.69 and 1.31 of their mean; ESTIMATE of how wide the spots are: calibrated, the wall of Menelaus varies by but 4 percent over a kilometre, LROC NAC M139802338L
const SPOTS_M = [7000] as const, SPREAD = 0.31;
export function youngSpot(u: Vector3, R: number, fp: number, seed: number): number {
  let v = 0;
  for (const [k, l] of SPOTS_M.entries()) { const q = shown(l, fp); if (q > 0) v += q * noise(u[0] * R / l, u[1] * R / l, u[2] * R / l, seed + 60 + k); }
  return 1 + SPREAD * clamp(1.3 * v, -1, 1);
}

export function marsAlbedoMap(w: World, u: Vector3, fp: number): number {
  const s = w.seed + 821;
  const x = u[0] + 0.12 * noise(u[0] * 4, u[1] * 4, u[2] * 9, s + 1);
  const y = u[1] + 0.12 * noise(u[0] * 4, u[1] * 4 + 5, u[2] * 9, s + 2);
  const z = u[2] + 0.03 * noise(u[0] * 6, u[1] * 6, u[2] * 6, s + 3);
  let v = 0.34 * noise(x * 1.4, y * 1.4, z * 2.6, s + 4), a = 0.085, f = 5;
  for (let o = 0; o < 6; o++, f *= 2.6, a *= 0.62) {
    const q = shown(w.R / f, fp);
    if (q <= 0) break;
    v += q * a * noise(x * f, y * f, z * f * 2, s + 5 + o);
  }
  return smooth(-0.6, 0.3, v) * 0.62 - 0.42;
}

// source: LROC WAC_EMP_643NM beside LOLA's ldem_64, measured here on three pieces of highland at 3.8 km: the steeper the ground, the brighter, by .37 to .52 of its brightness for a slope of one, and by as much whichever way it faces; unripe soil sends back 2.1 times as much as ripe
const SLOPED = 0.4;

export function colourCommonGround(
  w: World,
  m: Partial<Record<Material, Float64Array>>,
  n: number,
  u: Vector3,
  tan: number,
  ch: Float64Array,
  mot: number,
  s: number,
  alb: Float64Array,
  k: Ground,
  fp: number,
): boolean {
  const put = (x: Float64Array, q: number) => { for (let i = 0; i < n; i++) alb[i] = alb[i]! + (x[i]! - alb[i]!) * q; };
  const set = (x: Float64Array) => { for (let i = 0; i < n; i++) alb[i] = x[i]!; };
  const mul = (q: number) => { for (let i = 0; i < n; i++) alb[i]! *= q; };
  if (w.kind === 'moon' || w.kind === 'rock') {
    set(m.highland!);
    const plain = sat(ch[HEIGHT_CHANNELS.a]!), rock = sat(ch[HEIGHT_CHANNELS.c]!);
    // source: terrain/cloud-ground/height.ts, the first makers tell neither bare walls nor dark lava, so they have none
    const walls = sat(ch[HEIGHT_CHANNELS.crystal] ?? 0), dark = sat(ch[HEIGHT_CHANNELS.tint] ?? 0);
    // source: ESTIMATE, of ground that lies still a twentieth is bared at any time, close up by small craters that are there themselves; how much of a wall is, craters-law.ts tells
    const sloped = Math.min(SLOPED * tan, 0.2), bared = w.kind === 'moon' ? 0.05 * (1 - shown(40, fp)) + walls + sloped - walls * sloped : 0.18 * smooth(0.5, 0.75, tan), thrown = sat(ch[HEIGHT_CHANNELS.b]!);
    const young = thrown + bared - thrown * bared;
    put(m.mare!, plain); put(m.titanium!, plain * dark);
    // source: ESTIMATE, the small dark world sends back as much as it did by its first paints
    mul((w.kind === 'rock' ? 0.8 : 1) * (1 + 0.06 * mot + 0.09 * noise(u[0] * 5, u[1] * 5, u[2] * 5, s + 30)));
    // source: Wilhelms 1987 and Hawke et al. 2004, ESTIMATE of how much: a young crater lays bare the unripe soil of the ground it stands in, and the rays of the great ones are of the highland from under the lava
    const spot = youngSpot(u, w.R, fp, s);
    const lay = (q: number) => { for (let i = 0; i < n; i++) alb[i] = alb[i]! + (m.fresh![i]! * spot - alb[i]!) * q; };
    lay(young * (1 - plain) / Math.max(1 - young * plain, 1e-9)); put(m.freshMare!, young * plain);
    lay(sat(ch[HEIGHT_CHANNELS.d]!));
    // source: calibrated, LROC NAC M139802338L and WAC_EMP_643NM, the blocks at the foot of Menelaus are some 1.6 times as bright as its wall, as bright as unripe soil; the chip of 72255 in RELAB is darker by a quarter
    if (rock > 0) for (let i = 0; i < n; i++) alb[i] = mix(alb[i]!, m.fresh![i]!, rock);
    k.soil = true; k.rough = 0.06;
    return true;
  }
  if (w.kind === 'ice') {
    set(m.oldIce!); mul(0.9 + 0.05 * mot);
    put(m.stain!, sat(ch[HEIGHT_CHANNELS.a]! * 0.95));
    put(m.blueIce!, 0.25 * smooth(0.3, 0.7, tan));
    k.soil = true; k.surge = 0.5; k.width = 0.02; k.rough = 0.03;
    return true;
  }
  if (w.kind === 'ocean') { set(m.seaIce!); return true; }
  return false;
}

export class Colour {
    shares = false;
  w: World; n: number; mats: Partial<Record<Material, Float64Array>>; water: Float64Array[];
  constructor(w: World, n: number, mats: Partial<Record<Material, Float64Array>>, water: Float64Array[] = []) { this.w = w; this.n = n; this.mats = mats; this.water = water; }
  stoneColour(p: Vector3, n: Vector3, u: Vector3, id: number, alb: Float64Array, k: Ground): void {
    const m = this.mats, w = this.w.kind, up = dot(n, u), v = 0.8 + 0.4 * ((id >>> 3) & 255) / 255, q = (id >>> 13) & 255, base = w === 'mars' ? m.marsRock! : w === 'earth' ? (q < 90 ? m.shale! : q < 170 ? m.granite! : m.basalt!) : w === 'ice' ? m.oldIce! : w === 'lava' ? m.lavaRock! : null, grain = noise(p[0] * 9, p[1] * 9, p[2] * 9, id) * 0.5 + noise(p[0] * 40, p[1] * 40, p[2] * 40, id) * 0.4;
    const dust = w === 'mars' ? 0.15 + (0.3 + 0.4 * ((id >>> 9) & 255) / 255) * smooth(0.6, 0.95, up + 0.2 * grain) : w === 'earth' ? 0.12 * smooth(0.7, 1, up) : 0.25;
    if (base) for (let i = 0; i < this.n; i++) alb[i] = mix(base[i]! * v * (1 + 0.1 * grain), alb[i]!, dust); else for (let i = 0; i < this.n; i++) alb[i]! *= 1.25 * v; k.rough = 0.05; if (w === 'earth') k.soil = false;
  }
  ground(p: Vector3, u: Vector3, alt: number, tan: number, ch: Float64Array, fp: number, alb: Float64Array, cover?: (material: Float64Array, area: number) => void): Ground {
    const w = this.w, m = this.mats, n = this.n, k = GROUND, s = w.seed + 800; k.soil = false; k.rough = 0.02; k.surge = 1.6; k.width = 0.06;
    const mot = groundMottle(p, fp, s);
    const put = (x: Float64Array, q: number) => {
      cover?.(x, q);
      for (let i = 0; i < n; i++) alb[i] = alb[i]! + (x[i]! - alb[i]!) * q;
    };
    const set = (x: Float64Array) => {
      cover?.(x, 1);
      for (let i = 0; i < n; i++) alb[i] = x[i]!;
    };
    const mul = (q: number) => { for (let i = 0; i < n; i++) alb[i]! *= q; };
    switch (w.kind) {
      case 'earth': {
        const T = ch[HEIGHT_CHANNELS.a]! - 273.15 - 0.0065 * Math.max(alt, 0) + 0.8 * mot, damp = sat(ch[HEIGHT_CHANNELS.damp]!), r = ch[HEIGHT_CHANNELS.b]! * (1 + 0.05 * mot) * (0.72 + 0.9 * damp), steep = smooth(0.62, 1.0, tan + 0.09 * mot), soft = 1 - steep;
        const tint = sat(ch[HEIGHT_CHANNELS.tint]!), crys = sat(ch[HEIGHT_CHANNELS.crystal]!);
        set(m.limestone!); put(m.redRock!, smooth(0.25, 0.8, tint)); put(m.shale!, 0.75 * smooth(0.35, 0.55, tint) * smooth(0.72, 0.58, tint)); put(m.granite!, crys); put(m.basalt!, smooth(1.1, 1.7, ch[HEIGHT_CHANNELS.tint]!)); put(m.basalt!, crys * sat(0.3 + 0.35 * noise(p[0] / 8e4, p[1] / 8e4, p[2] / 8e4, s + 20))); mul(0.85 + 0.1 * mot); put(m.soil!, 0.12 + 0.4 * soft * smooth(0.5, 0.15, tan));
        const clump = noise(p[0] / 420, p[1] / 420, p[2] / 420, s + 43) * shown(420, fp) + 0.6 * noise(p[0] / 95, p[1] / 95, p[2] / 95, s + 44) * shown(95, fp), dry = smooth(0.5, 0.15, r), grow = smooth(-3, 5, T);
        const bare = smooth(0.12, 0.42, tan + 0.06 * mot); put(m.sand!, soft * dry * (0.5 - 0.42 * bare)); put(m.dryGrass!, soft * grow * smooth(0.12, 0.3, r) * 0.85); put(m.grass!, soft * grow * smooth(0.26, 0.55, r + 0.04 * mot) * 0.9);
        const wood = soft * smooth(1, 7, T) * smooth(0.48, 0.85, r + 0.05 * mot + 0.1 * clump) * smooth(3, 25, alt); put(m.forest!, wood * 0.93); k.rough = 0.02 + 0.22 * wood;
        put(m.sand!, Math.max(sat(ch[HEIGHT_CHANNELS.d]!) * dry, 0.9 * smooth(3.4, 1.2, alt + 0.5 * mot) * smooth(0.09, 0.03, tan) * smooth(-0.1, 0.7, noise(p[0] / 7000, p[1] / 7000, p[2] / 7000, s + 41) + 0.4 * noise(p[0] / 1500, p[1] / 1500, p[2] / 1500, s + 42)) * Math.min(1, 60 / fp))); const stone = sat(ch[HEIGHT_CHANNELS.e]!); put(m.granite!, stone * 0.9);
        if (fp < 9) { let v = 0; for (const [l, a, e] of [[11, 0.16, 0], [2.6, 0.17, 63], [0.42, 0.17, 61], [0.13, 0.14, 62], [0.04, 0.12, 64]] as const) { const q = shown(l, fp); if (q > 0) v += q * a * noise(p[0] / l, p[1] / l, p[2] / l, s + e); } v *= grow * smooth(0.1, 0.3, r) * (1 - sat(ch[HEIGHT_CHANNELS.d]!)); mul(Math.max(0.35, 1 + v)); put(m.dryGrass!, soft * grow * smooth(0.05, 0.4, v) * 0.3); put(m.soil!, soft * smooth(0.12, 0.42, -v) * 0.5); }
        const riv = sat(ch[HEIGHT_CHANNELS.c]!); if (riv > 0) { for (let i = 0; i < n; i++) alb[i] = mix(alb[i]!, 0.03 + 0.6 * this.water[2]![i]!, riv); k.rough *= 1 - riv; }
        const bar = sat(ch[HEIGHT_CHANNELS.fresh]!) * (1 - sat(ch[HEIGHT_CHANNELS.c]!)); put(m.gravel!, bar * 0.85); const ice = sat(ch[HEIGHT_CHANNELS.ice]!); if (ice > 0) { put(m.oldSnow!, ice * 0.9); put(m.blueIce!, ice * smooth(-3, 1, T) * 0.35); put(m.shale!, ice * 0.55 * smooth(0.2, 1.4, noise(p[0] / 160, p[1] / 160, p[2] / 160, s + 40) + 0.6 * smooth(-4, 2, T)) * smooth(-6, -1, T)); } const snow = smooth(-3.5, -8.5, T + 2.5 * tan) * smooth(1.05, 0.6, tan) * smooth(0.02, 0.12, r + 0.1); put(m.snow!, snow * 0.97); k.rough = mix(k.rough, 0.015, snow); void ice; break;
      }
      case 'mars': {
        const dust = sat(0.72 + this.albedoMap(u, fp) + 0.05 * mot - 0.85 * smooth(0.5, 1.1, tan + 0.05 * mot));
        set(m.marsRock!); put(m.marsDust!, dust); put(m.marsSand!, sat(ch[HEIGHT_CHANNELS.d]!) * smooth(0.95, 0.55, dust)); put(m.marsRock!, sat(ch[HEIGHT_CHANNELS.c]!) * (0.45 + 0.45 * smooth(0.25, 0.9, tan))); { const b = sat(ch[HEIGHT_CHANNELS.tint]!); const patch = shown(11, fp) * 0.5 * noise(p[0] / 11, p[1] / 11, p[2] / 11, s + 53) + shown(2.3, fp) * 0.35 * noise(p[0] / 2.3, p[1] / 2.3, p[2] / 2.3, s + 54); put(m.marsSand!, 0.55 * sat(ch[HEIGHT_CHANNELS.damp]! + 0.3 * patch * (1 - b)) * (1 - b)); put(m.shale!, 0.55 * b); put(m.redRock!, 0.3 * b); mul(1 + 0.07 * patch); } const f = sat(ch[HEIGHT_CHANNELS.b]!); mul(1.12 - 0.18 * f);
        const cap = sat(ch[HEIGHT_CHANNELS.a]! * 1.3 - 0.4 * smooth(0.12, 0.3, tan)); put(m.co2Ice!, cap); k.soil = true; k.surge = 0.9; k.width = 0.07; k.rough = 0.05; break;
      }
      case 'moon': case 'rock': case 'ice': case 'ocean':
        colourCommonGround(w, m, n, u, tan, ch, mot, s, alb, k, fp); break;
      case 'lava': set(m.lavaRock!); { const old = sat(ch[HEIGHT_CHANNELS.stone]! * 1.3), glass = sat(1 - 2.2 * ch[HEIGHT_CHANNELS.stone]!) * sat(0.55 + 0.5 * shown(3, fp) * noise(p[0] / 3, p[1] / 3, p[2] / 3, s + 55) + 0.4 * shown(17, fp) * noise(p[0] / 17, p[1] / 17, p[2] / 17, s + 56)); const spot = 0.5 * shown(6, fp) * noise(p[0] / 6, p[1] / 6, p[2] / 6, s + 57) + 0.6 * noise(p[0] / 41, p[1] / 41, p[2] / 41, s + 58); put(m.redRock!, 0.015 + 0.06 * sat(0.35 + 0.5 * old + 0.7 * spot) * (0.4 + 0.6 * old)); put(m.gravel!, 0.09 * glass); } put(m.ash!, sat(ch[HEIGHT_CHANNELS.d]!) * smooth(0.5, 0.2, tan) * (1 - sat(ch[HEIGHT_CHANNELS.c]! < 4 ? 1 : 0)) * 0.55 * (1 - sat(ch[HEIGHT_CHANNELS.b]! * 20))); mul((1 + 0.12 * mot) * (1 + 0.55 * ch[HEIGHT_CHANNELS.tint]!) * (1 - 0.45 * sat(ch[HEIGHT_CHANNELS.damp]!))); k.rough = 0.08; break;
    }
    if (!this.shares) for (let i = 0; i < n; i++) alb[i] = clamp(alb[i]!, 0.005, 0.985);
    return k;
  }
  albedoMap(u: Vector3, fp: number): number { return marsAlbedoMap(this.w, u, fp); }
}

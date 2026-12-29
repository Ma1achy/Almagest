import type { V3 } from '../../../core/sunlight';
import { add, clamp, dot, sat, scale, unit } from '../../../makers/land/noise';
import { C } from '../../../makers/land/planet-surfaces/height.ts';
import { crustT } from '../../../makers/land/planet-surfaces/heat.ts';
import { exposure } from '../../../makers/land/planet-surfaces/craters.ts';
import { STEFAN } from '../../../universe/systems/record';
import { heatOf } from '../living/crust';
import { REACH, cellOf, daylight, readAt, type Globe } from '../living/globe';
import { DEEP_M, LIVE } from '../living/relief';
import { wet, type Planet } from '../living/record';
import { hasPlants } from '../living/of-body';
import { lawOf, sortOf, type MadeWorld } from './made';
import type { Matter, Sheet, World } from './relief';

export const BIOMES = ['Sea', 'Ice', 'Bare rock', 'Desert', 'Tundra', 'Steppe', 'Woodland', 'Forest', 'Lava', 'Ash'] as const;
export const LIFE_LEVELS = ['None', 'Microbial', 'Grass', 'Forest'] as const;

// source: Triple point of water 611.657 Pa
const WATER_TRIPLE_PA = 611.657;

/** Discharge (m³/s) of the nearest river reach within its valley influence at direction d, 0 if none. */
export function riverFlowAt(globe: Globe, radiusM: number, d: V3): number {
  const R = globe.rivers, count = R.length / REACH;
  if (!count || !globe.list.length) return 0;
  const c = cellOf(d);
  let best = 0;
  const maxDistM = Math.max(radiusM * 0.012, 12000);
  for (let i = globe.start[c]!; i < globe.start[c + 1]!; i++) {
    const id = globe.list[i]!;
    if (id >= count) continue;
    const o = id * REACH;
    const a: V3 = [R[o]!, R[o + 1]!, R[o + 2]!];
    const b: V3 = [R[o + 3]!, R[o + 4]!, R[o + 5]!];
    const ab = add(b, scale(a, -1));
    const t = sat(dot(add(d, scale(a, -1)), ab) / Math.max(dot(ab, ab), 1e-12));
    const near = unit(add(a, scale(ab, t)));
    const distM = Math.acos(clamp(dot(d, near), -1, 1)) * radiusM;
    if (distM <= maxDistM) {
      const flow = R[o + 8]! + t * (R[o + 9]! - R[o + 8]!);
      const weight = 1 - distM / maxDistM;
      if (flow * weight > best) best = flow * weight;
    }
  }
  return best;
}

/** Water depth (m) at a place on a wet world: ocean depth below sea level, or fresh water depth from LivingSheet.water. */
export function waterDepthAt(h: number, freshCode: number): number {
  if (h < 0) return -h;
  if (freshCode <= 0.02) return 0;
  if (freshCode < 0.5) return 0.5 * (freshCode / 0.5);
  return DEEP_M * (2 * freshCode - 1) ** 2;
}

/** Surface temperature (K) for a made world (ice, moon, lava, rock) at direction d. */
export function madeWarmthK(m: MadeWorld, d: V3, ch: ArrayLike<number>, offset: number): number {
  const k = sortOf(m.kind);
  if (k === 'lava' || k === 'io' || k === 'magma' || lawOf({ made: m.kind }).hot > 0) {
    const c = ch[offset + C.c]!, a = ch[offset + C.a]!;
    return c < 5.9 ? crustT(10 ** c, a) : Math.max(a, 150);
  }
  // source: Stefan-Boltzmann radiative balance with latitude cosine scaling (default 1361 W/m² at 1 AU)
  const flux = m.old.star?.flux ?? 1361;
  const bond = k === 'ice' ? 0.5 : 0.12;
  const meanK = (flux * (1 - bond) / (4 * STEFAN)) ** 0.25;
  const cosLat = Math.sqrt(Math.max(0, 1 - d[2] * d[2]));
  return Math.max(20, meanK * (0.65 + 0.5 * cosLat ** 0.5));
}

/** Volcanic / internal heat flux (W/m²) on worlds that have volcanism, crusts, or shield volcanoes. */
export function volcanicHeatAt(w: World, d: V3, ch?: ArrayLike<number>, offset = 0): number | undefined {
  if (w.living?.globe.crust) return readAt(w.living.globe.crust.heat, w.living.globe.crust.n, d);
  if (w.made) {
    const k = sortOf(w.made.kind);
    if (k === 'lava' || k === 'io' || k === 'magma' || lawOf({ made: w.made.kind }).hot > 0) {
      const melt = ch ? sat(ch[offset + C.b]!) : 0;
      const T = ch ? madeWarmthK(w.made, d, ch, offset) : 900;
      return STEFAN * T ** 4 * (0.05 + 0.95 * melt);
    }
    return undefined;
  }
  if (!w.living && w.inside.shields.length > 0) {
    const base = heatOf({ gravity: w.gravity, age: w.oldestGyr });
    let boost = 0;
    for (const v of w.inside.swells) {
      const ang = Math.acos(clamp(dot(d, v.at), -1, 1)) / v.wide;
      boost += 0.5 * Math.exp(-(ang * ang));
    }
    for (const v of w.inside.shields) {
      const ang = Math.acos(clamp(dot(d, v.at), -1, 1)) / v.radius;
      boost += 2.5 * Math.exp(-(ang * ang));
    }
    return base * (1 + boost);
  }
  return undefined;
}

/** Crater exposure (per km² for craters > 1 km) on cratered worlds. */
export function craterAgeAt(w: World, s: Sheet, i: number, ch?: ArrayLike<number>, offset = 0): number | undefined {
  if (w.living) return undefined;
  if (w.made) {
    if (!w.made.old.craters) return undefined;
    const k = sortOf(w.made.kind), age = w.made.old.age ?? 4.5;
    if (k === 'ice') return exposure(age) * (1 - 0.6 * (ch ? sat(ch[offset + C.b]!) : 0));
    return ch ? Math.max(0, ch[offset + C.e]!) : exposure(age);
  }
  return s.age[i]!;
}

/** Surface ice/snow cover share (0..1) on worlds that can hold ice or snow. */
export function iceShareAt(w: World, soil: Matter, ch?: ArrayLike<number>, offset = 0): number | undefined {
  if (w.living) {
    const p = w.living.planet;
    if (!wet(p) && p.warmth > 275) return undefined;
    return sat(soil.share[LIVE.indexOf('snow')] ?? 0);
  }
  if (w.made && sortOf(w.made.kind) === 'ice') {
    const stain = ch ? sat(ch[offset + C.a]!) : 0;
    return sat(1 - 0.45 * stain);
  }
  return undefined;
}

/** Categorical biome index into BIOMES. */
export function biomeIndexAt(
  w: World, h: number, warmthK: number, waterDepthM: number, iceShare: number,
  wood: number, grass: number, loose: number, lavaShare = 0,
): number {
  if (lavaShare > 0.15) return BIOMES.indexOf('Lava');
  if (w.made) {
    const k = sortOf(w.made.kind);
    if (k === 'lava' || k === 'io' || k === 'magma') return lavaShare > 0.02 ? BIOMES.indexOf('Lava') : BIOMES.indexOf('Ash');
    if (k === 'ice') return BIOMES.indexOf('Ice');
    return loose > 0.45 ? BIOMES.indexOf('Desert') : BIOMES.indexOf('Bare rock');
  }
  if (w.living && wet(w.living.planet) && (h < 0 || waterDepthM > 0.5)) {
    return warmthK < 268 ? BIOMES.indexOf('Ice') : BIOMES.indexOf('Sea');
  }
  if (iceShare > 0.45) return BIOMES.indexOf('Ice');
  if (wood > 0.45) return BIOMES.indexOf('Forest');
  if (wood > 0.12) return BIOMES.indexOf('Woodland');
  if (grass > 0.18) return BIOMES.indexOf('Steppe');
  if (warmthK < 274 && w.living && wet(w.living.planet)) return BIOMES.indexOf('Tundra');
  if (loose > 0.35) return BIOMES.indexOf('Desert');
  return BIOMES.indexOf('Bare rock');
}

/** Categorical habitability index into LIFE_LEVELS (0 None, 1 Microbial, 2 Grass, 3 Forest). */
export function lifeIndexAt(
  p: Planet | undefined, d: V3, warmthK: number, waterDepthM: number,
  rainMYr: number, wood: number, grass: number,
): number {
  if (!p || p.giant) return 0;
  if (p.pressure < WATER_TRIPLE_PA || warmthK < 250 || warmthK > 395) return 0;
  const liquid = wet(p) && (waterDepthM > 0 || rainMYr > 0.02 || warmthK >= 268 && warmthK <= 370);
  if (!liquid) return 0;
  if (hasPlants(p) && daylight(p, d) > 0.05) {
    if (wood > 0.15) return 3;
    if (grass > 0.05) return 2;
  }
  return 1;
}

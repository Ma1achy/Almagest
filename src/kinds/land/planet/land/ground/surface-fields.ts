import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { sat } from '../../../../../makers/land/terrain/noise';
import { HEIGHT_CHANNELS } from '../../../../../makers/land/surfaces/relief/height.ts';
import { crustT } from '../../../../../makers/land/surfaces/heat.ts';
import { exposure } from '../../../../../makers/land/surfaces/relief/craters.ts';
import { exitanceWm2, temperatureKFromFlux } from '../../../../../core/physics/light/stellar';
import { holdsSea, wet } from '../../../../../makers/land/planet-sites/wet';
import { listOf } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { crustHeatWm2 } from '../../../../../makers/land/planet-sites/land/ground/readings';
export { waterDepthAt, lifeIndexAt } from '../../../../../makers/land/planet-sites/land/ground/readings';
import { molten, sortOf, type MadeWorld } from '../../../../../makers/land/planet-sites/made/index';
import type { Matter, Sheet, World } from '../../../../../makers/land/planet-sites/land/ground/relief';

export const BIOMES = ['Sea', 'Ice', 'Bare rock', 'Desert', 'Tundra', 'Steppe', 'Woodland', 'Forest', 'Lava', 'Ash'] as const;
export const LIFE_LEVELS = ['None', 'Microbial', 'Grass', 'Forest'] as const;

export function madeWarmthK(m: MadeWorld, d: Vector3, ch: ArrayLike<number>, offset: number): number {
  const k = sortOf(m.kind);
  if (molten(m.kind)) {
    const c = ch[offset + HEIGHT_CHANNELS.c]!, a = ch[offset + HEIGHT_CHANNELS.a]!;
    return c < 5.9 ? crustT(10 ** c, a) : Math.max(a, 150);
  }
  // source: Stefan-Boltzmann radiative balance with latitude cosine scaling (default 1361 W/m² at 1 AU)
  const flux = m.old.star?.flux ?? 1361;
  const bond = k === 'ice' ? 0.5 : 0.12;
  const meanK = temperatureKFromFlux(flux * (1 - bond) / 4);
  const cosLat = Math.sqrt(Math.max(0, 1 - d[2] * d[2]));
  return Math.max(20, meanK * (0.65 + 0.5 * cosLat ** 0.5));
}

export function volcanicHeatAt(w: World, d: Vector3, ch?: ArrayLike<number>, offset = 0): number | undefined {
  if (w.made) {
    if (molten(w.made.kind)) {
      const melt = ch ? sat(ch[offset + HEIGHT_CHANNELS.b]!) : 0;
      const T = ch ? madeWarmthK(w.made, d, ch, offset) : 900;
      return exitanceWm2(T) * (0.05 + 0.95 * melt);
    }
    return undefined;
  }
  return crustHeatWm2(w, d);
}

export function craterAgeAt(w: World, s: Sheet, i: number, ch?: ArrayLike<number>, offset = 0): number | undefined {
  if (w.living) return undefined;
  if (w.made) {
    if (!w.made.old.craters) return undefined;
    const k = sortOf(w.made.kind), age = w.made.old.age ?? 4.5;
    if (k === 'ice') return exposure(age) * (1 - 0.6 * (ch ? sat(ch[offset + HEIGHT_CHANNELS.b]!) : 0));
    return ch ? Math.max(0, ch[offset + HEIGHT_CHANNELS.e]!) : exposure(age);
  }
  return s.age[i]!;
}

export function iceShareAt(w: World, soil: Matter, ch?: ArrayLike<number>, offset = 0): number | undefined {
  if (w.living) {
    const p = w.living.planet;
    if (!wet(p) && p.warmth > 275) return undefined;
    return sat(soil.share[listOf(w).indexOf('snow')] ?? 0);
  }
  if (w.made && sortOf(w.made.kind) === 'ice') {
    const stain = ch ? sat(ch[offset + HEIGHT_CHANNELS.a]!) : 0;
    return sat(1 - 0.45 * stain);
  }
  return undefined;
}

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
  if (w.living && holdsSea(w.living.planet) && (h < 0 || waterDepthM > 0.5)) {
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

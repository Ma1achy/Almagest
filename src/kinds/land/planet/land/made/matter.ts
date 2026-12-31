import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { sat, scale } from '../../../../../makers/land/terrain/noise';
import { HEIGHT_CHANNELS } from '../../../../../makers/land/surfaces/relief/height.ts';
import { BRIGHT, painted, molten, type MadeSheet } from '../../../../../makers/land/planet-sites/made/index';
import type { Matter, World } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { PAINT_UM } from '../../../../../core/physics/matter/substances/paint';
import { MIXTURES, isMixture, type Mixture } from '../../../../../core/physics/matter/substances/tables/mixtures';
import { intimateSent } from '../../../../../core/physics/matter/substances/tables/minerals/light';
import { reflectance, type Substance } from '../../../../../makers/land/planet-sites/land/spectra';
import { unmix } from '../../../../../makers/land/terrain/patterns/exposed';
import { madeWarmthK } from '../ground/surface-fields';

export interface MadeNode { warmthK: number; lavaShare: number; lava: boolean; ch?: Float64Array; chOff: number }

export function madeMatter(w: World, made: NonNullable<World['made']>, page: object, up: Vector3, h: number, tan: number, texel: number,
  names: readonly (Substance | Mixture)[], soil: Matter): MadeNode {
  const lava = molten(made.kind);
  if (made.colour && 'c' in page && !painted(made)) {
    const ch = (page as MadeSheet).c, chOff = 4 * made.channels;
    const albedo = new Float64Array(Math.max(1, names.length - 1));
    const g = made.colour.ground(scale(up, w.radiusM + h), up, h, tan, ch.subarray(chOff, chOff + made.channels), texel, albedo);
    let dark = 1;
    for (let q = 0; q < names.length - 1; q++) {
      const v = Math.max(albedo[q]!, 0) / BRIGHT;
      soil.share[q] = v;
      dark -= v;
    }
    soil.share[names.length - 1] = Math.max(dark, 0);
    soil.loose = sat(1 - Math.min(1, tan * 0.8 + (g.rough > 0.35 ? 0.3 : 0)));
    return { warmthK: madeWarmthK(made, up, ch, chOff), lavaShare: lava ? sat(ch[chOff + HEIGHT_CHANNELS.b]!) : 0, lava, ch, chOff };
  }
  const { warm, sent, soils } = page as { warm?: Float32Array; sent?: Float32Array; soils?: Uint8Array };
  const warmthK = warm?.[4] ?? (lava ? 1200 : 200), lavaShare = lava ? sat((warmthK - 700) / 900) : 0;
  soil.share.fill(0);
  if (soils?.length === 9 * names.length) names.forEach((_, q) => { soil.share[q] = soils[4 * names.length + q]! / 255; });
  else if (sent) {
    const colours = names.map(name => PAINT_UM.map(um => isMixture(name) ? intimateSent(MIXTURES[name].of, um) : reflectance(name, um)));
    unmix([sent[12]!, sent[13]!, sent[14]!], colours).forEach((part, i) => { if (i < names.length) soil.share[i] = part; });
  } else soil.share[0] = 1;
  soil.loose = sat(1 - Math.min(1, tan));
  return { warmthK, lavaShare, lava, chOff: 0 };
}

// source: radiative balance of dry cratered rock vs latitude
export const dryRockWarmthK = (up: Vector3) => 150 + 100 * Math.sqrt(Math.max(0, 1 - up[2] * up[2])) ** 0.5;

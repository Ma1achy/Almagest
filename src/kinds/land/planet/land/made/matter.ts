import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { sat, scale } from '../../../../../makers/land/terrain-processes/noise';
import { HEIGHT_CHANNELS } from '../../../../../makers/land/terrain-processes/planet-surfaces/relief/height.ts';
import { BRIGHT, painted, sortOf, type MadeSheet } from '../../../../../makers/land/planet-sites/made/index';
import { onOld } from '../../../../../makers/land/planet-sites/site-place';
import type { Matter, World } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { madeWarmthK } from '../ground/surface-fields';

export interface MadeNode { warmthK: number; lavaShare: number; lava: boolean; ch?: Float64Array; chOff: number }

export function madeMatter(w: World, made: NonNullable<World['made']>, page: object, up: Vector3, h: number, tan: number, texel: number,
  names: readonly string[], soil: Matter): MadeNode {
  const lava = ['lava', 'io', 'magma'].includes(String(sortOf(made.kind)));
  if (made.colour && 'c' in page && !painted(made)) {
    const ch = (page as MadeSheet).c, chOff = 4 * made.channels;
    const albedo = new Float64Array(Math.max(1, names.length - 1)), dOld = onOld(up);
    const g = made.colour.ground(scale(dOld, w.radiusM + h), dOld, h, tan, ch.subarray(chOff, chOff + made.channels), texel, albedo);
    let dark = 1;
    for (let q = 0; q < names.length - 1; q++) {
      const v = Math.max(albedo[q]!, 0) / BRIGHT;
      soil.share[q] = v;
      dark -= v;
    }
    soil.share[names.length - 1] = Math.max(dark, 0);
    soil.loose = sat(1 - Math.min(1, tan * 0.8 + (g.rough > 0.35 ? 0.3 : 0)));
    return { warmthK: madeWarmthK(made, dOld, ch, chOff), lavaShare: lava ? sat(ch[chOff + HEIGHT_CHANNELS.b]!) : 0, lava, ch, chOff };
  }
  const { warm, sent } = page as { warm?: Float32Array; sent?: Float32Array };
  const warmthK = warm?.[4] ?? (lava ? 1200 : 200), lavaShare = lava ? sat((warmthK - 700) / 900) : 0;
  soil.share.fill(0);
  if (sent) {
    const r = sat(sent[12]!), g = sat(sent[13]!), b = sat(sent[14]!), sum = r + g + b || 1;
    soil.share[0] = (1 - lavaShare) * (r / sum);
    if (names.length > 1) soil.share[1] = (1 - lavaShare) * (g / sum);
    if (names.length > 2) soil.share[2] = (1 - lavaShare) * (b / sum);
    if (names.length > 3) soil.share[3] = lavaShare;
  } else soil.share[0] = 1;
  soil.loose = sat(1 - Math.min(1, tan));
  return { warmthK, lavaShare, lava, chOff: 0 };
}

// source: radiative balance of dry cratered rock vs latitude
export const dryRockWarmthK = (up: Vector3) => 150 + 100 * Math.sqrt(Math.max(0, 1 - up[2] * up[2])) ** 0.5;

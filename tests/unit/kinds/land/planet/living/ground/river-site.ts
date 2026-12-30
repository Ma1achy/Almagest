import { CELLS, faceOf, finestLevel, texelM } from '../../../../../../../src/core/math/geometry/cube';
import { add, cross, len, scale, sub, unit, type Vector3 } from '../../../../../../../src/core/math/vec';
import { livingSheet, type Living } from '../../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { steep } from '../../../../../../../src/makers/land/planet-sites/land/ground/tangent';
import { bentPlaceM, riverHalfWidthM, RIVER_STRIDE } from '../../../../../../../src/makers/land/waters/rivers/inland';

export const CHANNEL_LEVEL = 11;
export const BANK_LEVEL = 18;

function node(directionOfSite: Vector3, level: number) {
  const { face, u, v } = faceOf(directionOfSite);
  const half = CELLS / 2 * 2 ** level;
  return { face, x: Math.round((u + 1) * half), y: Math.round((v + 1) * half) };
}

function unbend(riverM: Vector3, living: Living, level: number): Vector3 {
  const { planet, radiusM } = living;
  const texel = texelM(radiusM, level);
  let placeM = riverM;
  for (let i = 0; i < 16; i++) {
    const errorM = sub(riverM, bentPlaceM(placeM, texel, radiusM, planet.seed));
    if (len(errorM) < texel / 4) break;
    placeM = scale(unit(add(placeM, errorM)), radiusM);
  }
  return unit(placeM);
}

function* channels(living: Living) {
  const { rivers } = living.globe;
  const reaches = Array.from({ length: rivers.length / RIVER_STRIDE }, (_, i) => i * RIVER_STRIDE)
    .sort((a, b) => rivers[b + 8]! - rivers[a + 8]!);
  for (const reach of reaches) {
    const start: Vector3 = [rivers[reach]!, rivers[reach + 1]!, rivers[reach + 2]!];
    const end: Vector3 = [rivers[reach + 3]!, rivers[reach + 4]!, rivers[reach + 5]!];
    const across = unit(cross(start, end));
    if (len(across) === 0) continue;
    for (const along of [0.5, 0.25, 0.75]) {
      const riverM = scale(unit(add(scale(start, 1 - along), scale(end, along))), living.radiusM);
      const channel = node(unbend(riverM, living, CHANNEL_LEVEL), CHANNEL_LEVEL);
      const sample = livingSheet(living, channel.face, CHANNEL_LEVEL, channel.x, channel.y, 1, 1);
      if (sample.incisionM[0]! <= 0 || sample.flowM3S[0]! <= 0 || sample.water[0]! <= 0) continue;
      const widthM = riverHalfWidthM(rivers[reach + 8]! * (1 - along) + rivers[reach + 9]! * along);
      yield { channel, riverM, across, widthM };
    }
  }
}

export function channelThroughLevels(living: Living) {
  const deepest = finestLevel(living.radiusM);
  for (const { channel } of channels(living)) {
    const { face, x, y } = channel;
    const staysWet = Array.from({ length: deepest - CHANNEL_LEVEL + 1 }, (_, i) => i + CHANNEL_LEVEL).every(level => {
      const step = 2 ** (level - CHANNEL_LEVEL);
      const page = livingSheet(living, face, level, x * step, y * step, 1, 1);
      return page.incisionM[0]! > 0 && page.flowM3S[0]! > 0 && page.water[0]! > 0;
    });
    if (staysWet) return channel;
  }
}

export function incisedBank(living: Living) {
  for (const { channel, riverM, across, widthM } of channels(living)) {
    for (const offset of [1.1, -1.1, 1.5, -1.5, 2, -2, 4, -4, 8, -8]) {
      const bankM = scale(unit(add(riverM, scale(across, widthM * offset))), living.radiusM);
      const bank = node(unbend(bankM, living, BANK_LEVEL), BANK_LEVEL);
      const { face, x, y } = bank;
      const page = livingSheet(living, face, BANK_LEVEL, x - 1, y - 1, 3, 3);
      if (page.flowM3S[4] === 0 && page.incisionM[4]! > 0 && page.water[4] === 0 &&
        len(steep(living, face, BANK_LEVEL, page, 1, 1)) > 1) return { bank, channel };
    }
  }
}

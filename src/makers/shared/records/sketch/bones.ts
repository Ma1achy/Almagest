import type { BoneSegment } from '../../../life/creatures/growth/types';
import { linear, onto } from './svg';

export function bonesSketch(bones: readonly BoneSegment[], colour: readonly number[]): string {
  const ends = bones.flatMap(b => [b.startM, b.endM]), to = onto([Math.min(...ends.map(p => p[0])), Math.min(...ends.map(p => p[2])), Math.max(...ends.map(p => p[0])), Math.max(...ends.map(p => p[2]))]);
  return bones.map(b => `<line x1="${to.x(b.startM[0])}" y1="${to.y(b.startM[2])}" x2="${to.x(b.endM[0])}" y2="${to.y(b.endM[2])}" stroke="${linear(colour)}" stroke-width="${Math.max(1, Number(to.long(b.radiusStartM + b.radiusEndM))).toFixed(1)}" stroke-linecap="round"/>`).join('');
}

import { unpackHalf2 } from '../../../src/core/memory/f16';
import { NO_WIDER } from '../../../src/engine/simulate/surface/strokes';
import type { Made } from '../../../src/makers/shared/records/things';
import { ALONE, HEAD, LONG, PUTS, STROKES, STROKE_WORDS, THIN_BITS } from '../../../src/kinds/life/herb/strokes';
import { FORMS } from '../../../src/makers/life/flora/herbs/slots';

const told = (bits: number, [least, most, steps]: readonly [number, number, number]) => least * (most / least) ** (bits / steps), STUFFS = 4;

/** How far the strokes of a plant reach from its foot at each step: kinds/life/herb/draw.wgsl herb_strokes, each at its largest. */
export function strokesReachM({ words }: Made): number[] {
  const f = new Float32Array(words.buffer, words.byteOffset, words.length);
  return STROKES.map((n, step) => {
    let most = 0;
    for (let form = 0; form < FORMS; form++) for (let i = 0; i < n; i++) {
      const o = PUTS + (form * STROKES[0] + i) * STROKE_WORDS, b = words[o + 1]!, last = words[o + 3]!, sized = HEAD + 2 * STUFFS * (form * STROKES.length + step) + (last & 3);
      const at = [...unpackHalf2(words[o]!), unpackHalf2(b)[0]!], areaM2 = ((last >>> 2) & 63) / 63 * Math.max(f[sized]!, f[sized + STUFFS]!) * (n < ALONE ? Math.sqrt(3) : 1);
      if (!areaM2) continue;
      const slender = Math.min(told(b >>> 16 & 255, THIN_BITS), Math.max(NO_WIDER, told(b >>> 24 & 127, LONG) ** 2 / (2 * areaM2)));
      most = Math.max(most, Math.hypot(...at) + Math.sqrt(2 * slender * areaM2) / 2);
    }
    return most;
  });
}

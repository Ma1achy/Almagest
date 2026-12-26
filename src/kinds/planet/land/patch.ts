import { CELLS, direction, nodeAt, texelM } from '../../../core/cube';
import { growing, type LivingSheet } from '../living/relief';
import { steep } from './page';
import { gatherFor, listOf, matter, sheet, type Matter, type World } from './relief';
import type { PageJob } from './work';

export type Patch = ReturnType<typeof samplePatch>;

export function samplePatch(w: World, { face, level, i, j }: PageJob, side: number) {
  const count = (side + 1) ** 2, texel = texelM(w.radiusM, level) * CELLS / side;
  const heightM = new Float64Array(count), names = listOf(w);
  const shares = new Float32Array(count * names.length);
  const warmthK = w.living && new Float32Array(count), rainMYear = w.living && new Float32Array(count);
  const waters = new Float32Array(count);
  const soil: Matter = { share: new Float64Array(names.length), loose: 0, cover: [0, 0, 0, 0] };
  let lowM = Infinity, highM = -Infinity;
  gatherFor(w, face, level, i * CELLS - 1, j * CELLS - 1, CELLS + 2);
  for (let y = 0, n = 0; y <= side; y++) for (let x = 0; x <= side; x++, n++) {
    const a = i * CELLS + x * CELLS / side, b = j * CELLS + y * CELLS / side;
    const up = direction(face, nodeAt(level, a), nodeAt(level, b));
    const page = sheet(w, face, level, a - 1, b - 1, 3, 3);
    const rise = steep(w, face, level, page, 1, 1);
    const h = heightM[n] = page.h[4]!;
    lowM = Math.min(lowM, h);
    highM = Math.max(highM, h);
    matter(w, up, page, 4, rise, texel, soil);
    shares.set(soil.share, n * names.length);
    waters[n] = soil.water ?? 0;
    if (w.living && warmthK && rainMYear) {
      const climate = growing(w.living, up, page as LivingSheet, 4, rise, texel);
      warmthK[n] = climate.T;
      rainMYear[n] = climate.R;
    }
  }
  return { heightM, lowM, highM, names, shares, waters, warmthK, rainMYear };
}

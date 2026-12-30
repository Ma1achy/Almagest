import { len, scale, unit } from '../../../core/math/vec';
import { succeeded } from '../../../core/result';
import type { WorldHost } from '../level/open-world';
import { Shape } from './scene';
import { groundMarks } from './surface/marks.dev';

export function soundMarks(host: WorldHost) {
  return groundMarks(host, 'sound', (sound, ground, out) => {
    const { centreM, radiusM, reachM, areaM2, metresPerUnit, frame } = ground;
    const sources = sound.sources({ direction: unit(centreM), heightM: len(centreM) - radiusM, cellM: Math.sqrt(areaM2), worldRadiusM: radiusM, areaM2 }, reachM, 1);
    if (!sources.ok) return sources;
    for (const source of sources.value) out.mark(frame, ...scale(source.atM, 1 / metresPerUnit), 0xff21c4ff, 6, 2, Shape.cross);
    return succeeded(undefined);
  });
}

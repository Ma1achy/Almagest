import { scale, sub } from '../../../core/math/vec';
import { succeeded } from '../../../core/result';
import type { WorldHost } from '../level/open-world';
import { Shape } from './scene';
import { groundMarks } from './surface/marks.dev';

export function contactMarks(host: WorldHost) {
  return groundMarks(host, 'contact', (contact, { eyeM, centreM, metresPerUnit, frame }, out) => {
    const touch = contact.sweep(eyeM, sub(centreM, eyeM), 0);
    if (!touch.ok) return touch;
    if (touch.value) {
      const at = scale(touch.value.atM, 1 / metresPerUnit);
      out.line(frame, scale(eyeM, 1 / metresPerUnit), at, 0xff5656ff);
      out.mark(frame, ...at, 0xff5656ff, 6, 2, Shape.cross);
    }
    return succeeded(undefined);
  });
}

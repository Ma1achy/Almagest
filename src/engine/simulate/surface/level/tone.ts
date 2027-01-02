import type { Made } from '../../../../makers/shared/records/things';
import { bounds, projection, type Surface } from '../measure';

export function conserveTone(full: Made, near: Surface, reduced: Made, other: Surface, stride: number, toneWord: number, side: number) {
  const { centreM, widthM } = bounds([near, other]);
  const constraints = [0, 1, 2].map(axis => {
    function weights(surface: Surface) {
      const out = new Float64Array(surface.p.length / 3);
      projection(side, centreM, widthM, axis).draw(surface, out);
      return out;
    }
    const source = weights(near), coefficients = weights(other);
    const squared = coefficients.reduce((sum, x) => sum + x * x, 0);
    return { source, coefficients, squared };
  });
  // source: Kaczmarz (1937), project vertex reflectances onto each view's integrated Lambert flux constraint.
  for (let shift = 0; shift < 24; shift += 8) {
    const value = (mesh: Made, i: number) => mesh.words[i * stride + toneWord]! >>> shift & 255;
    const tones = Float64Array.from({ length: other.p.length / 3 }, (_, i) => value(reduced, i));
    const equations = constraints.map(({ source, coefficients, squared }) => ({
      coefficients, squared, target: source.reduce((sum, x, i) => sum + x * value(full, i), 0),
    }));
    // source: eight sweeps measured against full skin tone in skin.test.ts at 256 pixels.
    for (let pass = 0; pass < 8; pass++) {
      for (const { coefficients, squared, target } of equations) {
        if (!squared) continue;
        const flux = coefficients.reduce((sum, x, i) => sum + x * tones[i]!, 0);
        const step = (target - flux) / squared;
        for (let i = 0; i < tones.length; i++) tones[i] = Math.min(255, Math.max(0, tones[i]! + step * coefficients[i]!));
      }
    }
    tones.forEach((tone, i) => {
      const at = i * stride + toneWord;
      reduced.words[at] = (reduced.words[at]! & ~(255 << shift)) | (Math.round(tone) << shift);
    });
  }
}

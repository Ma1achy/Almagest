import { expect, it } from 'vitest';
import { lensOpening, irisPower } from '../../../../../../src/engine/render/camera/lens/opening';
import { traceOpticalPath } from '../../../../../../src/engine/render/camera/lens/raytrace';
import { LENS_PRESCRIPTIONS } from '../../../../../../src/engine/render/camera/lens/tables';
import { reference } from './reference';
import { reversed } from '../../../../../../src/engine/render/camera/lens/reverse';
import { screens } from './scene';

it('recovers the same pupil coordinates, power and direction going backwards through every glass', () => {
  let accepted = 0;
  for (const lens of Object.values(LENS_PRESCRIPTIONS)) {
    const { paraxial, spectrum, iris, pupilRadiusMm } = lensOpening(lens, lens.fNumberRange[0]);
    for (const { context } of spectrum) {
      const reverse = reversed(context, paraxial.entrancePupilZMm);
      for (let i = -8; i <= 8; i++) {
        const x = i * pupilRadiusMm / 10;
        const hit = traceOpticalPath(context, x, 0, paraxial.entrancePupilZMm, 0.01, 0, 1);
        if (!(hit.weight * irisPower(iris, hit.irisUMm, hit.irisVMm, 0))) continue;
        const back = traceOpticalPath(reverse, hit.sensorXMm, hit.sensorYMm, context.sensorZMm, -hit.dirX, -hit.dirY, -hit.dirZ);
        expect(back.survived, lens.id).toBe(true);
        expect(back.sensorXMm).toBeCloseTo(x, 6);
        expect(back.dirX / back.dirZ).toBeCloseTo(0.01, 7);
        expect(back.weight).toBeCloseTo(hit.weight, 6);
        accepted++;
      }
    }
  }
  expect(accepted).toBeGreaterThan(400);
});

it('changes the transmitted direction when the mould height changes', () => {
  const lens = LENS_PRESCRIPTIONS['retrofocus-24']!;
  const plain = { ...lens, surfaces: lens.surfaces.map(s => ({ ...s, mouldRingAmplitudeUm: 0 })) };
  const shoot = (opening: ReturnType<typeof lensOpening>) =>
    traceOpticalPath(opening.spectrum[3]!.context, 4, 0, opening.paraxial.entrancePupilZMm, 0, 0, 1).dirX;
  expect(shoot(lensOpening(lens, 2))).not.toBeCloseTo(shoot(lensOpening(plain, 2)), 7);
});

it('samples a depth scene through the rear surface at seven wavelengths', async () => {
  const { rgb, passed } = await reference(LENS_PRESCRIPTIONS['double-gauss-50']!, 1.8, 1.5, 24, 14, 0.5, screens, 10);
  expect(Math.max(...rgb)).toBeGreaterThan(Math.max(...passed));
  expect(Math.min(...passed)).toBeGreaterThan(0);
  expect(Math.min(...rgb)).toBeGreaterThan(0);
}, 30000);

it('integrates the pixel area even when its central ray lands on a dark stripe', async () => {
  const lens = LENS_PRESCRIPTIONS['double-gauss-50']!;
  const stripe = { depthM: 2, light: (xMm: number) => Number(Math.abs(xMm) > 8) };
  const { rgb, passed } = await reference(lens, 5.6, 2, 1, 1, 2, [stripe], 24);
  expect(rgb[1]! / passed[1]!).toBeGreaterThan(0.9);
});

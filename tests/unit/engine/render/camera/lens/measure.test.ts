import { expect, it } from 'vitest';
import { sensorPitchMm } from '../../../../../../src/engine/render/camera/capture/focus';
import { stamp } from './tents';
import { sensorFootprint } from '../../../../../../src/engine/render/camera/lens/footprint';
import { lensOpening } from '../../../../../../src/engine/render/camera/lens/opening';
import { focusedSensorZMm } from '../../../../../../src/engine/render/camera/lens/paraxial';
import { fieldMapper } from '../../../../../../src/engine/render/camera/lens/ray-map';
import { LENS_PRESCRIPTIONS } from '../../../../../../src/engine/render/camera/lens/tables';

it('measures the edge against a dense trace', () => {
  const lens = LENS_PRESCRIPTIONS['double-gauss-50']!;
  const opening = lensOpening(lens, 1.8);
  const p = opening.paraxial;
  const z = focusedSensorZMm(lens.surfaces, p, 1.5);
  const plane = {
    travelMm: z - p.sensorZMm, exitDistanceMm: z - p.exitPupilZMm,
    imageScaleMm: p.effectiveFocalLengthMm, pitchMm: sensorPitchMm(50, 120),
  };
  const differences = [64, 128].map(grid => {
    const ratios = [0.95, 100].map(depthM => {
      const field = fieldMapper(opening, 1 / depthM, grid)(0, 0).map(band => sensorFootprint(band, plane));
      const data = stamp(field, 1, 32);
      const at = (x: number) => data[(32 * 65 + 32 + x) * 4 + 1]!;
      return Math.max(at(5), at(6), at(7), at(8)) / at(0);
    });
    return ratios[0]! - ratios[1]!;
  });
  expect(differences[1]).toBeGreaterThan(0);
  expect(differences[0]).toBeCloseTo(differences[1]!, 2);
});

it('measures the off-centre lamp at the camera host sampling pitch', () => {
  const lens = LENS_PRESCRIPTIONS['double-gauss-50']!;
  const opening = lensOpening(lens, 1.8);
  const p = opening.paraxial;
  const pitchMm = sensorPitchMm(50, 120);
  const rays = fieldMapper(opening, 1 / 180, 64)(0.5 * pitchMm / p.effectiveFocalLengthMm, -3.5 * pitchMm / p.effectiveFocalLengthMm);
  for (const focusM of [Infinity, 1.25]) {
    const z = focusedSensorZMm(lens.surfaces, p, focusM);
    const plane = {
      travelMm: z - p.sensorZMm, exitDistanceMm: z - p.exitPupilZMm,
      imageScaleMm: p.effectiveFocalLengthMm * (z - p.exitPupilZMm) / (p.sensorZMm - p.exitPupilZMm), pitchMm,
    };
    const field = rays.map(band => sensorFootprint(band, plane));
    const data = stamp(field, 1, 48);
    const red = data[(48 * 97 + 48 + 4) * 4]!;
    if (process.env.LENS_CHECK) console.log({ focusM, red });
    expect(red).toBeGreaterThan(0);
  }
});

import { picturePath } from '../../../../helpers/picture-path';
import { drawText, makeCanvas, writePng } from '../../film/png';
import { detectorCrop } from './detector-crop';
import { expect, it } from 'vitest';
import { stamp, stampRadius } from './tents';
import { sensorFootprint } from '../../../../../../src/engine/render/camera/lens/footprint';
import { fieldMapper } from '../../../../../../src/engine/render/camera/lens/ray-map';
import { lensOpening } from '../../../../../../src/engine/render/camera/lens/opening';
import { focusedSensorZMm } from '../../../../../../src/engine/render/camera/lens/paraxial';
import { pupilIntegral } from '../../../../../../src/engine/render/camera/lens/pupil-integral';
import { LENS_PRESCRIPTIONS } from '../../../../../../src/engine/render/camera/lens/tables';
import { lamps, lenses } from './bench';

type Image = ReturnType<typeof pupilIntegral>;
function difference(a: Image, b: Image) {
  let sum = 0;
  for (const y of new Set([...a.keys(), ...b.keys()])) {
    const left = a.get(y);
    const right = b.get(y);
    for (const x of new Set([...(left?.keys() ?? []), ...(right?.keys() ?? [])])) {
      for (const c of ['red', 'green', 'blue'] as const) {
        sum += Math.abs((left?.get(x)?.[c] ?? 0) - (right?.get(x)?.[c] ?? 0));
      }
    }
  }
  return sum / 3;
}

for (const [id, focusDistanceM] of lenses) {
  const lens = LENS_PRESCRIPTIONS[id]!;
  const [wide, limit] = lens.fNumberRange;
  for (const fNumber of new Set([wide, Math.min(2 * wide, limit)])) {
    for (const depthM of [0.6 * focusDistanceM, 10 * focusDistanceM]) {
      it.runIf(process.env.LENS_MESH)(id + ' f/' + fNumber + ' at ' + depthM + ' m', async () => {
        const opening = lensOpening(lens, fNumber);
        const p = opening.paraxial;
        const z = focusedSensorZMm(lens.surfaces, p, focusDistanceM);
        const exitDistanceMm = z - p.exitPupilZMm;
        const imageScaleMm = p.effectiveFocalLengthMm * exitDistanceMm / (p.sensorZMm - p.exitPupilZMm);
        const pitchMm = Math.abs(1 / depthM - 1 / focusDistanceM) * imageScaleMm * opening.pupilRadiusMm * 1e-3 / 20;
        const sheet = makeCanvas(1200, 1100);
        const label = id + ' F' + fNumber + '  ' + depthM.toFixed(2) + 'M';
        drawText(sheet, 'CHECK ' + label.toUpperCase() + '    DENSE                        WGSL', 10, 10, 2);
        for (const field of lamps) {
          const detector = {
            pitchMm, exitDistanceMm, imageScaleMm, travelMm: z - p.sensorZMm,
            centerXPx: -field * lens.sensorWidthMm / (2 * pitchMm), centerYPx: -field * lens.sensorHeightMm / (2 * pitchMm),
          };
          const point = { xPx: 0, yPx: 0, depthM };
          const sample = (side: number, geometric = true) => pupilIntegral(opening, detector, point, side, geometric);
          let previous = sample(64);
          let step = 1;
          let exact = previous;
          let side = 64;
          while (step >= 0.01 && side < 360) {
            side = Math.round(side * Math.SQRT2);
            exact = sample(side);
            step = difference(exact, previous);
            previous = exact;
            await new Promise<void>(resolve => setImmediate(resolve));
          }
          expect(exact.size).toBeGreaterThan(0);
          const coarse = difference(sample(16, false), exact);
          const fine = difference(sample(32, false), exact);
          const high = difference(sample(64, false), exact);
          const scale = pitchMm / p.effectiveFocalLengthMm;
          const rays = fieldMapper(opening, 1 / depthM, 32)(-detector.centerXPx * scale, -detector.centerYPx * scale);
          const cells = rays.map(band => sensorFootprint(band, detector));
          const radius = stampRadius(cells, 1);
          const tent = stamp(cells, 1, radius);
          let overlap = 0;
          for (const [y, row] of exact) {
            for (const [x, cell] of row) {
              if (Math.max(Math.abs(x), Math.abs(y)) > radius) continue;
              const i = 4 * ((y + radius) * (radius * 2 + 1) + x + radius);
              overlap += Math.min(tent[i]!, cell.red) + Math.min(tent[i + 1]!, cell.green) + Math.min(tent[i + 2]!, cell.blue);
            }
          }
          const tents = 2 - 2 * overlap / 3;
          const check = detectorCrop(lens, focusDistanceM, fNumber, depthM, detector, exact, sheet, lamps.indexOf(field));
          console.log(JSON.stringify({ id, fNumber, depthM, field, pitchMm, side, step, tents, coarse, fine, high, ...check }));
          expect(check.wgsl).toBeLessThan(0.15);
          expect(check.lost).toBeLessThan(0.01);
          expect(step).toBeLessThan(0.01);
          expect(fine).toBeLessThan(0.15);
        }
        const path = picturePath('CHECK-' + label.replaceAll(' ', '-') + '.png');
        if (path) writePng(path, sheet);
      }, 300000);
    }
  }
}

it('keeps the folded ring hollow and accounts for light crossing the film edge', () => {
  const lens = LENS_PRESCRIPTIONS['mirror-500']!;
  const opening = lensOpening(lens, 8);
  const p = opening.paraxial;
  const z = focusedSensorZMm(lens.surfaces, p, 14);
  const detector = { pitchMm: 0.05, travelMm: z - p.sensorZMm, exitDistanceMm: z - p.exitPupilZMm,
    imageScaleMm: p.effectiveFocalLengthMm, centerXPx: 0, centerYPx: 0 };
  const point = { xPx: 0, yPx: 0, depthM: 140 };
  const full = pupilIntegral(opening, detector, point, 32);
  const crop = pupilIntegral(opening, detector, point, 32, false, { width: 100, height: 100 });
  expect(full.get(0)?.has(0)).toBe(false);
  let total = 0;
  let retained = 0;
  for (const [y, row] of full) {
    for (const [x, cell] of row) {
      total += cell.green;
      if (x < 0 || y < 0 || x >= 100 || y >= 100) continue;
      const visible = crop.get(y)!.get(x)!.green;
      expect(visible).toBeCloseTo(cell.green, 8);
      retained += visible;
    }
  }
  expect(total).toBeCloseTo(1, 6);
  expect(retained).toBeGreaterThan(0.2);
  expect(retained).toBeLessThan(0.35);
});

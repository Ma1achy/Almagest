import { LENS_DESIGNS } from '../../../../../../src/engine/render/camera/capture/lenses';
import { prescriptionFromLensDesign } from '../../../../../../src/engine/render/camera/lens/prescription';
import { exposureMap } from '../../../../../../src/engine/render/camera/lens/defocus';
import { DEFAULT_VISIBLE_BANDS } from '../../../../../../src/engine/render/camera/capture/input';
import { spreadRadiusPx, stamp, stampRadius } from './tents';
import { sensorFootprint } from '../../../../../../src/engine/render/camera/lens/footprint';
import { expect, it } from 'vitest';
import { lensOpening } from '../../../../../../src/engine/render/camera/lens/opening';
import { focusedSensorZMm } from '../../../../../../src/engine/render/camera/lens/paraxial';
import { fieldMapper } from '../../../../../../src/engine/render/camera/lens/ray-map';
import { LENS_PRESCRIPTIONS } from '../../../../../../src/engine/render/camera/lens/tables';

it('records dispersion and clipping across the field at the physical stop', () => {
  for (const lens of Object.values(LENS_PRESCRIPTIONS)) {
    const opening = lensOpening(lens, lens.fNumberRange[0]);
    const p = opening.paraxial;
    const dz = focusedSensorZMm(lens.surfaces, p, 8.5) - p.sensorZMm;
    for (const f of [0, 0.5, 1]) {
      const bands = fieldMapper(opening, 0, 16)(f * lens.sensorWidthMm / (2 * p.effectiveFocalLengthMm),
        f * lens.sensorHeightMm / (2 * p.effectiveFocalLengthMm));
      const b = bands[3]!;
      const x = [...b.xMm].map((v, i) => v + dz * b.slopeX[i]!).filter((_, i) => b.power[i]);
      expect(Math.max(...x), lens.id).toBeGreaterThan(Math.min(...x));
      if (f === 0) {
        expect(x.length).toBeGreaterThan(0);
        expect(bands[0]!.slopeX).not.toEqual(bands.at(-1)!.slopeX);
      }
    }
  }
});

it('hands the same power from wave to geometry as the sensor moves', () => {
  const lens = LENS_PRESCRIPTIONS['double-gauss-50']!;
  const opening = lensOpening(lens, 16);
  const { sensorZMm, exitPupilZMm, effectiveFocalLengthMm } = opening.paraxial;
  const rays = fieldMapper(opening, 0, 32)(0, 0);
  const shares: number[] = [];
  for (const travelMm of [0, 0.5, 1, 2, 4, 8, 16]) {
    const plane = { travelMm, exitDistanceMm: sensorZMm + travelMm - exitPupilZMm, imageScaleMm: effectiveFocalLengthMm, pitchMm: 0.004 };
    const field = rays.map(band => sensorFootprint(band, plane));
    const radius = spreadRadiusPx(field);
    const data = stamp(field, Math.max(1, Math.ceil(radius / 12)), 12);
    shares.push(field[3]!.waveShare);
    for (let c = 0; c < 3; c++) {
      expect(data.reduce((sum, w, i) => sum + (i % 4 === c ? w : 0), 0)).toBeCloseTo(1, 5);
    }
  }
  expect(shares[0]).toBe(1);
  expect(shares.at(-1)).toBe(0);
});

it('integrates a stretched pupil cell across intervening pixels without grid holes', () => {
  const xPx = Float32Array.of(-2, 2, -2, 2);
  const yPx = Float32Array.of(-2, -2, 2, 2);
  const power = new Float32Array(4).fill(1);
  const field = [{ xPx, yPx, power, waveShare: 0, gridSize: 2, rgbWeight: [1, 1, 1] }];
  const radius = stampRadius(field, 1);
  expect(radius).toBe(4);
  const data = stamp(field, 1, radius);
  expect(data[40 * 4]).toBeCloseTo(1 / 64, 6);
});

it('reflects the centred optics but keeps the iris fixed in the camera', () => {
  const opening = lensOpening(LENS_PRESCRIPTIONS['double-gauss-50']!, 5.6);
  const right = fieldMapper(opening, 1, 16)(0.1, 0)[3]!;
  const left = fieldMapper(opening, 1, 16)(-0.1, 0)[3]!;
  let asymmetric = false;
  for (let i = 0; i < right.xMm.length; i++) {
    const reflected = i + 15 - 2 * (i % 16);
    expect(left.xMm[reflected]! + right.xMm[i]!).toBeCloseTo(0);
    if (left.power[reflected] !== right.power[i]) asymmetric = true;
  }
  expect(asymmetric).toBe(true);
});

it('reports an invalid sensor before sampling the vergence grid', () => {
  const lens = LENS_PRESCRIPTIONS['double-gauss-50']!;
  const settings = { width: 32, height: 24, stride: 32, focusDistanceM: 1.5, fNumber: 2, pixelScaleArcsec: 0, bands: DEFAULT_VISIBLE_BANDS };
  expect(exposureMap({ lens, settings, sources: [] })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(exposureMap({ lens: { ...lens, surfaces: [] }, settings, sources: [] })).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
});

it('keeps the optical record when the camera resolves a design', () => {
  for (const source of Object.values(LENS_PRESCRIPTIONS)) {
    const design = LENS_DESIGNS[source.id]!;
    const lens = prescriptionFromLensDesign(design);
    expect(lens.sensorWidthMm).toBe(source.sensorWidthMm);
    expect(lens.sensorHeightMm).toBe(source.sensorHeightMm);
    expect(lens.iris.seed).toBe(source.iris.seed);
    expect(lens.iris.bladeErrorFrac).toBe(source.iris.bladeErrorFrac);
    const changed = { ...design, condition: { ...design.condition, dustSeed: 42 } };
    expect(prescriptionFromLensDesign(changed).iris.seed).toBe(42);
  }
});

it('keeps the same rays and splats regardless of reported depth bounds', () => {
  const lens = LENS_PRESCRIPTIONS['double-gauss-50']!;
  const settings = { width: 13, height: 9, stride: 13, focusDistanceM: 1.5, pixelScaleArcsec: 1800, fNumber: 8, bands: DEFAULT_VISIBLE_BANDS };
  const all = exposureMap({ lens, settings, sources: [] });
  const needed = exposureMap({ lens, settings: { ...settings, nearestDepthM: 100 }, sources: [] });
  expect(all.ok && needed.ok).toBe(true);
  if (all.ok && needed.ok) {
    expect(needed.value.lines).toEqual(all.value.lines);
    expect(needed.value.splats.count).toBe(0);
    expect(needed.value.splats.data).toEqual(all.value.splats.data);
  }
  expect(exposureMap({ lens, settings: { ...settings, nearestDepthM: 0 }, sources: [] }))
    .toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});

it('gives light to the whole of a view that is wider than the lens can throw', () => {
  const settings = { width: 960, height: 600, stride: 960, focusDistanceM: 12, fNumber: 1.8, pixelScaleArcsec: 320.6, bands: DEFAULT_VISIBLE_BANDS };
  const map = exposureMap({ lens: LENS_PRESCRIPTIONS['petzval-85']!, settings, sources: [] });
  if (!map.ok) throw new Error(JSON.stringify(map.error));
  const { fields, rays, lines } = map.value, rows = lines.length / (fields * fields * rays);
  const light = Array.from({ length: fields * fields }, (_, node) => {
    let sum = 0;
    for (let i = 0; i < rays; i++) sum += lines[(node * rays + i) * rows + 7]!;
    return sum;
  });
  expect(Math.min(...light)).toBeGreaterThan(.05 * Math.max(...light));
});

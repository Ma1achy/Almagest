import { expect, it } from 'vitest';
import { DEFAULT_VISIBLE_BANDS, photonsPerM2SrS, STERADIANS_PER_ARCSEC2 } from '../../../../../src/engine/render/camera/capture/input';
import { effectiveCollectingAreaM2 } from '../../../../../src/engine/render/camera/capture/meter';
import { builtInInstrumentRecords } from '../../../../../src/engine/render/camera/capture/presets';
import type { InstrumentRecord } from '../../../../../src/engine/render/camera/capture/records';
import { photositeArcsec } from '../../../../../src/engine/render/camera/photosite';
import { GEAR } from '../../../../../src/observe/gear';
import { instrumentFromGear } from '../../../../../src/observe/scene';
import { present } from '../../../names/present';
import { runCameraWgslChain } from './wgsl-chain-run';

const WIDE = 160, MIDDLE = WIDE * (WIDE / 2) + WIDE / 2, EXPOSURE_S = .5;
const plain = { focus: false, lensAndStars: false, movement: false, flash: false, development: false } as const;
const still = (record: InstrumentRecord): InstrumentRecord => ({ ...record, exposure: { ...record.exposure, exposureS: EXPOSURE_S, stackCount: 1, program: 'M', freezeNoise: true } });
const phone = still(instrumentFromGear(GEAR.phone)), telescope = still(instrumentFromGear(GEAR.newton)), eye = present(builtInInstrumentRecords().eye ?? null);

/** Electrons of a green star in the whole picture, and the fullest photosite, where one pixel of the view holds all of its light. */
function counted(instrument: InstrumentRecord, wattsPerM2: number, pixelScaleArcsec: number) {
  const pixelSr = pixelScaleArcsec ** 2 * STERADIANS_PER_ARCSEC2, bands = DEFAULT_VISIBLE_BANDS, radiance = new Float32Array(WIDE * WIDE * bands.length);
  radiance[MIDDLE * bands.length + 1] = wattsPerM2 / pixelSr;
  const run = runCameraWgslChain({ width: WIDE, height: WIDE, bands, radiance, pixelScaleArcsec, seed: 1 }, instrument, plain);
  if (instrument.medium.kind !== 'digital') throw new Error('A sensor counts electrons');
  const photosites = pixelSr / (photositeArcsec(instrument.medium.pixelSizeUm, instrument.lens.focalLengthMm) ** 2 * STERADIANS_PER_ARCSEC2);
  let electrons = 0, most = 0;
  for (let i = 0; i < run.height * run.stride; i++) { const e = run.afterSensor[4 * i + 1]! * run.sensorConv[1]; electrons += e * photosites; most = Math.max(most, e); }
  const { medium, lens, pupil, exposure } = instrument, law = photonsPerM2SrS(wattsPerM2, bands[1]!.wavelengthUm) * effectiveCollectingAreaM2(lens, exposure.fNumber, pupil) * lens.transmission * medium.qeByBand[1]! * EXPOSURE_S;
  return { electrons, most, law };
}

it.each([['phone', phone], ['telescope', telescope]] as const)('counts the light of a star by area, glass and sensor in the %s, however fine the view is', (_, instrument) => {
  if (instrument.medium.kind !== 'digital') throw new Error('A sensor counts electrons');
  const photosite = photositeArcsec(instrument.medium.pixelSizeUm, instrument.lens.focalLengthMm), { law } = counted(instrument, 1e-15, photosite);
  // source: OURS, a star that fills a third of a photosite, far over the steps of the counter and under its end
  const watts = 1e-15 * .33 * instrument.medium.fullWellElectrons / law;
  for (const finer of [1, 1.5, 4, 20, 61]) {
    const got = counted(instrument, watts, photosite / finer);
    expect(got.electrons / got.law, `${finer} pixels to a photosite`).toBeGreaterThan(.97);
    expect(got.electrons / got.law, `${finer} pixels to a photosite`).toBeLessThan(1.03);
    expect(got.most / got.law, `${finer} pixels to a photosite`).toBeLessThan(1.03);
  }
});

it('lets no more of a star into the eye than comes, however fine the view is', () => {
  for (const pixelScaleArcsec of [60, 15, 4]) {
    const pixelSr = pixelScaleArcsec ** 2 * STERADIANS_PER_ARCSEC2, bands = DEFAULT_VISIBLE_BANDS, radiance = new Float32Array(WIDE * WIDE * bands.length);
    radiance[MIDDLE * bands.length + 1] = 1e-9 / pixelSr;
    const run = (lensAndStars: boolean) => {
      const { afterOptics } = runCameraWgslChain({ width: WIDE, height: WIDE, bands, radiance, pixelScaleArcsec, seed: 1 }, eye, { ...plain, lensAndStars });
      let sum = 0;
      for (let i = 1; i < afterOptics.length; i += 4) sum += afterOptics[i]!;
      return sum;
    };
    const share = run(true) / run(false);
    expect(share, `${pixelScaleArcsec} seconds of arc`).toBeLessThan(1.02);
    expect(share, `${pixelScaleArcsec} seconds of arc`).toBeGreaterThan(.3);
  }
});

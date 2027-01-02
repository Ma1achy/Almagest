import { describe, expect, it } from 'vitest';
import { builtInInstrumentRecords } from '../../../../../../src/engine/render/camera/capture/presets';
import type { InstrumentRecord } from '../../../../../../src/engine/render/camera/capture/records';
import { METER_WORDS, readMeter } from '../../../../../../src/engine/render/camera/meter/histogram';
import { asExposed, cameraFollows, type CameraNow } from '../../../../../../src/engine/render/camera/meter/programme';

const phone = builtInInstrumentRecords().phone!;
const camera = builtInInstrumentRecords().camera50!, aperture = { ...camera, exposure: { ...camera.exposure, program: 'Av' as const, fNumber: 5.6 } };

function followed(instrument: InstrumentRecord, light: (momentS: number) => { readonly meteredCdM2: number; readonly subjectM: number }, seconds: number): readonly CameraNow[] {
  const all: CameraNow[] = [];
  for (let k = 0; k <= seconds * 60; k++) all.push(cameraFollows(instrument, all.at(-1), light(k / 60), k / 60));
  return all;
}
const greyOf = ({ exposureS, fNumber, iso }: CameraNow) => (12.5 * fNumber * fNumber) / (iso * exposureS);

describe('a camera on its own programme', () => {
  it('reads light and the distance of the subject from the picture\'s own meter', () => {
    const words = new Uint32Array(METER_WORDS), bin = Math.floor((Math.log2(100) + 16) * (255 / 32));
    words[bin] = 1000; words[256] = 1000; words[260 + Math.floor(2 * (Math.log2(3) + 6))] = 50;
    const reading = readMeter(words, 1000);
    for (const seen of [reading.meanCdM2, reading.usualCdM2, reading.meteredCdM2]) { expect(seen).toBeGreaterThan(90); expect(seen).toBeLessThan(110); }
    expect(reading.subjectM).toBeGreaterThan(2);
    expect(reading.subjectM).toBeLessThan(4);
  });

  it('follows the light in part of a second within the limits of its parts', () => {
    const all = followed(phone, t => ({ meteredCdM2: t < 1 ? 5 : 2500, subjectM: 10 }), 6);
    expect(greyOf(all[59]!)).toBeCloseTo(5, 0);
    expect(greyOf(all[75]!)).toBeLessThan(1500);
    expect(greyOf(all.at(-1)!) / 2500).toBeGreaterThan(0.8);
    expect(greyOf(all.at(-1)!) / 2500).toBeLessThan(1.25);
    const dark = followed(phone, () => ({ meteredCdM2: 1e-4, subjectM: 10 }), 1).at(-1)!;
    expect(dark.iso).toBeLessThanOrEqual(6400);
    expect(dark.exposureS).toBeLessThanOrEqual(30);
    expect(followed(aperture, () => ({ meteredCdM2: 300, subjectM: 10 }), 1).at(-1)!.fNumber).toBeCloseTo(5.6, 9);
  });

  it('pulls its focus to the subject, holds it while the subject stays sharp, and leaves a hand set camera alone', () => {
    const all = followed(phone, t => ({ meteredCdM2: 100, subjectM: t < 1 ? 20 : 0.3 }), 3);
    expect(all[63]!.focusDistanceM).toBeGreaterThan(0.5);
    expect(all.at(-1)!.focusDistanceM).toBeCloseTo(0.3, 1);
    const held = followed(phone, t => ({ meteredCdM2: 100, subjectM: t < 1 ? 20 : 21 }), 2);
    expect(held.at(-1)!.focusDistanceM).toBe(held[0]!.focusDistanceM);
    const byHand = { ...camera, exposure: { ...camera.exposure, program: 'M' as const } }, now = cameraFollows(byHand, undefined, { meteredCdM2: 9000, subjectM: 1 }, 0);
    expect(asExposed(byHand, now).exposure.exposureS).toBe(byHand.exposure.exposureS);
  });
});

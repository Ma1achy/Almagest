import { assert, expect, it } from 'vitest';
import { photopicBands } from '../../../../../src/core/physics/light/colour/luminance';
import { steps, seconds } from '../../../../../src/universe/time/clock';
import { FLASH } from '../../../../../src/engine/simulate/light/flash';
import { carriedSource } from '../../../../../src/engine/simulate/light/carried';
import { carriedLampGives } from '../../../../../src/engine/simulate/light/photometry';
import { bandFromUm, directionalIntensityWPerSr, LIGHT_SPEED_M_S, sourcesForPlace, TWELVE_BANDS } from '../../../../../src/makers/shared/light';

function brightness(lamp: Parameters<typeof carriedLampGives>[0], onAxis = false) {
  const stepUm = photopicBands[1]!.um - photopicBands[0]!.um;
  let sum = 0;
  for (const { um, weight } of photopicBands) {
    const band = bandFromUm(um - stepUm / 2, um + stepUm / 2);
    assert.isTrue(band.ok);
    const light = carriedLampGives(lamp, 0n, band.value);
    assert.isTrue(light.ok);
    sum += weight * (onAxis ? directionalIntensityWPerSr(light.value, [0, 0, 1]) : light.value.totalWatts) / stepUm;
  }
  return sum;
}

it('recovers rated lumens at both colour temperatures and the flash guide number on axis', () => {
  for (const kelvin of [2700, 6500]) {
    expect(brightness({ torch: { degrees: 30, lumens: 900, kelvin } }) / 900).toBeCloseTo(1, 3);
  }
  for (const flashShutterS of [1 / 30, 1 / 250])
    expect(brightness({ flashShutterS }, true) * flashShutterS / FLASH.candelaS).toBeCloseTo(1, 3);
  const laser = { torch: { degrees: 1, watts: .01, um: .55 } };
  expect(carriedLampGives(laser, 0n, TWELVE_BANDS[7]!)).toMatchObject({ ok: true, value: { status: 'dark' } });
  expect(carriedLampGives(laser, 0n, TWELVE_BANDS[5]!)).toMatchObject({ ok: true, value: { totalWatts: .01 } });
  expect(carriedLampGives({ torch: { degrees: 30, lumens: 900, kelvin: -1 } }, 0n, TWELVE_BANDS[5]!).ok).toBe(false);
});

it('keeps the flash exposure when a dated camera pulse travels straight and via a rock', () => {
  const body = '10/14/-56/9/0>8/12/3/0/17>A1';
  const camera = carriedSource(body + '>thing camera', [0, 0, LIGHT_SPEED_M_S], [0, 0, -1], { flashPeak: 0n });
  const band = TWELVE_BANDS[5]!;
  const rock = { id: body + '>ground 0/9/14/501', positionAt: [0, 0, -LIGHT_SPEED_M_S] as const,
    address: 'sample:ground:basalt', crossSectionAreaM2: 1 };
  const see = (s: number) => {
    const reading = sourcesForPlace({ band, observerPositionM: [0, 0, 0], moment: steps(s), candidates: [camera], reflectors: [rock] });
    assert.isTrue(reading.ok);
    return reading.value.strong;
  };
  const peak = see(1)[0]!;
  const average = carriedLampGives({ flashShutterS: FLASH.seconds }, 0n, band);
  assert.isTrue(average.ok);
  const halfS = seconds(camera.dated!.end - camera.dated!.peak);
  const exposure = peak.irradianceWm2 * LIGHT_SPEED_M_S ** 2 * halfS;
  expect(exposure / (directionalIntensityWPerSr(average.value, [0, 0, 1]) * FLASH.seconds)).toBeCloseTo(1, 10);
  expect(see(2)).toEqual([]);
  expect(see(3)[0]!.viaReflector).toBe(rock.id);
});

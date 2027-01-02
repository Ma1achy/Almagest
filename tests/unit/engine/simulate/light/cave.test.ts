import { assert, expect, it } from 'vitest';
import { childFrame, positionAt, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { parsecM } from '../../../../../src/core/physics/constants';
import { contactShade } from '../../../../../src/engine/simulate/light/contact-shade';
import { carriedSource } from '../../../../../src/engine/simulate/light/carried';
import { TWELVE_BANDS, sourcesForPlace, type AirWindowsRecord } from '../../../../../src/makers/shared/light';

const id = '10/14/-56/9/0>8/12/3/0/17>A1>thing torch';
const rock = '10/14/-56/9/0>8/12/3/0/17>A1>ground 0/9/14/501';
const frame = childFrame(universeFrame(), { id: rock, kind: 'body', unitPc: 1 / parsecM });
const eye = positionAt(frame, [9, 0, 0]);
const air: AirWindowsRecord = { kind: 'air-windows', address: rock, areaM2: 1, surfacePressurePa: 101325, gravityMS2: 9.81,
  observerAltitudeM: 0, temperatureK: 290, gases: { o2: .2 }, wetSurface: false, dustDepthV: 1 };

it('lights a cave by one carried torch, casting from the wall at the bounce and through both lengths of haze', () => {
  const torch = carriedSource(id, [0, 0, 1], [0, 0, 1], { torch: { degrees: 30, lumens: 900, kelvin: 4500 } });
  const via = { id: rock, address: 'sample:ground:basalt', positionAt: [0, 0, 5] as const,
    crossSectionAreaM2: 1, surfaceNormal: [0, 0, -1] as const };
  const query = { band: TWELVE_BANDS[5]!, observerPositionM: [0, 0, 0] as const, moment: 0n, candidates: [torch],
    sample: { pixelRad: .01, normal: [0, 0, 1] as const, toEye: [0, 1, 0] as const, asymmetryG: 0 },
    reflectors: [via], observerBodyCenterM: [0, 0, -6e6] as const };
  const result = sourcesForPlace(query);
  assert.isTrue(result.ok);
  expect(result.value.strong).toHaveLength(1);
  expect(result.value.strong[0]!.isEcho).toBe(true);
  expect(result.value.lamps!.beams[0]!.surfaceWm2).toBeGreaterThan(0);
  const hazy = sourcesForPlace({ ...query, airAbove: air });
  assert.isTrue(hazy.ok);
  const transmission = hazy.value.strong[0]!.airTransmittance;
  expect(transmission).toBeGreaterThan(.99);
  expect(transmission).toBeLessThan(1);
  const leg = (z: number) => sourcesForPlace({ ...query, airAbove: { ...air, observerAltitudeM: 5 }, observerPositionM: [0, 0, 5],
    candidates: [{ ...torch, positionAt: [0, 0, z] }], reflectors: [] });
  const a = leg(0), b = leg(1);
  assert.isTrue(a.ok && b.ok);
  if (a.ok && b.ok) expect(transmission).toBeCloseTo(a.value.strong[0]!.airTransmittance * b.value.strong[0]!.airTransmittance, 12);
  const contact = contactShade({ cast: ({ from }) => from.offset[2] === 5 ? { state: 'hit', what: 'wall' } : { state: 'free' } }, eye, 10);
  const blocked = sourcesForPlace({ ...query, contact });
  assert.isTrue(blocked.ok);
  expect(blocked.value.hidden.some(h => h.hiddenBehind === 'wall' && h.isEcho)).toBe(true);
  expect(blocked.value.totalIrradianceWm2).toBe(0);
  const unknown = contactShade({ cast: () => ({ state: 'unmade' }) }, eye, 10);
  expect(sourcesForPlace({ ...query, contact: unknown })).toMatchObject({ ok: false, error: { kind: 'unknown-target' } });
});

it('keeps the slant through a complete atmospheric column for a distant lamp', () => {
  const band = TWELVE_BANDS[5]!;
  const observerPositionM = [0, 0, 6e6] as const;
  const lamp = { id, positionAt: [8e10, 0, 6e10 + 6e6] as const, address: 'sample:star:7' };
  const query = { band, observerPositionM, moment: 0n, candidates: [lamp], observerNormal: [0, 0, 1] as const, airAbove: air };
  const column = sourcesForPlace(query);
  const local = sourcesForPlace({ ...query, observerBodyCenterM: [0, 0, 0] });
  assert.isTrue(column.ok);
  assert.isTrue(local.ok);
  expect(local.value.strong[0]!.airTransmittance).toBeCloseTo(column.value.strong[0]!.airTransmittance, 10);
});

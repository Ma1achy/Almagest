import { assert, expect, it } from 'vitest';
import { seconds, steps } from '../../../../../src/universe/time/clock';
import { LIGHT_SPEED_M_S as c, TWELVE_BANDS, sourcesForPlace, telescopeFeed, type EchoReflector } from '../../../../../src/makers/shared/light';

const band = TWELVE_BANDS[5]!;
const at = (time: bigint) => [c * (10 + seconds(time) / 2), 0, 0] as const;
const query = { moment: steps(10), band, observerPositionM: [0, 0, 0] as const };
const source = { id: 'sun', address: 'sample:star:7', positionAt: [0, 10 * c, 0] as const };

it('moves the entire filter, including the photon energy bounds, into the source frame', () => {
  const telescope = telescopeFeed(source.address, 1e22, 2, 2, 0n, band);
  assert.isTrue(telescope.ok);
  expect(telescope.value.restBand.nuLoHz).toBe(band.nuLoHz * 3);
  expect(telescope.value.restBand.evHi).toBeCloseTo(band.evHi * 3, 9);
});

it('meets both a moving surface and a moving cloud at the same light cone as direct emission', () => {
  const direct = sourcesForPlace({ ...query, candidates: [{ ...source, positionAt: at }] });
  assert.isTrue(direct.ok);
  expect(direct.value.strong[0]!.lightDelayS).toBeCloseTo(10, 7);
  expect(direct.value.strong[0]!.frequencyRatio).toBeCloseTo(1 / Math.sqrt(3), 6);
  for (const [mode, address] of [['reflect', 'sample:ground:basalt'], ['scatter', 'sample:dust']] as const) {
    const reflector: EchoReflector = { id: mode, address, mode, positionAt: at, crossSectionAreaM2: 1e15 };
    const r = sourcesForPlace({ ...query, candidates: [source], reflectors: [reflector] });
    assert.isTrue(r.ok);
    const echo = r.value.strong.find(s => s.isEcho)!;
    expect(echo.distanceM / c).toBeCloseTo(10, 7);
    expect(echo.lightDelayS).toBeCloseTo(10 + 10 * Math.SQRT2, 7);
    expect(seconds(echo.emittedMoment)).toBeCloseTo(-10 * Math.SQRT2, 7);
    expect(echo.frequencyRatio).toBeCloseTo((1 - .5 / Math.SQRT2) / 1.5, 6);
  }
});

it('reports a source outside the light cone instead of hanging or emitting a NaN', () => {
  const positionAt = (time: bigint) => [c * (11 - seconds(time)), 0, 0] as const;
  expect(sourcesForPlace({ ...query, candidates: [{ ...source, positionAt }] })).toMatchObject({
    ok: false, error: { kind: 'unphysical-parameter' },
  });
});

it('accounts for the speed of the receiver, and names an unsupported shifted edge', () => {
  const moving = { ...query, observerVelocityMS: [0, c / 2, 0] as const, candidates: [source] };
  const direct = sourcesForPlace(moving);
  assert.isTrue(direct.ok);
  expect(direct.value.strong[0]!.frequencyRatio).toBeCloseTo(Math.sqrt(3), 8);
  expect(sourcesForPlace({ ...moving, band: TWELVE_BANDS[11]! })).toMatchObject({
    ok: false, error: { kind: 'band-out-of-domain' },
  });
});

it('accounts for a shadow on the way to a cloud even when the observer sees the cloud', () => {
  const reflector: EchoReflector = { id: 'cloud', address: 'sample:dust', mode: 'scatter', positionAt: [10 * c, 0, 0], crossSectionAreaM2: 1e15 };
  const blocker = { id: 'shield', address: 'sample:ground:basalt', positionAt: [5 * c, 5 * c, 0] as const, radiusM: c };
  const reading = sourcesForPlace({ ...query, candidates: [source, blocker], reflectors: [reflector] });
  assert.isTrue(reading.ok);
  expect(reading.value.hidden).toContainEqual(expect.objectContaining({
    id: 'sun->cloud', visibleShare: 0, hiddenBehind: 'shield', irradianceWm2: 0,
  }));
});

it('sends reflected light only from the lit face of a surface', () => {
  const via: EchoReflector = { id: 'rock', mode: 'reflect', address: 'sample:ground:basalt', positionAt: [0, 5 * c, 0], crossSectionAreaM2: 1e15 };
  const reading = sourcesForPlace({ ...query, candidates: [source], reflectors: [via] });
  assert.isTrue(reading.ok);
  expect(reading.value.strong.some(r => r.isEcho)).toBe(false);
});

it('uses the dust phase curve to favour forward over backward scattering at equal distances', () => {
  const flux = (x: number) => {
    const via: EchoReflector = { id: 'dust', mode: 'scatter', address: 'sample:dust', positionAt: [10 * c, 0, 0], crossSectionAreaM2: 1e15 };
    const reading = sourcesForPlace({ ...query, candidates: [{ ...source, positionAt: [x * c, 0, 0] }], reflectors: [via] });
    assert.isTrue(reading.ok);
    return reading.value.strong.find(s => s.isEcho)!.irradianceWm2;
  };
  expect(flux(15)).toBeGreaterThan(flux(5));
});

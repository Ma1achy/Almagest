import { expect, it } from 'vitest';
import { insideAtDepth, SOLAR_SYSTEM_PRESETS, solveInside } from '../../../../../src/makers/cosmos/interiors/face';

it('measures local radial depth from the oblate surface and preserves shell depth by default', () => {
  const solved = solveInside(SOLAR_SYSTEM_PRESETS.jupiter!);
  expect(solved.ok).toBe(true);
  if (!solved.ok) return;
  const profile = solved.value;
  const { equatorialRadiusM, polarRadiusM, meanRadiusM } = profile.shape;
  expect(equatorialRadiusM).toBeGreaterThan(polarRadiusM);
  const polar = { direction: [0, 0, 1] as const, datum: 'local-surface' as const };
  const equator = { direction: [1, 0, 0] as const, datum: 'local-surface' as const };
  expect(insideAtDepth(profile, 0, polar)).toMatchObject({ ok: true, value: { radiusFromCenterM: polarRadiusM, sameAllRound: false } });
  expect(insideAtDepth(profile, 0, equator)).toMatchObject({ ok: true, value: { radiusFromCenterM: equatorialRadiusM } });
  expect(insideAtDepth(profile, 0)).toMatchObject({ ok: true, value: { radiusFromCenterM: meanRadiusM, sameAllRound: true } });
  expect(insideAtDepth(profile, polarRadiusM + 1, polar)).toMatchObject({ ok: false, error: { kind: 'depth-outside-body' } });
  const middle = insideAtDepth(profile, meanRadiusM / 2);
  expect(middle.ok).toBe(true);
  if (!middle.ok) return;
  expect(insideAtDepth(profile, polarRadiusM / 2, polar)).toMatchObject({
    ok: true, value: { pressurePa: middle.value.pressurePa },
  });
});

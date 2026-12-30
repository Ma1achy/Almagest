import { expect, it } from 'vitest';
import { channelAt, type ChannelPlace } from '../../../../../../src/makers/land/waters/channel/reading';
import { bedOfSlope } from '../../../../../../src/makers/land/waters/channel/banks-of-slope';
import { unit } from '../../../../../../src/makers/land/terrain/noise';
import type { InlandWaters } from '../../../../../../src/makers/land/waters/rivers/inland';

const radiusM = 3_000_000;
const world = (seed: number): { inland: InlandWaters; place: (acrossM: number, groundM: number) => ChannelPlace } => {
  const slope = 0.0003 * 1.7 ** seed, longM = 2000, turn = longM / radiusM, discharge = 3 * 2 ** seed;
  const rivers = Float32Array.from([1, 0, 0, Math.cos(turn), Math.sin(turn), 0, longM * slope, 0, discharge, discharge]);
  return {
    inland: { seed, radiusM, rivers },
    place: (acrossM, groundM) => ({
      dir: unit([radiusM, 1000, acrossM]), footprintM: 100_000, groundM,
      gravityMS2: 1.35 + seed, warmthK: seed % 3 ? 285 : 94, liquidDensityKgM3: seed % 3 ? 999 : 450,
    }),
  };
};

it('answers for ten worlds from their own flow, fall, pull and liquid', () => {
  const rows: string[] = [];
  for (let seed = 0; seed < 10; seed++) {
    const { inland, place } = world(seed);
    const one = channelAt(inland, place(5, 0.05))!, other = channelAt(inland, place(-5, 500))!;
    for (const v of [one.widthM, one.depthM, one.speedMS, one.d84M, one.middleStoneM, one.movedStoneM]) expect(v).toBeGreaterThan(0);
    expect(one.widthM * one.depthM * one.speedMS).toBeCloseTo(one.dischargeM3S, 3);
    expect(Math.sign(one.acrossM)).toBe(-Math.sign(other.acrossM));
    expect(other.wetness).toBe(0);
    rows.push(`${seed}: slope ${one.slope.toExponential(2)} q ${one.dischargeM3S} wide ${one.widthM.toFixed(1)} deep ${one.depthM.toFixed(2)} speed ${one.speedMS.toFixed(2)} d84 ${one.d84M.toFixed(3)} moves ${one.movedStoneM.toFixed(3)} ${one.bed}${one.braided ? ' braided' : ''}`);
  }
  console.log(rows.join('\n'));
});

it('passes from one bed record to the next without a step', () => {
  for (let s = 1e-4; s < 0.2; s *= 1.02) {
    const a = bedOfSlope(s), b = bedOfSlope(s * 1.02);
    expect(Math.abs(b.d84M / a.d84M - 1)).toBeLessThan(0.05);
    expect(Math.abs(b.bankM - a.bankM)).toBeLessThan(0.05);
  }
});

it('has no channel on a world with no rivers', () => {
  expect(channelAt({ seed: 1, radiusM }, world(1).place(0, 0))).toBeUndefined();
});

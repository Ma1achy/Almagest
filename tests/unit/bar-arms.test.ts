/** `barEnds` arms (ADR 0121): an arm leaves a bar's end square to the bar, then winds on. */
import { describe, expect, it } from 'vitest';
import { BAR_TIP_R, barLenOf } from '../../src/core/params';
import { presetParams } from '../../src/core/presets';
import { armPhaseCpu } from '../../src/model/curves';
import { makeVariation } from '../../src/model/variation';
import { META } from './support/vectors';

/** the angle between arm 0 and the bar (radial at the bar's end) where the arm starts, degrees */
function startAngle(seed: number, barEnds: number) {
  const P = presetParams('Barred spiral', seed, { barEnds, barAuto: 1, armsAuto: 1 });
  const V = makeVariation(P, META);
  // the arms start at the bar's hooked tip (ADR 0129)
  const r0 = Math.max(0.2, barLenOf(P)) * (barEnds > 0 ? BAR_TIP_R : 1);
  const h = 1e-4;
  const dth = (armPhaseCpu(P, V, r0 * (1 + h), 0) - armPhaseCpu(P, V, r0, 0)) / Math.log(1 + h);
  return (Math.atan(1 / dth) * 180) / Math.PI;
}

describe('barEnds arms', () => {
  it('leave the bar within 15° of square, where tangent-pitch arms are further off', () => {
    let worstOn = 0;
    let meanOff = 0;
    let n = 0;
    for (let seed = 1; seed <= 60; seed++) {
      // the angle of the arm's direction from the tangent: 0 is square to the bar
      worstOn = Math.max(worstOn, startAngle(seed, 1));
      meanOff += startAngle(seed, 0);
      n++;
    }
    expect(worstOn).toBeLessThan(15);
    expect(meanOff / n).toBeGreaterThan(worstOn);
  });

  it('wind on at the arm pitch farther out, and keep two arms near opposite', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const P = presetParams('Barred spiral', seed, { barEnds: 1, barAuto: 1, armsAuto: 1 });
      if (P.arms !== 2) continue;
      const V = makeVariation(P, META);
      const d = ((armPhaseCpu(P, V, 2, 1) - armPhaseCpu(P, V, 2, 0)) * 180) / Math.PI;
      const o = Math.abs(((((d + 180) % 360) + 360) % 360) - 180);
      expect(o).toBeLessThan(65);
      let last = -Infinity;
      for (let R = 0.3; R < 3; R += 0.05) {
        const ph = armPhaseCpu(P, V, R, 0);
        expect(ph).toBeGreaterThanOrEqual(last - 0.3);
        last = ph;
      }
    }
  });
});

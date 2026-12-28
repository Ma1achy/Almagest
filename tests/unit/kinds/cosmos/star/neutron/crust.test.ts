import { expect, it } from 'vitest';
import { heatOf } from '../../../../../../src/kinds/cosmos/star/neutron/crust';
import { COMPACTS, slipHeat, type Compact } from '../../../../../../src/universe/systems/stars/compact';

// The study's own checks of its heat maps (cloud/compact-look-2, tests/test_look2.py), 256 rows.
const star = COMPACTS['neutron-star-crust'].compact as Compact, rows = 256, plain = heatOf({ seed: 3, buried: star.buried!, fault: 0, rows });
const whole = (x: Float32Array) => { let t = 0, w = 0; x.forEach((v, i) => { const s = Math.sin(Math.PI * (Math.floor(i / (2 * rows)) + .5) / rows); t += v * s; w += s; }); return t / w; };
it('has cold lanes and hot islands', () => {
  const T = [...plain].map(v => v ** .25).sort((a, b) => a - b), at = (q: number) => T[Math.floor(q * (T.length - 1))]!;
  console.log('hot over cold', at(.97) / at(.03), 'span', at(1) / at(0), 'mean T4', whole(plain));
  expect(at(.97) / at(.03)).toBeGreaterThan(1.6); expect(at(1) / at(0)).toBeLessThan(4.5);
});
it('gives a glitch less heat than was ever seen: under 3 % of the star’s light', () => {
  const more = whole(heatOf({ seed: 3, buried: star.buried!, fault: slipHeat(10), rows })) / whole(plain) - 1;
  expect(slipHeat(10)).toBeCloseTo(.55, 6); expect(more).toBeGreaterThan(0); expect(more).toBeLessThan(.03);
});

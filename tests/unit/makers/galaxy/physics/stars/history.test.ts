import { expect, it } from 'vitest';
import { SCENARIO_BY_ID } from '../../../../../../src/makers/galaxy/presets/index';
import { galaxyInput, stellarBudget } from '../../../../../../src/makers/galaxy/physics/galaxy-model';
import { drawPool } from '../../../../../../src/makers/galaxy/catalogue/census-history-pool';
import { bakedPool, BAKED_STEP, FIELDS, HEAD, shapeAt, starHistory } from '../../../../../../src/makers/galaxy/physics/stars/star-history';

it('is baked from the census as it stands', () => {
  const live = drawPool(), baked = bakedPool();
  expect(baked.length).toBe(live.length);
  let worst = 0;
  live.forEach((v, i) => { worst = Math.max(worst, Math.abs(Math.min(32.767, v) - baked[i]!) / BAKED_STEP[i % FIELDS < HEAD ? 0 : 1]!); });
  expect(worst).toBeLessThan(.51);
});

it('gives each preset births and shapes from the census', () => {
  const t = performance.now(); starHistory(5e10, 2, .1); console.log('first ms', performance.now() - t);
  for (const id of ['milky_way', 'spiral', 'barred', 'flocculent', 'elliptical', 'lenticular', 'dwarf_irregular']) {
    const s = SCENARIO_BY_ID.get(id); if (!s) { console.log('no', id); continue; }
    const g = galaxyInput(s.params).phases, b = stellarBudget(s.params), sfr = g ? g.mH2 / g.depletion : 0, u = performance.now(), h = starHistory(b.stellarMass, sfr, b.bulgeFraction);
    const scale = (a: Float64Array) => (2 / Math.log(shapeAt(a, 1) / shapeAt(a, 3))).toFixed(2);
    console.log(id, 'M*', b.stellarMass.toExponential(2), 'sfr', sfr.toFixed(2), 'births', h.births.map(v => v.toFixed(2)).join(' '), 'scale', scale(h.middle), scale(h.old), 'galaxies', h.weight.toFixed(1), 'ms', (performance.now() - u).toFixed(1));
    h.births.forEach(v => { expect(v).toBeGreaterThan(0); expect(v).toBeLessThan(50); });
    for (const a of [h.middle, h.old]) {
      let light = 0;
      for (let x = .01; x < 12; x += .02) light += 2 * Math.PI * x * .02 * shapeAt(a, x);
      expect(light).toBeGreaterThan(.95); expect(light).toBeLessThan(1.1);
    }
  }
  const h = starHistory(5e10, 1.65, .31);
  // Milky Way: about steady over the last Gyr, and younger stars reach further out.
  h.births.forEach(v => expect(Math.abs(v - 1)).toBeLessThan(.4));
  expect(shapeAt(h.middle, 3) / shapeAt(h.middle, 1)).toBeGreaterThan(shapeAt(h.old, 3) / shapeAt(h.old, 1));
});

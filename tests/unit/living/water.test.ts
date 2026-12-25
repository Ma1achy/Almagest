import { expect, it } from 'vitest';
import { WORLDS } from '../../../src/photometric/body/living/record';
import { DEPTHS, KEPT, byGrains, byMolecules, byShore, depthAt, mirror, onLevel, optics, pigment, pure, solve, waterOf, type Water } from '../../../src/photometric/body/living/water';

const SEA: Water = { chl: 0.12, cdom: 0, silt: 0, chalk: 0 };
it('takes light as measured waters do', () => {
  // Solonenko and Mobley 2015 at 450, 500 and 550 nm, clear ocean and coast, as the old maker was held to them.
  for (const [w, list, most] of [[{ ...SEA, chl: 0.05 }, [[450, 0.0205], [500, 0.0275], [550, 0.062]], 1.35], [{ ...SEA, chl: 1.6, cdom: 0.06 }, [[450, 0.13], [500, 0.072], [550, 0.079]], 1.6]] as const) for (const [nm, a] of list) { const v = pure(nm) + pigment(nm, w.chl) + w.cdom * Math.exp(-0.014 * (nm - 440)); expect(v / a).toBeGreaterThan(0.6); expect(v / a).toBeLessThan(most); }
  expect(optics(SEA, 0.65).takes).toBeGreaterThan(8 * optics(SEA, 0.45).takes); expect(optics(SEA, 2).takes).toBeGreaterThan(1000); expect(pure(949) / pure(951)).toBeCloseTo(1, 1);
});
it('turns light whole', () => {
  let g = 0, m = 0; const n = 40000; for (let i = 0; i < n; i++) { const c = -1 + 2 * (i + 0.5) / n; g += byGrains(c) * 4 * Math.PI / n; m += byMolecules(c) * 4 * Math.PI / n; }
  expect(Math.abs(g + KEPT - 1)).toBeLessThan(0.03); expect(m).toBeCloseTo(1, 2); expect(mirror(1, 1.34)).toBeCloseTo((0.34 / 2.34) ** 2, 6); expect(mirror(0.5, 1 / 1.34)).toBe(1);
});
it('light falls off near the measured rate, and nothing is made', () => {
  const o = optics({ ...SEA, chl: 0.08 }, 0.4563), l = solve(o, 1, () => 0.05, 80, 0), k_ = o.takes + o.molecules + o.grains * (1 - KEPT), at = (m: number) => { const x = Math.sqrt(m / 80) * (DEPTHS - 1), i = Math.floor(x), f = x - i; return Math.exp(Math.log(onLevel(l, i, true)) * (1 - f) + Math.log(onLevel(l, i + 1, true)) * f) + Math.exp(-k_ * m); }, kd = Math.log(at(10) / at(40)) / 30;
  // Of the clearest seas, high sun, at 450 nm: .022 to .034 a metre.
  console.log('Kd', kd.toFixed(4), 'rounds', l.rounds); expect(kd).toBeGreaterThan(0.016); expect(kd).toBeLessThan(0.045); expect(kd).toBeGreaterThan(o.takes * 0.98);
  const p = { ...optics({ ...SEA, chl: 0.3 }, 0.53), takes: 0 }, q = solve(p, 1, () => 0, 20, 0), kp = p.molecules + p.grains * (1 - KEPT), net = (k: number) => onLevel(q, k, true) - onLevel(q, k, false) + Math.exp(-kp * depthAt(k, 20));
  expect(net(4) / net(14)).toBeCloseTo(1, 1); expect(onLevel(solve(o, 1, () => 0, 4, 0.5), 12, false)).toBeGreaterThan(5 * onLevel(solve(o, 1, () => 0, 4, 0), 12, false));
});
it('a world\'s sea follows from its own record, and coasts are greener and browner', () => {
  const open = waterOf(WORLDS.wet), dead = waterOf({ ...WORLDS.wet, gases: {} }), shore = byShore(open, 5, 0), mouth = byShore(open, 5, 1), clearest = (w: Water) => { let best = 0, least = 9; for (let um = 0.4; um < 0.7; um += 0.01) { const { takes, grains } = optics(w, um), k = takes + 0.05 * grains; if (k < least) { least = k; best = um; } } return best; };
  console.log('open', JSON.stringify(open), 'clearest at', [open, shore, mouth].map(w => clearest(w).toFixed(2)).join(' ')); expect(open.chl).toBeGreaterThan(0.05); expect(open.chl).toBeLessThan(0.5); expect(dead.chl).toBeLessThan(0.02);
  expect(clearest(open)).toBeLessThan(0.5); expect(clearest(shore)).toBeGreaterThan(clearest(open)); expect(clearest(mouth)).toBeGreaterThan(0.54);
});
it('is quick enough to be solved while a sun goes over', () => { const t = performance.now(); for (let i = 0; i < 24; i++) solve(optics(SEA, 0.45 + 0.01 * (i % 10)), 0.6 + 0.01 * i, () => 0.1, 200, 0.2); const ms = (performance.now() - t) / 24; console.log(ms.toFixed(1), 'ms each'); expect(ms).toBeLessThan(60); });

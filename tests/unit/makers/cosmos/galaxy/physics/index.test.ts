import { describe, expect, it } from 'vitest';
import data from '../../../../../../src/makers/cosmos/galaxy/physics/data/light/elements.json';
import { ALL_ELEMENTS, debris, dyingStar, elementIndex, layerMasses, layerWeights, mixture, nickelChain, perHydrogen, sourcesFrom } from '../../../../../../src/makers/cosmos/galaxy/physics/elements';

const sum = (x: ArrayLike<number>) => Array.from(x).reduce((a, b) => a + b, 0);
describe('elements from sources and layers', () => {
  it('is solar when every source is 1, and always sums to one', () => {
    const x = mixture({ cc: 1, ia: 1, agb: 1, r: 1 });
    expect(sum(x)).toBeCloseTo(1, 12);
    for (const e of ['C', 'O', 'Fe', 'Ca', 'Ni', 'Ba', 'Eu'] as const) expect(perHydrogen(x, e) / data.solarPerH[elementIndex(e)]!, e).toBeGreaterThan(0.93);
    for (const e of ['C', 'N', 'O', 'Fe', 'Ca', 'Ni', 'Ba', 'Eu'] as const) expect(perHydrogen(x, e) / data.solarPerH[elementIndex(e)]!, e).toBeLessThan(1.09);
    expect(sum(mixture({ cc: 0, ia: 0, agb: 0, r: 0 }))).toBeCloseTo(1, 12);
  });
  it('gives back the O/H and alpha/Fe it was asked for', () => {
    const x = mixture(sourcesFrom(-0.7, 0.2)), y = mixture(sourcesFrom(0, 0)), i = elementIndex('O'), f = elementIndex('Fe');
    expect(Math.log10(x[i]! / y[i]!)).toBeCloseTo(-0.7, 6);
    expect(Math.log10(x[i]! / y[i]! / (x[f]! / y[f]!))).toBeCloseTo(0.2, 6);
  });
  it('keeps every element when layers are mixed', () => {
    for (const kind of ['coreCollapse', 'chandra', 'light'] as const) {
      const m = layerMasses(kind, 18, false), all = sum(m), t = (kind === 'coreCollapse' ? data.coreCollapse : data.typeIa[kind]).massFraction, got = new Float64Array(ALL_ELEMENTS.length), n = 20000;
      for (let i = 0; i < n; i++) debris(kind, m, (i + 0.5) / n).forEach((v, e) => { got[e]! += v * all / n; });
      ALL_ELEMENTS.forEach((e, i) => { const want = m.reduce((a, q, l) => a + q * t[l]![i]!, 0); if (want > 1e-4) expect(got[i]! / want, `${kind} ${e}`).toBeCloseTo(1, 1); });
      expect(sum(layerWeights(m, 0.37))).toBeCloseTo(1, 12);
    }
  });
  it('turns nickel into cobalt into iron', () => {
    expect(nickelChain(0)).toEqual([1, 0, 0]);
    expect(nickelChain(20)[1]).toBeGreaterThan(0.75);
    expect(nickelChain(1000)[2]).toBeGreaterThan(0.999);
  });
  it('makes carbon stars near 3 and nitrogen-rich shells above 5 solar masses', () => {
    const a = dyingStar(3, 0), b = dyingStar(6, 0), c = dyingStar(1, 0);
    expect(a.C! / a.O!).toBeGreaterThan(1.5); expect(b.N! / b.O!).toBeGreaterThan(1); expect(c.C! / c.O!).toBeLessThan(0.6); expect(b.He!).toBeGreaterThan(c.He!);
  });
});

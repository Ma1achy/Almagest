import { expect, it } from 'vitest';
import { angularDistance, census, fieldPopulation, fieldTable } from '../../src/makers/galaxy/deep-field';

const filters = ['hst.acs.f814w', 'hst.acs.f606w', 'hst.acs.f435w'];
const table = fieldTable(filters, []);
const galaxies = Array.from({ length: fieldPopulation.length }, (_, i) => {
  const j = 16 + 8 * i;
  const r = table[j]!,
    g = table[j + 1]!,
    b = table[j + 2]!,
    re = table[j + 3]!,
    q = table[j + 4]!,
    n = table[j + 5]!,
    clumpy = table[j + 6]!,
    z = table[j + 7]!;
  return {
    m: 22.5 - 2.5 * Math.log10(g),
    colour: 2.5 * Math.log10(r / g),
    drop: b / g,
    re,
    q,
    n,
    clumpy,
    z,
  };
});
function quantile(xs: number[], p = 0.5) {
  return xs.sort((a, b) => a - b)[Math.floor(xs.length * p)]!;
}

it('keeps the five HDF magnitude bins and integrated reference flux independent of filter order', () => {
  const faint = galaxies.filter((g) => g.m >= 23.5 && g.m < 28.5);
  const density = table[2]! + table[6]! + table[10]!;
  expect((density * faint.length) / galaxies.length).toBeCloseTo(1313400, 0);
  for (const [i, target] of [0.04, 0.075, 0.14, 0.26, 0.485].entries()) {
    expect(faint.filter((g) => Math.floor(g.m - 23.5) === i).length / faint.length).toBeCloseTo(
      target,
      2,
    );
  }
  const mono = fieldTable(Array(3).fill(filters[1]), []);
  expect(mono[12]).toEqual(table[13]);
  expect(mono[12]).toBeGreaterThan(0.003);
  expect(mono[12]).toBeLessThan(0.0045);
  // The explicit population now includes a resolved bright tail.
  const total = galaxies.reduce((sum, _, i) => sum + mono[16 + 8 * i]!, 0)
    * 1313400 / census / 3600 ** 2;
  expect(total).toBeGreaterThan(0.006);
  expect(total).toBeLessThan(0.010);
});

it('resolves the bright tail, spans inclinations and turns over in angular distance', () => {
  const bright = galaxies.filter((g) => g.m < 24.5);
  const faint = galaxies.filter((g) => g.m >= 27.5);
  expect(quantile(bright.map((g) => g.re))).toBeGreaterThan(2 * quantile(faint.map((g) => g.re)));
  expect(
    quantile(
      bright.map((g) => g.re),
      0.95,
    ),
  ).toBeGreaterThan(0.7);
  expect(
    quantile(
      galaxies.map((g) => g.q),
      0.05,
    ),
  ).toBeGreaterThan(0.31);
  expect(angularDistance(1.6)).toBeGreaterThan(angularDistance(1));
  expect(angularDistance(1.6)).toBeGreaterThan(angularDistance(2.5));
});

it('retains the colour spread, Lyman dropouts, concentration mix and evolving clumpy fraction', () => {
  const colours = galaxies.filter((g) => g.m < 28.5).map((g) => g.colour);
  expect(quantile(colours, 0.1)).toBeLessThan(0.1);
  expect(quantile(colours, 0.9)).toBeGreaterThan(0.48);
  // XDF green minus red is ~0.27 at 25.5–26.5 (field-compare.py).
  expect(quantile(colours)).toBeCloseTo(0.27, 1);
  expect(galaxies.filter((g) => g.z > 4 && g.drop < 0.1).length).toBeGreaterThan(40);
  expect(galaxies.filter((g) => g.n > 3).length).toBeGreaterThan(0.1 * galaxies.length);
  expect(galaxies.filter((g) => g.n === 1).length).toBeGreaterThan(3000);
  const fraction = (a: typeof galaxies) => a.filter((g) => g.clumpy).length / a.length;
  expect(fraction(galaxies.filter((g) => g.z > 2))).toBeGreaterThan(
    2 * fraction(galaxies.filter((g) => g.z < 0.65)),
  );
});

it('includes the optical faint tail and disjoint F150W dropouts on the same sky', () => {
  const ir = fieldTable(Array(3).fill('jwst.nircam.f150w'), []);
  let missing = 0;
  for (const [i, g] of galaxies.entries()) {
    const j = 16 + 8 * i;
    expect(ir[j + 3]).toBe(g.re);
    if (g.m >= 29.8 && ir[j]! > 10 ** (0.4 * (22.5 - 28.5))) missing++;
  }
  expect(missing).toBeGreaterThan(100);
  expect(galaxies.filter((g) => g.m >= 28.5 && g.m < 29.8).length).toBeGreaterThan(9000);
  expect(fieldPopulation.some((s) => s.band === 'ir' && s.z > 6)).toBe(true);
});

it('resolves bright discs and separates optical and near-IR colour distributions', () => {
  const bright = galaxies.filter((g) => g.m < 26.5 && g.drop > 0);
  const uv = bright.map((g) => -2.5 * Math.log10(g.drop));
  expect(quantile(uv, 0.84) - quantile(uv, 0.16)).toBeGreaterThan(0.7);
  expect(bright.filter((g) => g.re >= 0.4).length / bright.length).toBeGreaterThan(0.3);

  const ir = fieldTable(['jwst.nircam.f200w', 'jwst.nircam.f150w', 'jwst.nircam.f115w'], []);
  const x: number[] = [],
    y: number[] = [];
  for (let j = 16; j < ir.length; j += 8) {
    const r = ir[j]!,
      g = ir[j + 1]!,
      b = ir[j + 2]!;
    if (g > 10 ** (0.4 * (22.5 - 26.5)) && b > 0) {
      x.push(Math.log(g / b));
      y.push(Math.log(r / g));
    }
  }
  const mean = (a: number[]) => a.reduce((sum, v) => sum + v, 0) / a.length;
  const cov = (a: number[], b: number[]) => mean(a.map((v, i) => v * b[i]!)) - mean(a) * mean(b);
  expect(Math.abs(cov(x, y) / Math.sqrt(cov(x, x) * cov(y, y)))).toBeLessThan(0.4);
});

it('extends the bright counts with resolved discs and inclination-dependent colour', () => {
  const bright = galaxies.filter(g => g.m < 23.5);
  const perDegree = (limit: number) => bright.filter(g => g.m < limit).length * 1313400 / census;
  expect(perDegree(21)).toBeGreaterThan(1500);
  expect(perDegree(21)).toBeLessThan(3500);
  expect(perDegree(23)).toBeGreaterThan(16000);
  expect(perDegree(23)).toBeLessThan(25000);
  expect(bright.some(g => g.re > 1.65 && g.q < .45)).toBe(true);
  const disc = bright.filter(g => g.n < 3);
  const edge = disc.filter(g => g.q < .45);
  const face = disc.filter(g => g.q > .8);
  expect(quantile(edge.map(g => g.colour))).toBeGreaterThan(quantile(face.map(g => g.colour)));
});

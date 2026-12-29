import { describe, expect, it } from 'vitest';
import sed from '../../src/photometric/default_sed_v2.json';
import { balance, hueOf, single, starBands, type Shown } from '../../src/photometric/physics/single-stars';
import { maxPhysicalStarLum1e6LsunR, relativeStarLuminosity } from '../../src/photometric/scene/stellar-luminosity';
import { Chance } from '../../src/universe/systems/chance';
import { redLight } from '../../src/universe/systems/bodies';

const UM = [.36, .44, .55, .62, .75, .9, 1.25, 2.2], { wavelength_um: grid, star_cont } = sed.scrubber as unknown as { wavelength_um: number[]; star_cont: number[][][] }, { log10_age_yr: ages, log10_z_solar: metals } = sed.grids as unknown as { log10_age_yr: number[]; log10_z_solar: number[] };
const near = (list: number[], x: number) => list.reduce((a, v, i) => Math.abs(v - x) < Math.abs(list[a]! - x) ? i : a, 0);
/** Light of a population by band, 1 at .62 um, from the engine's own table. */
const spectrum = (logAge: number, z: number) => { const s = star_cont[near(metals, z)]![near(ages, logAge)]!, at = (um: number) => s[near(grid, um)]!; return UM.map(u => at(u) / at(.62)); };
/** Kinds of galaxy by what they are made of: share of the red light, log age, metals. Round numbers, no real galaxy's. */
const KINDS: Record<string, [number, number, number][]> = {
  elliptical: [[1, 10, .2]], lenticular: [[.8, 9.9, .1], [.2, 9.3, 0]], spiral: [[.45, 9.8, 0], [.3, 9.2, 0], [.15, 8.5, 0], [.1, 6.8, 0]],
  irregular: [[.35, 9.5, -.7], [.35, 8.3, -.7], [.3, 6.8, -.7]], starburst: [[.3, 9.5, 0], [.3, 7.8, 0], [.4, 6.6, 0]], 'metal-poor dwarf': [[1, 9.9, -1.3]],
};
/** The brightest share of a population's red light as single stars, by the engine's own ranks. `n`: how many suns of light it has. */
const top = (logAge: number, share: number, n: number): Shown[] => {
  const bins = 400, l = Array.from({ length: bins }, (_, i) => 1e6 * maxPhysicalStarLum1e6LsunR(logAge) * relativeStarLuminosity((i + .5) / bins) / relativeStarLuminosity(1)), all = l.reduce((a, b) => a + b), out: Shown[] = [];
  for (let i = bins - 1, left = share * all; i >= 0 && left > 0; i--) { out.push({ light: l[i]!, count: Math.min(1, left / l[i]!) * n / all }); left -= l[i]!; }
  return out;
};
describe('single stars out of a population', () => {
  it('keep a galaxy its light and colour, whatever kind it is: what stars send is taken from the smooth part', () => {
    const say: string[] = [];
    for (const [kind, parts] of Object.entries(KINDS)) for (const share of [.002, .04, .2]) {
      const total = UM.map(() => 0), want = UM.map(() => 0), noise = UM.map(() => 0), n = 1e8; let least = 1;
      for (const [weight, age, z] of parts) {
        const whole = spectrum(age, z).map(x => x * weight * n), shown = top(age, share, weight * n), b = balance(whole, UM, age, shown); least = Math.min(least, b.own); expect(b.rest.every(x => x >= 0)).toBe(true);
        whole.forEach((x, i) => { want[i]! += x; total[i]! += b.rest[i]!; });
        // The stars this seed gives, a sample of each kind that stands for all of it.
        for (const [k, s] of shown.entries()) { const m = 12, each = Array.from({ length: m }, (_, j) => starBands(s.light, single(s.light, age, new Chance(k * 64 + j, Math.round(1e3 * share) + 1).u(0) * 2 ** 32).temperature, UM, whole, b.own)); UM.forEach((_, i) => { const mean = each.reduce((a, e) => a + e[i]!, 0) / m, v = each.reduce((a, e) => a + (e[i]! - mean) ** 2, 0) / m; total[i]! += mean * s.count; noise[i]! += v * s.count ** 2 / m; }); }
      }
      UM.forEach((u, i) => { const off = total[i]! / want[i]! - 1, sigma = Math.sqrt(noise[i]!) / want[i]!; expect(Math.abs(off), `${kind}, ${share}, ${u} um`).toBeLessThan(4 * sigma * Math.sqrt(1 + 12 / 128) + 1e-3); });
      // The engine shows .1 to 4 % of a population singly: there every star has its disc's hue whole.
      if (share <= .04) expect(least, `${kind}, ${share}`).toBe(1);
      say.push(`${kind} ${share}: own ${least.toFixed(2)}, off ${UM.map((_, i) => (100 * (total[i]! / want[i]! - 1)).toFixed(1)).join(' ')} %`);
    }
    if (process.env.SAY) console.log(say.join('\n'));
  });
  it('are the same star for the same seed, hold the light they were given, and come in blue and red where a population is young', () => {
    expect(single(5, 9, 77)).toEqual(single(5, 9, 77)); expect(hueOf(5772, .62)).toBe(1); expect(hueOf(3500, .45)).toBeLessThan(hueOf(10000, .45));
    for (const [light, age] of [[1e-3, 9.8], [1, 9.6], [300, 10], [100, 6.8], [4e4, 6.8]] as const) for (let i = 0; i < 50; i++) { const a = single(light, age, i); expect(redLight(a.radius, a.temperature) / light).toBeCloseTo(1, 6); expect(a.temperature).toBeGreaterThan(2000); expect(a.temperature).toBeLessThan(6e4); }
    const share = (light: number, age: number) => Array.from({ length: 400 }, (_, i) => single(light, age, i).temperature).filter(t => t > 8000).length / 400; expect(share(4e4, 6.8)).toBeGreaterThan(.65); expect(share(4e4, 6.8)).toBeLessThan(.85); expect(share(1e3, 10)).toBe(0); expect(share(100, 6.8)).toBeGreaterThan(.8);
  });
});

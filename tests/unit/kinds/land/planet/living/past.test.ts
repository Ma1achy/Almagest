import { expect, it } from 'vitest';
import { childOf } from '../../../../../../src/core/random/chain';
import { fromBody, leafOf, seaAir } from '../../../../../../src/makers/land/planet-sites/living/record';
import { groundSent, reflectance } from '../../../../../../src/makers/land/planet-sites/land/spectra';

const past = (i: number, star = 5772, light = 1) => ({ world: childOf(3, 'world', i), star, light }), many = <T>(f: (i: number) => T) => Array.from({ length: 300 }, (_, i) => f(i)), mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
it('a young sea has no oxygen, an old one mostly has, and no two worlds the same', () => {
  const o2 = (age: number) => many(i => seaAir(past(i), age).gases.o2 ?? 0); expect(Math.max(...o2(0.6))).toBeLessThan(0.02); expect(o2(6).filter(x => x > 0.05).length).toBeGreaterThan(280); expect(new Set(o2(6)).size).toBeGreaterThan(60);
  const { gases } = seaAir(past(1), 4.5); expect((gases.o2 ?? 0) + (gases.co2 ?? 0)).toBeLessThan(0.9);
});
it('what gets little light keeps its carbon dioxide', () => { const c = (l: number) => mean(many(i => Math.log10(seaAir(past(i, 5772, l), 5).gases.co2!))); expect(c(0.45)).toBeGreaterThan(c(1) + 2); });
it('leaves are dark under a red star, yellower under a white one, green under ours', () => {
  const sent = (star: number, um: number) => mean(many(i => groundSent('leaves', um, undefined, leafOf(past(i, star))))), own = reflectance('leaves', 0.55);
  expect(sent(5772, 0.55) / own).toBeGreaterThan(0.6); expect(sent(5772, 0.55) / own).toBeLessThan(1.5); expect(sent(3200, 0.55)).toBeLessThan(0.6 * sent(5772, 0.55)); expect(sent(7600, 0.48) / sent(7600, 0.55)).toBeLessThan(sent(5772, 0.48) / sent(5772, 0.55));
  expect(groundSent('leaves', 0.55)).toBe(own); expect(groundSent('dust', 0.55, undefined, leafOf(past(1)))).toBe(reflectance('dust', 0.55));
});
it('a body without a past is read as before', () => { const b = { make: 'sea', mass: 5.97e24, radius: 6.37e6, warmth: 288, air: 1e5, day: 86400, tilt: 0.4 }; const p = fromBody(b, 5, 4.6); expect(p.gases).toEqual({ o2: 0.2, co2: 0.0004 }); expect(p.leaf).toBeUndefined(); expect(fromBody(b, 5, 4.6, past(2)).leaf).toBeDefined(); });

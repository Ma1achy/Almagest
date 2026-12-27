// The catalogue against the sky: galaxies a square degree, beside Hubble's deep counts (universe/catalogue/counts.ts).
import { expect, it } from 'vitest';
import { fieldCounts, HUBBLE } from '../../../src/universe/catalogue/counts';

const count = () => fieldCounts(0.59, HUBBLE.map(h => h[0]));
it('rises towards the faint, by a factor 1.2 to 2.5 a magnitude', () => {
  const n = count(); for (let i = 1; i < n.length; i++) { expect(n[i]! / n[i - 1]!).toBeGreaterThan(1.2); expect(n[i]! / n[i - 1]!).toBeLessThan(2.5); }
}, 60000);
// Known fault: 0.5 of the real ones at magnitude 23.5 to 25.5, 0.3 at 28.5. This turns red, and `.fails` goes, when the census has them.
it.fails('has as many galaxies as Hubble counts from 23.5 to 28.5, within a third', () => { count().forEach((n, i) => { const r = n / 10 ** HUBBLE[i]![1]; expect(r).toBeGreaterThan(.75); expect(r).toBeLessThan(1.33); }); }, 60000);

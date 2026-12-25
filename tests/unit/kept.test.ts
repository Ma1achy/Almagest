import { expect, it } from 'vitest';
import { Kept } from '../../src/photometric/body/kept';
import { airFor } from '../../src/photometric/body/pass';
import { thinAir } from '../../src/photometric/body/air';

/** Work of `steps` steps that takes a while; `count.steps` says how many were done in all. */
const work = (count: { begun: number; steps: number }, steps = 40) => function* (): Generator<void, number> { count.begun++; for (let i = 0; i < steps; i++) { const end = performance.now() + 1; while (performance.now() < end); count.steps++; yield; } return 7; };
it('asked for in every frame it is made once, in slices', async () => { const k = new Kept<number>(), c = { begun: 0, steps: 0 }, all = Array.from({ length: 5 }, () => k.soon('a', work(c))); expect(k.peek('a')).toBeUndefined(); await Promise.all(all); expect(c).toEqual({ begun: 1, steps: 40 }); expect(k.peek('a')).toBe(7); await k.soon('a', work(c)); expect(c.begun).toBe(1); });
it('stops the slices when somebody made it at once', async () => { const k = new Kept<number>(), a = { begun: 0, steps: 0 }, b = { begun: 0, steps: 0 }, p = k.soon('a', work(a)); expect(k.get('a', work(b))).toBe(7); const then = a.steps; expect(then).toBeLessThan(40); await p; expect(a.steps).toBe(then); expect(b).toEqual({ begun: 1, steps: 40 }); });
it('made at once, nothing begins after it', async () => { const k = new Kept<number>(), c = { begun: 0, steps: 0 }; k.get('a', work(c, 3)); await k.soon('a', work(c, 3)); expect(c.begun).toBe(1); });
it('forgets a failure and tries again', async () => { const k = new Kept<number>(); await expect(k.soon('a', function* () { yield; throw new Error('no'); })).rejects.toThrow('no'); await k.soon('a', work({ begun: 0, steps: 0 }, 2)); expect(k.peek('a')).toBe(7); });
it('the air of a world is null until it is there, and then what the spheres have', async () => {
  const s = { id: 'x', position: [0, 0, 0], radiusM: 3.3e6, temperatureK: 0, albedo: .2, gravity: 3.7, air: thinAir } as never, bands = { channels: [[[.63, 1]], [[.53, 1]], [[.45, 1]]] as [number, number][][], z: 0 }; expect(airFor(s, bands, [.2, .2, .2])).toBeNull(); let t = null; for (let i = 0; i < 2000 && !t; i++) { await new Promise(r => setTimeout(r, 5)); t = airFor(s, bands, [.2, .2, .2]); } expect(t!.some(x => x > 0)).toBe(true);
}, 60000);

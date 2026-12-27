import type { Address, Wish } from '../../universe/interface';
import { TODAY, type Now } from '../../universe/time/now';

/** Where a universe may begin: the nearest galaxy like this to the middle. */
export const STARTS = {
  spiral: { kinds: ['spiral', 'barred spiral'], logStars: [10.3, 11.2], satellite: false },
  barred: { kinds: ['barred spiral'], logStars: [10.2, 11.3] },
  elliptical: { kinds: ['elliptical'], logStars: [10.8, 12.2] },
  cluster: { kinds: ['elliptical'], logHost: [14.3, 15.6], logStars: [11, 12.6], satellite: false },
  void: { density: [0, .3], logStars: [9.5, 11], satellite: false },
} as const satisfies Record<string, { readonly [K in keyof Wish]: Wish[K] extends (infer T)[] | undefined ? readonly T[] : Wish[K] }>;
export type Start = keyof typeof STARTS;
/** Where one begins. A young universe may have no galaxy as large and settled as today's yet: then the nearest large one of its time. */
export async function firstGalaxy(start: Start, now: Now, ask: (wish: Wish) => Promise<Address>, stopped: () => boolean): Promise<Address> {
  const wish = structuredClone(STARTS[start]) as unknown as Wish, eta = now.eta;
  if (now === TODAY) return ask({ ...wish, eta });
  for (const w of [wish, { logStars: [9.5, 12.5], satellite: false }, { logStars: [7.5, 12.5], satellite: false }] as Wish[]) try { return await ask({ ...w, eta }); } catch (e) { if (stopped() || !/Nothing like that/.test(String(e))) throw e; }
  throw new RangeError('Nothing like that within reach');
}

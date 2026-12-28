import { attemptAsync, type Result } from '../../core/result';
import type { Address, PickFault, Wish } from '../../universe/interface';
import { TODAY, type Now } from '../../universe/time/now';

export const STARTS = {
  spiral: { kinds: ['spiral', 'barred spiral'], logStars: [10.3, 11.2], satellite: false },
  barred: { kinds: ['barred spiral'], logStars: [10.2, 11.3] },
  elliptical: { kinds: ['elliptical'], logStars: [10.8, 12.2] },
  cluster: { kinds: ['elliptical'], logHost: [14.3, 15.6], logStars: [11, 12.6], satellite: false },
  void: { density: [0, .3], logStars: [9.5, 11], satellite: false },
} as const satisfies Record<string, { readonly [K in keyof Wish]: Wish[K] extends (infer T)[] | undefined ? readonly T[] : Wish[K] }>;
export type Start = keyof typeof STARTS;
export type StartFault = PickFault | { kind: 'catalogue'; message: string; cause: unknown };
export async function firstGalaxy(start: Start, now: Now, ask: (wish: Wish) => Promise<Result<Address, PickFault>>,
  stopped: () => boolean): Promise<Result<Address, StartFault>> {
  const wish = structuredClone(STARTS[start]) as unknown as Wish;
  const request = (choice: Wish) => attemptAsync(() => ask({ ...choice, eta: now.eta }),
    cause => ({ kind: 'catalogue', message: 'Could not find a starting galaxy', cause } as const));
  let answer = await request(wish);
  if (now !== TODAY) for (const lower of [9.5, 7.5]) {
    if (!answer.ok || answer.value.ok || stopped()) break;
    answer = await request({ logStars: [lower, 12.5], satellite: false });
  }
  return answer.ok ? answer.value : answer;
}

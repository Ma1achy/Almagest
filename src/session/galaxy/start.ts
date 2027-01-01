import { attemptAsync, type Result } from '../../core/result';
import type { Address, PickFault, Wish } from '../../universe/interface';
import { STARTS, type Start } from '../../universe/starts';
import { TODAY, type Now } from '../../universe/time/now';

export { checkStartIds, isStart, startById, startOf, STARTS, type Start } from '../../universe/starts';
export type StartFault = PickFault | { kind: 'catalogue'; message: string; cause: unknown };
export async function firstGalaxy(start: Start, now: Now, ask: (wish: Wish) => Promise<Result<Address, StartFault>>,
  stopped: () => boolean): Promise<Result<Address, StartFault>> {
  const chosen = STARTS[start];
  const wish: Wish = {
    ...('kinds' in chosen ? { kinds: [...chosen.kinds] } : {}),
    ...('logStars' in chosen ? { logStars: [chosen.logStars[0], chosen.logStars[1]] } : {}),
    ...('logHost' in chosen ? { logHost: [chosen.logHost[0], chosen.logHost[1]] } : {}),
    ...('density' in chosen ? { density: [chosen.density[0], chosen.density[1]] } : {}),
    ...('satellite' in chosen ? { satellite: chosen.satellite } : {}),
  };
  const request = (choice: Wish) => attemptAsync(() => ask({ ...choice, eta: now.eta }),
    cause => ({ kind: 'catalogue', message: 'Could not find a starting galaxy', cause } as const));
  let answer = await request(wish);
  if (now !== TODAY) for (const lower of [9.5, 7.5]) {
    if (!answer.ok || answer.value.ok || answer.value.error.kind !== 'no match' || stopped()) break;
    answer = await request({ ...wish, logStars: [lower, wish.logStars?.[1] ?? 12.5] });
  }
  return answer.ok ? answer.value : answer;
}

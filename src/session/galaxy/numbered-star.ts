import { failed, type Result } from '../../core/result';
import { spawn } from '../../core/workers/spawn';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import type { StarAt } from '../../names/place/where';
import type { StarPlace } from '../../universe/address';

export interface NumberedStar { readonly params: ProceduralGalaxyParams; readonly galaxySeed: number; readonly star: StarPlace }
export type NumberedFault = { readonly kind: 'no-star' } | { readonly kind: 'no-worker'; readonly why: string };

export function numberedStar(ask: NumberedStar, make = () => new Worker(new URL('../workers/star.worker.ts', import.meta.url), { type: 'module' })): Promise<Result<StarAt, NumberedFault>> {
  return new Promise(answer => {
    const worker = spawn('a star by its number', make, why => { worker.terminate(); answer(failed({ kind: 'no-worker', why })); });
    worker.onmessage = ({ data }: MessageEvent<Result<StarAt, NumberedFault>>) => { worker.terminate(); answer(data); };
    worker.postMessage(ask);
  });
}

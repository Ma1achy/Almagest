import { attemptAsync, failed, succeeded, type Result } from '../../core/result';
import { answering } from '../../core/workers/spawn';
import type { GalaxyBatch, GalaxySearch } from '../catalogue/search';
import type { Options } from '../catalogue';
import type { Address, Place, RecordFault } from '../interface';
import type { CellFault } from '../rows';
import { catalogueWorker, Pool, type Call, type Post } from './pool';
import type { serve } from '../serve';

type SearchFault = RecordFault | CellFault | { kind: 'catalogue worker'; message: string };

function inlinePost(make: typeof serve): Post {
  const port: Post = { onmessage: null, postMessage: (call: Call) => send(call) };
  const send = answering(make(data => port.onmessage?.({ data })));
  return port;
}

export async function searchWeb(
  options: Options, request: GalaxySearch, centre: Place | Address, progress: (batch: GalaxyBatch) => void, stop?: AbortSignal, hosts?: ArrayBuffer,
): Promise<Result<void, SearchFault>> {
  const fault = (cause: unknown) => ({
    kind: 'catalogue worker' as const, message: cause instanceof Error ? cause.message : String(cause),
  });
  const worked = await attemptAsync(async (): Promise<Result<void, SearchFault>> => {
    const inline = typeof Worker === 'undefined' ? inlinePost((await import('../serve')).serve) : undefined;
    const pool = new Pool(1, inline ? () => inline : catalogueWorker, options);
    try {
      if (hosts) {
        const loaded = await pool.to(0).load(hosts);
        if (!loaded.ok) return failed({ kind: 'catalogue worker' as const, message: loaded.error.message });
      }
      let problem: SearchFault | undefined;
      await pool.searchGalaxies(request, centre, part => {
        if (part.ok) progress(part.value);
        else problem = part.error;
      }, stop);
      return problem ? failed(problem) : succeeded(undefined);
    } finally { pool.close(); }
  }, fault);
  return worked.ok ? worked.value : worked;
}

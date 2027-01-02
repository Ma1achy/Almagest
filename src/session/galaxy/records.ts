import { attemptAsync, failed, succeeded, unhandled, type Result } from '../../core/result';
import { noteFault } from '../../core/workers/spawn';
import type { WorkShelf } from '../../engine/run/memory/shelf';
import type { Address, GalaxyRecord, Place, RecordFault } from '../../universe/interface';
import { keyOf } from '../../universe/rows';
import type { Pool } from '../../universe/web/pool';

type VisitFault = RecordFault | { kind: 'worker'; address: Address; cause: unknown; message: string };
type Answer = Result<GalaxyRecord, VisitFault>;

export function reportRecord(fault: VisitFault) {
  switch (fault.kind) {
    case 'cell':
    case 'member':
    case 'merged':
    case 'hidden':
    case 'halo':
    case 'no-reader':
    case 'light-cone': noteFault(fault.message, keyOf(fault.address)); return fault.message;
    case 'record': noteFault(fault.message, fault.why); return fault.message;
    case 'worker': noteFault(fault.message, String(fault.cause)); return fault.message;
    default: return unhandled(fault);
  }
}

export class GalaxyRecords {
  private readonly waiting = new Map<string, Promise<Answer>>();

  ask(pool: Pool, shelf: WorkShelf | undefined, build: string, seed: number, address: Address, etaMpc: number, origin?: Place): Promise<Answer> {
    const key = JSON.stringify([build, seed, ['record', etaMpc, keyOf(address), origin]]);
    const running = this.waiting.get(key);
    if (running) return running;
    const read = async (): Promise<Result<GalaxyRecord, VisitFault>> => {
      if (shelf) {
        const saved = await shelf.take(key) as GalaxyRecord | undefined;
        if (saved) return succeeded(saved);
      }
      const reply = await attemptAsync(() => origin ? pool.to(0).record(address, etaMpc, true, origin) : pool.to(0).record(address, etaMpc, true),
        cause => ({ kind: 'worker', address, cause, message: 'The catalogue worker could not return this galaxy' } as const));
      if (!reply.ok) return failed(reply.error);
      if (reply.value.ok) shelf?.give(key, reply.value.value);
      return reply.value;
    };
    const made = read().finally(() => { this.waiting.delete(key); });
    this.waiting.set(key, made);
    return made;
  }
}

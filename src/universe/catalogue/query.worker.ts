import { answering } from '../../core/workers/spawn';
import type { Call } from '../web/pool';
import { serve } from '../serve';

const here = globalThis as unknown as { WorkerGlobalScope?: unknown; postMessage(m: unknown, t: Transferable[]): void; onmessage: ((e: { data: Call }) => void) | null };
if (here.WorkerGlobalScope) { const answer = serve((m, t) => here.postMessage(m, t)); here.onmessage = answering(e => answer(e.data)); }

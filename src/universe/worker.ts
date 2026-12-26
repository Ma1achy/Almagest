import type { Survey } from './survey';
import type { Cone } from './interface';
// One worker of the pool: a catalogue that answers messages.
import { answering } from '../core/spawn';
import { openCatalogue, type Options, type Sky } from './catalogue';
import type { Call, Reply } from './pool';

/** The buffers of an answer, to hand over without a copy. */
function buffers(v: unknown): ArrayBuffer[] {
  if (v instanceof ArrayBuffer) return [v];
  if (!v || typeof v !== 'object') return [];
  const out = new Set<ArrayBuffer>();
  for (const x of ArrayBuffer.isView(v) ? [v] : Object.values(v)) { if (x instanceof ArrayBuffer) out.add(x); else if (ArrayBuffer.isView(x)) out.add(x.buffer as ArrayBuffer); }
  return [...out];
}
export function serve(post: (m: Reply, transfer: ArrayBuffer[]) => void) {
  let sky: Sky | undefined;
  return async ({ id, method, args }: Call) => {
    try {
      if (method === 'open') { sky = openCatalogue(args[0] as Options); return; }
      const value = import.meta.env.DEV && method === 'survey' ? (await import('./survey')).survey(sky!, args[0] as Cone)
        : await (sky as unknown as Record<string, (...a: unknown[]) => unknown>)[method]!(...args);
      const transfer = buffers(value);
      if (import.meta.env.DEV && method === 'survey') {
        const { field, faint } = (value as { survey: Survey }).survey;
        transfer.push(...buffers(field), ...buffers(faint));
      }
      post({ id, value }, transfer);
    } catch (e) { post({ id, error: e instanceof Error ? e.message : String(e) }, []); }
  };
}
// in a browser's worker; tests call `serve` themselves
const here = globalThis as unknown as { WorkerGlobalScope?: unknown; postMessage(m: unknown, t: Transferable[]): void; onmessage: ((e: { data: Call }) => void) | null };
if (here.WorkerGlobalScope) { const answer = serve((m, t) => here.postMessage(m, t)); here.onmessage = answering(e => answer(e.data)); }

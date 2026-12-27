// One worker of the pool: a catalogue that answers messages.
import { answering } from '../core/spawn';
import { openCatalogue, type Options, type Sky } from './catalogue';
import type { Cone, FarEntries, Place } from './interface';
import { firstSky } from './sky/opening';
import { prepareSky } from './sky/batch';
import type { Call, Reply } from './web/pool';
import type { Survey } from './address/survey';

/** An answer in parts lets others be heard after so many ms. */
const SLICE = 12;
/** The buffers of an answer, to hand over without a copy. */
function buffers(v: unknown): ArrayBuffer[] {
  if (v instanceof ArrayBuffer) return [v];
  if (!v || typeof v !== 'object') return [];
  const out = new Set<ArrayBuffer>();
  for (const x of ArrayBuffer.isView(v) ? [v] : Object.values(v)) { if (x instanceof ArrayBuffer) out.add(x); else if (ArrayBuffer.isView(x)) out.add(x.buffer as ArrayBuffer); }
  return [...out];
}
export function serve(post: (m: Reply, transfer: ArrayBuffer[]) => void) {
  let sky: Sky | undefined; const running = new Set<number>();
  return async ({ id, method, args }: Call) => {
    try {
      if (method === 'open') { sky = openCatalogue(args[0] as Options); return; }
      if (method === 'stop') { running.delete(args[0] as number); return; }
      if (method === 'firstSky') {
        const value = await firstSky();
        post({ id, value }, buffers(value.entries));
        return;
      }
      const from = method === 'stream' || method === 'survey' ? args[1] as Place | undefined : undefined;
      const value = method === 'survey' ? (await import('./address/survey')).survey(sky!, args[0] as Cone)
        : method === 'stream' ? sky!.stream(args[0] as Cone)
        : await (sky as unknown as Record<string, (...a: unknown[]) => unknown>)[method]!(...args);
      if (value && typeof value === 'object' && Symbol.iterator in value && 'next' in value) {
        // In parts, each told as soon as it is there. Between them other questions are heard, and the word to stop.
        running.add(id); let since = performance.now();
        for (const part of value as Iterable<{ count: number; survey?: Survey }>) {
          if (part.survey) post({ id, value: part, more: true }, [...buffers(part), ...buffers(part.survey), ...buffers(part.survey.faint)]);
          else if (part.count || method !== 'haloes' && performance.now() - since > SLICE) {
            const answer = from && part.count ? prepareSky(part as FarEntries, from) : part;
            post({ id, value: answer, more: true }, buffers(answer));
          }
          if (performance.now() - since > SLICE) { await new Promise(r => setTimeout(r)); since = performance.now(); if (!running.has(id)) break; }
        }
        running.delete(id); post({ id }, []); return;
      }
      post({ id, value }, buffers(value));
    } catch (e) { running.delete(id); post({ id, error: e instanceof Error ? e.message : String(e) }, []); }
  };
}
// in a browser's worker; tests call `serve` themselves
const here = globalThis as unknown as { WorkerGlobalScope?: unknown; postMessage(m: unknown, t: Transferable[]): void; onmessage: ((e: { data: Call }) => void) | null };
if (here.WorkerGlobalScope) { const answer = serve((m, t) => here.postMessage(m, t)); here.onmessage = answering(e => answer(e.data)); }

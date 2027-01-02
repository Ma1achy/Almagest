import { nextTurn } from '../core/workers/turn';
import { openCatalogue, type Options, type Sky } from './catalogue';
import type { Cone, FarEntries, Place } from './interface';
import { firstSky } from './sky/opening';
import { prepareSky } from './sky/batch';
import type { Call, Reply } from './web/pool';
import type { GalaxySearch } from './catalogue/search';
import type { Address } from './interface';
import type { Survey } from './address/survey';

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
        if (value.ok) post({ id, value: value.value }, buffers(value.value.entries));
        else post({ id, error: value.error.message }, []);
        return;
      }
      if (method === 'searchGalaxies') {
        running.add(id);
        let work = 0;
        for (const part of sky!.searchGalaxies(args[0] as GalaxySearch, args[1] as Place | Address)) {
          if (part) post({ id, value: part, more: true }, []);
          // source: bound catalogue work between worker messages to a batch of 32 scan steps
          if (part || ++work === 32) {
            work = 0;
            await nextTurn();
            if (!running.has(id)) break;
          }
        }
        running.delete(id);
        post({ id }, []);
        return;
      }
      const from = method === 'stream' || method === 'survey' ? args[1] as Place | undefined : undefined;
      if (method === 'survey') {
        running.add(id);
        await import('./address/survey');
        if (!running.has(id)) { post({ id }, []); return; }
      }
      const value = method === 'survey' ? (await import('./address/survey')).survey(sky!, args[0] as Cone)
        : method === 'stream' ? sky!.stream(args[0] as Cone)
        : await (sky as unknown as Record<string, (...a: unknown[]) => unknown>)[method]!(...args);
      if (value && typeof value === 'object' && Symbol.iterator in value && 'next' in value) {
        running.add(id);
        for (const part of value as Iterable<{ count: number; survey?: Survey }>) {
          if (part.survey) post({ id, value: part, more: true }, [...buffers(part), ...buffers(part.survey), ...buffers(part.survey.faint)]);
          else if (part.count || method !== 'haloes') {
            const answer = from && part.count ? prepareSky(part as FarEntries, from) : part;
            post({ id, value: answer, more: true }, buffers(answer));
          }
          await nextTurn();
          if (!running.has(id)) break;
        }
        running.delete(id); post({ id }, []); return;
      }
      post({ id, value }, buffers(value));
    } catch (e) { running.delete(id); post({ id, error: e instanceof Error ? e.message : String(e) }, []); }
  };
}

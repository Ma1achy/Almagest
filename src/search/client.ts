import { noteFault } from '../core/workers/spawn';
import { fieldReply, type FieldReply } from './field/reply';
import type { Where } from '../names/place/where';
import type { UniverseChanges } from '../names/change/updates';
import type { FieldRequest } from './field/service';
import type { Asked, Found, Open, Reach } from './tagged';
import type { AskOptions, Count, Hit, Look, SceneEntry, Told } from './find/match';
import type { FromSearch, ToSearch } from './service';

export interface Port { postMessage(m: unknown): void; onmessage: ((e: { data: FromSearch }) => void) | null; terminate?(): void }
export class SearchClient {
  private next = 1; private now: { id: number; push(m: FromSearch): void } | undefined; private waits = new Map<number, (m: FromSearch) => void>();
  private readonly stopChanges?: () => void;
  constructor(private readonly port: Port, seed = 1, changes?: UniverseChanges) {
    port.onmessage = ({ data }) => { const w = this.waits.get(data.id); if (w) { this.waits.delete(data.id); if (data.error) noteFault('Search failed. ' + data.error); w(data); } else if (this.now?.id === data.id) this.now.push(data); };
    this.send({ do: 'open', seed });
    if (changes?.seed === seed) {
      const publish = () => {
        const items = changes.entries();
        this.send({ do: 'changes', records: items.flatMap(item => item.record ?? []), tiles: items.flatMap(item => item.tile ?? []) });
      };
      publish();
      this.stopChanges = changes.moved(publish);
    }
  }
  private send(m: ToSearch) { this.port.postMessage(m); }
  scenes(list: SceneEntry[]) { this.send({ do: 'scenes', list }); }
  move(to: Look) { this.send({ do: 'move', to }); }
  field(request: FieldRequest) {
    return new Promise<FieldReply>(yes => {
      const id = this.next++;
      this.waits.set(id, m => yes(fieldReply(m)));
      this.send({ do: 'field', id, request });
    });
  }
  about(where: Where) { return new Promise<Hit | null>(yes => { const id = this.next++; this.waits.set(id, m => yes((m.hits[0] as Hit | undefined) ?? null)); this.send({ do: 'about', id, where }); }); }
  count(texts: string[]) { return new Promise<Count | null>(yes => { const id = this.next++; this.waits.set(id, m => yes(m.count ?? null)); this.send({ do: 'count', id, texts }); }); }
  open(question: Asked) { return new Promise<Open | null>(yes => { const id = this.next++; this.waits.set(id, m => yes(m.open ?? null)); this.send({ do: 'tags', id, question }); }); }
  stop() { this.send({ do: 'stop' }); this.now?.push({ id: this.now.id, hits: [], done: true }); }
  close() { this.stopChanges?.(); this.stop(); this.port.terminate?.(); }
  async *ask(text: string, options?: Omit<AskOptions, 'signal'>): AsyncGenerator<Hit | Told> { for await (const m of this.stream(id => ({ do: 'ask', id, text, options }))) yield* m.hits; }
  async *find(question: Asked, options: { max?: number } = {}): AsyncGenerator<Found | { reach: Reach }> { for await (const m of this.stream(id => ({ do: 'find', id, question, ...options }))) { yield* m.found ?? []; if (m.reach) yield { reach: m.reach }; } }
  private async *stream(ask: (id: number) => ToSearch): AsyncGenerator<FromSearch> {
    this.now?.push({ id: this.now.id, hits: [], done: true });
    const id = this.next++, queue: FromSearch[] = []; let wake: (() => void) | undefined;
    this.now = { id, push: m => { queue.push(m); wake?.(); } };
    this.send(ask(id));
    try {
      for (;;) {
        while (!queue.length) await new Promise<void>(r => { wake = r; });
        const m = queue.shift()!;
        if (m.error) { noteFault('Search failed. ' + m.error); return; }
        yield m;
        if (m.done) return;
      }
    } finally { if (this.now?.id === id) { this.now = undefined; this.send({ do: 'stop' }); } }
  }
}

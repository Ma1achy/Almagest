import { type FieldReply } from '../../search/field/reply';
import type { Jobs, Plan } from '../../engine/run/jobs/queue';
import type { FieldPage } from '../../search/field/page';
import type { FieldRequest } from '../../search/field/service';
import type { AskField } from './ask';

export interface Want { slot: string; side: number; errorPx: number; request: FieldRequest }
export interface Held { side: number; ticks: string; changes: number; page: FieldPage }
// source: one page under way and the next behind it, as each hand of the crew has (engine/run/jobs/crew.ts)
const AT_ONCE = 2;

export class FieldQueue {
  private readonly plan: Plan;
  private readonly held = new Map<string, Held>();
  private readonly failed = new Map<string, string>();
  private readonly asked = new Map<string, AbortController>();
  private wants = new Map<string, Want>();

  constructor(private readonly jobs: () => Pick<Jobs, 'request'>, ask: AskField, private readonly wake: () => void) {
    this.plan = { id: 'fields', jobs: { page: { estimateMs: 200, remember: true } }, run: (_, request) => ask(request as FieldRequest) };
  }

  get waiting() { return this.asked.size; }
  page(slot: string) { return this.held.get(slot); }
  failure(slot: string) { return this.failed.get(slot); }

  want(wants: readonly Want[]) {
    this.wants = new Map(wants.map(w => [w.slot, w]));
    for (const slot of this.held.keys()) if (!this.wants.has(slot)) this.held.delete(slot);
    for (const slot of this.failed.keys()) if (!this.wants.has(slot)) this.failed.delete(slot);
    for (const [slot, stop] of this.asked) if (!this.wants.has(slot)) { this.asked.delete(slot); stop.abort(); }
    this.fill();
  }

  private lacks({ slot, side, request }: Want) {
    const had = this.held.get(slot);
    const changes = request.address.changes ?? 0;
    return !this.failed.has(slot) && !this.asked.has(slot) && (!had || had.side < side || had.ticks !== request.address.ticks || had.changes !== changes);
  }

  private fill() {
    const next = [...this.wants.values()].filter(w => this.lacks(w)).sort((a, b) => a.side - b.side || b.errorPx - a.errorPx);
    for (const { slot, side, errorPx, request } of next) {
      if (this.asked.size >= AT_ONCE) return;
      const stop = new AbortController();
      this.asked.set(slot, stop);
      const mine = () => { if (this.asked.get(slot) !== stop) return false; this.asked.delete(slot); return true; };
      void this.jobs().request<FieldReply>(this.plan, 'page', request, 'screen', stop.signal, () => this.wants.get(slot)?.errorPx ?? errorPx).then(reply => {
        if (!mine()) return;
        if (reply.ok) this.held.set(slot, { side, ticks: request.address.ticks, changes: request.address.changes ?? 0, page: reply.value });
        else this.failed.set(slot, reply.error.message);
        this.fill();
        this.wake();
      }, (error: unknown) => {
        if (!mine()) return;
        this.failed.set(slot, error instanceof Error ? error.message : String(error));
        this.fill();
        this.wake();
      });
    }
  }
}

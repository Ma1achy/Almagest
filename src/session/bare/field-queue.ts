import type { Jobs, Plan } from '../../engine/jobs';
import type { FieldPage } from '../../search/field-page';
import type { FieldRequest } from '../../search/field-service';
import type { AskField } from './field-ask';

/** A page that the picture wants: whose it is, how fine, and what it would mend. */
export interface Want { slot: string; side: number; errorPx: number; request: FieldRequest }
export interface Held { side: number; ticks: string; page: FieldPage }
// source: one page under way and the next behind it, as each hand of the crew has (engine/crew.ts)
const AT_ONCE = 2;

/** Field pages through the one queue of work (engine/jobs.ts): the coarse before the fine, of those the widest first. */
export class FieldQueue {
  private readonly plan: Plan;
  private readonly held = new Map<string, Held>();
  private readonly failed = new Map<string, string>();
  private readonly asked = new Map<string, AbortController>();
  private wants = new Map<string, Want>();

  constructor(private readonly jobs: () => Pick<Jobs, 'request'>, ask: AskField, private readonly wake: () => void) {
    this.plan = { id: 'fields', jobs: { page: { estimateMs: 200 } }, run: (_, request) => ask(request as FieldRequest) };
  }

  get waiting() { return this.asked.size; }
  page(slot: string) { return this.held.get(slot); }
  failure(slot: string) { return this.failed.get(slot); }

  /** Everything that this picture wants; what it wants no longer is let go. */
  want(wants: readonly Want[]) {
    this.wants = new Map(wants.map(w => [w.slot, w]));
    for (const slot of this.held.keys()) if (!this.wants.has(slot)) this.held.delete(slot);
    for (const slot of this.failed.keys()) if (!this.wants.has(slot)) this.failed.delete(slot);
    for (const [slot, stop] of this.asked) if (!this.wants.has(slot)) { this.asked.delete(slot); stop.abort(); }
    this.fill();
  }

  private lacks({ slot, side, request }: Want) {
    const had = this.held.get(slot);
    return !this.failed.has(slot) && !this.asked.has(slot) && (!had || had.side < side || had.ticks !== request.address.ticks);
  }

  private fill() {
    const next = [...this.wants.values()].filter(w => this.lacks(w)).sort((a, b) => a.side - b.side || b.errorPx - a.errorPx);
    for (const { slot, side, errorPx, request } of next) {
      if (this.asked.size >= AT_ONCE) return;
      const stop = new AbortController();
      this.asked.set(slot, stop);
      const mine = () => { if (this.asked.get(slot) !== stop) return false; this.asked.delete(slot); return true; };
      void this.jobs().request<FieldPage>(this.plan, 'page', request, 'screen', stop.signal, () => this.wants.get(slot)?.errorPx ?? errorPx).then(page => {
        if (!mine()) return;
        this.held.set(slot, { side, ticks: request.address.ticks, page });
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

import type { FieldReply } from '../../search/field/reply';
import type { Jobs, Plan } from '../../engine/run/jobs/queue';
import { Setbacks } from '../../engine/run/jobs/setbacks';
import type { FieldPage } from '../../search/field/page';
import type { FieldRequest } from '../../search/field/service';
import type { AskField } from './ask';

export interface Want { slot: string; side: number; errorPx: number; request: FieldRequest }
interface Wanted extends Want { key: string }
interface Held { side: number; key: string; page: FieldPage }
// source: one page under way and the next behind it, as each hand of the crew has (engine/run/jobs/crew.ts)
const AT_ONCE = 2;

export class FieldQueue {
  private readonly plan: Plan;
  private readonly held = new Map<string, Held>();
  private readonly failed = new Map<string, { key: string; message: string; retry: boolean }>();
  private readonly setbacks = new Setbacks();
  private readonly asked = new Map<string, AbortController>();
  private wants = new Map<string, Wanted>();

  constructor(private readonly jobs: () => Pick<Jobs, 'request'>, ask: AskField, private readonly wake: () => void) {
    this.plan = { id: 'fields', jobs: { page: { estimateMs: 200, remember: true } }, run: (_, request) => ask(request as FieldRequest) };
  }

  get waiting() { return this.asked.size; }
  page(slot: string) { return this.held.get(slot); }
  failure(slot: string) { return this.failed.get(slot)?.message; }

  want(wants: readonly Want[]) {
    this.wants = new Map(wants.map(w => [w.slot, { ...w, key: JSON.stringify(w.request) }]));
    for (const slot of this.held.keys()) if (!this.wants.has(slot)) this.held.delete(slot);
    for (const [slot, fault] of this.failed) {
      const wanted = this.wants.get(slot);
      if (!wanted || !fault.retry && fault.key !== wanted.key) {
        this.failed.delete(slot);
        this.setbacks.over(slot);
      }
    }
    for (const [slot, stop] of this.asked) if (!this.wants.has(slot)) { this.asked.delete(slot); stop.abort(); }
    this.fill();
  }

  private lacks({ slot, key }: Wanted) {
    const fault = this.failed.get(slot);
    return (fault?.key !== key || fault.retry) && !this.setbacks.waits(slot)
      && !this.asked.has(slot) && this.held.get(slot)?.key !== key;
  }

  private refused(slot: string, key: string, message: string, retry: boolean) {
    if (!retry && this.wants.get(slot)?.key !== key) return;
    this.failed.set(slot, { key, message, retry });
    if (retry) this.setbacks.add(slot, message, () => this.fill());
  }

  private fill() {
    const next = [...this.wants.values()].filter(w => this.lacks(w)).sort((a, b) => a.side - b.side || b.errorPx - a.errorPx);
    for (const { slot, side, errorPx, request, key } of next) {
      if (this.asked.size >= AT_ONCE) return;
      const stop = new AbortController();
      this.asked.set(slot, stop);
      const mine = () => { if (this.asked.get(slot) !== stop) return false; this.asked.delete(slot); return true; };
      void this.jobs().request<FieldReply>(this.plan, 'page', request, 'screen', stop.signal, () => this.wants.get(slot)?.errorPx ?? errorPx).then(reply => {
        if (!mine()) return;
        if (reply.ok) {
          this.held.set(slot, { side, key, page: reply.value });
          this.failed.delete(slot);
          this.setbacks.over(slot);
        } else this.refused(slot, key, reply.error.message, reply.error.kind === 'worker');
        this.fill();
        this.wake();
      }, (error: unknown) => {
        if (!mine()) return;
        this.refused(slot, key, error instanceof Error ? error.message : String(error), true);
        this.fill();
        this.wake();
      });
    }
  }
}

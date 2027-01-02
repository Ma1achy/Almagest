import { SEARCH_DWELL_MS } from '../../engine/run/level/forecast';
import type { BareSession } from '../../session';

export class SearchHover {
  private address?: string;
  private sinceMs?: number;
  private before?: BareSession['forecast'];
  private wish?: BareSession['forecast'];

  constructor(private readonly visit: Pick<BareSession, 'anticipate' | 'forecast' | 'markDirty'>) {}

  over(address?: string) {
    if (address === this.address) return;
    if (this.wish && this.visit.forecast === this.wish) this.visit.anticipate(this.before);
    this.address = address;
    this.sinceMs = this.wish = this.before = undefined;
    if (address) this.visit.markDirty();
  }

  frame(nowMs: number) {
    if (!this.address || this.wish) return;
    this.sinceMs ??= nowMs;
    const dwellMs = nowMs - this.sinceMs;
    if (dwellMs < SEARCH_DWELL_MS) { this.visit.markDirty(); return; }
    this.before = this.visit.forecast;
    if (this.before?.search || this.before?.route?.length) return;
    this.wish = { search: { address: this.address, dwellMs } };
    this.visit.anticipate(this.wish);
  }
}

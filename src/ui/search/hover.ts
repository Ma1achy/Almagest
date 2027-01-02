import { SEARCH_DWELL_MS } from '../../engine/run/level/forecast';
import type { BareSession } from '../../session';

export class SearchHover {
  private address?: string;
  private sinceMs?: number;
  private told = false;
  private before?: BareSession['forecast'];
  private wish?: BareSession['forecast'];

  constructor(private readonly visit: Pick<BareSession, 'anticipate' | 'expect' | 'forecast' | 'markDirty'>) {}

  over(address?: string) {
    if (address === this.address) return;
    if (this.wish && this.visit.forecast === this.wish) this.visit.anticipate(this.before);
    if (this.told) this.visit.expect('over', []);
    this.told = false;
    this.address = address;
    this.sinceMs = this.wish = this.before = undefined;
    if (address) this.visit.markDirty();
  }

  frame(nowMs: number) {
    if (!this.address || this.wish) return;
    this.sinceMs ??= nowMs;
    const dwellMs = nowMs - this.sinceMs;
    if (dwellMs < SEARCH_DWELL_MS) { this.visit.markDirty(); return; }
    if (!this.told) this.visit.expect('over', [{ address: this.address }]);
    this.told = true;
    this.before = this.visit.forecast;
    if (this.before?.search || this.before?.route?.length) return;
    this.wish = { search: { address: this.address, dwellMs } };
    this.visit.anticipate(this.wish);
  }
}

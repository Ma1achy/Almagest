import type { FlatCatalogue, FlatChange } from '../universe/flat-catalogue';
import type { FlatRows } from './flat-rows';

export class FlatTransfer {
  private sent?: FlatCatalogue;
  private sending?: FlatCatalogue;
  private ready?: FlatCatalogue;

  constructor(private readonly marks: FlatRows, private readonly post: (edit: FlatChange) => void) {}

  /** Those of another frame than the one on show are on their way. */
  get turning() { return !!this.sending && this.sending.frame !== this.sent?.frame; }

  choose(next?: FlatCatalogue) {
    if (this.sending && next?.frame !== this.sending.frame) {
      this.sending = this.ready = undefined;
    }
    if (!next) {
      if (!this.sent) return;
      this.sent = undefined;
      return 'clear';
    }
    if (next !== this.sent && !this.sending) {
      if (!this.sent) this.marks.reserve(this.marks.count + next.capacity);
      this.sending = next;
      next.schedule(this.send(next));
    }
    if (this.ready) {
      this.sent = this.ready;
      this.ready = this.sending = undefined;
      return 'publish';
    }
  }

  private *send(next: FlatCatalogue) {
    for (const edit of next.changes(this.sent)) {
      if (this.sending !== next) return;
      if (edit) this.post(edit);
      yield;
    }
    if (this.sending === next) this.ready = next;
  }
}

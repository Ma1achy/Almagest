interface Pending { late: number; error: string }

/** A frame of a film is kept only when nothing in it waits any more. */
export class FlightWait {
  private waiting?: () => void;
  readonly wake = () => this.waiting?.();

  async next() {
    await new Promise<void>(resolve => { this.waiting = resolve; });
    this.waiting = undefined;
  }

  async settle<T extends Pending>(selected: T, refresh: () => T) {
    while (selected.late && !selected.error) {
      await this.next();
      selected = refresh();
    }
    return selected;
  }
}

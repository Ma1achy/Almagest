// source: flight capture budget after the ground is ready, one second per placement frame
const PLACEMENT_MS = 1000;

interface Pending { groundLate: number; late: number; error: string }

export class FlightWait {
  private waiting?: () => void;
  readonly wake = () => this.waiting?.();

  async settle<T extends Pending>(selected: T, refresh: () => T) {
    let deadline: ReturnType<typeof setTimeout> | undefined;
    let expired = false;
    try {
      while (selected.late && !selected.error && (selected.groundLate || !expired)) {
        if (!selected.groundLate && deadline === undefined) {
          deadline = setTimeout(() => { expired = true; this.wake(); }, PLACEMENT_MS);
        }
        await new Promise<void>(resolve => { this.waiting = resolve; });
        this.waiting = undefined;
        selected = refresh();
      }
      return selected;
    } finally {
      clearTimeout(deadline);
    }
  }
}

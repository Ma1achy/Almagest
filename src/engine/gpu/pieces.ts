import type { PassGuard } from './faults';

/**
 * A frame that goes to the device in several submissions. A wrong command shows when its encoder is finished, so each piece is finished
 * and sent inside an error scope of its own: a refusal names the piece's pass at once. The frame around it stays one: whatever is
 * refused, all of it counts as missing (context.ts refused).
 */
export class FramePieces {
  private passes = new Set<string>();
  private current: string | null = null;
  /** The passes in the piece sent last. */
  sent: readonly string[] = [];
  constructor(private readonly scope: <T>(label: string, run: () => T) => T, private readonly careful: () => boolean) {}

  /** The guard, noting which passes are recorded. */
  noting(guard: PassGuard): PassGuard {
    return {
      skips: pass => guard.skips(pass),
      run: (pass, encode) => {
        this.passes.add(this.current = pass);
        try { return guard.run(pass, encode); } finally { this.current = null; }
      },
    };
  }

  /** Finish and submit what is recorded so far. Only a piece of one pass has a scope and a name; careful frames scope every pass already. */
  send<T>(run: () => T): T {
    const [pass, more] = this.sent = [...this.passes];
    this.passes = new Set(this.current ? [this.current] : []);
    return pass === undefined || more !== undefined || this.careful() ? run() : this.scope(`Display frame, pass '${pass}'`, run);
  }
}

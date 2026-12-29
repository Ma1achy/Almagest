/** Runs of a shared list, handed out first fit; what is given back joins its neighbours. `end` is the length in use, holes included. */
export class Ranges {
  private free: { first: number; n: number }[] = [];
  end = 0;

  /** Whether a run of `n` that begins at `least` or later ends within `room`. */
  fits(n: number, room: number, least = 0): boolean {
    return Math.max(this.end, least) + n <= room || this.free.some(f => f.first + f.n - Math.max(f.first, least) >= n);
  }

  /** A run of `n` that begins at `least` or later. */
  take(n: number, least = 0): number {
    const i = this.free.findIndex(f => f.first + f.n - Math.max(f.first, least) >= n);
    if (i < 0) {
      const first = Math.max(this.end, least), skipped = first - this.end, from = this.end;
      this.end = first + n;
      this.give(from, skipped);
      return first;
    }
    const f = this.free[i]!, first = Math.max(f.first, least), after = f.first + f.n - first - n, before = first - f.first;
    this.free.splice(i, 1, ...before ? [{ first: f.first, n: before }] : [], ...after ? [{ first: first + n, n: after }] : []);
    return first;
  }

  give(first: number, n: number): void {
    if (!n) return;
    const at = this.free.findIndex(f => f.first > first), i = at < 0 ? this.free.length : at;
    this.free.splice(i, 0, { first, n });
    for (let k = Math.min(i, this.free.length - 2); k >= Math.max(i - 1, 0); k--) {
      const a = this.free[k]!, b = this.free[k + 1]!;
      if (a.first + a.n === b.first) { a.n += b.n; this.free.splice(k + 1, 1); }
    }
  }
}

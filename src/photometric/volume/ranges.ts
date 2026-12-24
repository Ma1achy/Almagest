/** Runs of a shared list, handed out first fit; what is given back joins its neighbours. `end` is the length in use, holes included. */
export class Ranges {
  private free: { first: number; n: number }[] = [];
  end = 0;

  take(n: number): number {
    const i = this.free.findIndex(f => f.n >= n);
    if (i < 0) return (this.end += n) - n;
    const f = this.free[i]!, first = f.first;
    f.first += n; f.n -= n;
    if (!f.n) this.free.splice(i, 1);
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

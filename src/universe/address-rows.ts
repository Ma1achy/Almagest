interface Page<T> { rows: T[]; owner: object }

// source: two halves of a split each hold one 4 KiB page of 64-byte catalogue records.
const HALF = 64;

function lowerBound<T extends { key: string }>(rows: T[], key: string) {
  let lo = 0, hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (rows[mid]!.key < key) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export class AddressRows<T extends { key: string }> {
  private owner = {};
  private pages: Page<T>[] = [];
  size = 0;

  fork() {
    const next = new AddressRows<T>();
    this.owner = {};
    next.pages = this.pages.slice();
    next.size = this.size;
    return next;
  }

  private page(key: string) {
    let lo = 0, hi = this.pages.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1, rows = this.pages[mid]!.rows;
      if (rows[rows.length - 1]!.key < key) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  get(key: string) {
    const rows = this.pages[this.page(key)]?.rows;
    if (!rows) return;
    const row = rows[lowerBound(rows, key)];
    return row?.key === key ? row : undefined;
  }

  set(key: string, value?: T) {
    const owner = this.owner, page = this.page(key);
    let block = this.pages[page];
    if (!block) {
      if (!value) return;
      block = this.pages[page] = { owner, rows: [] };
    } else if (block.owner !== owner) block = this.pages[page] = { owner, rows: block.rows.slice() };
    const rows = block.rows, i = lowerBound(rows, key);
    const old = rows[i]?.key === key ? rows[i] : undefined;
    if (old && value) rows[i] = value;
    else if (value) {
      rows.splice(i, 0, value);
      this.size++;
      if (rows.length > 2 * HALF) this.pages.splice(page + 1, 0, { owner, rows: rows.splice(HALF) });
    } else if (old) {
      rows.splice(i, 1);
      this.size--;
      if (!rows.length) this.pages.splice(page, 1);
    }
    return old;
  }

  *changes(old?: AddressRows<T>) {
    const before = old?.pages ?? [];
    let p = 0, q = 0, i = 0, j = 0;
    while (p < before.length || q < this.pages.length) {
      if (!i && !j && before[p] === this.pages[q]) { p++; q++; continue; }
      const a = before[p]?.rows[i], b = this.pages[q]?.rows[j];
      const remove = a && (!b || a.key < b.key);
      const add = b && (!a || b.key < a.key);
      if (a && !add && ++i === before[p]!.rows.length) { p++; i = 0; }
      if (b && !remove && ++j === this.pages[q]!.rows.length) { q++; j = 0; }
      yield { before: add ? undefined : a, after: remove ? undefined : b };
    }
  }

  *values() {
    for (const page of this.pages) yield* page.rows;
  }
}

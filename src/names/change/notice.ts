import { addressKey, bodyAddrKey } from './address';
import { isTile, type ChangeItem } from './record';

type ChangeListener = (addresses: readonly string[]) => void;

export class ChangeNotices {
  private readonly listeners = new Set<ChangeListener>();
  private before?: Map<string, ChangeItem | undefined>;

  constructor(
    private readonly read: (key: string) => ChangeItem | undefined,
    private readonly same: (a: ChangeItem | undefined, b: ChangeItem | undefined) => boolean,
  ) {}

  moved(listener: ChangeListener): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  changing(key: string): void {
    if (this.before && !this.before.has(key)) this.before.set(key, this.read(key));
  }

  batch<T>(work: () => T): T {
    if (this.before || !this.listeners.size) return work();
    const before = this.before = new Map();
    try { return work(); } finally {
      this.before = undefined;
      this.tell(before);
    }
  }

  private tell(before: ReadonlyMap<string, ChangeItem | undefined>): void {
    const addresses = new Set<string>();
    for (const [key, was] of before) {
      const now = this.read(key);
      if (was?.order === now?.order && this.same(was, now)) continue;
      for (const item of [was, now]) {
        if (!item) continue;
        addresses.add(addressKey(item.address));
        if (isTile(item)) {
          const { galaxy, star, body } = item.address;
          addresses.add(bodyAddrKey(galaxy, star, body));
        }
      }
    }
    if (!addresses.size) return;
    const told = Object.freeze([...addresses].sort());
    for (const listener of [...this.listeners]) listener(told);
  }
}

// CPU-only history for reversing a slider or returning to a recent scene.
// Entries are per renderer. Never retain GPU resources or worker contexts.
export class EditCache<T> {
  private readonly entries = new Map<string, {value: T; bytes: number}>();
  private used = 0;
  constructor(private readonly budget: number, private readonly limit = 12) {}

  clear() { this.entries.clear(); this.used = 0; }

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  put(key: string, value: T, bytes: number) {
    const old = this.entries.get(key);
    if (old) {
      this.used -= old.bytes;
      this.entries.delete(key);
    }
    if (bytes > this.budget) return;
    this.entries.set(key, {value, bytes});
    this.used += bytes;
    while (this.entries.size > this.limit || this.used > this.budget) {
      const first = this.entries.keys().next().value!;
      this.used -= this.entries.get(first)!.bytes;
      this.entries.delete(first);
    }
  }
}

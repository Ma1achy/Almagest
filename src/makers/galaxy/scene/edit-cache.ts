// CPU-only history for reversing a slider or returning to a recent scene.
// Entries are per renderer. Never retain GPU resources or worker contexts.
export class EditCache<T> {
  private readonly entries = new Map<string, {value: T; bytes: number; usedMs: number}>();
  private used = 0;
  constructor(private readonly budget: number, private readonly limit = 12,
    private readonly expiry?: { ageMs: number; nowMs: () => number }) {}

  get bytes() { return this.used; }
  trim() {
    const oldest = this.expiry ? this.expiry.nowMs() - this.expiry.ageMs : -Infinity;
    for (const [key, entry] of this.entries) {
      if (this.entries.size <= this.limit && this.used <= this.budget && entry.usedMs >= oldest) break;
      this.used -= entry.bytes;
      this.entries.delete(key);
    }
  }

  clear() { this.entries.clear(); this.used = 0; }

  get(key: string): T | undefined {
    if (this.expiry) this.trim();
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    if (this.expiry) entry.usedMs = this.expiry.nowMs();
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
    this.entries.set(key, {value, bytes, usedMs: this.expiry?.nowMs() ?? 0});
    this.used += bytes;
    this.trim();
  }
}

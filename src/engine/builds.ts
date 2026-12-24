/** Work on the graphics card before a level may be shown: one queue for every kind, a fixed amount of time a frame, largest error on the screen first. */
import { recordText } from './jobs';
import type { AnyKind } from './kind';

/** No single build may take longer: a system may take the card away from who holds it. */
export const LONGEST_BUILD_MS = 60;
interface Wish { key: string; kind: AnyKind; build: string; data: any; priority: number; ms: number }

export class Builds {
  private wishes = new Map<string, Wish>();
  private readonly made = new Set<string>();
  private readonly refused = new Set<string>();
  constructor(private readonly say: (text: string) => void = t => console.error(t)) {}

  ask(kind: AnyKind, build: string, data: unknown, priority: number): string {
    const key = `${kind.id}|${build}|${recordText(data)}`;
    if (this.made.has(key) || this.refused.has(key)) return key;
    const ms = kind.builds![build]!.estimateMs(data);
    if (!(ms <= LONGEST_BUILD_MS)) { this.refused.add(key); this.say(`The build '${build}' of '${kind.id}' wants ${ms} ms at once; ${LONGEST_BUILD_MS} is the most. Cut it into parts.`); return key; }
    const had = this.wishes.get(key);
    if (had) had.priority = Math.max(had.priority, priority); else this.wishes.set(key, { key, kind, build, data, priority, ms });
    return key;
  }
  ready(key: string): boolean { return this.made.has(key); }
  /** At least one a frame, however small the budget: else a dear one would never come. */
  run(enc: GPUCommandEncoder, budgetMs: number): number {
    const list = [...this.wishes.values()].sort((a, b) => b.priority - a.priority || (a.key < b.key ? -1 : 1));
    this.wishes.clear();
    let spent = 0;
    for (const w of list) {
      if (spent > 0 && spent + w.ms > budgetMs) continue;
      w.kind.builds![w.build]!.encode(enc, w.data);
      this.made.add(w.key); spent += w.ms;
    }
    return spent;
  }
  /** What was built is gone with the device or with a refused frame. */
  forget(): void { this.made.clear(); }
}

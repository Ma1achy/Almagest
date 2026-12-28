import type { UnixMilliseconds } from '../../../../core/units';
import { type Store, read, write } from './records';

const LOSSES_KEY = 'almagest.gpu.losses';
const KEPT = 5;
const PAIR_MS = 120_000, REST_MS = 125_000;
const SAME_MS = 2000;
export const BLAME_MS = 10 * 60_000;

export type Part = 'living planet' | 'black hole' | 'film' | 'dark matter';
export interface Sent { kind: string; passes: readonly string[]; joined: boolean }
export interface Shown { scene: string; width: number; height: number; parts: readonly Part[] }
export interface Loss extends Shown {
  at: UnixMilliseconds;
  reason: string; message: string; build: string;
  tier: number; liveBytes: number;
  sent: Sent | null;
  asked?: Part[];
}

export const plain = (text: string) => text.replace(/\b(?:https?|file|blob|data):[^\s)'"]+/g, '<address>').replace(/(?:[A-Z]:\\|\/(?:Users|home)\/)[^\s)'"]+/gi, '<path>').slice(0, 1500);

const unasked = (l: Loss) => l.reason !== 'destroyed';
const parts = (v: unknown) => Array.isArray(v) && v.every(p => typeof p === 'string' && Object.hasOwn(PLAIN, p));
const whole = (l: Loss | null) => !!l && [l.at, l.width, l.height, l.tier, l.liveBytes].every(Number.isFinite) &&
  [l.message, l.build, l.scene, l.reason].every(s => typeof s === 'string') && parts(l.parts) &&
  (l.asked === undefined || parts(l.asked)) && (l.sent === null || !!l.sent && typeof l.sent.kind === 'string' &&
    typeof l.sent.joined === 'boolean' && Array.isArray(l.sent.passes) && l.sent.passes.every(p => typeof p === 'string'));

export class Losses {
  private own: Loss[] = [];
  private unsaved = false;
  constructor(private readonly store: Store | null) {}

  all(): Loss[] { return this.unsaved ? this.own : read(this.store, LOSSES_KEY, (v): v is Loss[] => Array.isArray(v) && v.every(whole)) ?? this.own; }
  keep(loss: Loss): void { this.put([...this.all(), { ...loss, message: plain(loss.message || '').slice(0, 300) }].slice(-KEPT)); }
  private put(all: Loss[]): void { this.own = all; this.unsaved = !write(this.store, LOSSES_KEY, all); }

  private deaths(): Loss[] { return this.all().filter(unasked).filter((l, i, all) => !all[i + 1] || all[i + 1]!.at - l.at >= SAME_MS); }

  rest(now: number): number {
    const near = this.deaths().filter(l => l.at <= now && now - l.at < REST_MS);
    const first = near.at(-2);
    return first && near.at(-1)!.at - first.at < PAIR_MS ? first.at + REST_MS - now : 0;
  }
  blamed(): Part[] {
    const all = this.deaths(), last = all.pop();
    return last ? last.parts.filter(p => all.some(l => last.at - l.at < BLAME_MS && l.parts.includes(p))) : [];
  }
  stillOut(now: number): Part[] {
    const last = this.deaths().at(-1);
    return last && now - last.at < BLAME_MS ? this.blamed().filter(p => !last.asked?.includes(p)) : [];
  }
  asked(parts: readonly Part[]): void {
    const all = this.all(); if (!all.length) return;
    this.put(all.map(l => ({ ...l, asked: [...new Set([...l.asked ?? [], ...parts])] })));
  }
}

const PLAIN: Record<Part, string> = {
  'living planet': 'The planet is drawn plain. Choose the place again for its sea and clouds.',
  'black hole': 'The black hole is drawn without its disc. Choose the place again to bring it back.',
  film: 'Film is left out. Choose the film again to use it.',
  'dark matter': 'Dark matter is left out. Turn it off and on to show it.',
};

export class LeftOut {
  private readonly out = new Map<Part, string>();
  constructor(private readonly forgiven: (parts: Part[]) => void = () => {}) {}
  get parts(): Part[] { return [...this.out.keys()]; }
  has(part: Part): boolean { return this.out.has(part); }
  get line(): string {
    const { parts } = this;
    return parts.length > 1 ? `Left out: ${parts.join(', ')}. Choose them again to show them.` : parts.length ? PLAIN[parts[0]!] : '';
  }
  leave(parts: readonly Part[], scene?: ReadonlyMap<Part, string>): void { for (const p of parts) this.out.set(p, scene?.get(p) ?? ''); }
  ask(...parts: Part[]): void {
    const back = parts.filter(p => this.out.delete(p));
    if (back.length) this.forgiven(back);
  }
  follow(scene: ReadonlyMap<Part, string>): void {
    for (const [part, was] of this.out) {
      const now = scene.get(part);
      if (!was) { if (now) this.out.set(part, now); } else if (now !== was) this.ask(part);
    }
  }
}

const two = (n: number) => String(n).padStart(2, '0');
export function lossLines(losses: readonly Loss[]): string[] {
  return losses.map(l => {
    const t = new Date(l.at);
    return [`${t.getUTCFullYear()}-${two(t.getUTCMonth() + 1)}-${two(t.getUTCDate())} ${two(t.getUTCHours())}:${two(
      t.getUTCMinutes())}:${two(t.getUTCSeconds())} UTC`, `${l.reason}${l.message ? ': ' + plain(l.message)
        : ''}`, `build ${l.build}`, `${l.width} × ${l.height}, tier ${l.tier}, ${Math.round(l.liveBytes / 1e6)} MB`,
      `${l.scene || 'nothing drawn yet'}${l.parts.length ? ' with ' + l.parts.join(', ') : ''}`, l.sent
        ? `last sent: ${l.sent.kind} (${l.sent.passes.join(', ') || 'no names'}), passes ${l.sent.joined ? 'joined' : 'cut apart'}` : 'nothing sent'].join('; ');
  });
}

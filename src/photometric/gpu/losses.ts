// What is kept of the times the browser took the graphics device: the last few, across reloads, for the report and for two decisions.
// Chromium gives a host no device for two minutes after two crashes of its graphics process within two minutes, so when to ask again
// follows from them; and a part of the picture that was there at two of them is left out.
import { local, read, write } from './recovery';

const LOSSES_KEY = 'almagest.gpu.losses';
const KEPT = 5;
/** Two losses within this: the browser gives nothing until the first is as old. We ask a little later than that. */
const PAIR_MS = 120_000, REST_MS = 125_000;
/** One death takes the devices of all open pages: what they write down at the same moment is one. A page itself waits longer than this. */
const SAME_MS = 2000;
/** The same part on the screen at two losses within this is left out. */
export const BLAME_MS = 10 * 60_000;

/** Parts of a picture that take the graphics card longest and can be left out. */
export type Part = 'living planet' | 'black hole' | 'film' | 'dark matter';
/** The last piece of work that went to the device: its kind, the passes in it, and whether the frame went as one. */
export interface Sent { kind: string; passes: readonly string[]; joined: boolean }
/** What the last frame showed. */
export interface Shown { scene: string; width: number; height: number; parts: readonly Part[] }
export interface Loss extends Shown {
  /** Milliseconds since 1970. */ at: number;
  reason: string; message: string; build: string;
  tier: number; liveBytes: number;
  sent: Sent | null;
  /** Parts that were asked for again since. */ asked?: Part[];
}

/** Without addresses and paths. */
export const plain = (text: string) => text.replace(/\b(?:https?|file|blob|data):[^\s)'"]+/g, '<address>').replace(/(?:[A-Z]:\\|\/(?:Users|home)\/)[^\s)'"]+/gi, '<path>').slice(0, 1500);

/** A loss that nobody asked for: `destroyed` is a test's or a tool's. */
const unasked = (l: Loss) => l.reason !== 'destroyed';
const whole = (l: Loss | null) => !!l && Number.isFinite(l.at) && Array.isArray(l.parts);

export class Losses {
  /** Of this page, for a browser that stores nothing. */
  private own: Loss[] = [];
  constructor(private readonly store = local()) {}

  /** First to last. */
  all(): Loss[] { const kept = read<Loss[]>(this.store, LOSSES_KEY); return Array.isArray(kept) ? kept.filter(whole) : this.own; }
  keep(loss: Loss): void { this.put([...this.all(), { ...loss, message: plain(loss.message || '').slice(0, 300) }].slice(-KEPT)); }
  private put(all: Loss[]): void { this.own = all; write(this.store, LOSSES_KEY, all); }

  /** Those that nobody asked for, each once. */
  private deaths(): Loss[] { return this.all().filter(unasked).filter((l, i, all) => !all[i + 1] || all[i + 1]!.at - l.at >= SAME_MS); }

  /** Milliseconds in which the browser would refuse: nothing is asked for meanwhile. */
  rest(now = Date.now()): number {
    const near = this.deaths().filter(l => l.at <= now && now - l.at < REST_MS);
    const first = near.at(-2);
    return first && near.at(-1)!.at - first.at < PAIR_MS ? first.at + REST_MS - now : 0;
  }
  /** Parts on the screen at the last loss and at another shortly before. */
  blamed(): Part[] {
    const all = this.deaths(), last = all.pop();
    return last ? last.parts.filter(p => all.some(l => last.at - l.at < BLAME_MS && l.parts.includes(p))) : [];
  }
  /** What a new page leaves out: what the one before it left out, unless it was asked for since. */
  stillOut(now = Date.now()): Part[] {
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

/** Parts of the picture that are left out until somebody asks for them again. */
export class LeftOut {
  /** Each with what stood for it when it was left out: a film's name, the bodies of a system. Another one there is asked for anew. */
  private readonly out = new Map<Part, string>();
  constructor(private readonly forgiven: (parts: Part[]) => void = () => {}) {}
  get parts(): Part[] { return [...this.out.keys()]; }
  has(part: Part): boolean { return this.out.has(part); }
  /** One line for the person, or nothing. */
  get line(): string {
    const { parts } = this;
    return parts.length > 1 ? `Left out: ${parts.join(', ')}. Choose them again to show them.` : parts.length ? PLAIN[parts[0]!] : '';
  }
  leave(parts: readonly Part[], scene?: ReadonlyMap<Part, string>): void { for (const p of parts) this.out.set(p, scene?.get(p) ?? ''); }
  /** Somebody chose these. */
  ask(...parts: Part[]): void {
    const back = parts.filter(p => this.out.delete(p));
    if (back.length) this.forgiven(back);
  }
  /** What the scene holds now: a part that was switched off or changed for another counts as asked for. */
  follow(scene: ReadonlyMap<Part, string>): void {
    for (const [part, was] of this.out) {
      const now = scene.get(part);
      // Left out since the page began: the scene it belongs to may still be on its way.
      if (!was) { if (now) this.out.set(part, now); } else if (now !== was) this.ask(part);
    }
  }
}

const two = (n: number) => String(n).padStart(2, '0');
/** The kept losses as lines of a report. */
export function lossLines(losses: readonly Loss[]): string[] {
  return losses.map(l => {
    const t = new Date(l.at);
    return [`${t.getUTCFullYear()}-${two(t.getUTCMonth() + 1)}-${two(t.getUTCDate())} ${two(t.getUTCHours())}:${two(t.getUTCMinutes())}:${two(t.getUTCSeconds())} UTC`, `${l.reason}${l.message ? ': ' + plain(l.message) : ''}`, `build ${l.build}`, `${l.width} × ${l.height}, tier ${l.tier}, ${Math.round(l.liveBytes / 1e6)} MB`,
      `${l.scene || 'nothing drawn yet'}${l.parts.length ? ' with ' + l.parts.join(', ') : ''}`, l.sent ? `last sent: ${l.sent.kind} (${l.sent.passes.join(', ') || 'no names'}), passes ${l.sent.joined ? 'joined' : 'cut apart'}` : 'nothing sent'].join('; ');
  });
}

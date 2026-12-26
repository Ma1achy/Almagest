/**
 * Controllers through the Gamepad API. All pads that are plugged in count as one, so that two people, or a pad and an arcade stick, can share.
 * A browser shows a pad only after a button on it was pressed, and only to a page in front.
 */
import { PAD } from './inputs';
import type { Event } from './hands';
import type { PadMap } from './profile';

export interface PadLike { readonly index: number; readonly id: string; readonly mapping: string; readonly connected: boolean; readonly axes: readonly number[]; readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[]; readonly vibrationActuator?: unknown }
export type Family = 'letters' | 'shapes' | 'swapped' | 'plain';
/** What is written on the four right-hand buttons, by maker and model as the browser reports them. Names are data from public USB lists. */
const KNOWN: readonly { vendor: string; product?: RegExp; family: Family; name: string }[] = [
  { vendor: '054c', product: /^0268$/, family: 'shapes', name: 'DualShock 3' }, { vendor: '054c', product: /^(05c4|09cc|0ba0)$/, family: 'shapes', name: 'DualShock 4' },
  { vendor: '054c', product: /^(0ce6|0df2)$/, family: 'shapes', name: 'DualSense' }, { vendor: '054c', family: 'shapes', name: 'PlayStation pad' },
  { vendor: '045e', product: /^(028e|028f|0291|0719)$/, family: 'letters', name: 'Xbox 360 pad' }, { vendor: '045e', product: /^(0b12|0b13)$/, family: 'letters', name: 'Xbox Series pad' }, { vendor: '045e', family: 'letters', name: 'Xbox pad' },
  { vendor: '057e', product: /^2009$/, family: 'swapped', name: 'Switch Pro pad' }, { vendor: '057e', product: /^(2006|2007|200e)$/, family: 'swapped', name: 'Joy-Con' }, { vendor: '057e', family: 'swapped', name: 'Nintendo pad' },
  { vendor: '28de', family: 'letters', name: 'Steam pad' }, { vendor: '18d1', product: /^9400$/, family: 'letters', name: 'Stadia pad' }, { vendor: '046d', family: 'letters', name: 'Logitech pad' }, { vendor: '2dc8', family: 'swapped', name: '8BitDo pad' }, { vendor: '1532', family: 'letters', name: 'Razer pad' }, { vendor: '0f0d', family: 'letters', name: 'Hori pad' }, { vendor: '20d6', family: 'letters', name: 'PowerA pad' }, { vendor: '0e6f', family: 'letters', name: 'PDP pad' },
];
export function identify(id: string): { family: Family; name: string } {
  // Chromium: `Name (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)`. Firefox and Safari: `054c-0ce6-Name`, there without leading zeros at times.
  const m = /vendor:\s*([0-9a-f]{4})\s+product:\s*([0-9a-f]{4})/i.exec(id) ?? /^\s*([0-9a-f]{1,4})-([0-9a-f]{1,4})-/i.exec(id);
  const vendor = m?.[1]!.toLowerCase().padStart(4, '0'), product = m?.[2]!.toLowerCase().padStart(4, '0');
  const k = vendor && KNOWN.find(k => k.vendor === vendor && (!k.product || k.product.test(product!)));
  if (k) return { family: k.family, name: k.name };
  if (/xbox|xinput/i.test(id)) return { family: 'letters', name: 'Xbox pad' };
  if (/dualsense|dualshock|playstation|wireless controller/i.test(id)) return { family: 'shapes', name: 'PlayStation pad' };
  if (/pro controller|joy-?con|nintendo/i.test(id)) return { family: 'swapped', name: 'Nintendo pad' };
  return { family: 'plain', name: id.replace(/\(.*\)|^[0-9a-f]{1,4}-[0-9a-f]{1,4}-/gi, '').trim().slice(0, 40) || 'Controller' };
}
export const usable = (p: PadLike, maps: Record<string, PadMap>) => p.mapping === 'standard' || !!maps[p.id];

/** A direction key that reports as one axis goes round in steps of 2/7 and rests outside -1 to 1. */
const HAT = 16 / 7;
function pushed(x: number, on: number, off: number): number {
  if (Math.abs(off) > 1.05) { const d = Math.abs(((x - on) % HAT + 1.5 * HAT) % HAT - HAT / 2); return Math.abs(x) <= 1.05 && d < 0.32 ? 1 : 0; }
  return Math.min(1, Math.max(0, (x - off) / (on - off)));
}
export function standard(p: PadLike, map?: PadMap): { buttons: number[]; axes: number[] } {
  if (!map) return { buttons: Array.from({ length: 17 }, (_, i) => { const b = p.buttons[i]; return b ? Math.max(b.value, b.pressed ? 0.51 : 0) : 0; }), axes: [0, 1, 2, 3].map(i => p.axes[i] ?? 0) };
  return {
    buttons: Array.from({ length: 17 }, (_, i) => { const m = map.buttons[i]; if (!m) return 0; if ('b' in m) { const b = p.buttons[m.b]; return b ? Math.max(b.value, b.pressed ? 1 : 0) : 0; } return pushed(p.axes[m.a] ?? m.off, m.on, m.off); }),
    axes: [0, 1, 2, 3].map(i => { const m = map.axes[i]; return m ? (p.axes[m.a] ?? 0) * m.sign + 0 : 0; }),
  };
}

const finite = (x: number) => Number.isFinite(x) ? x : 0;
export class Pads {
  private buttons = new Float64Array(17); private axes = [0, 0, 0, 0]; private here = new Map<number, string>();
  /** Pads seen now that cannot be used before they are set up. */ strange: PadLike[] = [];
  latest?: PadLike;
  onChange?: (what: 'came' | 'went', p: { id: string; name: string }) => void;
  constructor(private say: (e: Event) => void, private maps: () => Record<string, PadMap>) {}
  get count() { return this.here.size; }
  /** Once a frame. `list` may have holes. */
  read(list: readonly (PadLike | null)[], at: number): void {
    const now = new Map<number, string>(), b = new Float64Array(17), a = [0, 0, 0, 0]; this.strange = [];
    let lost = false;
    for (const p of list) {
      if (!p?.connected) continue;
      now.set(p.index, p.id);
      if (this.here.get(p.index) !== p.id) this.onChange?.('came', { id: p.id, name: identify(p.id).name });
      const map = p.mapping === 'standard' ? undefined : this.maps()[p.id];
      if (!usable(p, this.maps())) { this.strange.push(p); continue; }
      const s = standard(p, map); let busy = false;
      s.buttons.forEach((v, i) => { v = finite(v); if (v > b[i]!) b[i] = v; busy ||= v > 0.3; });
      for (const i of [0, 2]) { const x = finite(s.axes[i]!), y = finite(s.axes[i + 1]!); if (Math.hypot(x, y) > Math.hypot(a[i]!, a[i + 1]!)) { a[i] = x; a[i + 1] = y; } busy ||= Math.hypot(x, y) > 0.35; }
      if (busy || !this.latest || !this.latest.connected) this.latest = p;
    }
    for (const [i, id] of this.here) if (now.get(i) !== id) { lost = true; if (this.latest?.index === i) this.latest = undefined; this.onChange?.('went', { id, name: identify(id).name }); }
    this.here = now;
    if (lost) { this.say({ at, kind: 'gone', device: 'pad' }); this.buttons.fill(0); this.axes = [0, 0, 0, 0]; }
    for (let i = 0; i < 17; i++) if (b[i] !== this.buttons[i]) {
      const input = `pad:${i}`, was = this.buttons[i]!, v = b[i]!;
      if (i === PAD.l2 || i === PAD.r2) this.say({ at, kind: 'push', input, x: v });
      else if ((v > 0.5) !== (was > 0.5)) this.say({ at, kind: v > 0.5 ? 'down' : 'up', input });
    }
    for (const [i, s] of [[0, 'ls'], [2, 'rs']] as const) if (a[i] !== this.axes[i] || a[i + 1] !== this.axes[i + 1]) this.say({ at, kind: 'stick', input: `pad:${s}`, x: a[i]!, y: a[i + 1]! });
    this.buttons = b; this.axes = a;
  }
  /** A short shake, where the browser and the pad can. */
  shake(strength: number, ms: number): void {
    const v = this.latest?.vibrationActuator as { playEffect?: (kind: string, o: object) => Promise<unknown> } | undefined;
    try { v?.playEffect?.('dual-rumble', { duration: Math.min(ms, 400), strongMagnitude: Math.min(1, strength), weakMagnitude: Math.min(1, strength) }).catch(() => undefined); } catch { /* no shake here */ }
  }
}

/** The questions of the set-up, in order. */
export const QUESTIONS: readonly { ask: string; button?: number; axis?: number }[] = [
  { ask: 'Press the lowest of the four right-hand buttons', button: PAD.south }, { ask: 'Press the right one of the four', button: PAD.east }, { ask: 'Press the left one of the four', button: PAD.west }, { ask: 'Press the top one of the four', button: PAD.north },
  { ask: 'Press up on the cross', button: PAD.up }, { ask: 'Press down on the cross', button: PAD.down }, { ask: 'Press left on the cross', button: PAD.left }, { ask: 'Press right on the cross', button: PAD.right },
  { ask: 'Push the left stick to the right', axis: 0 }, { ask: 'Pull the left stick down', axis: 1 }, { ask: 'Push the right stick to the right', axis: 2 }, { ask: 'Pull the right stick down', axis: 3 },
  { ask: 'Press the upper left shoulder', button: PAD.l1 }, { ask: 'Press the upper right shoulder', button: PAD.r1 }, { ask: 'Pull the left trigger', button: PAD.l2 }, { ask: 'Pull the right trigger', button: PAD.r2 },
  { ask: 'Press the small left button in the middle', button: PAD.select }, { ask: 'Press the small right button in the middle', button: PAD.start }, { ask: 'Press the left stick in', button: PAD.l3 }, { ask: 'Press the right stick in', button: PAD.r3 },
];
/** Learns a pad that has its own order, one question at a time. A question left alone for `patience` ms is passed over. */
export class Learn {
  map: PadMap = { buttons: {}, axes: {} }; n = 0;
  private calm: number[] | undefined; private wait = true; private since?: number;
  constructor(readonly patience = 6000) {}
  get done() { return this.n >= QUESTIONS.length; }
  get question() { return QUESTIONS[this.n]?.ask; }
  /** Share of the patience used. */ left(at: number) { return this.since === undefined ? 0 : Math.min(1, (at - this.since) / this.patience); }
  private next(at: number) { this.n++; this.wait = true; this.since = at; }
  read(p: PadLike, at: number): void {
    if (this.done) return;
    this.since ??= at;
    const down = p.buttons.findIndex(b => b.pressed || b.value > 0.6);
    this.calm ??= [...p.axes];
    const far = p.axes.map((x, i) => Math.abs(x - this.calm![i]!)), most = far.indexOf(Math.max(0, ...far)), moved = (far[most] ?? 0) > 0.55;
    if (this.wait) { if (down < 0 && !((far[most] ?? 0) > 0.25)) { this.wait = false; this.since = at; } else if (at - this.since > this.patience) this.next(at); return; }
    const q = QUESTIONS[this.n]!;
    if (q.button !== undefined && down >= 0) { this.map.buttons[q.button] = { b: down }; this.next(at); }
    else if (moved && q.button !== undefined) { this.map.buttons[q.button] = { a: most, on: Math.round(p.axes[most]! * 1000) / 1000, off: Math.round(this.calm[most]! * 1000) / 1000 }; this.next(at); }
    else if (moved && q.axis !== undefined) { this.map.axes[q.axis] = { a: most, sign: p.axes[most]! > this.calm[most]! ? 1 : -1 }; this.next(at); }
    else if (at - this.since > this.patience) this.next(at);
  }
}

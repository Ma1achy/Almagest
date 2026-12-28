import { noteFault } from '../../core/spawn';
import { attempt } from '../../core/result';
import { SLOTS, meet, slot, type ActionId, type Slot } from './actions';
import { DEFAULTS, FIXED, SETS, type Bindings } from './defaults';
import { DEVICES, binding, deviceOf, kept, text, touches, unfit, type Binding, type Device } from './inputs';

export interface Feel {
    padTurn: number; mouseTurn: number; touchTurn: number; keyTurn: number;
  padInvertX: boolean; padInvertY: boolean; mouseInvertX: boolean; mouseInvertY: boolean;
    dead: number;
    curve: number;
  /** Seconds a turn by stick or key takes to follow. */ smooth: number;
    doubleMs: number;
  rumble: boolean;
    toggle: Partial<Record<ActionId, boolean>>;
}
export const FEEL: Feel = { padTurn: 1, mouseTurn: 1, touchTurn: 1, keyTurn: 0.6, padInvertX: false, padInvertY: false, mouseInvertX: false, mouseInvertY: false, dead: 0.12, curve: 2, smooth: 0.06, doubleMs: 400, rumble: false, toggle: {} };
export const LIMITS: Partial<Record<keyof Feel, readonly [least: number, most: number, step: number]>> = { padTurn: [0.2, 3, 0.1], mouseTurn: [0.2, 3, 0.1], touchTurn: [0.2, 3, 0.1], keyTurn: [0.2, 3, 0.1], dead: [0, 0.5, 0.02], curve: [1, 3, 0.25], smooth: [0, 0.3, 0.02], doubleMs: [200, 1200, 100] };

export const PER_ACTION = 2;
export interface Clash { slot: Slot; text: string }

export class Profile {
  private own: Bindings = {};
  feel: Feel = structuredClone(FEEL);
  pads: Record<string, PadMap> = {};
    set?: 'left' | 'right';
    version = 0;

  private base(id: string): Bindings[string] { return (this.set && SETS[this.set][id]) || DEFAULTS[id] || {}; }
  list(id: string, device: Device): readonly string[] { return this.own[id]?.[device] ?? this.base(id)[device] ?? []; }
  all(id: string): Binding[] {
    const out = DEVICES.flatMap(d => this.list(id, d));
    for (const f of FIXED[id] ?? []) if (!out.includes(f)) out.push(f);
    return out.map(t => binding(t)!);
  }
  changed(id: string, device: Device) { return this.own[id]?.[device] !== undefined; }
  get touched() { return Object.keys(this.own).length > 0 || !!this.set; }

  clashes(id: string, b: Binding): Clash[] {
    const s = slot(id)!, out: Clash[] = [];
    for (const o of SLOTS) {
      if (o.id === id || !meet(o.action, s.action)) continue;
      const hit = this.all(o.id).find(x => x.mod === b.mod && touches(x.input, b.input));
      if (hit) out.push({ slot: o, text: text(hit) });
    }
    return out;
  }
  refuse(id: string, b: Binding): string | undefined {
    const s = slot(id)!, why = unfit(s, b.input) ?? kept(b);
    if (why) return FIXED[id]?.includes(text(b)) ? undefined : why;
    const fixed = this.clashes(id, b).find(c => FIXED[c.slot.id]?.includes(c.text));
    return fixed && `This always means “${fixed.slot.label}” here.`;
  }
  private write(id: string, device: Device, list: string[]) {
    const own = { ...this.own[id], [device]: list }, was = this.base(id)[device] ?? [];
    if (list.length === was.length && list.every((v, i) => v === was[i])) delete own[device];
    if (Object.keys(own).length) this.own[id] = own; else delete this.own[id];
    this.version++;
  }
  bind(id: string, b: Binding, place = 0): void {
    const d = deviceOf(b.input), list = [...this.list(id, d)], t = text(b), at = list.indexOf(t);
    if (at >= 0 && at !== place) list.splice(at, 1);
    list[Math.min(place, list.length)] = t;
    this.write(id, d, list.slice(0, PER_ACTION));
  }
  clear(id: string, device: Device, place?: number): void { this.write(id, device, place === undefined ? [] : this.list(id, device).filter((_, i) => i !== place)); }
  swap(id: string, b: Binding, place = 0, dry = false): { slot: Slot; got?: string }[] {
    const d = deviceOf(b.input), old = this.list(id, d)[place], out: { slot: Slot; got?: string }[] = [], work = dry ? this.copy() : this;
    const others = work.clashes(id, b);
    for (const c of others) work.clear(c.slot.id, d, work.list(c.slot.id, d).indexOf(c.text));
    work.bind(id, b, place);
    let free = old;
    for (const c of others) {
      const o = free ? binding(free)! : undefined, fits = o && !work.refuse(c.slot.id, o) && !work.clashes(c.slot.id, o).length;
      if (fits) { work.write(c.slot.id, d, [...work.list(c.slot.id, d), free!]); free = undefined; }
      out.push({ slot: c.slot, ...(fits ? { got: old } : {}) });
    }
    return out;
  }
  reset(id: string, device?: Device): void {
    for (const d of device ? [device] : DEVICES) {
      this.write(id, d, [...this.base(id)[d] ?? []]);
      for (const t of this.list(id, d)) for (const c of this.clashes(id, binding(t)!)) this.clear(c.slot.id, d, this.list(c.slot.id, d).indexOf(c.text));
    }
  }
  resetAll(): void { this.own = {}; this.set = undefined; this.feel = structuredClone(FEEL); this.version++; }
  useSet(set?: 'left' | 'right'): void { this.own = {}; this.set = set; this.version++; }
  copy(): Profile { return Profile.read(this.file()).profile; }

  file(): string {
    const feel = Object.fromEntries(Object.entries(this.feel).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(FEEL[k as keyof Feel])));
    return JSON.stringify({ almagest: 'controls', version: 1, ...(this.set ? { set: this.set } : {}), bindings: this.own, feel, pads: this.pads }, null, 1);
  }
  static read(source: string | null | undefined): { profile: Profile; dropped: number; broken: boolean } {
    const profile = new Profile(); let dropped = 0;
    if (source === null || source === undefined) return { profile, dropped, broken: false };
    if (source.length > MOST) return { profile, dropped, broken: true };
    const parsed = attempt(() => JSON.parse(source) as unknown, cause => ({ kind: 'json', cause } as const));
    if (!parsed.ok) return { profile, dropped, broken: true };
    const data = parsed.value;
    if (!isRecord(data) || data.almagest !== 'controls' || data.version !== 1) return { profile, dropped, broken: true };
    if (data.set === 'left' || data.set === 'right') profile.set = data.set;
    const later: [string, Device, Binding][] = [];
    for (const [id, set] of entries(data.bindings)) {
      const s = slot(id); if (!s || !isRecord(set)) { dropped++; continue; }
      for (const d of DEVICES) {
        const list = set[d]; if (list === undefined) continue;
        if (!Array.isArray(list)) { dropped++; continue; }
        const good: Binding[] = [];
        for (const t of list.slice(0, PER_ACTION)) { const b = binding(t); if (b && deviceOf(b.input) === d && !unfit(s, b.input) && (!kept(b) || FIXED[id]?.includes(text(b)))) good.push(b); else dropped++; }
        profile.own[id] = { ...profile.own[id], [d]: [] };
        for (const b of good) later.push([id, d, b]);
      }
    }
    for (const [id, d, b] of later) {
      if (profile.refuse(id, b) || profile.clashes(id, b).length) { dropped++; continue; }
      profile.own[id]![d] = [...profile.own[id]![d]!, text(b)];
    }
    for (const [k, v] of entries(data.feel)) {
      const lim = LIMITS[k as keyof Feel];
      if (lim && typeof v === 'number' && Number.isFinite(v)) Object.assign(profile.feel, { [k]: Math.min(lim[1], Math.max(lim[0], v)) });
      else if (typeof v === 'boolean' && Object.hasOwn(FEEL, k) && typeof FEEL[k as keyof Feel] === 'boolean') Object.assign(profile.feel, { [k]: v });
      else if (k === 'toggle' && isRecord(v)) { for (const [id, on] of entries(v)) if (on === true && slot(id)?.action.kind === 'hold') profile.feel.toggle[id as ActionId] = true; } else dropped++;
    }
    for (const [id, m] of entries(data.pads)) { const map = readMap(m); if (map && id.length < 200) profile.pads[id] = map; else dropped++; }
    return { profile, dropped, broken: false };
  }
}
export interface PadMap { buttons: Record<number, { b: number } | { a: number; on: number; off: number }>; axes: Record<number, { a: number; sign: 1 | -1 }> }
const MOST = 65536;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const entries = (v: unknown) => isRecord(v) ? Object.entries(v).slice(0, 500) : [];
const small = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 64;
function readMap(m: unknown): PadMap | undefined {
  if (!isRecord(m)) return undefined;
  const out: PadMap = { buttons: {}, axes: {} };
  for (const [k, v] of entries(m.buttons)) if (small(Number(k)) && Number(k) < 17 && isRecord(v)) {
    if (small(v.b)) out.buttons[Number(k)] = { b: v.b };
    else if (small(v.a) && typeof v.on === 'number' && typeof v.off === 'number' && v.on !== v.off) out.buttons[Number(k)] = { a: v.a, on: v.on, off: v.off };
  }
  for (const [k, v] of entries(m.axes)) if (small(Number(k)) && Number(k) < 4 && isRecord(v) && small(v.a)) out.axes[Number(k)] = { a: v.a, sign: v.sign === -1 ? -1 : 1 };
  return out;
}

export const PLACE = 'almagest.controls';
export interface Shelf { getItem(k: string): string | null; setItem(k: string, v: string): void }
export function load(shelf: () => Shelf): { profile: Profile; note?: string } {
  const saved = attempt(() => shelf().getItem(PLACE), cause => ({ kind: 'read', cause } as const));
  if (!saved.ok) return { profile: new Profile(), note: 'This browser keeps no settings. Changes last until the page closes.' };
  const got = Profile.read(saved.value);
  return { profile: got.profile, ...(got.broken ? { note: 'Your controls could not be read. The usual ones are back.' } : got.dropped ? { note: `${got.dropped} of your bindings could not be read.` } : {}) };
}
export function save(shelf: () => Shelf, p: Profile): boolean {
  const written = attempt(() => shelf().setItem(PLACE, p.file()), cause => ({ kind: 'save', cause } as const));
  if (!written.ok) noteFault('Could not save your controls', String(written.error.cause));
  return written.ok;
}

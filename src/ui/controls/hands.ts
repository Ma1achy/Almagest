import { exp, pow } from '../../universe/det';
import { ACTIONS, SLOTS, isAmount, type Action, type ActionId, type Context, type Slot } from './actions';
import { nature, deviceOf, touches, type Binding, type Device } from './inputs';
import type { Profile } from './profile';

export const STEPS = 120, STEP_SECONDS = 1 / STEPS, STEP_MS = 1000 / STEPS;
/** The longest part of a frame that counts, in steps: a quarter of a second. */
export const LONGEST = 30;

export type Event = { at: number } & (
  | { kind: 'down' | 'up' | 'tap'; input: string } | { kind: 'push'; input: string; x: number } | { kind: 'step'; input: string; x: number }
  | { kind: 'drag' | 'stick'; input: string; x: number; y: number }
  /** Where the pointer is, in pixels of the picture. */ | { kind: 'point'; x: number; y: number }
    | { kind: 'gone'; device?: Device });

export interface Said {
    axes: Partial<Record<ActionId, number>>;
  pairs: Partial<Record<ActionId, readonly [number, number]>>;
  struck: readonly ActionId[]; held: readonly ActionId[];
    at?: readonly [number, number];
    toggleFly?: true;
}
export const axis = (s: Said, id: ActionId) => s.axes[id] ?? 0;
export const pair = (s: Said, id: ActionId) => s.pairs[id] ?? ([0, 0] as const);

const one = (x: number) => x < -1 ? -1 : x > 1 ? 1 : x;
/** Levels to 1/1024, amounts to 2^-20 (of a radian, a pixel, a power of e). */
export const LEVEL = 1024, AMOUNT = 1048576;
const round = (x: number, to: number) => { const r = Math.round(x * to) / to; return r === 0 ? 0 : r; };
export function stick(x: number, y: number, dead: number, curve: number, edge = 0.96): [number, number] {
  const l = Math.sqrt(x * x + y * y); if (!(l > dead)) return [0, 0];
  const k = Math.min((l - dead) / Math.max(edge - dead, 0.01), 1), s = pow(k, curve) / l;
  return [x * s, y * s];
}
const DOWN = 0.5, LET = 0.35, TOUCHED = 0.06, STILL_PX = 6, NEAR_PX = 14;
const NOTCH = 60;
const ROUND = 0.35;
const AGAIN_AFTER = 48, AGAIN_EVERY = 11;

interface Bound { slot: Slot; b: Binding }
interface Active { bound: Bound[]; since: number;   later: boolean; used: boolean; way: number; device: Device }

export class Hands {
  step = 0;
  private events: Event[] = [];
  private value = new Map<string, number>();
  private sticks = new Map<string, [number, number]>();
  private active = new Map<string, Active>();
  private latched = new Set<ActionId>();
    private follow = new Map<ActionId, [number, number]>();
    private owed = new Map<ActionId, [number, number]>();
  private notch = new Map<string, number>();
  private struck: ActionId[] = [];
  private point: [number, number] = [0, 0];
  private pointed = false;
  private click?: { step: number; x: number; y: number };
  private jumpAt?: number;
  private toggledFly = false;
  private rest = 0; private last?: number;
  private table = new Map<string, Bound[]>(); private read = -1; private readOf?: Profile;
    device: Device = 'keys';
  onDevice?: (d: Device) => void;

  constructor(public profile: Profile, public context: (d: Device) => Context) {}

  get idle() { return !this.events.length && !this.value.size && !this.owed.size && !this.follow.size && !this.asked.length && !this.forced.size && ![...this.sticks.values()].some(([x, y]) => x || y); }
  use(d: Device) { this.used(d); }
    grab?: (e: Event) => boolean;
  say(e: Event): void { if (!this.grab?.(e)) this.events.push(e); }
  uses(input: string, context: Context): boolean { return this.driven(input, context).length > 0 || this.later(input, context); }
  private bindings(): Map<string, Bound[]> {
    if (this.read !== this.profile.version || this.readOf !== this.profile) {
      this.table.clear(); this.read = this.profile.version; this.readOf = this.profile;
      for (const slot of SLOTS) for (const b of this.profile.all(slot.id)) { const l = this.table.get(b.input); if (l) l.push({ slot, b }); else this.table.set(b.input, [{ slot, b }]); }
    }
    return this.table;
  }
  private driven(input: string, context: Context): Bound[] {
    const all = (this.bindings().get(input) ?? []).filter(b => b.slot.action.in.includes(context)), chord = all.filter(b => b.b.mod && this.value.get(b.b.mod));
    if (chord.length) { for (const c of chord) { const a = this.active.get(c.b.mod!); if (a) a.used = true; } return chord; }
    if (deviceOf(input) === 'keys' && ((input !== 'Mod' && this.value.get('Mod')) || (input !== 'Alt' && this.value.get('Alt')))) return [];
    return all.filter(b => !b.b.mod);
  }
  private later(input: string, context: Context): boolean {
    for (const l of this.bindings().values()) for (const b of l) if (b.b.mod === input && b.slot.action.in.includes(context)) return true;
    return /^mouse:[012]$/.test(input) && (this.bindings().get(input.replace(':', ':drag')) ?? []).some(b => b.slot.action.in.includes(context));
  }
  private strike(id: ActionId) { if (!this.struck.includes(id)) this.struck.push(id); }
  private used(d: Device) { if (d !== this.device) { this.device = d; this.onDevice?.(d); } }

  private press(input: string, value: number): void {
    if (this.value.get(input)) { this.value.set(input, value); return; }
    const device = deviceOf(input), context = this.context(device), later = this.later(input, context), bound = this.driven(input, context);
    this.value.set(input, value); this.used(device);
    this.active.set(input, { bound, since: this.step, later, used: false, way: 0, device });
    if (context === 'fly' && bound.some(b => b.slot.id === 'rise:+')) {
      const most = this.profile.feel.doubleMs / STEP_MS;
      if (this.jumpAt !== undefined && this.step - this.jumpAt <= most) { this.jumpAt = undefined; this.toggledFly = true; }
      else this.jumpAt = this.step;
    }
    for (const { slot: { action: a } } of bound) {
      if (a.kind === 'hold' && this.profile.feel.toggle[a.id]) { if (!this.latched.delete(a.id)) this.latched.add(a.id); }
      if (a.kind === 'press' && !later) this.strike(a.id);
    }
  }
  private release(input: string): void {
    this.value.delete(input);
    const a = this.active.get(input); if (!a) return;
    this.active.delete(input);
    const still = !a.used && a.way < STILL_PX;
    if (a.later && still) { const now = this.context(a.device); for (const b of a.bound) if (b.slot.action.kind === 'press' && b.slot.action.in.includes(now)) this.strike(b.slot.action.id); }
    if (input === 'mouse:0' && still) {
      const [x, y] = this.point, c = this.click, most = this.profile.feel.doubleMs / STEP_MS;
      if (c && this.step - c.step <= most && Math.abs(c.x - x) + Math.abs(c.y - y) < NEAR_PX) { this.click = undefined; this.tap('mouse:double'); } else this.click = { step: this.step, x, y };
    }
  }
  private tap(input: string): void {
    const device = deviceOf(input); this.used(device);
    for (const { slot: { action: a } } of this.driven(input, this.context(device))) if (a.kind === 'press') { this.strike(a.id); this.pointed = true; }
  }
  private pay(a: Action & { id: ActionId }, x: number, y: number) { const o = this.owed.get(a.id); if (o) { o[0] += x; o[1] += y; } else this.owed.set(a.id, [x, y]); }
  private wheel(input: string, x: number): void {
    const device = deviceOf(input); this.used(device);
    for (const { slot: { action: a, sign, axis: i } } of this.driven(input, this.context(device))) {
      if (isAmount(a)) { const v = sign * x * a.pixel!; this.pay(a, i ? 0 : v, i ? v : 0); this.pointed = true; }
      else if (a.kind === 'press') { const n = (this.notch.get(input) ?? 0) + x; if (n >= NOTCH) { this.strike(a.id); this.notch.set(input, 0); } else this.notch.set(input, n); }
    }
  }
  private whole(input: string): Bound[] { return this.driven(input, this.context(deviceOf(input))).filter(b => b.slot.end === 'whole'); }
  private drag(input: string, x: number, y: number): void {
    const device = deviceOf(input), feel = this.profile.feel; this.used(device);
    const button = this.active.get(input.replace('drag', '')); if (button) button.way += Math.abs(x) + Math.abs(y);
    let to = this.whole(input).map(b => b.slot.action);
    if (!to.length && button?.bound.some(b => b.slot.action.kind === 'hold')) to = ACTIONS.filter(a => a.id === 'turn');
    const hold = this.context(device) === 'orbit' ? -1 : 1;
    const [s, ix, iy] = device === 'touch' ? [feel.touchTurn, false, false] : [feel.mouseTurn, feel.mouseInvertX, feel.mouseInvertY];
    for (const a of to) if (isAmount(a)) { const turn = a.id === 'turn', k = a.pixel! * (turn ? s : 1) * hold; this.pay(a, x * k * (turn && ix ? -1 : 1), y * k * (turn && iy ? -1 : 1)); }
  }
  private lean(input: string, x: number, y: number): void {
    const was = this.sticks.get(input) ?? [0, 0]; this.sticks.set(input, [x, y]);
    if (Math.abs(x) + Math.abs(y) > 0.35 && Math.abs(was[0]) + Math.abs(was[1]) <= 0.35) this.used(deviceOf(input));
    if (!input.startsWith('pad:')) return;
    const [u, v] = stick(x, y, this.profile.feel.dead, 1);
    this.push(input + '-x', -u); this.push(input + '+x', u); this.push(input + '-y', -v); this.push(input + '+y', v);
  }
  private push(input: string, x: number): void {
    const held = !!this.value.get(input);
    if (x > (held ? TOUCHED / 2 : TOUCHED)) {
      const step = !held && this.driven(input, this.context(deviceOf(input))).every(b => b.slot.action.kind === 'press' || b.slot.action.kind === 'hold');
      if (held || !step || x > DOWN) this.press(input, Math.min(x, 1));
      if (held && x < LET && this.active.get(input)?.bound.every(b => b.slot.action.kind === 'press' || b.slot.action.kind === 'hold')) this.release(input);
    } else if (held) this.release(input);
  }
  private gone(device?: Device): void {
    for (const [i, a] of [...this.active]) if (!device || a.device === device) { this.active.delete(i); this.value.delete(i); }
    for (const i of [...this.value.keys()]) if (!device || deviceOf(i) === device) this.value.delete(i);
    for (const i of [...this.sticks.keys()]) if (!device || deviceOf(i) === device) this.sticks.delete(i);
    this.follow.clear(); this.owed.clear(); this.latched.clear(); this.notch.clear(); this.forced.clear(); this.click = undefined; this.jumpAt = undefined; this.toggledFly = false;
  }
  let(): void { this.gone(); }

  private take(e: Event): void {
    switch (e.kind) {
      case 'down': this.press(e.input, 1); break;
      case 'up': if (e.input === 'Mod') { for (const i of [...this.value.keys()]) if (i !== 'Mod' && deviceOf(i) === 'keys') { this.active.delete(i); this.value.delete(i); } } this.release(e.input); break;
      case 'tap': this.tap(e.input); break;
      case 'push': this.push(e.input, e.x); break;
      case 'step': this.wheel(e.input, e.x); break;
      case 'drag': this.drag(e.input, e.x, e.y); break;
      case 'stick': this.lean(e.input, e.x, e.y); break;
      case 'point': this.point = [round(e.x, 8), round(e.y, 8)]; break;
      case 'gone': this.gone(e.device); break;
    }
  }
  private pushes(): Map<ActionId, { a: Action & { id: ActionId }; x: number; y: number }> {
    const out = new Map<ActionId, { a: Action & { id: ActionId }; x: number; y: number }>(), f = this.profile.feel;
    const add = (a: Action & { id: ActionId }, x: number, y: number) => { const o = out.get(a.id); if (o) { o.x += x; o.y += y; } else out.set(a.id, { a, x, y }); };
    for (const [input, act] of this.active) {
      const now = this.context(act.device), v = this.value.get(input) ?? 0;
      for (const { slot: s } of act.bound) {
        const a = s.action; if (!s.end || !a.in.includes(now)) continue;
        const p = nature(input) === 'push' ? pow(v, input.length > 6 ? f.curve : 1) : v, k = p * s.sign * (a.id === 'turn' ? (act.device === 'keys' ? f.keyTurn : f.padTurn) * (now === 'orbit' ? ROUND : 1) : 1);
        add(a, s.axis ? 0 : k, s.axis ? k : 0);
      }
    }
    for (const [input, [x, y]] of this.sticks) for (const { slot: { action: a } } of this.whole(input)) {
      const pad = input.startsWith('pad:'), [u, v] = stick(x, y, pad ? f.dead : 0.1, f.curve), turn = a.id === 'turn' ? f.padTurn * (this.context('pad') === 'orbit' ? ROUND : 1) : 1;
      if (u || v) add(a, u * turn * (a.id === 'turn' && pad && f.padInvertX ? -1 : 1), v * turn * (a.id === 'turn' && pad && f.padInvertY ? -1 : 1));
    }
    for (const [id, end] of this.forced) { const s = SLOTS.find(x => x.id === id)!; if (end > this.step && s.end && s.end !== 'whole') add(s.action, s.axis ? 0 : s.sign, s.axis ? s.sign : 0); }
    return out;
  }
  private sum(share?: number): Pick<Said, 'axes' | 'pairs'> {
    const pushes = this.pushes(), axes: Said['axes'] = {}, pairs: Said['pairs'] = {}, dry = share !== undefined, dt = STEP_SECONDS * (share ?? 1), f = this.profile.feel;
    const ahead = dry ? this.waiting() : undefined, blend = f.smooth > 0 ? 1 - exp(-STEP_SECONDS / f.smooth) : 1;
    for (const a of ACTIONS) {
      if (a.kind !== 'axis' && a.kind !== 'pair') continue;
      const p = pushes.get(a.id), clip = (v: number) => a.id === 'turn' ? v : one(v);
      let x = clip(p?.x ?? 0), y = clip(p?.y ?? 0);
      if (!a.raw) {
        let s = this.follow.get(a.id);
        if (s || x || y) {
          s ??= [0, 0];
          if (dry) [x, y] = s;
          else {
            for (const [i, to] of [x, y].entries()) { s[i]! += (to - s[i]!) * blend; if (Math.abs(to - s[i]!) < 1e-3) s[i] = to; }
            [x, y] = s; if (x || y) this.follow.set(a.id, s); else this.follow.delete(a.id);
          }
        }
      }
      if (isAmount(a)) {
        x *= a.rate! * dt; y *= a.rate! * dt;
        const o = this.owed.get(a.id), w = ahead?.get(a.id), ox = (o?.[0] ?? 0) + (w?.[0] ?? 0), oy = (o?.[1] ?? 0) + (w?.[1] ?? 0);
        if (ox || oy) {
          let gx = ox, gy = oy;
          if (a.glide) { const k = 1 - exp(-dt / a.glide); if (Math.abs(ox) > 2e-4) { gx = ox * k; gy = oy * k; } }
          else if (a.most) { const l = Math.sqrt(ox * ox + oy * oy); if (l > a.most) { gx = ox * a.most / l; gy = oy * a.most / l; } }
          x += gx; y += gy;
          if (o && !dry) { o[0] -= gx; o[1] -= gy; if (!o[0] && !o[1]) this.owed.delete(a.id); }
        }
        else if (o && !dry) this.owed.delete(a.id);
      }
      const to = isAmount(a) ? AMOUNT : LEVEL; x = round(x, to); y = round(y, to);
      if (a.kind === 'axis') { if (x) axes[a.id] = x; } else if (x || y) pairs[a.id] = [x, y];
    }
    return { axes, pairs };
  }
  private waiting(): Map<ActionId, [number, number]> | undefined {
    if (!this.events.some(e => e.kind === 'drag')) return undefined;
    const own = this.owed; this.owed = new Map();
    const ways = new Map([...this.active].map(([k, a]) => [k, a.way]));
    for (const e of this.events) if (e.kind === 'drag') this.drag(e.input, e.x, e.y);
    const got = this.owed; this.owed = own; for (const [k, w] of ways) this.active.get(k)!.way = w;
    return got;
  }

  one(until: number): Said {
    this.step++; this.struck = []; this.pointed = false;
    let n = 0; while (n < this.events.length && this.events[n]!.at < until) this.take(this.events[n++]!);
    if (n) this.events.splice(0, n);
    for (const act of this.active.values()) for (const { slot: { action: a } } of act.bound) {
      const t = this.step - act.since;
      if (a.repeat && !act.later && a.in.includes(this.context(act.device)) && t >= AGAIN_AFTER && (t - AGAIN_AFTER) % AGAIN_EVERY === 0) this.strike(a.id);
    }
    const held = new Set<ActionId>();
    for (const act of this.active.values()) for (const { slot: { action: a } } of act.bound) if (a.kind === 'hold' && !this.profile.feel.toggle[a.id] && a.in.includes(this.context(act.device))) held.add(a.id);
    for (const id of this.latched) if (SLOTS.some(s => s.action.id === id && s.action.in.includes(this.context(this.device)))) held.add(id); else this.latched.delete(id);
    for (const [id, end] of this.forced) if (end <= this.step) this.forced.delete(id); else { const a = SLOTS.find(s => s.id === id)!.action; if (a.kind === 'hold') held.add(a.id); }
    const gliding = this.owed.has('nearer'), { axes, pairs } = this.sum(), struck = this.struck, toggleFly = this.toggledFly;
    this.toggledFly = false;
    this.kept = [...held].sort();
    return { axes, pairs, struck, held: this.kept, ...(toggleFly ? { toggleFly: true as const } : {}), ...(this.device !== 'pad' && (gliding || this.pointed || struck.length) ? { at: [...this.point] as [number, number] } : {}) };
  }
  ask(id: ActionId): void { this.asked.push(id); }
  force(slot: string, on: boolean | number): void { if (on === false) this.forced.delete(slot); else this.forced.set(slot, on === true ? Infinity : this.step + on); }
  private forced = new Map<string, number>();
  private asked: ActionId[] = [];
  private kept: ActionId[] = [];

  frame(now: number, each: (s: Said) => void): number {
    const from = this.last ?? now, gone = Math.max(0, now - from); this.last = now;
    const near = Math.round(gone / STEP_MS), limit = LONGEST * STEP_MS;
    this.rest += Math.min(gone, limit);
    let n = Math.floor(this.rest / STEP_MS);
    if (gone < limit && near > 0 && Math.abs(gone / STEP_MS - near) < 0.12 && Math.abs(this.rest / STEP_MS - near) < 0.9) n = near;
    n = Math.min(n, LONGEST); this.rest -= n * STEP_MS; if (this.rest > STEP_MS) this.rest = STEP_MS;
    const end = now - this.rest;
    for (let i = n - 1; i >= 0; i--) {
      const s = this.one(end - i * STEP_MS);
      each(this.asked.length ? { ...s, struck: [...s.struck, ...this.asked.splice(0)] } : s);
    }
    return n;
  }
  ahead(): { said: Said; dt: number } {
    const share = Math.min(Math.max(this.rest / STEP_MS, 0), 1);
    return { said: { ...this.sum(share), struck: [], held: this.kept }, dt: share * STEP_SECONDS };
  }
  isDown = (input: string) => [...this.value.keys()].some(k => touches(k, input));
  state() { return { down: Object.fromEntries(this.value), sticks: Object.fromEntries(this.sticks), context: this.context(this.device), device: this.device, step: this.step }; }
  meaning(key: string, context: Context): ActionId | undefined { return this.bindings().get(key)?.find(b => !b.b.mod && b.slot.action.in.includes(context))?.slot.action.id; }
}

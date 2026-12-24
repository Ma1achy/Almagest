/** Game controllers with the standard layout: the cross and South and East work the interface, the rest is in the table of actions. */
import type { ActionId } from './actions';
import { MODES, type Digicam, type Dir } from './digicam';

export const SLOTS = ['south', 'east', 'west', 'north', 'l1', 'r1', 'l2', 'r2', 'select', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'] as const;
const CROSS = new Set<string>(['up', 'down', 'left', 'right']);
/** Nothing near the middle, gentle after it. */
export function stick(x: number, y: number, dead: number): [number, number] {
  const r = Math.hypot(x, y);
  if (!(r > dead)) return [0, 0];
  const v = Math.min(1, (r - dead) / (1 - dead)) ** 1.6 / r;
  return [x * v, y * v];
}
export interface PadLike { buttons: readonly { pressed: boolean; value: number }[]; axes: readonly number[]; mapping: string }

export class Pads {
  on = false;
  move: [number, number] = [0, 0];
  look: [number, number] = [0, 0];
  readonly held = new Set<ActionId>();
  private down = new Map<string, number>();
  private used = false;
  private aim: number | null = null;
  constructor(readonly m: Digicam, readonly read: () => (PadLike | null)[] = () => [...navigator.getGamepads()]) {}
  leave() { this.on = this.read().some(Boolean); this.held.clear(); this.down.clear(); this.move = [0, 0]; this.look = [0, 0]; }
  /** True when anything happened. */
  poll(now = performance.now()): boolean {
    const g = this.read().find(p => p && p.mapping === 'standard'), m = this.m;
    if (!g) { this.leave(); return false; }
    let did = false;
    const layer = !!g.buttons[4]?.pressed;
    SLOTS.forEach((slot, i) => {
      const b = g.buttons[i], pressed = !!b && (b.pressed || b.value > .5), since = this.down.get(slot);
      if (pressed && since === undefined) { this.down.set(slot, now); did = true; m.hand = 'pad'; m.stirred(); this.press(slot, layer); }
      else if (!pressed && since !== undefined) { this.down.delete(slot); did = true; this.release(slot); }
      else if (pressed && CROSS.has(slot) && !layer && now - since! > 420) { this.down.set(slot, now - 310); m.press(slot as Dir, true); did = true; }
    });
    const left = stick(g.axes[0] ?? 0, g.axes[1] ?? 0, m.settings.dead), right = stick(g.axes[2] ?? 0, g.axes[3] ?? 0, m.settings.dead);
    if (layer && (left[0] || left[1])) {
      const i = Math.round(Math.atan2(left[0], -left[1]) / (Math.PI / 4)), at = (((i + MODES.findIndex(x => x[0] === m.mode)) % 8) + 8) % 8;
      if (at !== this.aim) { this.aim = at; this.used = true; did = true; m.tell(MODES[at]![1]); m.wake(); }
    } else if (this.aim !== null && !layer) { const to = MODES[this.aim]![0]; this.aim = null; m.turn(to); did = true; }
    const still = !this.move[0] && !this.move[1] && !this.look[0] && !this.look[1];
    if (m.measure && !layer) { const c = m.engine!.session.camera; if (left[0] || left[1]) { m.measure.at = [Math.min(c.width - 1, Math.max(0, m.measure.at[0] + left[0] * 9)), Math.min(c.height - 1, Math.max(0, m.measure.at[1] + left[1] * 9))]; m.touch(); did = true; } this.move = [0, 0]; }
    else this.move = layer ? [0, 0] : left;
    this.look = right;
    if (still && (left[0] || left[1] || right[0] || right[1])) { m.hand = 'pad'; m.cruise = false; m.stirred(); did = true; }
    return did;
  }
  private press(slot: string, layer: boolean) {
    const m = this.m;
    m.out.sound('down');
    if (m.listen && !m.listen.clash && m.listen.hand === 'pad') { if (slot === 'l1') return; m.bound(layer ? 'l1+' + slot : slot); this.used = true; return; }
    if (slot === 'l1') { this.used = false; m.wake(); return; }
    if (layer) { this.used = true; const a = m.bindings.find('l1+' + slot, 'pad'); if (a && !a.held) m.act(a.id); return; }
    if (slot === 'south') return m.press('set');
    if (slot === 'east') return void m.esc();
    if (CROSS.has(slot)) return m.press(slot as Dir);
    const a = m.bindings.find(slot, 'pad', !!m.page);
    if (!a) return;
    if (a.held) this.held.add(a.id); else m.act(a.id);
  }
  private release(slot: string) {
    this.m.out.sound('up');
    for (const id of [...this.held]) if (this.m.bindings.of(id, 'pad') === slot) this.held.delete(id);
    if (slot === 'l1' && !this.used && this.aim === null) this.m.ringUp();
  }
}

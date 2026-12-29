/** Waits for the hand to show which key or button it wants: first all is let go, then one input, or one held and a second. */
import type { Slot } from './actions';
import { deviceOf, nature, type Binding, type Device } from './inputs';
import type { Event } from './hands';

const PUSHED = 0.6, LEANT = 0.7, DRAGGED = 24;
export class Capture {
  private down: string[] = []; private way = 0; private ready: boolean; private leant = new Set<string>(); private old = new Set<string>();
  /** `held`: what is down now, such as the button that began this. */
  constructor(readonly slot: Slot, readonly device: Device, private done: (b: Binding | 'cancel') => void, private other: (d: Device) => void, held: Iterable<string> = []) { this.old = new Set(held); this.ready = !this.old.size; }
  private give(input: string, mod = this.down.find(d => d !== input)) {
    if (deviceOf(input) !== this.device) { this.other(deviceOf(input)); return; }
    this.down = []; this.ready = false; this.done({ input, ...(mod && nature(mod) === 'button' && (deviceOf(mod) === this.device || (this.device === 'mouse' && deviceOf(mod) === 'keys')) ? { mod } : {}) });
  }
  /** True when the event is ours. A pad that goes, or a page that is left, is for everyone. */
  take(e: Event): boolean {
    if (e.kind === 'gone') { this.old.clear(); this.down = []; this.ready = true; return false; }
    if (e.kind === 'point') return false;
    if (e.kind === 'up' && this.old.delete(e.input)) { this.ready ||= !this.old.size; return false; }
    if (e.kind === 'push' && this.old.has(e.input) && e.x < 0.1) { this.old.delete(e.input); this.ready ||= !this.old.size; return false; }
    if (e.kind === 'down' && e.input === 'Escape') { this.done('cancel'); return true; }
    if (!this.ready) { if (e.kind === 'up') this.ready = !this.old.size; return true; }
    switch (e.kind) {
      case 'down': this.way = 0; if (this.down.length) this.give(e.input, this.down[0]); else this.down = [e.input]; break;
      case 'up': if (this.down.includes(e.input)) { if (this.way < DRAGGED) this.give(e.input, undefined); else this.down = []; } break;
      case 'push': if (e.x > PUSHED && !this.leant.has(e.input)) { this.leant.add(e.input); if (this.slot.end !== 'whole') this.give(e.input); } else if (e.x < 0.3) this.leant.delete(e.input); break;
      case 'stick': {
        const x = Math.abs(e.x), y = Math.abs(e.y), out = Math.max(x, y) > LEANT;
        if (out && !this.leant.has(e.input)) { this.leant.add(e.input); this.give(this.slot.end === 'whole' ? e.input : e.input + (x > y ? e.x > 0 ? '+x' : '-x' : e.y > 0 ? '+y' : '-y')); } else if (Math.max(x, y) < 0.3) this.leant.delete(e.input);
        break;
      }
      case 'step': case 'tap': if (this.slot.end !== 'whole') this.give(e.input); break;
      case 'drag': this.way += Math.abs(e.x) + Math.abs(e.y); if (this.slot.end === 'whole' && this.way > DRAGGED) { this.way = 0; const b = e.input.replace('drag', ''); this.down = this.down.filter(d => d !== b); this.give(e.input); } break;
    }
    return true;
  }
}

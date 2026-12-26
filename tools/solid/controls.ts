/**
 * Hands to wishes: plain functions from keys, pointer, gamepad and touch to what a visitor is asked for (visitor.ts). No events, no elements and
 * no pictures: whoever draws the interface calls these. Several may be used at once: `both` adds them up.
 */
import { STILL, type Wish } from '../../src/engine/solid/visitor';

const one = (x: number) => (x < -1 ? -1 : x > 1 ? 1 : x);
/** What each key does, by `KeyboardEvent.code`, so that the places on the board count and not the letters. Data: change it freely. */
export const KEYS: Record<string, readonly string[]> = {
  ahead: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  run: ['ShiftLeft', 'ShiftRight'], up: ['Space'], down: ['KeyC', 'ControlLeft'], fly: ['KeyF'], land: ['KeyG'],
};
/** `held`: codes of the keys that are down. `struck`: those that went down since the last call, for what happens once. */
export function fromKeys(held: ReadonlySet<string>, struck: ReadonlySet<string> = new Set(), keys = KEYS): Wish {
  const has = (what: string, set = held) => keys[what]!.some(k => set.has(k)), n = (a: string, b: string) => Number(has(a)) - Number(has(b));
  return { ...STILL, ahead: n('ahead', 'back'), aside: n('right', 'left'), rise: n('up', 'down'), jump: has('up'), crouch: has('down'), run: has('run'), fly: has('fly', struck), land: has('land', struck) };
}
/** Pixels the pointer went since the last step. `radians`: of one pixel; for a hand that takes hold of the picture instead of the eye, below 0. */
export const fromPointer = (dx: number, dy: number, radians = 0.0022): Wish => ({ ...STILL, turn: dx * radians, tilt: -dy * radians });

/** Nothing within `dead` of the middle, then growing as the square, so that small turns are easy. */
export const stick = (x: number, y: number, dead = 0.12): [number, number] => { const l = Math.sqrt(x * x + y * y); if (l <= dead) return [0, 0]; const k = Math.min((l - dead) / (1 - dead), 1), s = k * k / l; return [x * s, y * s]; };
/** Standard mapping of the Gamepad API: left stick goes, right stick looks, triggers rise and sink, A jumps, B crouches, X runs, Y flies or lands. */
export function fromPad(axes: readonly number[], buttons: readonly number[], before: readonly number[] = [], flying = false, turnRate = 2.4 / 120): Wish {
  const [x, y] = stick(axes[0] ?? 0, axes[1] ?? 0), [u, v] = stick(axes[2] ?? 0, axes[3] ?? 0), b = (n: number) => buttons[n] ?? 0, struck = (n: number) => b(n) > 0.5 && !((before[n] ?? 0) > 0.5);
  return { ...STILL, ahead: -y, aside: x, turn: u * turnRate, tilt: -v * turnRate, rise: one(b(7) - b(6) + b(0) - b(1)), jump: b(0) > 0.5, crouch: b(1) > 0.5, run: b(2) > 0.5 || b(10) > 0.5, fly: struck(3) && !flying, land: struck(3) && flying };
}
/** A thumb that went down at one point of the left half and is now `dx`, `dy` from it; a finger on the right half that moved by `lx`, `ly`; all in shares of the screen's short side. */
export function fromTouch(move: { dx: number; dy: number } | undefined, turn: { lx: number; ly: number } | undefined, tap: { jump?: boolean; fly?: boolean; land?: boolean } = {}, rise = 0): Wish {
  const [x, y] = move ? stick(move.dx / 0.16, move.dy / 0.16, 0.1) : [0, 0];
  return { ...STILL, ahead: one(-y), aside: one(x), rise, turn: -(turn?.lx ?? 0) * 1.9, tilt: (turn?.ly ?? 0) * 1.9, run: Math.sqrt(x * x + y * y) > 0.98, jump: tap.jump ?? false, crouch: rise < -0.5, fly: tap.fly, land: tap.land };
}
/** Two hands' wishes in one. */
export const both = (a: Wish, b: Wish): Wish => ({ ahead: one(a.ahead + b.ahead), aside: one(a.aside + b.aside), rise: one(a.rise + b.rise), turn: a.turn + b.turn, tilt: a.tilt + b.tilt, run: a.run || b.run, jump: a.jump || b.jump, crouch: a.crouch || b.crouch, fly: a.fly || b.fly, land: a.land || b.land, haste: a.haste ?? b.haste });

/**
 * A wish as it is stored and used: rounded to whole numbers, so that a saved journey gives the same bits as the hand did. Turns to 2^-20 radian,
 * the rest to 1/127.
 */
export function rounded(w: Wish): Wish {
  const r = (x: number) => Math.round(one(x) * 127) / 127, t = (x: number) => Math.round(x * 1048576) / 1048576;
  return { ...w, ahead: r(w.ahead), aside: r(w.aside), rise: r(w.rise), turn: t(w.turn), tilt: t(w.tilt) };
}
/** Wishes by the step they begin at. What happens once (a turn, fly, land) belongs to its step alone; the rest is held till the next entry. */
export class Hands {
  private readonly from: number[] = []; private readonly what: Wish[] = [];
  say(step: number, w: Wish): void { if (this.from.length && step <= this.from[this.from.length - 1]!) throw new RangeError('Wishes come in order'); this.from.push(step); this.what.push(rounded(w)); }
  at(step: number): Wish {
    let a = 0, b = this.from.length; while (a < b) { const m = (a + b) >> 1; if (this.from[m]! <= step) a = m + 1; else b = m; }
    const w = this.what[a - 1]; if (!w) return STILL;
    return this.from[a - 1] === step ? w : { ...w, turn: 0, tilt: 0, fly: false, land: false };
  }
}

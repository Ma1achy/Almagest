/** What keys, buttons and fingers are called, for hints that follow the device in the hand. */
import { GLYPHS } from '../drawing/dots';
import { deviceOf, type Binding, type Device } from './inputs';
import type { Family } from './pads';

const LONG: Record<string, string> = { Shift: 'Shift', Space: 'Space', Enter: 'Enter', Backspace: 'Backspace', Delete: 'Del', Insert: 'Ins', PageUp: 'PgUp', PageDown: 'PgDn', Escape: 'Esc', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Home: 'Home', End: 'End', NumpadEnter: 'Num Enter', NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .', Tab: 'Tab' };
const US: Record<string, string> = { Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Backquote: '`', Backslash: '\\', Comma: ',', Period: '.', Slash: '/', IntlBackslash: '<', IntlRo: '\\', IntlYen: '\\' };

/**
 * The letters printed on the user's own board. Chromium tells them; elsewhere they are learnt as keys are pressed, and until then the place's
 * usual letter is shown.
 */
export class Layout {
  private known = new Map<string, string>(); onChange?: () => void;
  constructor(readonly mac = false) {}
  tell(code: string, letter: string): void { const l = letter.normalize('NFC'); if ([...l].length === 1 && l.trim() && this.known.get(code) !== l && /^(Key|Digit|Minus|Equal|Bracket|Semi|Quote|Back[qs]l?|Comma|Period|Slash|Intl)/.test(code)) { this.known.set(code, l); this.onChange?.(); } }
  /** From a key that went down with nothing held. */ learn(e: { code: string; key: string; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): void { if (!e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) this.tell(e.code, e.key); }
  label(code: string): string {
    if (code === 'Mod') return this.mac ? 'Cmd' : 'Ctrl'; if (code === 'Alt') return this.mac ? 'Opt' : 'Alt';
    const own = this.known.get(code); if (own && GLYPHS[own.toUpperCase()]) return own.toUpperCase();
    return LONG[code] ?? US[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');
  }
}
const FACES: Record<Exclude<Family, 'plain'>, readonly string[]> = { letters: ['A', 'B', 'X', 'Y'], swapped: ['B', 'A', 'Y', 'X'], shapes: ['Cross', 'Circle', 'Square', 'Triangle'] };
const SIDES: Record<Family, readonly string[]> = { letters: ['LB', 'RB', 'LT', 'RT'], plain: ['L1', 'R1', 'L2', 'R2'], shapes: ['L1', 'R1', 'L2', 'R2'], swapped: ['L', 'R', 'ZL', 'ZR'] };
const PLACES = ['South', 'East', 'West', 'North'], CROSS = ['Up', 'Down', 'Left', 'Right'];
const HALF: Record<string, string> = { '-x': 'left', '+x': 'right', '-y': 'up', '+y': 'down' };
const MOUSE: Record<string, string> = { 'mouse:0': 'Left click', 'mouse:1': 'Middle click', 'mouse:2': 'Right button', 'mouse:drag0': 'Drag', 'mouse:drag1': 'Middle drag', 'mouse:drag2': 'Right drag', 'mouse:move': 'Move (pointer held)', 'mouse:double': 'Double click', 'wheel:up': 'Wheel up', 'wheel:down': 'Wheel down', 'wheel:left': 'Wheel left', 'wheel:right': 'Wheel right', 'pinch:out': 'Pinch open', 'pinch:in': 'Pinch closed',
  'touch:drag': 'One finger', 'touch:drag2': 'Two fingers', 'touch:thumb': 'Thumb', 'touch:push': 'Pinch', 'touch:out': 'Pinch open', 'touch:in': 'Pinch closed', 'touch:tap': 'Tap', 'touch:hold': 'Hold', 'touch:double': 'Double tap', 'touch:tap2': 'Two-finger tap', 'touch:tap3': 'Three-finger tap', 'touch:k1': 'Jump button', 'touch:k2': 'Down button' };
export function word(input: string, layout: Layout, family: Family): string {
  if (deviceOf(input) === 'keys') return layout.label(input);
  if (MOUSE[input]) return MOUSE[input]; const part = input.slice(input.indexOf(':') + 1);
  if (part[1] === 's') return `${part[0] === 'l' ? 'Left' : 'Right'} stick${part.length > 2 ? ` ${HALF[part.slice(2)]}` : ''}`;
  const n = Number(part); return n < 4 ? family === 'plain' ? PLACES[n]! : FACES[family][n]! : n < 8 ? SIDES[family][n - 4]! : ['Select', 'Start', 'L3', 'R3', ...CROSS, 'Middle button'][n - 8]!;
}
export const words = (b: Binding, l: Layout, f: Family) => (b.mod ? `${word(b.mod, l, f)} + ` : '') + word(b.input, l, f);
/** The first binding of a slot on the device in the hand, for a hint. */
export const hintFor = (list: readonly Binding[], device: Device) => list.find(b => deviceOf(b.input) === device) ?? (device === 'mouse' ? list.find(b => deviceOf(b.input) === 'keys') : device === 'keys' ? list.find(b => deviceOf(b.input) === 'mouse') : undefined);

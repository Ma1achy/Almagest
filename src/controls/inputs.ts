/**
 * What a hand can touch, by name: a key by its place on the board (`KeyboardEvent.code`), a mouse button, a stick, a finger. A binding is one
 * input, or one held and a second one: `Shift&KeyC`. Never three.
 */
import { isAmount, type Slot } from './actions';

export const DEVICES = ['keys', 'mouse', 'pad', 'touch'] as const;
export type Device = typeof DEVICES[number];
/** button: up or down. push: 0 to 1. step: comes in amounts, never held. tap: happens once. drag: a way in pixels. stick: a place, -1 to 1 on both axes. */
export type Nature = 'button' | 'push' | 'step' | 'tap' | 'drag' | 'stick';

/** Places of the standard mapping of the Gamepad API. */
export const PAD = { south: 0, east: 1, west: 2, north: 3, l1: 4, r1: 5, l2: 6, r2: 7, select: 8, start: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15, home: 16 } as const;
export const ON_SCREEN = 6;
const NATURE = new Map<string, Nature>([
  ...[0, 1, 2, 3, 4].map((n): [string, Nature] => [`mouse:${n}`, 'button']), ...[0, 1, 2].map((n): [string, Nature] => [`mouse:drag${n}`, 'drag']), ['mouse:move', 'drag'], ['mouse:double', 'tap'],
  ...['wheel:up', 'wheel:down', 'wheel:left', 'wheel:right', 'pinch:out', 'pinch:in', 'touch:out', 'touch:in'].map((s): [string, Nature] => [s, 'step']),
  ['touch:drag', 'drag'], ['touch:drag2', 'drag'], ['touch:thumb', 'stick'], ['touch:push', 'stick'], ['touch:tap', 'tap'], ['touch:double', 'tap'], ['touch:tap2', 'tap'], ['touch:tap3', 'tap'], ['touch:hold', 'tap'],
  ...Array.from({ length: ON_SCREEN }, (_, i): [string, Nature] => [`touch:k${i + 1}`, 'button']),
  ...Array.from({ length: 17 }, (_, n): [string, Nature] => [`pad:${n}`, n === PAD.l2 || n === PAD.r2 ? 'push' : 'button']),
  ...['ls', 'rs'].flatMap((s): [string, Nature][] => [[`pad:${s}`, 'stick'], ...['-x', '+x', '-y', '+y'].map((h): [string, Nature] => [`pad:${s}${h}`, 'push'])]),
]);
const KEY = /^(Key[A-Z]|Digit\d|Numpad(\d|Add|Subtract|Multiply|Divide|Decimal|Enter|Equal|Comma)|F([1-9]|1\d|2[0-4])|Arrow(Up|Down|Left|Right)|Shift|Alt|Mod|Space|Enter|Escape|Tab|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Minus|Equal|Bracket(Left|Right)|Semicolon|Quote|Backquote|Backslash|Comma|Period|Slash|CapsLock|NumLock|ScrollLock|PrintScreen|Pause|ContextMenu|Intl(Backslash|Ro|Yen)|KanaMode|Lang[1-5]|Convert|NonConvert)$/;
export const nature = (input: string): Nature | undefined => NATURE.get(input) ?? (KEY.test(input) ? 'button' : undefined);
export const deviceOf = (input: string): Device => input.startsWith('pad:') ? 'pad' : input.startsWith('touch:') ? 'touch' : /^(mouse|wheel|pinch):/.test(input) ? 'mouse' : 'keys';

/** Left and right Shift are one input, and so are Ctrl and the command key, which mean the same on different machines. */
export const keyInput = (code: string) => code.startsWith('Shift') ? 'Shift' : code.startsWith('Alt') ? 'Alt' : /^(Control|Meta|OS)/.test(code) ? 'Mod' : code;

export interface Binding { input: string; /** Held at the same time. */ mod?: string }
export const text = (b: Binding) => b.mod ? `${b.mod}&${b.input}` : b.input;
export function binding(s: unknown): Binding | undefined {
  if (typeof s !== 'string' || s.length > 40) return undefined;
  const parts = s.split('&'), input = parts[parts.length - 1]!;
  if (parts.length > 2 || !nature(input)) return undefined;
  if (parts.length === 1) return { input };
  return nature(parts[0]!) === 'button' && parts[0] !== input ? { mod: parts[0]!, input } : undefined;
}
/** The same input, or a stick and one of its halves. */
export const touches = (a: string, b: string) => a === b || (a.startsWith('pad:') && b.startsWith('pad:') && /^pad:[lr]s$/.test(a) !== /^pad:[lr]s$/.test(b) && a.slice(0, 6) === b.slice(0, 6) && /^pad:[lr]s/.test(a));

/** Keys that a page cannot have, with the reason to show. */
const KEPT: Record<string, string> = {
  Escape: 'Esc always goes back, and the browser frees the pointer with it.',
  Tab: 'Tab walks through the buttons of the page.',
  Mod: 'Ctrl or ⌘ with another key belongs to the browser: with W it would close this page.',
  Alt: 'Alt opens the browser’s own menu on some machines. It can be held with the wheel.',
  F1: 'F1 opens the browser’s help.', F5: 'F5 loads the page again.', F6: 'F6 goes to the address line.', F7: 'F7 is the browser’s text cursor.', F11: 'F11 is the browser’s full screen.', F12: 'F12 opens the browser’s tools.',
  CapsLock: 'Caps Lock does not say when it is let go on every machine.', NumLock: 'Num Lock changes the number pad.', ScrollLock: 'Scroll Lock switches a lamp and is not held.',
  PrintScreen: 'Print Screen belongs to the system.', ContextMenu: 'This key opens a menu of the browser.', Pause: 'Pause does not say when it is let go.',
  KanaMode: 'This key changes the writing system.', Lang1: 'This key changes the writing system.', Lang2: 'This key changes the writing system.', Lang3: 'This key changes the writing system.', Lang4: 'This key changes the writing system.', Lang5: 'This key changes the writing system.', Convert: 'This key changes the writing system.', NonConvert: 'This key changes the writing system.',
  'pad:16': 'The middle button belongs to the system.', 'mouse:3': 'This button goes back a page.', 'mouse:4': 'This button goes on a page.',
};
/** With Ctrl or the command key held, only these are free in every browser. */
const FREE = new Set(['KeyZ', 'KeyY']);
export function kept(b: Binding): string | undefined {
  if (b.mod === 'Mod') return FREE.has(b.input) ? undefined : 'With Ctrl or ⌘ held, keys belong to the browser.';
  if (b.mod === 'Alt' && deviceOf(b.input) === 'keys') return 'With Alt held, keys belong to the browser or the system.';
  if (b.mod === 'Shift' && b.input === 'mouse:2') return 'Some browsers always open their own menu here.';
  if (b.mod && b.mod !== 'Alt' && KEPT[b.mod]) return KEPT[b.mod];
  return KEPT[b.input];
}
/** Why this input cannot drive this slot, or undefined if it can. */
export function unfit(s: Slot, input: string): string | undefined {
  const n = nature(input), amount = isAmount(s.action);
  if (!n) return 'This is not an input we know.';
  if (s.end === 'whole') {
    if (n !== 'stick' && n !== 'drag') return deviceOf(input) === 'pad' ? 'Push a stick for this one.' : 'This one needs a stick, a drag or a thumb.';
    return n === 'drag' && !amount ? 'A drag gives steps. This one needs something that can be held.' : undefined;
  }
  if (n === 'stick' || n === 'drag') return 'A button or key is needed here.';
  if ((s.action.kind === 'hold' || (s.end && !amount)) && (n === 'step' || n === 'tap')) return 'This one is held, and a wheel or a tap cannot be held.';
  if (s.end && n === 'tap') return 'This one is held, and a tap cannot be held.';
  return undefined;
}

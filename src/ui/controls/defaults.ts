/** What each slot answers to before anyone changes it. */
import { DEVICES, type Device } from './inputs';

export type Set4 = Partial<Record<Device, readonly string[]>>;
export type Bindings = Record<string, Set4>;
const row = (keys = '', mouse = '', pad = '', touch = ''): Set4 => {
  const out: Set4 = {}; [keys, mouse, pad, touch].forEach((s, i) => { if (s) out[DEVICES[i]!] = s.split(' '); }); return out;
};
/** Letters stand for the words in the bottom line. pad: L1 is 4, held for the second layer. */
export const DEFAULTS: Bindings = {
  'move:whole': row('', '', 'pad:ls', 'touch:thumb touch:push'), 'move:left': row('KeyA'), 'move:right': row('KeyD'), 'move:up': row('KeyW'), 'move:down': row('KeyS'),
  'rise:-': row('KeyF', '', 'pad:2', 'touch:k2'), 'rise:+': row('Space KeyR', '', 'pad:3', 'touch:k1'), 'roll:-': row('KeyQ', '', 'pad:8&pad:14'), 'roll:+': row('KeyE', '', 'pad:8&pad:15'),
  'turn:whole': row('', 'mouse:drag0 mouse:move', 'pad:rs', 'touch:drag'),
  fast: row('Shift', '', 'pad:10'),
  'nearer:-': row('', 'wheel:down pinch:in', 'pad:6', 'touch:in'), 'nearer:+': row('', 'wheel:up pinch:out', 'pad:5', 'touch:out'),
  'pan:whole': row('', 'mouse:drag2 Shift&mouse:drag0', '', 'touch:drag2'),
  glance: row('Digit1', 'mouse:2'), cruise: row('Period'), stop: row('KeyX', '', 'pad:4&pad:10'), level: row('KeyZ', '', 'pad:4&pad:11'), centre: row('', 'mouse:double', '', 'touch:double'), lock: row('Backquote'), pick: row('', 'mouse:0', '', 'touch:tap'),
  orbit: row('KeyO'), fly: row('KeyY'), time: row('Shift&KeyT'), light: row('KeyL'), make: row('KeyN'), camera: row('KeyC'), settings: row('Comma', '', 'pad:9'), wheel: row('', '', 'pad:4'), 'ring:whole': row('', '', 'pad:4&pad:ls'),
  shutter: row('KeyG', '', 'pad:7', 'touch:tap3'), save: row('Shift&KeyS', '', 'pad:4&pad:5'), places: row('KeyP', '', 'pad:4&pad:3'), find: row('Shift&KeyF', '', 'pad:4&pad:0'), look: row('KeyI', '', 'pad:11', 'touch:hold'), measure: row('KeyJ', '', 'pad:4&pad:2'), map: row('KeyM', '', 'pad:4&pad:1'),
  marks: row('KeyV', '', 'pad:4&pad:13'), keys: row('KeyK Shift&Slash', '', 'pad:4&pad:12', 'touch:tap2'), bookmark: row('KeyB', '', 'pad:4&pad:14'), new: row('KeyU', '', 'pad:4&pad:15'), link: row('Quote'), hide: row('KeyH', '', 'pad:8'),
  console: row('KeyT'), command: row('Slash'),
  // F3 is taken by the system on many Macs. The semicolon is in the same place on British and American boards.
  numbers: row('F3 Semicolon'), engine: row('F3&KeyH Semicolon&KeyH'), graph: row('F3&KeyG Semicolon&KeyG'), stages: row('F3&KeyP Semicolon&KeyP'), bench: row('F3&KeyB Semicolon&KeyB'), views: row('F3&KeyV Semicolon&KeyV'), report: row('F3&KeyC Semicolon&KeyC'), record: row('F3&KeyR Semicolon&KeyR'),
  before: row('Shift&Backspace'), maps: row('Shift&KeyM', '', 'pad:4&pad:8'), torch: row('Shift&KeyL', '', 'pad:4&pad:9'), night: row('Shift&KeyN', '', 'pad:8&pad:3'), undo: row('Backspace Mod&KeyZ', '', 'pad:4&pad:6'), redo: row('Backslash Mod&KeyY', '', 'pad:4&pad:7'),
  'zoom:-': row('Minus', 'Alt&wheel:down'), 'zoom:+': row('Equal', 'Alt&wheel:up'), 'wave:-': row('BracketLeft', ''), 'wave:+': row('BracketRight', ''),
  up: row('ArrowUp', '', 'pad:12'), down: row('ArrowDown', '', 'pad:13'), left: row('ArrowLeft', '', 'pad:14'), right: row('ArrowRight', '', 'pad:15'), accept: row('Enter NumpadEnter', '', 'pad:0'), back: row('Escape', '', 'pad:1'),
  tabBack: row('BracketLeft PageUp', '', 'pad:6'), tabNext: row('BracketRight PageDown', '', 'pad:5'), erase: row('Delete', '', 'pad:2'), several: row('Shift&KeyP', '', 'pad:3'), jump: row('Shift&KeyJ'),
};
/** These stay whatever is changed, so that nobody can shut themselves out. */
export const FIXED: Record<string, readonly string[]> = {
  up: ['ArrowUp', 'pad:12'], down: ['ArrowDown', 'pad:13'], left: ['ArrowLeft', 'pad:14'], right: ['ArrowRight', 'pad:15'], accept: ['Enter', 'pad:0'], back: ['Escape', 'pad:1'], settings: ['pad:9'], pick: ['mouse:0', 'touch:tap'],
};

/** Changes over the defaults for one hand on the board, or one on the pad. What is left out here is one press away in the list of all actions (Keys). */
const LEFT: Bindings = {
  // The wheel stands on the numbers, its middle after them; what the right half of the board had is with Shift, but never on a key that flies.
  left: row('ArrowLeft Digit1', '', 'pad:14'), up: row('ArrowUp Digit2', '', 'pad:12'), down: row('ArrowDown Digit3', '', 'pad:13'), right: row('ArrowRight Digit4', '', 'pad:15'), accept: row('Enter Digit5', '', 'pad:6'), back: row('Escape', '', 'pad:8'),
  orbit: row('Shift&Digit1'), fly: row('Shift&Digit2'), time: row('Shift&KeyR'), light: row('Shift&Digit3'), make: row('Shift&Digit4'), settings: row('Shift&Digit5', '', 'pad:9'),
  look: row('Shift&KeyC'), places: row('Shift&KeyV'), keys: row('Shift&KeyB', '', 'pad:4&pad:8', 'touch:tap2'), map: row('Shift&KeyG'), measure: row('Shift&KeyT'), hide: row('Shift&KeyX', '', 'pad:10&pad:8'), find: row('Shift&Backquote'), undo: row('Shift&KeyZ Mod&KeyZ'),
  glance: row('', 'mouse:2'), before: {}, maps: row('Shift&KeyQ'), torch: row('KeyN', '', 'pad:4&pad:9'), night: row('Shift&KeyN', '', 'pad:9&pad:12'), redo: {}, new: {}, link: {}, cruise: {}, several: {}, jump: {}, 'zoom:-': row('', 'Alt&wheel:down'), 'zoom:+': row('', 'Alt&wheel:up'), 'wave:-': {}, 'wave:+': {}, tabBack: {}, tabNext: {}, erase: {},
  'turn:whole': row('', 'mouse:drag0 mouse:move', 'pad:4&pad:ls', 'touch:drag'), 'ring:whole': {}, wheel: {}, marks: row('KeyV'), bookmark: row('KeyB'), 'rise:-': row('KeyF', '', 'pad:4&pad:13', 'touch:k2'), 'rise:+': row('Space KeyR', '', 'pad:4&pad:12', 'touch:k1'), 'roll:-': row('KeyQ', '', 'pad:4&pad:14'), 'roll:+': row('KeyE', '', 'pad:4&pad:15'),
  'nearer:-': row('', 'wheel:down pinch:in', 'pad:8&pad:13', 'touch:in'), 'nearer:+': row('', 'wheel:up pinch:out', 'pad:8&pad:12', 'touch:out'),
  shutter: row('KeyG', '', 'pad:4&pad:6', 'touch:tap3'),
};
const RIGHT: Bindings = {
  maps: row('Shift&KeyU'), torch: row('Shift&KeyP', '', 'pad:9&pad:11'), night: row('Shift&KeyO', '', 'pad:9&pad:5'),
  'move:left': row('KeyJ'), 'move:right': row('KeyL'), 'move:up': row('KeyI'), 'move:down': row('KeyK'), 'roll:-': row('KeyU'), 'roll:+': row('KeyO'), 'rise:-': row('KeyH', '', 'pad:2', 'touch:k2'), 'rise:+': row('Space KeyY', '', 'pad:3', 'touch:k1'),
  'nearer:-': row('', 'wheel:down pinch:in', 'pad:9&pad:7', 'touch:in'), 'nearer:+': row('', 'wheel:up pinch:out', 'pad:5&pad:7', 'touch:out'),
  orbit: row('Digit6'), fly: row('Digit7'), shutter: row('Digit8', '', 'pad:7', 'touch:tap3'), time: row('Digit9'), light: row('Digit0'), camera: row('KeyP'), find: row('Shift&KeyK'), look: row('Shift&KeyN'), measure: row('Shift&KeyM', '', 'pad:9&pad:2'), marks: row('Shift&Comma', '', 'pad:9&pad:3'), bookmark: row('Shift&Period'),
  stop: row('Shift&Digit6', '', 'pad:5&pad:11'), level: row('Shift&Digit7'), lock: row('Shift&Digit8'), places: row('Shift&Digit9', '', 'pad:9&pad:0'), hide: row('Shift&Digit0', '', 'pad:9&pad:1'), save: row('Shift&Quote'), new: {}, fast: row('Shift', '', 'pad:11'),
  up: row('ArrowUp', '', 'pad:5&pad:3'), down: row('ArrowDown', '', 'pad:5&pad:0'), left: row('ArrowLeft', '', 'pad:5&pad:2'), right: row('ArrowRight', '', 'pad:5&pad:1'),
  'move:whole': row('', '', 'pad:rs', 'touch:thumb touch:push'), 'turn:whole': row('', 'mouse:drag0 mouse:move', 'pad:5&pad:rs', 'touch:drag'), 'ring:whole': {}, wheel: {}, keys: row('Shift&Slash', '', 'pad:5&pad:9', 'touch:tap2'), tabBack: row('BracketLeft PageUp'), tabNext: row('BracketRight PageDown'),
};
/** For the pad, what the other hand would need is taken away. */
const far = (own: Bindings, side: RegExp): Bindings => Object.fromEntries([...new Set([...Object.keys(DEFAULTS), ...Object.keys(own)])].map(id => { const mine = own[id] ?? DEFAULTS[id]!; return [id, { ...mine, ...mine.pad ? { pad: mine.pad.filter(b => b.split('&').every(i => side.test(i))) } : {} }]; }));
export const SETS: Record<'left' | 'right', Bindings> = { left: far(LEFT, /^pad:(ls.*|4|6|8|9|10|12|13|14|15)$/), right: far(RIGHT, /^pad:(rs.*|0|1|2|3|5|7|9|11)$/) };

/** What each slot answers to before anyone changes it. */
import { DEVICES, type Device } from './inputs';

export type Set4 = Partial<Record<Device, readonly string[]>>;
export type Bindings = Record<string, Set4>;
const row = (keys = '', mouse = '', pad = '', touch = ''): Set4 => {
  const out: Set4 = {}; [keys, mouse, pad, touch].forEach((s, i) => { if (s) out[DEVICES[i]!] = s.split(' '); }); return out;
};
/** Letters stand for the words in the bottom line. pad: L1 is 4, held for the second layer. */
export const DEFAULTS: Bindings = {
  'move:whole': row('', '', 'pad:ls', 'touch:thumb'), 'move:left': row('KeyA'), 'move:right': row('KeyD'), 'move:up': row('KeyW'), 'move:down': row('KeyS'),
  'rise:-': row('KeyF', '', 'pad:6'), 'rise:+': row('KeyR', '', 'pad:5'), 'roll:-': row('KeyQ', '', 'pad:2'), 'roll:+': row('KeyE', '', 'pad:3'),
  'turn:whole': row('', 'mouse:drag0 mouse:move', 'pad:rs', 'touch:drag'),
  fast: row('Shift', '', 'pad:10'),
  'nearer:-': row('', 'wheel:down pinch:in', '', 'touch:in'), 'nearer:+': row('', 'wheel:up pinch:out', '', 'touch:out'),
  'pan:whole': row('', 'mouse:drag2 Shift&mouse:drag0', '', 'touch:drag2'),
  cruise: row('Period'), stop: row('KeyX', '', 'pad:4&pad:10'), level: row('KeyZ', '', 'pad:4&pad:11'), centre: row('', 'mouse:double', '', 'touch:double'), lock: row('Backquote'), pick: row('', 'mouse:0', '', 'touch:tap'),
  orbit: row('KeyO'), fly: row('KeyY'), walk: row('KeyG'), time: row('KeyT'), light: row('KeyL'), make: row('KeyN'), camera: row('KeyC'), settings: row('Comma', '', 'pad:9'), wheel: row('', '', 'pad:4'), 'ring:whole': row('', '', 'pad:4&pad:ls'),
  shutter: row('Space', '', 'pad:7', 'touch:tap3'), save: row('Shift&KeyS', '', 'pad:4&pad:5'), places: row('KeyP', '', 'pad:4&pad:3'), find: row('Slash', '', 'pad:4&pad:0'), look: row('KeyI', '', 'pad:11'), measure: row('KeyJ', '', 'pad:4&pad:2'), map: row('KeyM', '', 'pad:4&pad:1'),
  marks: row('KeyV', '', 'pad:4&pad:13'), keys: row('KeyK Shift&Slash', '', 'pad:4&pad:12', 'touch:tap2'), bookmark: row('KeyB', '', 'pad:4&pad:14'), new: row('KeyU', '', 'pad:4&pad:15'), link: row('Quote'), hide: row('KeyH', '', 'pad:8'),
  // F3 is taken by the system on many Macs. The semicolon is in the same place on British and American boards.
  numbers: row('F3 Semicolon'), engine: row('F3&KeyH Semicolon&KeyH'), graph: row('F3&KeyG Semicolon&KeyG'), stages: row('F3&KeyP Semicolon&KeyP'), bench: row('F3&KeyB Semicolon&KeyB'), views: row('F3&KeyV Semicolon&KeyV'), report: row('F3&KeyC Semicolon&KeyC'), record: row('F3&KeyR Semicolon&KeyR'),
  undo: row('Backspace Mod&KeyZ', '', 'pad:4&pad:6'), redo: row('Backslash Mod&KeyY', '', 'pad:4&pad:7'),
  'zoom:-': row('Minus', 'Alt&wheel:down'), 'zoom:+': row('Equal', 'Alt&wheel:up'), 'wave:-': row('BracketLeft', ''), 'wave:+': row('BracketRight', ''),
  up: row('ArrowUp', '', 'pad:12'), down: row('ArrowDown', '', 'pad:13'), left: row('ArrowLeft', '', 'pad:14'), right: row('ArrowRight', '', 'pad:15'), accept: row('Enter NumpadEnter', '', 'pad:0'), back: row('Escape', '', 'pad:1'),
  tabBack: row('BracketLeft PageUp', '', 'pad:6'), tabNext: row('BracketRight PageDown', '', 'pad:5'), erase: row('Delete', '', 'pad:2'), several: row('Shift&KeyP', '', 'pad:3'), jump: row('Shift&KeyJ'),
};
/** These stay whatever is changed, so that nobody can shut themselves out. */
export const FIXED: Record<string, readonly string[]> = {
  up: ['ArrowUp', 'pad:12'], down: ['ArrowDown', 'pad:13'], left: ['ArrowLeft', 'pad:14'], right: ['ArrowRight', 'pad:15'], accept: ['Enter', 'pad:0'], back: ['Escape', 'pad:1'], settings: ['pad:9'], pick: ['mouse:0', 'touch:tap'],
};

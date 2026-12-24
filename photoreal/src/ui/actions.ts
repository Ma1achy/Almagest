/**
 * Every named thing a key, a button of a pad or a click can do, in one table. A binding belongs to a context; two may share a key only
 * where their contexts never meet.
 */
export type Context = 'fly' | 'walk' | 'menu' | 'any';
export interface Action { id: ActionId; name: string; context: Context; /** `KeyboardEvent.code`: a key's place, the same under every layout. */ key: string; pad?: string; /** Works for as long as it is held. */ held?: boolean }
const table = [
  ['forward', 'Forward', 'fly', 'KeyW', 'lstick', 1], ['back', 'Back', 'fly', 'KeyS', '', 1], ['left', 'Left', 'fly', 'KeyA', '', 1], ['right', 'Right', 'fly', 'KeyD', '', 1],
  ['rise', 'Up', 'fly', 'KeyR', 'r1', 1], ['sink', 'Down', 'fly', 'KeyF', 'l2', 1], ['rollLeft', 'Roll left', 'fly', 'KeyQ', 'west', 1], ['rollRight', 'Roll right', 'fly', 'KeyE', 'north', 1],
  ['fast', 'Faster', 'fly', 'ShiftLeft', 'l3', 1], ['slow', 'Slower', 'fly', 'ControlLeft', 'r3', 1], ['stop', 'Stop', 'fly', 'KeyX', 'l1+l3'], ['level', 'Level', 'fly', 'KeyZ', 'l1+r3'], ['lock', 'Lock pointer', 'fly', 'Backquote'],
  ['orbit', 'Orbit', 'any', 'KeyO'], ['fly', 'Fly', 'any', 'KeyY'], ['walk', 'Walk', 'any', 'KeyG'], ['time', 'Time', 'any', 'KeyT'], ['light', 'Light', 'any', 'KeyL'], ['make', 'Edit', 'any', 'KeyN'], ['camera', 'Camera', 'any', 'KeyC'], ['settings', 'Settings', 'any', 'Comma', 'start'],
  ['shutter', 'Take picture', 'any', 'Space', 'r2'], ['places', 'Places', 'any', 'KeyP', 'l1+north'], ['find', 'Find', 'any', 'Slash', 'l1+south'], ['look', 'Look', 'any', 'KeyI'], ['measure', 'Measure', 'any', 'KeyJ', 'l1+west'], ['map', 'Map', 'any', 'KeyM', 'l1+east'],
  ['marks', 'Marks', 'any', 'KeyV', 'l1+down'], ['keys', 'Keys', 'any', 'KeyK', 'l1+up'], ['bookmark', 'Keep place', 'any', 'KeyB', 'l1+left'], ['new', 'New galaxy', 'any', 'KeyU', 'l1+right'], ['link', 'Copy link', 'any', 'Quote'], ['hide', 'Hide', 'any', 'KeyH', 'select'],
  ['undo', 'Undo', 'any', 'Backspace'], ['redo', 'Redo', 'any', 'Backslash'], ['tabBack', 'Tab before', 'menu', 'BracketLeft'], ['tabNext', 'Next tab', 'menu', 'BracketRight', 'r1'],
] as const;
export type ActionId = typeof table[number][0];
export const ACTIONS: readonly Action[] = table.map(([id, name, context, key, pad, held]) => ({id, name, context, key, ...(pad ? {pad} : {}), ...(held ? {held: true} : {})}));
/** These work the wheel and the lists, and stay. */
export const FIXED = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'Tab', 'MetaLeft', 'MetaRight', 'AltLeft', 'AltRight', 'CapsLock']);
/** The signs a key is known by in the bottom line. */
const NAMES: Record<string, string> = {Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Quote: "'", Semicolon: ';', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', Backspace: 'Back', Escape: 'Esc'};
export const keyName = (code: string) => code ? NAMES[code] ?? code.replace(/^(Key|Digit|Arrow)/, '').replace(/^Numpad/, 'Num ') : 'None';
export const PAD_NAMES: Record<string, string> = {south: 'South', east: 'East', west: 'West', north: 'North', l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', l3: 'L3', r3: 'R3', select: 'Select', start: 'Start', up: 'Up', down: 'Down', left: 'Left', right: 'Right', lstick: 'Left stick', rstick: 'Right stick'};
export const padName = (slot?: string) => slot ? slot.split('+').map(s => PAD_NAMES[s] ?? s).join(' + ') : 'None';

/** Can both be meant at once? Flying keys work while a list is open. */
const meet = (a: Context, b: Context) => a === b || a === 'any' || b === 'any' || a !== 'walk' && b !== 'walk' && a !== b;
/** One hand of a pad may mean moving here and a list there. */
const meetPad = (a: Context, b: Context) => a === b || a === 'any' || b === 'any';
/** Older keyboards send the right-hand twin of a key. */
const twin = (code: string) => code === 'ShiftRight' ? 'ShiftLeft' : code === 'ControlRight' ? 'ControlLeft' : code;

export type Hand = 'key' | 'pad';
export class Bindings {
  private changed: Partial<Record<ActionId, Partial<Record<Hand, string>>>> = {};
  constructor(private readonly store?: Pick<Storage, 'getItem' | 'setItem'>) {
    try {
      const kept = JSON.parse(store?.getItem('almagest.keys') ?? '{}') as typeof this.changed;
      for (const a of ACTIONS) for (const h of ['key', 'pad'] as const) if (typeof kept?.[a.id]?.[h] === 'string') (this.changed[a.id] ??= {})[h] = kept[a.id]![h]!;
    } catch { /* a damaged list: the usual keys */ }
  }
  private keep() { try { this.store?.setItem('almagest.keys', JSON.stringify(this.changed)); } catch { /* kept for this visit only */ } }
  of(id: ActionId, hand: Hand = 'key'): string { return this.changed[id]?.[hand] ?? ACTIONS.find(a => a.id === id)![hand] ?? ''; }
  isChanged(id: ActionId, hand: Hand = 'key') { return this.changed[id]?.[hand] !== undefined; }
  /** What a key means; a list's own keys go first while one is open. */
  find(slot: string, hand: Hand = 'key', open = false): Action | undefined {
    slot = twin(slot);
    const all = ACTIONS.filter(a => this.of(a.id, hand) === slot);
    return (open ? all.find(a => a.context === 'menu') : undefined) ?? all.find(a => a.context !== 'menu');
  }
  /** Other actions a slot would be taken from. */
  clash(id: ActionId, slot: string, hand: Hand = 'key'): Action[] {
    const me = ACTIONS.find(a => a.id === id)!, together = hand === 'key' ? meet : meetPad;
    return ACTIONS.filter(a => a.id !== id && this.of(a.id, hand) === twin(slot) && together(a.context, me.context));
  }
  /** Gives the slot to `id`; whatever had it gets the old one of `id`. */
  bind(id: ActionId, slot: string, hand: Hand = 'key') {
    const old = this.of(id, hand);
    for (const a of this.clash(id, slot, hand)) (this.changed[a.id] ??= {})[hand] = old;
    (this.changed[id] ??= {})[hand] = twin(slot);
    this.keep();
  }
  reset(id?: ActionId) {
    if (!id) this.changed = {};
    else {
      // Its usual key may have gone to another by now: that one takes this one's.
      for (const hand of ['key', 'pad'] as const) {
        const usual = ACTIONS.find(a => a.id === id)![hand];
        if (usual && this.of(id, hand) !== usual) this.bind(id, usual, hand);
      }
      delete this.changed[id];
    }
    this.keep();
  }
}

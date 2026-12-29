/**
 * What a hand can ask for: every action by name (docs/controls.md). The rest of the code knows these names and never a key or a button. A new
 * action is one line here and one in defaults.ts.
 */
/** Where the hand is: round a thing, moving (flying or on foot), in a list. A list does not stop the flight: moving and turning go on. */
export const CONTEXTS = ['orbit', 'fly', 'menu'] as const;
export type Context = typeof CONTEXTS[number];
/** press: happens once. hold: while it is down. axis: between two ends. pair: two axes at once, x to the right and y DOWN, as screens and sticks have it. */
export type Kind = 'press' | 'hold' | 'axis' | 'pair';

export interface Action {
  id: string; label: string; kind: Kind; in: readonly Context[];
  /** Names of the ends: [-, +], or [left, right, up, down]. */ ends?: readonly string[];
  /** How the value is given. Absent: a level, -1 to 1. Else an amount for each step: `rate` a second at full push, `pixel` for each pixel of a pointer or wheel. */
  rate?: number; pixel?: number;
  /** Most that pointer and wheel may give in one step; the rest follows in the next ones. */ most?: number;
  /** Seconds over which the wheel's push is spread. */ glide?: number;
  /** The level is handed on as it is: what moves has its own inertia. */ raw?: true;
  /** Asked for again while held, as a list is walked. */ repeat?: true;
  /** One plain sentence. */ help?: string;
}
const ALL: readonly Context[] = CONTEXTS, HERE: readonly Context[] = ['orbit', 'fly'], EYE: readonly Context[] = ['fly'], MENU: readonly Context[] = ['menu'];
const TABLE = [
  { id: 'move', label: 'Move', kind: 'pair', in: ALL, ends: ['Left', 'Right', 'Forward', 'Back'], raw: true },
  { id: 'rise', label: 'Up and down', kind: 'axis', in: HERE, ends: ['Down', 'Up'], raw: true },
  { id: 'roll', label: 'Roll', kind: 'axis', in: HERE, ends: ['Roll left', 'Roll right'] },
  { id: 'turn', label: 'Turn', kind: 'pair', in: ALL, ends: ['Turn left', 'Turn right', 'Turn up', 'Turn down'], rate: 2.4, pixel: 0.0024, most: 0.12 },
  { id: 'fast', label: 'Faster', kind: 'hold', in: HERE },
  { id: 'nearer', label: 'Distance or speed', kind: 'axis', in: HERE, ends: ['Farther or slower', 'Nearer or faster'], rate: 1.5, pixel: 0.00145 },
  { id: 'pan', label: 'Slide the view', kind: 'pair', in: ['orbit'], ends: ['Slide left', 'Slide right', 'Slide up', 'Slide down'], rate: 700, pixel: 1 },
  { id: 'glance', label: 'Look about', kind: 'hold', in: ['fly'], help: 'Turns the eyes and not the way. Let go to look ahead again.' },
  { id: 'cruise', label: 'Keep going', kind: 'press', in: EYE },
  { id: 'stop', label: 'Stop', kind: 'press', in: HERE },
  { id: 'level', label: 'Level', kind: 'press', in: HERE },
  { id: 'centre', label: 'Centre on this', kind: 'press', in: HERE },
  { id: 'lock', label: 'Hold the pointer', kind: 'press', in: EYE },
  { id: 'pick', label: 'Choose', kind: 'press', in: ALL },
  { id: 'orbit', label: 'Orbit', kind: 'press', in: ALL },
  { id: 'fly', label: 'Fly', kind: 'press', in: ALL },
  { id: 'time', label: 'Time', kind: 'press', in: ALL },
  { id: 'light', label: 'Light', kind: 'press', in: ALL },
  { id: 'make', label: 'Edit', kind: 'press', in: ALL },
  { id: 'camera', label: 'Camera', kind: 'press', in: ALL },
  { id: 'settings', label: 'Settings', kind: 'press', in: ALL },
  { id: 'wheel', label: 'Light the wheel', kind: 'press', in: ALL },
  { id: 'ring', label: 'Turn the wheel', kind: 'pair', in: ALL, ends: ['Wheel left', 'Wheel right', 'Wheel up', 'Wheel down'], raw: true },
  { id: 'shutter', label: 'Take picture', kind: 'press', in: ALL },
  { id: 'save', label: 'Save picture', kind: 'press', in: ALL },
  { id: 'places', label: 'Places', kind: 'press', in: ALL },
  { id: 'find', label: 'Find', kind: 'press', in: ALL },
  { id: 'look', label: 'Look', kind: 'press', in: ALL },
  { id: 'measure', label: 'Measure', kind: 'press', in: ALL },
  { id: 'map', label: 'Map', kind: 'press', in: ALL },
  { id: 'maps', label: 'Maps of a world', kind: 'press', in: ALL },
  { id: 'torch', label: 'Flashlight', kind: 'press', in: HERE },
  { id: 'night', label: 'Night vision', kind: 'press', in: HERE },
  { id: 'marks', label: 'Marks', kind: 'press', in: ALL },
  { id: 'keys', label: 'Keys', kind: 'press', in: ALL },
  { id: 'bookmark', label: 'Keep place', kind: 'press', in: ALL },
  { id: 'new', label: 'New galaxy', kind: 'press', in: ALL },
  { id: 'link', label: 'Copy link', kind: 'press', in: ALL },
  { id: 'hide', label: 'Hide', kind: 'press', in: ALL },
  { id: 'console', label: 'Console', kind: 'press', in: ALL },
  { id: 'command', label: 'Command', kind: 'press', in: ALL },
  { id: 'numbers', label: 'Numbers of the engine', kind: 'press', in: ALL },
  { id: 'engine', label: 'Engine menu', kind: 'press', in: ALL },
  { id: 'graph', label: 'Graph of the frames', kind: 'press', in: ALL },
  { id: 'stages', label: 'Time of each part', kind: 'press', in: ALL },
  { id: 'bench', label: 'Benchmark', kind: 'press', in: ALL },
  { id: 'views', label: 'Views and switches', kind: 'press', in: ALL },
  { id: 'report', label: 'Copy report', kind: 'press', in: ALL },
  { id: 'record', label: 'Record a minute', kind: 'press', in: ALL },
  { id: 'before', label: 'Before the changes', kind: 'hold', in: ALL },
  { id: 'undo', label: 'Undo', kind: 'press', in: ALL },
  { id: 'redo', label: 'Redo', kind: 'press', in: ALL },
  { id: 'zoom', label: 'Lens', kind: 'axis', in: HERE, ends: ['Wider', 'Longer'], rate: 1.2, pixel: 0.00145 },
  { id: 'wave', label: 'Wavelength', kind: 'axis', in: HERE, ends: ['Shorter waves', 'Longer waves'], rate: 0.8, pixel: 0.0008 },
  { id: 'up', label: 'Up', kind: 'press', in: ALL, repeat: true },
  { id: 'down', label: 'Down', kind: 'press', in: ALL, repeat: true },
  { id: 'left', label: 'Left', kind: 'press', in: ALL, repeat: true },
  { id: 'right', label: 'Right', kind: 'press', in: ALL, repeat: true },
  { id: 'accept', label: 'Middle', kind: 'press', in: ALL },
  { id: 'back', label: 'Back', kind: 'press', in: ALL },
  { id: 'tabBack', label: 'Tab before', kind: 'press', in: MENU },
  { id: 'tabNext', label: 'Next tab', kind: 'press', in: MENU },
  { id: 'erase', label: 'Remove', kind: 'press', in: MENU },
  { id: 'several', label: 'Choose several pictures', kind: 'press', in: MENU },
  { id: 'jump', label: 'Jump to a picture', kind: 'press', in: MENU },
] as const satisfies readonly Action[];

export type ActionId = typeof TABLE[number]['id'];
export const ACTIONS: readonly (Action & { id: ActionId })[] = TABLE;
const byId = new Map<string, Action & { id: ActionId }>(ACTIONS.map(a => [a.id, a]));
export const action = (id: ActionId) => byId.get(id)!;

/** What one binding drives: a whole action, or one end of it. `whole`: a stick or a pointer drives both axes. */
export type End = '' | '-' | '+' | 'left' | 'right' | 'up' | 'down' | 'whole';
export interface Slot { id: string; action: Action & { id: ActionId }; end: End; label: string; /** Along which axis and which way it pushes. */ axis: 0 | 1; sign: -1 | 1 }
const PAIR: readonly End[] = ['left', 'right', 'up', 'down'];
export const SLOTS: readonly Slot[] = ACTIONS.flatMap((a): Slot[] => {
  const slot = (end: End, label: string, axis: 0 | 1 = 0, sign: -1 | 1 = 1): Slot => ({ id: end ? `${a.id}:${end}` : a.id, action: a, end, label, axis, sign });
  if (a.kind === 'axis') return [slot('-', a.ends![0]!, 0, -1), slot('+', a.ends![1]!)];
  if (a.kind === 'pair') return [slot('whole', a.label), ...PAIR.map((e, i) => slot(e, a.ends![i]!, i > 1 ? 1 : 0, i % 2 ? 1 : -1))];
  return [slot('', a.label)];
});
const slotById = new Map(SLOTS.map(s => [s.id, s]));
export const slot = (id: string) => slotById.get(id);
export const meet = (a: Action, b: Action) => a.in.some(c => b.in.includes(c));
export const isAmount = (a: Action) => a.rate !== undefined;

/** Headings of the page of bindings. */
export const GROUPS: readonly { name: string; in: readonly Context[] }[] = [{ name: 'Everywhere', in: ALL }, { name: 'Moving', in: HERE }, { name: 'Flying', in: EYE }, { name: 'Orbit', in: ['orbit'] }, { name: 'In lists', in: MENU }];
export const groupOf = (a: Action) => GROUPS.findIndex(g => g.in.length === a.in.length && g.in.every(c => a.in.includes(c)));

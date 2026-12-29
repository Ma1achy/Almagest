/** The page of one kind of hand in Settings, Controls. It comes with the engine. */
import { SLOTS, groupOf, type ActionId, type Slot } from '../controls/actions';
import { deviceOf, type Binding } from '../controls/inputs';
import { words } from '../controls/names';
import { FEEL, LIMITS } from '../controls/profile';
import type { Digicam } from './digicam';
import type { Row } from './rows';
import * as say from './say';

const ENGINE_ROOM = new Set<string>(['numbers', 'engine', 'graph', 'stages', 'bench', 'views', 'report', 'record']);
/** What the wheel on the screen does already. */
const BUTTONS = new Set<string>(['up', 'down', 'left', 'right', 'accept', 'back', 'lock', 'wheel']);
/** One kind of hand: what holds for all of them, how it feels, what each action answers to. */
export function handRows(m: Digicam, device: 'keys' | 'pad' | 'touch', head: (name: string) => Row): Row[] {
  const P = m.profile, F = P.feel, sign = (b?: Binding) => b ? words(b, m.layout, m.family) : 'None', name = (s: Slot) => s.end === 'whole' ? s.action.label : s.label;
  const number = (key: 'mouseTurn' | 'padTurn' | 'touchTurn' | 'dead' | 'curve' | 'doubleMs' | 'keyTurn', label: string, unit: '×' | '%' | 'ms' = '×'): Row => {
    const [a, b, step] = LIMITS[key]!, put = (v: number) => m.feel({ [key]: Math.min(b, Math.max(a, Number((Math.round(v / step) * step).toFixed(3)))) });
    return { id: key, name: label, text: unit === '%' ? Math.round(F[key] * 100) + ' %' : unit === 'ms' ? F[key] + ' ms' : say.value(F[key]) + '×', share: (F[key] - a) / (b - a), step: d => put(F[key] + d * step), set: v => put(a + v * (b - a)) };
  };
  const flip = (key: 'mouseInvertX' | 'mouseInvertY' | 'padInvertX' | 'padInvertY' | 'rumble', label: string): Row => ({ id: key, name: label, text: F[key] ? 'On' : 'Off', step: () => m.feel({ [key]: !F[key] }), run: () => m.feel({ [key]: !F[key] }), does: F[key] ? 'Off' : 'On' });
  // The keys of the engine room are told in the engine room.
  const shown = SLOTS.filter(s => (m.tools.on || !ENGINE_ROOM.has(s.action.id))).filter(s => device === 'touch' ? P.list(s.id, 'touch').length || P.changed(s.id, 'touch') || s.action.kind === 'press' && s.action.in.includes('orbit') && !ENGINE_ROOM.has(s.action.id) && !BUTTONS.has(s.action.id) : device === 'keys' ? s.end !== 'whole' && s.action.id !== 'ring' && (P.list(s.id, 'keys').length || P.changed(s.id, 'keys') || s.action.id === 'turn')
    : (s.end === 'whole' || s.action.kind !== 'pair') && (P.list(s.id, 'pad').length || P.changed(s.id, 'pad') || s.end !== 'whole' && !['pick', 'centre'].includes(s.action.id)));
  let last = -1;
  const list = shown.map(s => ({ s, g: groupOf(s.action) })).sort((a, b) => a.g - b.g).map(({ s, g }): Row => {
    const l = m.listen?.slot === s.id && m.listen.device === device ? m.listen : null, first = g !== last, now = P.all(s.id).find(b => deviceOf(b.input) === device); last = g;
    // A tap always chooses.
    if (device === 'touch' && s.action.id === 'pick') return { id: 'bind-' + s.id, name: name(s), text: sign(now), apart: first };
    return { id: 'bind-' + s.id, name: name(s), apart: first, caps: l ? [device === 'touch' ? 'Gesture' : 'Press'] : now ? [sign(now)] : ['None'], wait: !!l, none: !now && P.changed(s.id, device), does: 'Change',
      text: l ? device === 'pad' ? 'Press a button' : device === 'touch' ? 'Make a gesture' : 'Press a key' : sign(now),
      remove: () => { P.reset(s.id, device); m.keepHands(); m.sound('back'); },
      run: () => { m.await(s, device); m.touch(); } };
  });
  const stays = (id: ActionId, label: string): Row => ({ id: 'stay-' + id, name: label, text: F.toggle[id] ? 'Pressed' : 'Held', step: () => m.feel({ toggle: { ...F.toggle, [id]: !F.toggle[id] } }), run: () => m.feel({ toggle: { ...F.toggle, [id]: !F.toggle[id] } }), does: F.toggle[id] ? 'Held' : 'Pressed' });
  const feel: Row[] = device === 'pad' ? [...(m.strange || m.learn ? [{ id: 'learn', name: 'Set up gamepad', run: () => m.out.learnPad?.(), does: 'Begin' }] : []), number('padTurn', 'Turning speed'), number('dead', 'Dead zone', '%'), number('curve', 'Gentle middle'), flip('padInvertX', 'Invert left and right'), flip('padInvertY', 'Invert up and down'), flip('rumble', 'Shake')]
    : device === 'touch' ? [number('touchTurn', 'Turning speed')] : [number('mouseTurn', 'Turning speed'), number('keyTurn', 'Turning speed by keys'), flip('mouseInvertX', 'Invert left and right'), flip('mouseInvertY', 'Invert up and down')];
  const all = { keys: 'Keyboard', pad: 'Gamepad', touch: 'Touch' }[device], HANDS = [undefined, 'left', 'right'] as const, hand = (d: number) => { P.useSet(HANDS[(HANDS.indexOf(P.set) + d + 3) % 3]); m.keepHands(); m.sound('detent'); };
  return [
    head('All'), ...m.from(['freeZeroGFly']), stays('fast', 'Faster'), number('doubleMs', 'Double press within', 'ms'), ...(device === 'touch' ? [{ id: 'hand', name: 'Hand', text: m.settings.hand ? 'Left' : 'Right', step: () => m.change({ hand: m.settings.hand ? 0 : 1 }), run: () => m.change({ hand: m.settings.hand ? 0 : 1 }), does: m.settings.hand ? 'Right' : 'Left' } as Row] : [{ id: 'one-hand', name: 'Hands', text: P.set === 'left' ? 'Left only' : P.set === 'right' ? 'Right only' : 'Both', step: (d: number) => hand(d < 0 ? -1 : 1), run: () => hand(1), does: 'Change' }]),
    head(device === 'keys' ? 'Mouse' : all), ...feel,
    head(device === 'keys' ? 'Keys' : device === 'pad' ? 'Buttons' : 'Gestures'), ...list,
    ...([{ id: 'reset', name: `Reset ${all.toLowerCase()}`, run: () => { for (const s of SLOTS) { P.reset(s.id, device); if (device === 'keys') P.reset(s.id, 'mouse'); } m.feel(device === 'touch' ? { touchTurn: FEEL.touchTurn } : device === 'pad' ? { padTurn: FEEL.padTurn, dead: FEEL.dead, curve: FEEL.curve, padInvertX: false, padInvertY: false } : { mouseTurn: FEEL.mouseTurn, keyTurn: FEEL.keyTurn, mouseInvertX: false, mouseInvertY: false }); m.sound('ok'); m.tell('Reset'); }, does: 'Reset' }]),
    { id: 'reset-all', name: 'Reset all controls', run: () => { P.resetAll(); m.keepHands(); m.sound('ok'); m.tell('Reset'); }, does: 'Reset' },
  ];
}

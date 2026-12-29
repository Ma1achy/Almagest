/** What a finger that flies is shown: the speed, up and down, and the ring under the thumb. It comes with the engine. */
import type { Digicam } from './digicam';
import type { Icon } from './dots';
import { WHEEL, type Frame } from './form';
import { room, round, type Laid, type Zone } from './paint';
import { DIM, GREEN, GREY, WHITE, type Dots } from './screen';

/** Touch flight and walk controls: speed slider and jump/down buttons (double press of jump starts or stops flying). */
export function touchMove(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const e = m.engine!, x0 = 12, y0 = 16, sw = 12, sh = Math.min(96, Math.max(48, Math.floor(f.H * .3))), bx = x0 + sw + 10, bw = 22, bh = 22;
  const share = e.pace.share(), hy = y0 + Math.round((1 - share) * (sh - 5));
  d.frame(x0, y0, sw, sh, WHITE);
  for (let y = y0 + 4; y < y0 + sh - 4; y += 6) d.rect(x0 + 5, y, 2, 1, DIM);
  d.rect(x0 - 2, hy, sw + 4, 5, GREEN);
  const pulse = (input: 'touch:k1' | 'touch:k2') => () => { const t = m.now(); m.hands.say({ at: t, kind: 'down', input }); m.hands.say({ at: t + 16, kind: 'up', input }); };
  const hold = (input: 'touch:k1' | 'touch:k2') => (on: boolean, at: number) => m.hands.say({ at, kind: on ? 'down' : 'up', input });
  d.frame(bx, y0, bw, bh, WHITE); d.icon('arm-up', bx + 7, y0 + 7, WHITE);
  d.frame(bx, y0 + bh + 6, bw, bh, WHITE); d.icon('arm-down', bx + 7, y0 + bh + 13, WHITE);
  const added: Zone[] = [
    { id: 'touch-speed', label: 'Speed', x: x0 - 4, y: y0 - 2, w: sw + 8, h: sh + 4, act: () => {}, slide: (_x, v) => { e.pace.setShare(1 - v); m.stirred(); } },
    { id: 'touch-jump', label: 'Jump', x: bx, y: y0, w: bw, h: bh, act: pulse('touch:k1'), hold: hold('touch:k1') },
    { id: 'touch-down', label: 'Down', x: bx, y: y0 + bh + 6, w: bw, h: bh, act: pulse('touch:k2'), hold: hold('touch:k2') },
  ];
  laid.zones.push(...added); laid.areas.push(room(round(added)));
}

/** Up, down and how fast, at the edge under the thumb that looks. */
export function flying(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const F = f.finger, e = m.engine!, off = (F >> 1) + (f.form === 'low' ? 2 * WHEEL + 8 : 2), x = f.side === 'right' ? f.W - f.inset.r - off : f.inset.l + off, foot = f.bottom - 4, long = Math.min(54, foot - f.top - 2 * F - 8), y0 = foot - F - long - F, X = x - (F >> 1);
  for (const [k, y, name, slot, input] of [['up', y0, 'Up', 'rise:+', 'touch:k1'], ['down', foot - F, 'Down', 'rise:-', 'touch:k2']] as const) { const on = m.risen === slot; d.icon(('arm-' + k) as Icon, x - 4, y + (F >> 1) - 4, on ? GREEN : WHITE); laid.zones.push({ id: 'rise-' + k, label: name, x: X, y, w: F, h: F, act: () => { const t = m.now(); m.hands.say({ at: t, kind: 'down', input }); m.hands.say({ at: t + 16, kind: 'up', input }); }, hold: (on, at) => { m.risen = on ? slot : null; m.hands.say({ at, kind: on ? 'down' : 'up', input }); m.touch(); } }); }
  if (long < 30) return;
  const top = y0 + F, y = Math.round(top + 4 + (1 - Math.min(1, Math.max(0, e.pace.share()))) * (long - 8)); for (let k = 0; k <= long - 8; k += 4) d.rect(x - 1, top + 4 + k, 2, 2, GREY); d.rect(x - 5, y, 11, 3, WHITE);
  laid.zones.push({ id: 'speed', label: 'Speed', x: X, y: top, w: F, h: long, act: () => {}, now: [null, (y - top) / long], slide: (_x, sy) => { e.pace.setShare(1 - Math.min(1, Math.max(0, (sy * long - 4) / (long - 8)))); m.stirred(); } });
}
/** The ring under the thumb that moves one, and where the thumb is on it. */
export function thumbRing(d: Dots, m: Digicam) { const s = m.stick!, dx = s.x - s.x0, dy = s.y - s.y0, l = Math.max(1, Math.hypot(dx, dy) / s.reach); d.ring(s.x0, s.y0, s.reach, GREY); d.ring(s.x0 + dx / l, s.y0 + dy / l, 7, WHITE); }

import { BLACK, DIM, GREEN, WHITE, measure, type Box, type Dots } from '../../core/drawing/screen';
import type { Digicam } from '../camera/digicam';
import { paintConsole } from '../commands/console';
import { frameOf, type Frame } from '../signs/form';

export interface Zone extends Box {
  id: string; label: string; act: () => void;
    on?: boolean;
  /** Dragged or clicked along its length: 0 to 1 across, 0 to 1 down. */ slide?: (x: number, y: number, again: boolean) => void;   loose?: true;
    over?: (x: number | null, y?: number) => void;   at?: (x: number, y: number, finger: boolean) => void;
    again?: true;
    hold?: (on: boolean, at: number) => void;
    field?: { text: string; hint: string };
  done?: () => void;
  turn?: (delta: number) => void;
  now?: readonly [number | null, number | null];
  held?: () => void;
  folds?: true;
}
interface Walked extends Box { walk: (by: number) => void }
export interface Laid {   scroll?: (by: number) => void;   bars?: Walked[];   areas: Box[]; zones: Zone[]; list: Box | null; fits?: number; count?: number; pulls?: { box: Box; by: (dx: number) => void }[]; wheel?: [number, number];   said: string }
export { frameOf, ROW, type Frame } from '../signs/form';
function drawConsole(d: Dots, m: Digicam, f: Frame, laid: Laid, onlyErrors = false) {
  paintConsole(d, m.console, f, laid, {
    copy: () => m.runCommand('/copy'),
    exportLog: () => m.runCommand('/export'),
    clear: () => m.console.clear(),
    close: () => { m.console.close(); },
  }, { now: m.now(), onlyErrors });
}

export function paint(d: Dots, m: Digicam): Laid {
  d.clear();
  const laid: Laid = { zones: [], areas: [], list: null, said: '' };
  const frame = frameOf(d.w, d.h, m.hold, m.page);
  if (m.menu?.shown && m.page) {
    const menu = m.menu.frame(frame);
    m.menu.draw(d, menu, laid);
    drawConsole(d, m, menu, laid);
  }
  d.finish();
  return laid;
}

export function cap(d: Dots, name: string, x: number, y: number, c = GREEN): number {
  const w = measure(name) + 6;
  d.rect(x + 1, y + 1, w - 2, 9, BLACK); d.frame(x, y, w, 11, c); d.text(name, x + 3, y + 2, c);
  return w;
}
export const METER = 38;
export function meter(d: Dots, x: number, y: number, share: number, held: boolean, was?: number, long = METER) {
  const at = (s: number) => x + Math.round(s * (long - 4));
  for (let k = 0; k < long; k += 4) d.rect(x + k, y + 5, 2, 2, held ? DIM : WHITE);
  if (was !== undefined) { d.rect(at(was) - 1, y, 5, 7, BLACK); d.frame(at(was), y, 4, 7, WHITE); }
  d.rect(at(share), y, 3, 7, held ? DIM : was !== undefined ? GREEN : WHITE);
}
export const room = (b: Box): Box => ({ x: b.x - 6, y: b.y - 6, w: b.w + 12, h: b.h + 12 });

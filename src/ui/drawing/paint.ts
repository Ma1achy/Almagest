import { BLACK, DIM, GREEN, WHITE, measure, type Box, type Dots } from './screen';
import type { Digicam } from '../camera/digicam';
import { paintConsole } from '../commands/console';
import { frameOf, type Frame } from '../signs/form';

export interface Zone extends Box {
  id: string; label: string; act: () => void;
  /** Chosen, switched on. */ on?: boolean;
  /** Dragged or clicked along its length: 0 to 1 across, 0 to 1 down. */ slide?: (x: number, y: number, again: boolean) => void; /** A handle in the scene: the hand may go beyond it. */ loose?: true;
  /** Told where the pointer is over it, shares of its size, and null when it has gone. */ over?: (x: number | null, y?: number) => void; /** Pressed at a place of it. */ at?: (x: number, y: number, finger: boolean) => void;
  /** Pressed over and over while it is held. */ again?: true;
  /** Held down and let go, with event timestamp ms (touch jump/down). */ hold?: (on: boolean, at: number) => void;
  /** A field to type in. */ field?: { text: string; hint: string };
  done?: () => void;
  turn?: (delta: number) => void;
  now?: readonly [number | null, number | null];
  held?: () => void;
  folds?: true;
}
interface Walked extends Box { walk: (by: number) => void }
export interface Laid { /** Lines the list in view goes on by. */ scroll?: (by: number) => void; /** Rows of tabs. */ bars?: Walked[]; /** Where the interface stands: what a hand begins here is never the scene's. */ areas: Box[]; zones: Zone[]; list: Box | null; fits?: number; count?: number; pulls?: { box: Box; by: (dx: number) => void }[]; wheel?: [number, number]; /** What a screen reader is told. */ said: string }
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

/** A key in its outline; returns its width. */
export function cap(d: Dots, name: string, x: number, y: number, c = GREEN): number {
  const w = measure(name) + 6;
  d.rect(x + 1, y + 1, w - 2, 9, BLACK); d.frame(x, y, w, 11, c); d.text(name, x + 3, y + 2, c);
  return w;
}
export const METER = 38;
/** Ten squares and a mark; hollow where the value stood before it was changed. */
export function meter(d: Dots, x: number, y: number, share: number, held: boolean, was?: number, long = METER) {
  const at = (s: number) => x + Math.round(s * (long - 4));
  for (let k = 0; k < long; k += 4) d.rect(x + k, y + 5, 2, 2, held ? DIM : WHITE);
  if (was !== undefined) { d.rect(at(was) - 1, y, 5, 7, BLACK); d.frame(at(was), y, 4, 7, WHITE); }
  d.rect(at(share), y, 3, 7, held ? DIM : was !== undefined ? GREEN : WHITE);
}
export const room = (b: Box): Box => ({ x: b.x - 6, y: b.y - 6, w: b.w + 12, h: b.h + 12 });

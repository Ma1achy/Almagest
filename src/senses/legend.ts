import type { Key } from '../photometric/observe/key';
import { heatColour } from './heat';
import { KEY, EVERY, depthColour, srgb } from './sense';

/** What the picture says: echoes, a laser's distances, or why there is nothing. */
export type Told = 'sound' | 'laser' | 'heat' | 'no air' | 'nothing';
export const far = (m: number) => m >= 1e6 ? `${m / 1e6} thousand km` : m >= 1e3 ? `${m / 1e3} km` : `${m} m`;
/** Lines of the legend: a title, what each colour is, a last line. */
export function senseWords(told: Told, at: number | null): { title: string; rows: string[]; last: string } {
  if (told === 'no air') return { title: 'Sound', rows: [], last: 'No air here: nothing to hear' };
  if (told === 'nothing') return { title: 'Laser distance', rows: [], last: 'Nothing near enough' };
  if (told === 'heat') return { title: 'Warmth, 10 µm', rows: [], last: 'Colours are a key' };
  if (told === 'laser') return { title: 'Laser distance', rows: [], last: 'Dim: the surface leans away' };
  return { title: 'Echoes of knocks', rows: ['400 Hz: large shapes, far off', '3 kHz: broken faces', '20 kHz: fine shapes, near'], last: at === null ? `Colours are a key. A knock every ${EVERY} s` : `Colours are a key. ${+at.toFixed(2)} s after a knock` };
}
export function senseKey(told: Told, range: readonly [number, number], at: number | null): Key {
  const w = senseWords(told, at), marks = (n: number, text: (i: number) => string) => Array.from({ length: n + 1 }, (_, i) => ({ at: i / n, text: text(i) }));
  return { title: w.title, last: w.last, spots: w.rows.map((text, b) => { const c = KEY[b]!, m = Math.max(...c); return { colour: c.map(v => srgb(v / m * .8)), text }; }),
    strips: told === 'laser' ? [{ colour: depthColour, marks: marks(3, i => far(range[0] * 10 ** i)) }] : told === 'heat' ? [{ colour: heatColour, marks: marks(2, i => `${Math.round(range[0] + (range[1] - range[0]) * i / 2)} °C`) }] : [] };
}

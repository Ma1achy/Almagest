import { heatColour } from './heat';
import { KEY, EVERY, depthColour, srgb } from './sense';

/** What the picture says: echoes, a laser's distances, or why there is nothing. */
export type Told = 'sound' | 'laser' | 'heat' | 'no air' | 'nothing';
export const SENSE_LEGEND = [380, 118] as const;
export const far = (m: number) => m >= 1e6 ? `${m / 1e6} thousand km` : m >= 1e3 ? `${m / 1e3} km` : `${m} m`;
/** Lines of the legend: a title, what each colour is, a last line. */
export function senseWords(told: Told, at: number | null): { title: string; rows: string[]; last: string } {
  if (told === 'no air') return { title: 'Sound', rows: [], last: 'No air here: nothing to hear' };
  if (told === 'nothing') return { title: 'Laser distance', rows: [], last: 'Nothing near enough' };
  if (told === 'heat') return { title: 'Warmth, 10 µm', rows: [], last: 'Colours are a key' };
  if (told === 'laser') return { title: 'Laser distance', rows: [], last: 'Dim: the surface leans away' };
  return { title: 'Echoes of knocks', rows: ['400 Hz: large shapes, far off', '3 kHz: broken faces', '20 kHz: fine shapes, near'], last: at === null ? `Colours are a key. A knock every ${EVERY} s` : `Colours are a key. ${+at.toFixed(2)} s after a knock` };
}
export function drawSenseLegend(size: readonly [number, number], k: number, told: Told, range: readonly [number, number], at: number | null) {
  const canvas = new OffscreenCanvas(size[0], size[1]), g = canvas.getContext('2d')!, w = senseWords(told, at);
  g.scale(k, k);
  const text = (t: string, x: number, y: number, px = 12, alpha = .85, weight = 400) => { g.font = `${weight} ${px}px system-ui, "Helvetica Neue", Arial, sans-serif`; g.fillStyle = `rgba(255,255,255,${alpha})`; g.fillText(t, x, y); };
  const css = (c: readonly number[]) => `rgb(${c.map(v => Math.round(255 * v)).join(',')})`;
  g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 5 * k;
  text(w.title, 4, 18, 15, .94, 600);
  w.rows.forEach((t, b) => { const c = KEY[b]!, m = Math.max(...c); g.fillStyle = css(c.map(v => srgb(v / m * .8))); g.fillRect(4, 30 + 20 * b, 18, 11); text(t, 30, 40 + 20 * b); });
  if (told === 'laser') {
    for (let i = 0; i < 480; i++) { g.fillStyle = css(depthColour(i / 479)); g.fillRect(4 + i / 2, 34, .75, 12); }
    g.textAlign = 'center';
    for (let i = 0; i <= 3; i++) { const x = 4 + 80 * i; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(x - .4, 46, .8, 4); text(far(range[0] * 10 ** i), Math.max(14, x), 64); }
    g.textAlign = 'left';
  }
  if (told === 'heat') {
    for (let i = 0; i < 480; i++) { g.fillStyle = css(heatColour(i / 479)); g.fillRect(4 + i / 2, 34, .75, 12); }
    g.textAlign = 'center';
    for (let i = 0; i <= 4; i++) { const x = 4 + 60 * i; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(x - .4, 46, .8, 4); text(`${Math.round(range[0] + (range[1] - range[0]) * i / 4)} °C`, Math.max(16, x), 64); }
    g.textAlign = 'left';
  }
  text(w.last, 4, told === 'laser' || told === 'heat' ? 88 : w.rows.length ? 104 : 40, 12, .7);
  return canvas;
}

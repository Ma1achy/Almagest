import { PC_PER_KM } from '../../core/physics/frames/coordinates';
import type { LookReading } from '../../session/views/index.dev';
import type { Panel } from '../../session/views/panels.dev';
import type { Key } from './key.dev';

const PC_M = 1000 / PC_PER_KM;
const LENGTHS = [[1e9 * PC_M, 'Gpc'], [1e6 * PC_M, 'Mpc'], [1e3 * PC_M, 'kpc'], [.1 * PC_M, 'pc'], [1e10, 'AU'], [1e3, 'km'], [1, 'm'], [1e-3, 'mm']] as const;
const UNIT_M: Readonly<Record<string, number>> = { pc: PC_M, AU: 149597870700 };
const BYTES = [[1e9, 'GB'], [1e6, 'MB'], [1e3, 'kB'], [0, 'B']] as const;
const rounded = (value: number) => Number(value.toPrecision(3)).toLocaleString('en', { maximumSignificantDigits: 3 });
export function said(value: number, unit = '') {
  const scale = unit === 'm' ? LENGTHS : unit === 'bytes' ? BYTES : undefined;
  if (!scale) return `${rounded(value)} ${unit}`.trim();
  const [from, name] = scale.find(([from]) => Math.abs(value) >= from) ?? scale.at(-1)!;
  return `${rounded(value / (UNIT_M[name] ?? (from || 1)))} ${name}`;
}

const mixed = (a: string, b: string, t: number) => {
  const part = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `rgb(${[1, 3, 5].map(i => Math.round(part(a, i) + (part(b, i) - part(a, i)) * t)).join(' ')})`;
};
const STOPS = 5;
export function rampKey({ colours = [], range, logarithmic, stepped, names, unit }: LookReading): Key[] {
  if (names) return names.map((label, i) => ({ label, colour: colours[i % colours.length] }));
  if (stepped) return colours.map((colour, i) => ({ label: i + (unit ? ' ' + unit : ''), colour }));
  if (!range) return [{ label: 'Nothing to measure here yet' }];
  const [low, high] = range;
  return Array.from({ length: STOPS }, (_, i) => {
    const t = i / (STOPS - 1), value = logarithmic ? low * (high / low) ** t : low + (high - low) * t, at = t * (colours.length - 1), first = Math.min(Math.floor(at), colours.length - 2);
    return { label: said(value, unit), colour: mixed(colours[first]!, colours[first + 1]!, at - first) };
  });
}
export function underKey({ under, unit }: LookReading): Key[] {
  if (!under) return [];
  const { what, value, metres, level, address, cellLevel, errorPx, radiusPx, shownS } = under;
  return [{ label: 'Under the pointer: ' + [what, value === undefined ? '' : said(value, unit), metres === undefined ? '' : said(metres, 'm') + ' away'].filter(Boolean).join(', ') },
    ...level ? [{ label: `${level}${cellLevel === undefined ? '' : ' level ' + cellLevel}, error ${said(errorPx!, 'px')}, radius ${said(radiusPx!, 'px')}${shownS === undefined ? '' : ', shown for ' + said(shownS, 's')}` }, { label: address! }] : []];
}
export const lookKey = (readings: readonly LookReading[]): Key[] => readings.filter(r => r.unit !== undefined).flatMap((r, i, all) => [
  ...all.length > 1 ? [{ label: (i ? 'Right: ' : 'Left: ') + r.label }] : [], ...r.note ? [{ label: r.note }] : [...rampKey(r), ...i ? [] : [...r.inside === undefined ? [] : [{ label: `Shown ${r.shown!.toLocaleString('en')} of ${r.inside.toLocaleString('en')} marks in the picture` }], ...underKey(r)]]]);

function lineOf(values: readonly number[]) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline'), most = Math.max(...values, 1);
  svg.setAttribute('viewBox', '0 0 600 80');
  svg.style.cssText = 'width:100%;height:80px';
  line.setAttribute('points', values.map((v, i) => `${i},${(80 - 78 * v / most).toFixed(1)}`).join(' '));
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', '#ffec53');
  svg.append(line);
  return svg;
}
export class PanelBox {
  private box?: HTMLElement;
  private written = '';
  show(title: string, panel: Panel | undefined) {
    const text = panel ? JSON.stringify([title, panel]) : '';
    if (text === this.written) return;
    this.written = text;
    if (!panel) { this.box?.remove(); this.box = undefined; return; }
    if (!this.box) {
      this.box = document.createElement('section');
      this.box.setAttribute('aria-label', 'Numbers of the view');
      this.box.style.cssText = 'position:fixed;top:8px;left:8px;width:min(44em,92vw);max-height:70vh;overflow:auto;padding:8px;background:#000c;font:12px/1.5 monospace';
      document.body.append(this.box);
    }
    const heading = document.createElement('strong'), most = new Map<string, number>();
    heading.textContent = title;
    for (const { unit, value } of panel.rows) most.set(unit, Math.max(most.get(unit) ?? 0, Math.abs(value)));
    this.box.replaceChildren(heading, ...panel.line?.length ? [lineOf(panel.line)] : [], ...panel.rows.map(({ label, value, unit, note }) => {
      const row = document.createElement('section'), share = Math.round(100 * Math.abs(value) / (most.get(unit) || 1));
      row.style.cssText = `padding:0 4px;background:linear-gradient(to right,#3f7fd066 ${share}%,transparent ${share}%)`;
      row.textContent = `${label}   ${said(value, unit)}${note ? '   ' + note : ''}`;
      return row;
    }), ...panel.note ? [panel.note] : []);
  }
}

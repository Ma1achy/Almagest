import { BINS_PER_TEN, spanOf, type Census } from '../../engine/render/views/limits.dev';
import { setLimits, type Viewing } from '../../session/views/words';
import { said } from './page.dev';

type End = 'fromM' | 'toM';
export const shareOf = (m: number, [low, high]: readonly [number, number]) => Math.min(1, Math.max(0, Math.log(m / low) / Math.log(high / low)));
export const metresOf = (share: number, [low, high]: readonly [number, number]) => low * (high / low) ** share;

// source: OURS, the two ends stay a fiftieth of the strip apart so that both can be taken hold of
const APART = .02;
export function moveEnd(viewing: Viewing, end: End, share: number, span: readonly [number, number]) {
  const from = viewing.fromM ? shareOf(viewing.fromM, span) : 0, to = viewing.toM ? shareOf(viewing.toM, span) : 1;
  const next = end === 'fromM' ? [Math.max(0, Math.min(share, to - APART)), to] : [from, Math.min(1, Math.max(share, from + APART))];
  const whole = next[0] === 0 && next[1] === 1;
  setLimits(viewing, { ...viewing, fromM: whole ? undefined : metresOf(next[0]!, span), toM: whole ? undefined : metresOf(next[1]!, span) });
}

export class Handles {
  private readonly box = document.createElement('section');
  private readonly bars = document.createElement('span');
  private readonly ends: Record<End, HTMLButtonElement>;
  private readonly words = document.createElement('span');
  private span?: readonly [number, number];
  private written = '';

  constructor(bar: HTMLElement, private readonly viewing: Viewing, private readonly changed: () => void) {
    const { box, bars, words } = this;
    box.setAttribute('aria-label', 'Distances shown');
    box.style.cssText = 'position:absolute;bottom:100%;left:0;width:min(36em,60vw);padding:6px 14px;background:#000b;font:12px/1.4 monospace';
    bars.style.cssText = 'display:block;position:relative;height:44px;touch-action:none';
    this.ends = { fromM: this.handle('Nearest distance shown', 'fromM'), toM: this.handle('Farthest distance shown', 'toM') };
    box.append(bars, words);
    box.hidden = true;
    bar.prepend(box);
  }

  private handle(label: string, end: End) {
    const made = document.createElement('button');
    made.setAttribute('aria-label', label);
    made.style.cssText = 'position:absolute;top:0;width:10px;height:44px;margin-left:-5px;padding:0;cursor:ew-resize;touch-action:none';
    made.onpointerdown = event => { made.setPointerCapture(event.pointerId); };
    const move = (share: number) => { if (this.span) { moveEnd(this.viewing, end, share, this.span); this.changed(); } };
    made.onpointermove = event => {
      if (!made.hasPointerCapture(event.pointerId)) return;
      const { left, width } = this.bars.getBoundingClientRect();
      move((event.clientX - left) / width);
    };
    made.onkeydown = event => {
      const by = event.key === 'ArrowLeft' ? -APART / 2 : event.key === 'ArrowRight' ? APART / 2 : 0, now = this.viewing[end];
      if (by && this.span) { event.preventDefault(); move((now ? shareOf(now, this.span) : Number(end === 'toM')) + by); }
    };
    return made;
  }

  show(on: boolean, census: Census | undefined) {
    this.box.hidden = !on || !census;
    if (!on || !census) return;
    const span = this.span = spanOf(census) ?? this.span, { fromM, toM } = this.viewing, text = JSON.stringify([census, fromM, toM]);
    if (!span || text === this.written) return;
    this.written = text;
    const first = Math.round(Math.log10(span[0]) * BINS_PER_TEN), count = Math.round(Math.log10(span[1]) * BINS_PER_TEN) - first, bins = census.bins.slice(first, first + count), most = Math.log1p(Math.max(...bins));
    this.bars.replaceChildren(...bins.map((n, i) => {
      const bar = document.createElement('i');
      bar.style.cssText = `position:absolute;bottom:0;left:${100 * i / count}%;width:${100 / count}%;height:${Math.round(100 * Math.log1p(n) / most)}%;background:#5b6f88`;
      return bar;
    }), this.ends.fromM, this.ends.toM);
    const [low, high] = [fromM ?? span[0], toM ?? span[1]];
    this.ends.fromM.style.left = 100 * shareOf(low, span) + '%';
    this.ends.toM.style.left = 100 * shareOf(high, span) + '%';
    this.words.textContent = `${said(low, 'm')} to ${said(high, 'm')}   ${census.shown.toLocaleString('en')} of ${census.inside.toLocaleString('en')} marks shown`;
  }
}

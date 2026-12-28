import { GLYPHS } from '../../../engine/render/drawing/dots';
import { dotsIntoPicture } from './screen-stamp.gpu';

const DOT = 4, COLUMNS = 6, ROWS = 11;
const FINDER = [1, 0, 1, 1, 0, 1, 0, 0];
const LINE = 'C s   turn T   picture N   R a second   longest gap G ms', INSIDE = 'picture ';
const FIELDS = { clock: [[0, 4], [5, 3]], tick: [[18, 6]], picture: [[35, 6]], inside: [[8, 6]] };
const digits = (value: number, places: number) => String(Math.floor(value)).padStart(places, '0').slice(-places);

declare global { interface Window { screenStamp?: ReturnType<typeof stampScreen> } }

interface StampRow { tick: number; clock: number; picture: number }

function dotsOf(text: string) {
  const width = FINDER.length + text.length * COLUMNS + 1, lit = new Uint8Array(width * ROWS);
  FINDER.forEach((on, x) => { if (on) for (let y = 2; y < 9; y++) lit[y * width + x] = 1; });
  [...text].forEach((letter, i) => (GLYPHS[letter] ?? '').split('/').forEach((row, y) => [...row].forEach((dot, x) => {
    if (dot === '#') lit[(y + 2) * width + FINDER.length + i * COLUMNS + x] = 1;
  })));
  return { width, lit };
}

export function stampScreen(context: GPUCanvasContext, most = 200_000) {
  const line = document.createElement('canvas'), pen = line.getContext('2d', { alpha: false })!;
  line.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none';
  document.body.append(line);
  const log = new Float64Array(most * 3), shown: number[] = [];
  let ticks = 0, pictures = 0, now = 0, inTurn: ReturnType<GPUCanvasContext['getCurrentTexture']> | undefined;
  const draw = dotsIntoPicture(DOT, ROWS);

  const write = () => {
    while (shown.length && shown[0]! <= now - 1000) shown.shift();
    let gap = shown.length ? now - shown[shown.length - 1]! : 1000;
    for (let i = 1; i < shown.length; i++) gap = Math.max(gap, shown[i]! - shown[i - 1]!);
    const { width, lit } = dotsOf(LINE.replace('C', digits(now / 1000, 4) + '.' + digits(now % 1000, 3)).replace('T', digits(ticks, 6)).replace('N', digits(pictures, 6))
      .replace('R', digits(shown.length, 3)).replace('G', digits(Math.min(gap, 9999), 4)));
    if (line.width !== width * DOT) {
      line.width = width * DOT; line.height = ROWS * DOT;
      line.style.width = line.width / devicePixelRatio + 'px'; line.style.height = line.height / devicePixelRatio + 'px';
    }
    pen.fillStyle = '#000'; pen.fillRect(0, 0, line.width, line.height); pen.fillStyle = '#fff';
    for (let i = 0; i < lit.length; i++) if (lit[i]) pen.fillRect(i % width * DOT, Math.floor(i / width) * DOT, DOT, DOT);
    if (ticks <= most) log.set([ticks, now, pictures], (ticks - 1) * 3);
  };
  const intoPicture = () => {
    const configuration = context.getConfiguration();
    if (configuration) draw(inTurn!, configuration, dotsOf(INSIDE + digits(pictures, 6)));
  };

  const turnTo = (at: number) => { if (at !== now) { now = at; ticks++; } };
  const take = context.getCurrentTexture.bind(context);
  context.getCurrentTexture = () => {
    const texture = take();
    turnTo(document.timeline.currentTime as number);
    if (shown.at(-1) !== now) {
      inTurn = texture; pictures++; shown.push(now);
      queueMicrotask(() => { intoPicture(); write(); });
    }
    return texture;
  };
  let running = 0;
  const turn = (at: number) => { running = requestAnimationFrame(turn); turnTo(at); write(); };
  running = requestAnimationFrame(turn);
  return {
    layout: { dot: DOT, columns: COLUMNS, rows: ROWS, finder: FINDER, fields: FIELDS, glyphs: Object.fromEntries([...'0123456789'].map(d => [d, GLYPHS[d]])) },
    rows(): StampRow[] { return Array.from({ length: Math.min(ticks, most) }, (_, i) => ({ tick: log[i * 3]!, clock: log[i * 3 + 1]!, picture: log[i * 3 + 2]! })); },
    stop() { cancelAnimationFrame(running); line.remove(); context.getCurrentTexture = take; },
  };
}

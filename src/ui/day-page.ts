/** Time: how fast the clock runs, the day of the place one stands at as a gauge, and what comes next. It comes with the engine. */
import { day, eclipses, mainSun, next, type Day, type Eclipse } from '../observe/day';
import type { Sky } from '../observe/ours';
import { steps } from '../universe/clock';
import type { Digicam, Dir, Duty } from './digicam';
import { type Frame, type Laid } from './paint';
import type { Row } from './rows';
import * as say from './say';
import { GREEN, WHITE, measure, type Dots } from './screen';

/** ms of searching with each drawing, and days it looks ahead. */
const SLICE = 4, AHEAD = 400;
interface Kept { key: string; sky: Sky; sun: string; /** unix ms the seconds of all this count from. */ zero: number; day: Day | null; rise: number | null; set: number | null; search: Generator<Eclipse | null> | null; eclipse: Eclipse | null }
export class DayPage {
  private kept: Kept | null = null;
  constructor(private readonly m: Digicam) {}
  /** What is known of the place, worked out once a day of it. */
  private here(): Kept | null {
    const e = this.m.engine!, sky = e.sky(true); if (!sky) return null;
    const { world, lat, lon } = sky.spot, key = [e.record!.spec.seed, world, lat.toFixed(3), lon.toFixed(3), Object.keys(e.edits).length].join('/'), now = e.unix(), k = this.kept, t = k ? (now - k.zero) / 1000 : 0;
    // Seconds before the known day are worked out anew too: the clock may be set back.
    if (k?.key === key && (k.day ? t >= k.day.from && t < k.day.to : Math.abs(t) < 86400)) return k;
    const sun = mainSun(sky); if (!sun) return null;
    return this.kept = { key, sky, sun, zero: now, day: day(sky, sun), rise: next(sky, sun, true), set: next(sky, sun, false), search: null, eclipse: null };
  }
  private get at(): Kept | null { const m = this.m, e = m.engine!; return e.onGround && e.record ? this.here() : null; }
  /** Seconds since what is kept was worked out. */
  private since(k: Kept) { return (this.m.engine!.unix() - k.zero) / 1000; }
  /** Looks for the next eclipse a little at a time. */
  private look(k: Kept) {
    const t = this.since(k); if (k.eclipse && k.eclipse.most > t) return;
    k.eclipse = null; k.search ??= eclipses(k.sky, k.sun, t, t + AHEAD * Math.abs(k.sky.sys.get(k.sky.spot.world).day ?? 86400));
    for (const end = performance.now() + SLICE; performance.now() < end;) { const x = k.search.next(); if (x.done) return; if (x.value && x.value.most > t) { k.eclipse = x.value; this.m.touch(); return; } }
    this.m.later('eclipse', 16, () => this.m.touch());
  }
  private goto(seconds: number, k: Kept) { const m = this.m, e = m.engine!, go = () => { m.dates?.leave(m.out.small?.()); e.setMoment(e.session.clock.now + steps(seconds - this.since(k))); m.touch(); }; m.page = null; m.sound('ok'); if (m.out.hold) m.out.hold(go); else go(); m.touch(); }
  /** What comes next, the soonest first. */
  rows(): Row[] {
    const k = this.at; if (!k) return []; this.look(k); const t = this.since(k), sky = this.m.engine!.sky(true)!;
    // The clock has gone on since: what is over is looked for again.
    if (k.rise !== null && k.rise <= t || k.set !== null && k.set <= t) { const up = next(sky, k.sun, true), down = next(sky, k.sun, false); k.rise = up === null ? null : up + t; k.set = down === null ? null : down + t; }
    return ([['Sunrise', k.rise], ['Sunset', k.set], ['Eclipse', k.eclipse?.most ?? null]] as const).filter((x): x is readonly [typeof x[0], number] => x[1] !== null && x[1] > t).sort((a, b) => a[1] - b[1]).map(([name, s]): Row => ({ id: 'next-' + name.toLowerCase(), name, text: say.wait(s - t), run: () => this.goto(s, k), does: 'Go' }));
  }
  /** Hours and minutes of the local day, which has 24 of them wherever one is. */
  private clock(k: Kept): string { const d = k.day; if (!d) return ''; const x = 1440 * Math.min(.99999, Math.max(0, (this.since(k) - d.from) / (d.to - d.from))); return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(Math.floor(x % 60)).padStart(2, '0')}`; }
  state(): [string, string] {
    const e = this.m.engine!, t = e.time(); if (t.kind !== 'system') return ['Time', t.kind === 'none' ? 'Nothing moves here' : t.text];
    const k = this.at, clock = k && this.clock(k); return [(t.playing ? t.rate : 'Stopped') + (clock ? '  ' + e.sphereName(k.sky.spot.world) + ' ' + clock : ''), ''];
  }
  duty(): Record<Dir, Duty> {
    const m = this.m, e = m.engine!, t = e.time(), none: Duty = ['', null]; if (t.kind === 'none') return { left: none, right: none, up: none, down: none, set: none };
    const play: Duty = [t.playing ? 'Stop' : t.kind === 'system' ? 'Start' : 'Play', () => e.play(), 'ok'];
    if (t.kind !== 'system') return { left: ['', () => { e.stepTime(-1); m.touch(); }, 'detent'], right: ['Step', () => { e.stepTime(1); m.touch(); }, 'detent'], up: none, down: none, set: play };
    return { left: e.paces(-1) ? ['Slower', () => e.faster(-1), 'detent'] : none, right: e.paces(1) ? ['Faster', () => e.faster(1), 'detent'] : none, up: this.at ? ['Next', () => m.open('date', { slot: 'next' })] : none, down: ['Date', () => m.open('date')], set: play };
  }
  /** The gauge of the day: midnight at both ends, the sun's height as a line, and where the clock stands. False where there is no day to show. */
  draw(d: Dots, f: Frame, laid: Laid): boolean {
    const k = this.at, D = k?.day; if (!k || !D) return false;
    const w = 20, h = Math.min(230, f.bottom - f.top - 14), x = f.narrow ? f.right - w - 34 : f.cx - w / 2, y = f.top, N = D.sun.length - 1, at = (t: number) => Math.round(y + (h - 1) * (1 - (t - D.from) / (D.to - D.from))); if (h < 60) return false;
    const mix = (a: readonly number[], b: readonly number[], s: number) => { const c = a.map((v, i) => Math.round(v + (b[i]! - v) * Math.min(1, Math.max(0, s)))); return ((255 << 24) | (c[2]! << 16) | (c[1]! << 8) | c[0]!) >>> 0; }, NIGHT = [12, 16, 34], DUSK = [214, 120, 58], SKY = [104, 160, 222], SHADE = [44, 36, 26], air = k.sky.air > .001;
    const most = Math.max(1, ...D.sun.map(Math.abs)); let was: [number, number] | null = null;
    for (let j = 0; j < h; j++) {
      const s = (1 - j / (h - 1)) * N, i = Math.min(N - 1, Math.floor(s)), a = D.sun[i]! + (D.sun[i + 1]! - D.sun[i]!) * (s - i), t = D.from + (D.to - D.from) * s / N, dark = D.eclipses.some(e => t >= e.from && t <= e.to);
      d.rect(x, y + j, w, 1, dark && a > 0 ? mix(SHADE, SHADE, 0) : !air ? mix(NIGHT, [150, 146, 138], a > 0 ? 1 : 0) : a < 0 ? mix(DUSK, NIGHT, -a / 14) : mix(DUSK, SKY, a / 9));
      const X = x + 2 + Math.round((w - 5) * (a + most) / (2 * most)); d.line(was?.[0] ?? X, was?.[1] ?? y + j, X, y + j, WHITE); was = [X, y + j];
    }
    d.frame(x - 1, y - 1, w + 2, h + 2, WHITE);
    const now = at(this.since(k)); d.rect(x - 5, now, w + 10, 1, WHITE); d.rect(x + w + 4, now - 1, 1, 3, WHITE);
    const taken: number[] = [], name = (text: string, t: number | undefined) => { if (t === undefined) return; const Y = Math.min(y + h - 8, Math.max(y, at(t) - 3)); if (taken.some(v => Math.abs(v - Y) < 11)) return; taken.push(Y); d.textEnd(text, x - 9, Y, Math.abs(at(t) - now) < 2 ? GREEN : WHITE); laid.zones.push({ id: 'day-' + text.toLowerCase(), label: text, x: x - 11 - measure(text), y: Y - 4, w: measure(text) + 4, h: 16, act: () => this.goto(t, k) }); };
    name('Sunrise', D.rise); name('Sunset', D.set); for (const e of D.eclipses) name('Eclipse', e.most);
    laid.zones.push({ id: 'day', label: 'Time of day', x: x - 6, y, w: w + 12, h, act: () => {}, slide: (_x, v) => { const e = this.m.engine!; e.setMoment(e.session.clock.now + steps(D.from + (D.to - D.from) * Math.min(.9999, 1 - v) - this.since(k))); this.m.stirred(); this.m.touch(); } });
    return true;
  }
}

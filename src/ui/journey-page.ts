/** Ways to another world, over the map; and on the way: how fast the clock runs, what comes next, and the bar from Leave to Arrive. It comes with the engine. */
import type { Digicam, Dir, Duty } from './digicam';
import type { Engine } from './engine';
import type { Way } from '../journey/ride';
import { dotted, toDots, type Frame } from './paint';
import * as say from './say';
import { AMBER, BLACK, GREEN, GREY, WHITE, fit, measure, type Dots } from './screen';
import type { V3 } from './travel';

const PACES = [.25, .5, 1, 2, 4, 8], WORDS: Record<string, string> = { leave: 'Leave', burn: 'Burn', turn: 'Turn', closest: 'Closest', sunrise: 'Sunrise', sunset: 'Sunset', eclipse: 'Eclipse', rings: 'Rings', gap: 'Gap', crescent: 'Crescent', rise: 'Rise', aurora: 'Aurora', storm: 'Storm', shadows: 'Shadows', enter: 'Enter', exit: 'Leave', air: 'Air', arrive: 'Arrive', land: 'Land' };
type Event = ReturnType<Engine['events']>[number];
export class JourneyPage {
  list: { id: string; name: string; ways: Way[]; lines: V3[][]; at: number } | null = null;
  private told: { way: Way; events: Event[] } | null = null;
  constructor(private readonly m: Digicam) {}
  /** False where no way leads there: then one flies straight. */
  open(id: string, name: string): boolean {
    const e = this.m.engine!, ways = e.waysTo(id); if (!ways.length) return false;
    this.list = { id, name, ways, lines: ways.map(w => e.wayLine(w)), at: Math.max(0, ways.findIndex(w => w.name === 'Scenic')) }; this.m.sound('open'); this.m.touch(); return true;
  }
  private events(e: Engine, w: Way) { if (this.told?.way !== w) this.told = { way: w, events: e.events(w).filter(x => x.worth >= .3 || x.kind === 'burn') }; return this.told.events; }
  duty(): Record<Dir, Duty> {
    const m = this.m, e = m.engine!, l = this.list;
    if (l) { const go = (d: number) => () => { l.at = (l.at + d + l.ways.length) % l.ways.length; m.sound('move'); m.touch(); }; return { up: ['', go(-1)], down: ['Choose', go(1)], left: ['', null], right: ['Jump', () => { this.list = null; m.mapPick = null; e.mapped = false; m.goTo(l.id, l.name); }], set: ['Go', () => this.go(), 'ok'] }; }
    const r = e.riden!.ride, pace = (d: number) => () => { const i = PACES.indexOf(r.fast) + d; if (PACES[i]) r.fast = PACES[i]!; else m.sound('no'); };
    const next = this.events(e, r.way).find(x => x.u > e.riden!.u + 1.5);
    return { up: ['', null], down: ['Stop', () => e.halt(), 'detent'], left: ['Slower', pace(-1), 'detent'], right: ['Faster', pace(1), 'detent'], set: [next ? 'Next event' : '', next ? () => { r.until = Math.max(0, next.u - 1); } : null, 'ok'] };
  }
  private go() { const m = this.m, e = m.engine!, l = this.list!; this.list = null; m.mapPick = null; e.ride(l.ways[l.at]!); m.tell(l.name); }
  /** Over the map: every way as a line of dots, the chosen one green, and their names with how long one watches. */
  draw(d: Dots, e: Engine, f: Frame): boolean {
    const l = this.list; if (!l) return false;
    const seen = (p: V3) => { const s = e.project(p); return s && toDots(d, e, s); };
    l.lines.forEach((line, i) => { if (i !== l.at) dotted(d, line.map(seen), GREY); }); dotted(d, l.lines[l.at]!.map(seen), GREEN, 2);
    // Where the world will be when one is there: it goes on along its own orbit meanwhile.
    const end = seen(l.lines[l.at]![l.lines[l.at]!.length - 1]!); if (end) { d.ring(end[0], end[1], 4, GREEN); d.dot(end[0], end[1], GREEN); }
    d.textEnd(fit(l.name, 150), f.edge, f.top - 21, GREEN);
    l.ways.forEach((w, i) => { const y = f.top + i * 18, on = i === l.at, time = Math.round(w.watch) + ' s', x = f.edge - 30, W = measure(w.name); d.textEnd(time, f.edge, y); if (on) { d.rect(x - W - 3, y - 2, W + 6, 12, WHITE); d.text(w.name, x - W, y, BLACK); } else d.text(w.name, x - W, y); });
    const w = l.ways[l.at]!; let y = f.top + l.ways.length * 18 + 8;
    for (const t of [say.duration(w.lasts), 'Burns ' + say.speed(w.journey.dv), ...(w.wait > 60 ? ['Leaves in ' + say.duration(w.wait)] : [])]) { d.textEnd(t, f.edge, y, GREY); y += 12; }
    return true;
  }
  riding(d: Dots, e: Engine, f: Frame) {
    const r = e.riden!, w = r.ride.way, ev = this.events(e, w), x = f.edge - 12, y0 = f.top, y1 = Math.max(y0 + 60, f.cy - 74), at = (u: number) => Math.round(y1 - (y1 - y0) * u / w.watch);
    d.text('x' + say.grouped(Math.max(1, r.rate * r.ride.fast)), 12, f.top);
    if (r.burn) d.text('Burn ' + say.speed(r.burn.done), 12, f.top + 12, AMBER);
    if (f.H < 330) return;
    d.rect(x, y0, 12, y1 - y0 + 1, BLACK); d.frame(x, y0, 12, y1 - y0 + 1, WHITE); d.rect(x + 1, at(r.u), 10, y1 - at(r.u), GREY); d.rect(x - 3, at(r.u), 18, 1, GREEN);
    // Names where there is room, from the ends inwards.
    const taken: number[] = [], put = (text: string, y: number, c = WHITE) => { if (taken.some(t => Math.abs(t - y) < 11)) return; taken.push(y); d.textEnd(text, x - 6, y - 3, c); };
    put('Arrive', y0 + 3); put('Leave', y1 - 3); const next = ev.find(q => q.u > r.u);
    if (next) put(WORDS[next.kind] ?? next.kind, at(next.u), GREEN);
    for (const q of [...ev].sort((a, b) => b.worth - a.worth)) { d.rect(x + 1, at(q.u), 10, 1, q.kind === 'burn' ? AMBER : WHITE); if (q.kind !== 'leave' && q.kind !== 'arrive') put(WORDS[q.kind] ?? q.kind, at(q.u)); }
  }
}

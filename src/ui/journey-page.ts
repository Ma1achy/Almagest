import type { Digicam, Dir, Duty } from './digicam';
import type { PageEngine as Engine } from './page-engine';
import type { MapPick } from './map-targets';
import { during, type Way } from '../journey/ride';
import { rootOf } from '../journey/worlds';
import { brightest } from '../journey/events';
import { dotted, toDots } from './over';
import { room, type Frame, type Laid, type Zone } from './paint';
import * as say from './say';
import { AMBER, BLACK, GREEN, GREY, WHITE, fit, ink, measure, type Dots } from './screen';
import { add, cross, dot, len, scale, sub, unit } from '../journey/vec';
import type { V3 } from './travel';

const PACES = [.25, .5, 1, 2, 4, 8], WORDS: Record<string, string> = { leave: 'Leave', burn: 'Burn', turn: 'Turn', closest: 'Closest', sunrise: 'Sunrise', sunset: 'Sunset', eclipse: 'Eclipse', rings: 'Rings', gap: 'Gap', crescent: 'Crescent', rise: 'Rise', aurora: 'Aurora', storm: 'Storm', shadows: 'Shadows', enter: 'Enter', exit: 'Leave', air: 'Air', arrive: 'Arrive', land: 'Land' };
const NIGHT = ink('#0c1022'), DAY = ink('#5a523c');
const EYE = '..#####/.#..#..#/#..###..#/.#..#..#/..#####', CLOCK = '.#####/#..#..#/#..#..#/#..##.#/#.....#/.#####', W = 36, H = 12;

/** A way small: seen from above, stretched to fill its field, with the middle it goes round. */
function small(line: readonly V3[], middle: V3): { way: [number, number][]; middle: [number, number] } {
  const u = unit(sub(line[0]!, middle)), n = line.map(p => cross(u, sub(p, middle))).sort((a, b) => len(b) - len(a))[0]!, v = cross(len(n) ? unit(n) : [0, 0, 1], u);
  const at = (p: V3): [number, number] => { const r = sub(p, middle); return [dot(r, u), dot(r, v)]; }, all = [...line.map(at), [0, 0] as [number, number]], span = [0, 1].map(k => { const x = all.map(p => p[k]!), a = Math.min(...x); return [a, Math.max(1e-9, Math.max(...x) - a)] as const; });
  const fit = (p: [number, number]): [number, number] => [(p[0] - span[0]![0]) / span[0]![1] * (W - 1), (p[1] - span[1]![0]) / span[1]![1] * (H - 1)]; return { way: line.map(p => fit(at(p))), middle: fit([0, 0]) };
}

type Event = ReturnType<Engine['events']>[number];

export interface JourneyChoice {
  id: string;
  name: string;
  pick: MapPick;
  ways: Way[];
  lines: V3[][];
  small: ReturnType<typeof small>[];
  at: number;
}

export class JourneyPage {
  list: JourneyChoice | null = null;
  private told: { way: Way; events: Event[] } | null = null;
  private profile: { way: Way; at: { high: number; dark: boolean }[] } | null = null;
  constructor(private readonly m: Digicam) {}

  openPick(pick: MapPick): boolean {
    const e = this.m.engine!;
    if (!e.travels && !pick.visit) return false;
    const ways = pick.id && e.system ? e.waysTo(pick.id) : [], lines = ways.map(w => e.wayLine(w));
    const def = ways.length ? Math.max(0, ways.findIndex(w => w.name === 'Scenic')) : 0;
    this.list = {
      id: pick.id ?? '',
      name: pick.name,
      pick,
      ways,
      lines,
      small: ways.map((w, i) => small(lines[i]!, e.sphere(w.sys.common(w.journey.from.world, w.journey.to.world))?.position ?? [0, 0, 0])),
      at: def,
    };
    this.m.sound('open'); this.m.touch();
    return true;
  }
  open(id: string, name: string): boolean {
    return this.openPick(this.m.mapPick?.id === id ? this.m.mapPick : { id, name, distance: this.m.engine?.fromYou(id) ?? 0 });
  }
  private count(l: JourneyChoice): number { return l.pick.visit && !l.pick.at ? 1 : (l.ways.length || 1) + 1; }
  private isAtOnce(l: JourneyChoice, idx = l.at): boolean { return idx === this.count(l) - 1; }
  private events(e: Engine, w: Way) { if (this.told?.way !== w) this.told = { way: w, events: e.events(w).filter(x => x.worth >= .3 || x.kind === 'burn') }; return this.told.events; }
  /** How far the nearest world is all along the way, 0 to 1, and whether it hides the sun. */
  private heights(w: Way) {
    if (this.profile?.way === w) return this.profile.at;
    const root = rootOf(w.sys), sun = brightest(w.sys)?.id, solid = [...w.sys.worlds.values()].filter(x => x.kind !== 'middle' && x.kind !== 'star'), N = 115;
    const all = Array.from({ length: N + 1 }, (_, i) => {
      const s = during(w, w.watch * i / N); let near = Infinity, dark = false; const light = sun && sub(w.sys.from(root, sun, s.t).r, s.at);
      for (const b of solid) { const r = sub(w.sys.from(root, b.id, s.t).r, s.at), d = len(r); near = Math.min(near, Math.max(1, d - b.radius)); if (light) { const to = unit(light), k = dot(r, to); if (k > 0 && k < len(light) && len(add(r, scale(to, -k))) < b.radius) dark = true; } }
      return { high: Math.log(near), dark };
    }), a = Math.min(...all.map(x => x.high)), b = Math.max(...all.map(x => x.high));
    this.profile = { way: w, at: all.map(x => ({ ...x, high: (x.high - a) / Math.max(1e-9, b - a) })) }; return this.profile.at;
  }
  /** The pace of the clock; while the engine burns, what it has given so far. */
  state(): [string, string] { const r = this.m.engine!.riden!; return ['x' + say.grouped(Math.max(1, Math.round(r.rate * r.ride.fast))), r.burn ? 'Burn ' + say.speed(r.burn.done) : '']; }
  duty(): Record<Dir, Duty> {
    const m = this.m, e = m.engine!, l = this.list;
    if (l) {
      const total = this.count(l), go = (d: number) => () => { l.at = (l.at + d + total) % total; m.sound('move'); m.touch(); };
      return {
        up: ['', go(-1)],
        down: ['Choose', go(1)],
        left: ['', null],
        right: ['Go at once', () => this.atOnce(), 'ok'],
        set: ['Go', () => this.choose(l.at), 'ok'],
      };
    }
    const r = e.riden!.ride, pace = (d: number) => () => { const i = PACES.indexOf(r.fast) + d; if (PACES[i]) r.fast = PACES[i]!; else m.sound('no'); };
    const next = this.events(e, r.way).find(x => x.u > e.riden!.u + 1.5);
    return { up: ['', null], down: ['Stop', () => e.halt(), 'detent'], left: ['Slower', pace(-1), 'detent'], right: ['Faster', pace(1), 'detent'], set: [next ? 'Next event' : '', next ? () => { r.until = Math.max(0, next.u - 1); } : null, 'ok'] };
  }
  choose(idx: number) {
    const l = this.list; if (!l) return;
    const m = this.m, e = m.engine!;
    this.list = null; m.mapPick = null;
    const way = l.ways[idx];
    if (l.pick.visit) { e.leaveMap(); l.pick.visit(this.isAtOnce(l, idx)); }
    else if (this.isAtOnce(l, idx)) e.goAtOnce(l.pick);
    else if (way) e.ride(way);
    else e.flyPick(l.pick);
    m.mode = e.mode; m.tell(l.name); m.sound('ok'); m.touch();
  }
  atOnce() { if (this.list) this.choose(this.count(this.list) - 1); }
  draw(d: Dots, e: Engine, f: Frame, laid?: Laid): boolean {
    const l = this.list; if (!l) return false;
    const seen = (p: V3) => { const s = e.project(p); return s && toDots(d, e, s); };
    if (l.ways.length) {
      const chosenWay = this.isAtOnce(l) ? -1 : l.at;
      l.lines.forEach((line, i) => { if (i !== chosenWay) dotted(d, line.map(seen), GREY); });
      if (chosenWay >= 0) {
        dotted(d, l.lines[chosenWay]!.map(seen), GREEN, 2);
        const end = seen(l.lines[chosenWay]![l.lines[chosenWay]!.length - 1]!);
        if (end) { d.ring(end[0], end[1], 4, GREEN); d.dot(end[0], end[1], GREEN); }
      }
    }

    d.textEnd(fit(l.name, 160), f.edge, f.top - 21, GREEN);
    const addZone = (id: string, label: string, x: number, y: number, w: number, on: boolean, idx: number) => {
      const z: Zone = { id, label, x, y: y - 4, w, h: 16, on, act: () => { l.at = idx; this.choose(idx); } };
      laid?.zones.push(z); laid?.areas.push(room(z));
    };

    if (l.ways.length) {
      l.ways.forEach((w, i) => {
        const y = f.top + i * 18, on = i === l.at, right = f.edge - W - 9, x = right - 40, wide = measure(w.name), s = l.small[i]!, X = f.edge - W, Y = y - 2, c = on ? GREEN : WHITE;
        d.textEnd(Math.round(w.watch) + ' s', right, y);
        d.rows(EYE, x + 5, y + 1, WHITE);
        if (on) { d.rect(x - wide - 3, y - 2, wide + 6, 12, WHITE); d.text(w.name, x - wide, y, BLACK); } else d.text(w.name, x - wide, y);
        s.way.forEach((p, k) => { const q = s.way[k - 1]; if (q) d.line(Math.round(X + q[0]), Math.round(Y + q[1]), Math.round(X + p[0]), Math.round(Y + p[1]), c); });
        d.rect(Math.round(X + s.middle[0]) - 1, Math.round(Y + s.middle[1]) - 1, 3, 2, WHITE);
        addZone('journey-way-' + i, `Fly on ${w.name} trajectory`, x - wide - 6, y, f.edge - (x - wide - 6), on, i);
      });
    } else if (this.count(l) > 1) {
      const y = f.top, on = l.at === 0, label = 'Fly there', wide = measure(label);
      if (on) { d.rect(f.edge - wide - 3, y - 2, wide + 6, 12, WHITE); d.text(label, f.edge - wide, y, BLACK); } else d.textEnd(label, f.edge, y);
      addZone('journey-way-0', label, f.edge - wide - 6, y, wide + 10, on, 0);
    }

    const nowIdx = this.count(l) - 1, nowY = f.top + nowIdx * 18, nowOn = l.at === nowIdx, nowLabel = 'Go at once', nowW = measure(nowLabel);
    if (nowOn) { d.rect(f.edge - nowW - 3, nowY - 2, nowW + 6, 12, WHITE); d.text(nowLabel, f.edge - nowW, nowY, BLACK); }
    else d.textEnd(nowLabel, f.edge, nowY, GREEN);
    addZone('journey-now', nowLabel, f.edge - nowW - 6, nowY, nowW + 10, nowOn, nowIdx);

    if (l.ways.length && !this.isAtOnce(l)) {
      const w = l.ways[l.at]!; let y = nowY + 22;
      d.rows(CLOCK, f.edge - measure(say.duration(w.lasts)) - 11, y + 1, WHITE);
      for (const t of [say.duration(w.lasts), 'Burns ' + say.speed(w.journey.dv), ...(w.wait > 60 ? ['Leaves in ' + say.duration(w.wait)] : [])]) { d.textEnd(t, f.edge, y); y += 12; }
    }
    return true;
  }
  riding(d: Dots, e: Engine, f: Frame) {
    const r = e.riden!, w = r.ride.way, ev = this.events(e, w), w0 = 20, x = f.narrow ? f.right - w0 - 34 : f.cx - w0 / 2, y0 = f.top, h = Math.min(230, f.bottom - f.top - 14), y1 = y0 + h - 1, at = (u: number) => Math.round(y1 - (h - 1) * u / w.watch);
    if (f.H < 330 || h < 60) return;
    const line = this.heights(w); let was: [number, number] | null = null;
    for (let j = 0; j < h; j++) { const s = line[Math.round((1 - j / (h - 1)) * (line.length - 1))]!, X = x + 2 + Math.round((w0 - 5) * s.high); d.rect(x, y0 + j, w0, 1, s.dark ? NIGHT : DAY); d.line(was?.[0] ?? X, was?.[1] ?? y0 + j, X, y0 + j, WHITE); was = [X, y0 + j]; }
    d.frame(x - 1, y0 - 1, w0 + 2, h + 2, WHITE); d.rect(x - 5, at(r.u), w0 + 10, 1, WHITE); d.rect(x + w0 + 4, at(r.u) - 1, 1, 3, WHITE);
    const taken: number[] = [], put = (text: string, y: number, c = WHITE) => { if (taken.some(t => Math.abs(t - y) < 11)) return; taken.push(y); d.textEnd(text, x - 9, y - 3, c); };
    put('Arrive', y0 + 3); put('Leave', y1 - 3); const next = ev.find(q => q.u > r.u);
    if (next) put(WORDS[next.kind] ?? next.kind, at(next.u), GREEN);
    for (const q of [...ev].sort((a, b) => b.worth - a.worth)) { if (q.kind === 'burn') d.rect(x, at(q.u), w0, 1, AMBER); if (q.kind !== 'leave' && q.kind !== 'arrive') put(WORDS[q.kind] ?? q.kind, at(q.u)); }
  }
}

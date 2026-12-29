/** The maps of a world, opened from the info view: their names, and the one that is lit laid flat with its scale. It comes with the engine. */
import { arrows, coloursOf, flat, pointOf, toward, underPoint, valueAt } from '../photometric/body/maps/flat';
import type { WorldMap } from '../photometric/body/maps/record';
import type { V3 } from '../photometric/body/light';
import type { Digicam, Dir, Duty } from './digicam';
import { ROW, room, type Frame, type Laid } from './paint';
import type { Row } from './rows';
import * as say from './say';
import { BLACK, GREEN, GREY, WHITE, fit, ink, measure, type Dots } from './screen';

type Place = readonly [lat: number, lon: number];
/** Degrees one press moves the mark, and one that is held. */
const NUDGE = 2, RUN = 6;
const hex = (c: readonly number[]) => ink('#' + c.map(v => Math.round(255 * v).toString(16).padStart(2, '0')).join(''));
const whole = (n: number) => say.grouped(n, Math.abs(n) < 10 ? 1 : 0);
/** A number of a map in words, in the visitor's own units where there are some. */
export function told(m: WorldMap, v: number): string {
  if (m.scale.of === 'kinds') return m.scale.names[v] ?? '';
  if (!Number.isFinite(v)) return '';
  if (m.unit === 'K') return say.heat(v); if (m.unit === 'm') return say.altitude(v); if (m.unit === 'm/s') return say.speed(v);
  const n = whole(v).replace(/^[-−]0$/, '0'); return (m.scale.of === 'signed' && v > 0 && n !== '0' ? '+' : '') + n + ' ' + m.unit;
}
const placeWords = ([lat, lon]: Place) => `${Math.abs(lat).toFixed(1)}° ${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(1)}° ${lon < 0 ? 'W' : 'E'}`;

export class MapsPage {
  /** Where the pointer is, and a mark that was put there by keys or a finger. */ over: Place | null = null; mark: Place | null = null;
  /** The arrows move the mark and not the list. */ picking = false;
  private laid: { map: WorldMap; w: number; h: number; dots: Uint32Array<ArrayBuffer> } | null = null;
  constructor(private readonly m: Digicam) {}
  /** The maps there are now; none while they are worked out. */
  get maps(): WorldMap[] { return this.m.engine!.worldMaps() ?? []; }
  get now(): WorldMap | undefined { return this.maps[Math.max(0, this.m.page!.row)]; }
  rows(): Row[] { return this.maps.map(x => ({ id: 'map-' + x.id, name: x.name, run: () => this.pick() })); }
  open() { this.over = this.mark = null; this.picking = false; this.m.open('maps'); }
  /** One step back: from the mark to the list, from the list to the info view. */
  back() { const m = this.m; if (this.picking) { this.picking = false; this.mark = null; return; } m.closePage(); m.looking = true; this.laid = null; }
  private pick() { this.picking = true; this.mark ??= this.here() ?? [0, 0]; this.m.sound('ok'); this.m.touch(); }
  /** Where one is over this world. */
  here(): Place | null { const o = this.m.engine!.overWorld(); return o && [o.lat, o.lon]; }
  /** Goes to a place by the way a typed one goes. */
  go([lat, lon]: Place) { const m = this.m, to = m.found(`${lat.toFixed(2)} ${lon.toFixed(2)}`).find(r => r.spot); if (!to) { m.sound('no'); return; } this.picking = false; m.mode = 'fly'; to.run!(); m.touch(); }
  duty(): Record<Dir, Duty> {
    const m = this.m, p = m.page!, n = this.maps.length, none: Duty = ['', null], go = (d: number) => () => { p.row += d; m.sound('move'); m.touch(); };
    if (!this.picking) return { left: none, right: none, up: ['', p.row > 0 ? go(-1) : null], down: ['Next', p.row < n - 1 ? go(1) : null], set: n ? ['Place', () => this.pick()] : none };
    const by = (x: number, y: number) => (again: boolean) => { const k = again ? RUN : NUDGE, [lat, lon] = this.mark!; this.mark = [Math.max(-90, Math.min(90, lat + y * k)), ((lon + x * k + 540) % 360) - 180]; m.touch(); };
    return { left: ['', by(-1, 0)], right: ['Move', by(1, 0)], up: ['', by(0, 1)], down: ['', by(0, -1)], set: ['Go', () => this.go(this.mark!), 'ok'] };
  }

  draw(d: Dots, f: Frame, laid: Laid) {
    const m = this.m, maps = this.maps, p = m.page!, z = laid.zones, low = f.H < 330, top = f.narrow ? 24 : f.top - 17;
    if (!maps.length) { d.textEnd(m.engine!.worldMaps() ? 'No maps' : 'Not ready yet', f.right, top, GREY); return; }
    const map = this.now!, names = Math.max(...maps.map(x => measure(x.name))), scaleH = map.scale.of === 'kinds' ? 13 * Math.ceil(map.scale.names.length / 3) + 4 : 24;
    const w = 2 * Math.floor(Math.max(60, f.narrow ? Math.min(f.W - 16, f.bottom - top - 130) : Math.min(f.right - names - 44, 2 * (f.bottom - top - scaleH - (low ? 12 : 16)))) / 2), h = w / 2, x = f.narrow ? Math.round((f.W - w) / 2) : f.right - names - 20 - w, y = top;
    this.map(d, map, x, y, w, h); const foot = this.scale(d, map, x, y + h + 6, w); this.value(d, map, x, w, foot, h);
    z.push({ id: 'world-map', label: `Map of ${map.name.toLowerCase()}`, x, y, w, h, act: () => { this.pick(); }, over: (a, b) => { this.over = a === null ? null : (u => [u.lat, u.lon] as Place)(underPoint(a, b!)); m.touch(); },
      at: (a, b, finger) => { const u = underPoint(a, b), to: Place = [u.lat, u.lon], near = this.mark && Math.hypot((this.mark[0] - to[0]) * h / 180, (this.mark[1] - to[1]) * w / 360) < 10; if (!finger || near) { this.go(finger ? this.mark! : to); return; } this.mark = to; this.picking = true; m.sound('move'); m.touch(); } });
    // The names: beside the map, or under it where there is no room.
    const begin = f.narrow ? foot + 18 : top, end = f.bottom, fits = Math.max(1, Math.floor((end - begin + 4) / ROW)); p.top = Math.max(0, Math.min(p.top, maps.length - fits)); if (p.row < p.top) p.top = p.row; if (p.row >= p.top + fits) p.top = p.row - fits + 1;
    maps.slice(p.top, p.top + fits).forEach((r, k) => {
      const i = p.top + k, Y = begin + k * ROW, wide = measure(r.name), X = f.right - wide, on = i === p.row; if (on) d.rect(X - 3, Y - 2, wide + 6, 12, this.picking ? GREY : WHITE); d.text(r.name, X, Y, on ? BLACK : WHITE);
      z.push({ id: 'row-map-' + r.id, label: r.name, x: X - 4, y: Y - 5, w: wide + 8, h: ROW - 1, on, act: () => { p.row = i; this.picking = false; this.mark = null; m.sound('move'); m.touch(); } });
    });
    if (p.top) d.icon('tri-up', f.right - names - 12, begin + 1); if (p.top + fits < maps.length) d.icon('tri-down', f.right - names - 12, begin + (fits - 1) * ROW + 2);
    laid.list = { x: f.right - names - 14, y: begin - 6, w: names + 18, h: end - begin + 6 }; laid.areas.push(room({ x, y, w, h: foot + 12 - y }), room(laid.list));
  }
  private map(d: Dots, map: WorldMap, x: number, y: number, w: number, h: number) {
    if (this.laid?.map !== map || this.laid.w !== w || this.laid.h !== h) this.laid = { map, w, h, dots: flat(map, w, h, this.m.engine!.seaOf()) };
    d.rect(x, y, w, h, BLACK); const { dots } = this.laid; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) d.data[(y + j) * d.w + x + i] = dots[j * w + i]!;
    for (const a of arrows(map, Math.round(w / 16), .036)) { const X = x + a.to[0] * w, Y = y + a.to[1] * h; if (X < x + 1 || X > x + w - 2 || a.from[0] < 0 || a.from[0] > 1) continue; d.line(x + a.from[0] * w, y + a.from[1] * h, X, Y, WHITE); d.rect(Math.round(X) - 1, Math.round(Y) - 1, 2, 2, WHITE); }
    const here = this.here(), at = (p: Place): [number, number] => { const [a, b] = pointOf(...p); return [Math.round(x + a * (w - 1)), Math.round(y + b * (h - 1))]; };
    // Dark round the marks, so that they show on every colour.
    if (here) { const [X, Y] = at(here); for (const r of [6, 4]) d.ring(X, Y, r, BLACK); d.ring(X, Y, 5, GREEN); d.rect(X - 1, Y - 1, 3, 3, BLACK); d.dot(X, Y, GREEN); }
    if (this.mark) { const [X, Y] = at(this.mark); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { d.rect(X + (a > 0 ? 2 : a < 0 ? -8 : -1), Y + (b > 0 ? 2 : b < 0 ? -8 : -1), a ? 7 : 3, b ? 7 : 3, BLACK); d.line(X + 3 * a, Y + 3 * b, X + 7 * a, Y + 7 * b, WHITE); } }
  }
  /** The steps of the scale with their numbers, or the kinds with their names. Returns the line under it. */
  private scale(d: Dots, map: WorldMap, x: number, y: number, w: number): number {
    const s = map.scale, c = coloursOf(s).map(hex), bare = (t: string) => t.replace(/^([+−-]?[\d.,]+) .*$/, '$1');
    if (s.of === 'kinds') { const third = Math.floor(w / 3); s.names.forEach((n, i) => { const X = x + i % 3 * third, Y = y + 13 * Math.floor(i / 3); d.rect(X, Y, 7, 7, c[i]!); d.text(fit(n, third - 14), X + 11, Y); }); return y + 13 * Math.ceil(s.names.length / 3); }
    // The unit stands behind the last number and must fit beside the map's edge.
    const ends = [0, .5, 1].map(t => told(map, valueAt(s, t))), unit = measure(ends[2]!) - measure(bare(ends[2]!)), each = Math.max(2, Math.floor(Math.min(w - unit, 220) / c.length)); c.forEach((v, i) => d.rect(x + i * each, y, each, 6, v)); d.frame(x - 1, y - 1, each * c.length + 2, 8, GREY);
    const wide = each * c.length;
    d.text(bare(ends[0]!), x, y + 10, GREY); if (s.of !== 'amount' || !s.log) d.textMid(bare(ends[1]!), x + wide / 2, y + 10, GREY); const end = ends[2]!, X = x + wide - measure(bare(end)); d.text(fit(end, x + w - X), X, y + 10, GREY); return y + 22;
  }
  /** The place under the pointer, or the mark, or where one is, with the number there. */
  private value(d: Dots, map: WorldMap, x: number, w: number, y: number, h: number) {
    void h; const at = this.over ?? this.mark ?? this.here(); if (!at) return; const to: V3 = toward(...at), text = map.says?.(to) ?? told(map, map.read(to)), a = placeWords(at); d.text(a, x, y, this.over || this.mark ? WHITE : GREEN); if (text) d.text(fit(text, w - measure(a) - 10), x + measure(a) + 10, y);
  }
}

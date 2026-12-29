/** The maps of a world, opened from the info view: their names, and the one that is lit laid flat with its scale. It comes with the engine. */
import { arrows, coloursOf, flat, lay, marks, placeAt, pointAt, toward, valueAt, type Laying } from '../photometric/body/maps/flat';
import type { Group, WorldMap } from '../photometric/body/maps/record';
import type { V3 } from '../photometric/body/light';
import type { Digicam, Dir, Duty } from './digicam';
import { ROW, room, type Frame, type Laid } from './paint';
import type { Row } from './rows';
import * as say from './say';
import { BLACK, GREEN, GREY, WHITE, fit, ink, measure, type Dots } from './screen';

type Place = readonly [lat: number, lon: number];
/** Degrees one press moves the mark, and one that is held. */
const NUDGE = 2, RUN = 6;
/** Lines and single places by kind: light, so that they show on every map over their dark edge. */
export const MARKS = ['#ffffff', '#ff8a5c', '#ffd84a', '#7fe0ff', '#c9a6ff', '#9be27a'].map(c => ink(c));
/** Rivers over another map. */
export const LINE = ink('#7fe0ff');
/** Its lines, arrows or places can lie over another map. */
const lined = (x: WorldMap) => !!(x.courses || x.edges || x.spots || x.way);
/** The last group: where the lit map is shown, and which others lie over it. */
const OVER = 'Show';
const hex = (c: readonly number[]) => ink('#' + c.map(v => Math.round(255 * v).toString(16).padStart(2, '0')).join(''));
const whole = (n: number) => say.grouped(n, Math.abs(n) < 10 ? 1 : 0);
/** A number of a map in words, in the visitor's own units where there are some. */
export function told(m: WorldMap, v: number): string {
  if (m.scale.of === 'kinds' || m.scale.of === 'regions') return m.scale.names?.[v] ?? '';
  if (!Number.isFinite(v)) return '';
  if (m.unit === 'K') return say.heat(v); if (m.unit === 'm') return say.altitude(v); if (m.unit === 'm/s') return say.speed(v);
  const n = whole(v).replace(/^[-−]0$/, '0'); return (m.scale.of === 'signed' && v > 0 && n !== '0' ? '+' : '') + n + (m.unit[0] === '°' ? '' : ' ') + m.unit;
}
const placeWords = ([lat, lon]: Place) => `${Math.abs(lat).toFixed(1)}° ${lat < 0 ? 'S' : 'N'} ${Math.abs(lon).toFixed(1)}° ${lon < 0 ? 'W' : 'E'}`;

export class MapsPage {
  /** Where the pointer is, and a mark that was put there by keys or a finger. */ over: Place | null = null; mark: Place | null = null;
  /** The arrows move the mark and not the list. */ picking = false;
  /** Maps whose lines lie over the lit one, by name of the record. */ readonly pinned = new Set<string>();
  /** How it is laid flat. */ how: Laying = 'plain';
  /** The map shown while one is among those. */ private lit = 0;
  /** Which step of a map that has several. */ private step: { map: string; at: number } | null = null;
  private laid: { map: WorldMap; over: string; how: Laying; at: number; w: number; h: number; dots: Uint32Array<ArrayBuffer> } | null = null;
  constructor(private readonly m: Digicam) {}
  /** The maps there are now; none while they are worked out. */
  get maps(): WorldMap[] { return this.m.engine!.worldMaps() ?? []; }
  get now(): WorldMap | undefined { const l = this.maps, r = Math.max(0, this.m.page!.row); if (r < l.length) this.lit = r; return l[Math.min(this.lit, l.length - 1)]; }
  private get lines(): WorldMap[] { return this.maps.filter(lined); }
  /** Those that lie over the lit one now. */
  private get laidOver(): WorldMap[] { const now = this.now; return this.maps.filter(x => x !== now && this.pinned.has(x.id)); }
  /** The rows of the last group. */
  private get shows(): { id: string; name: string; on: boolean; run(): void }[] {
    const e = this.m.engine!, flip = (f: () => void) => () => { f(); this.m.sound('ok'); this.m.touch(); };
    return [{ id: 'globe', name: 'On the globe', on: !!e.laidMap, run: flip(() => { if (e.laidMap) e.layMap(null); else this.globe(); }) }, { id: 'poles', name: 'Both poles', on: this.how === 'poles', run: flip(() => { this.how = this.how === 'poles' ? 'plain' : 'poles'; this.mark = null; }) },
      ...this.lines.map(x => ({ id: x.id, name: x.name, on: this.pinned.has(x.id), run: flip(() => { if (!this.pinned.delete(x.id)) this.pinned.add(x.id); }) }))];
  }
  /** Lays what is lit on the world itself. */
  private globe() { const x = this.now; if (!x) return; const over = this.laidOver.map(o => o.id), at = this.at(x); this.m.engine!.layMap({ id: x.id, ...over.length ? { over } : {}, ...at ? { at } : {} }); }
  /** The groups there are; the one of the lit map is open. */
  get groups(): (Group | typeof OVER)[] { return [...new Set(this.maps.map(m => m.group)), ...this.maps.length ? [OVER] as const : []]; }
  private get open_(): Group | typeof OVER | undefined { return this.m.page!.row >= this.maps.length ? OVER : this.now?.group; }
  /** Which step of the lit map is shown. */
  at(map: WorldMap) { return this.step?.map === map.id ? this.step.at : map.along?.first ?? 0; }
  private walk(map: WorldMap, d: number) { const to = this.at(map) + d; if (to < 0 || to >= (map.along?.names.length ?? 0)) return; this.step = { map: map.id, at: to }; this.m.sound('move'); this.m.touch(); }
  /** Opens a group at its first map. */
  private group(g: Group | typeof OVER | undefined) { void this.now; const i = g === OVER ? this.maps.length : this.maps.findIndex(x => x.group === g); if (i < 0) return; this.m.page!.row = i; this.picking = false; this.mark = null; this.m.sound('move'); this.m.touch(); }
  rows(): Row[] { return this.maps.map(x => ({ id: 'map-' + x.id, name: x.name, run: () => this.pick() } as Row)).concat(this.maps.length ? this.shows.map(x => ({ id: 'show-' + x.id, name: x.name, run: x.run })) : []); }
  open() { this.over = this.mark = null; this.picking = false; this.lit = 0; this.m.open('maps'); }
  /** One step back: from the mark to the list, from the list to the info view. */
  back() { const m = this.m; if (this.picking) { this.picking = false; this.mark = null; return; } m.closePage(); m.looking = true; this.laid = null; }
  private pick() { this.picking = true; this.mark ??= this.here() ?? [0, 0]; this.m.sound('ok'); this.m.touch(); }
  /** Where one is over this world. */
  here(): Place | null { const o = this.m.engine!.overWorld(); return o && [o.lat, o.lon]; }
  /** Goes to a place by the way a typed one goes. */
  go([lat, lon]: Place) { const m = this.m, to = m.found(`${lat.toFixed(2)} ${lon.toFixed(2)}`).find(r => r.spot); if (!to) { m.sound('no'); return; } this.picking = false; m.mode = 'fly'; to.run!(); m.touch(); }
  duty(): Record<Dir, Duty> {
    const m = this.m, p = m.page!, n = this.rows().length, none: Duty = ['', null], go = (d: number) => () => { p.row += d; m.sound('move'); m.touch(); };
    const map = this.now, near = (d: number) => { const g = this.groups, i = g.indexOf(this.open_!) + d; return g[i]; }, side = (d: number): Duty => !map ? none : map.along && this.open_ !== OVER ? [d > 0 ? ({ depth: 'Deeper', month: 'Later', age: 'Earlier' } as const)[map.along.of] : '', map.along.names[this.at(map) + d] ? () => this.walk(map, d) : null] : [d > 0 && near(1) ? 'Group' : '', near(d) ? () => this.group(near(d)) : null];
    if (!this.picking) return { left: side(-1), right: side(1), up: ['', p.row > 0 ? go(-1) : null], down: ['Next', p.row < n - 1 ? go(1) : null], set: !n ? none : this.open_ === OVER ? (x => [x.on ? 'Off' : 'On', x.run] as Duty)(this.shows[p.row - this.maps.length]!) : ['Place', () => this.pick()] };
    const by = (x: number, y: number) => (again: boolean) => { const k = again ? RUN : NUDGE, [lat, lon] = this.mark!; this.mark = [Math.max(-90, Math.min(90, lat + y * k)), ((lon + x * k + 540) % 360) - 180]; m.touch(); };
    return { left: ['', by(-1, 0)], right: ['Move', by(1, 0)], up: ['', by(0, 1)], down: ['', by(0, -1)], set: ['Go', () => this.go(this.mark!), 'ok'] };
  }

  draw(d: Dots, f: Frame, laid: Laid) {
    const m = this.m, maps = this.maps, p = m.page!, z = laid.zones, low = f.H < 330, top = f.narrow ? 24 : f.top - 17;
    if (!maps.length) { d.textEnd(m.engine!.worldMaps() ? 'No maps' : 'Not ready yet', f.right, top, GREY); return; }
    if (m.engine!.laidMap) this.globe();
    const map = this.now!, shows = this.shows, over = this.laidOver, own = [map, ...over], opened = this.open_, many = this.groups.length > 1, names = Math.max(...[...maps, ...shows].map(x => measure(x.name) + (many ? 8 : 0)), ...this.groups.map(g => measure(g))), marks = own.flatMap(o => [...o.edges?.names ?? [], ...o.spots?.names ?? []]), scaleH = (map.scale.of === 'kinds' ? 13 * Math.ceil(map.scale.names.length / 3) + 4 : map.scale.of === 'regions' ? 4 : 24) + (marks.length ? 13 : 0) + (map.along ? 13 : 0);
    const w = 2 * Math.floor(Math.max(60, f.narrow ? Math.min(f.W - 16, f.bottom - top - 130) : Math.min(f.right - names - 44, 2 * (f.bottom - top - scaleH - (low ? 12 : 16)))) / 2), h = w / 2, x = f.narrow ? Math.round((f.W - w) / 2) : f.right - names - 20 - w, y = top;
    this.map(d, map, x, y, w, h); const foot = this.under(d, map, laid, x, this.scale(d, map, x, y + h + 6, w), w); this.value(d, map, x, w, foot, h);
    z.push({ id: 'world-map', label: `Map of ${map.name.toLowerCase()}`, x, y, w, h, act: () => { this.pick(); }, over: (a, b) => { this.over = a === null ? null : (u => u && [u.lat, u.lon] as Place)(placeAt(a, b!, this.how)); m.touch(); },
      at: (a, b, finger) => { const u = placeAt(a, b, this.how); if (!u) return; const to: Place = [u.lat, u.lon], was = this.mark && pointAt(...this.mark, this.how), near = was && Math.hypot((was[0] - a) * w, (was[1] - b) * h) < 10; if (!finger || near) { this.go(finger ? this.mark! : to); return; } this.mark = to; this.picking = true; m.sound('move'); m.touch(); } });
    // The names: beside the map, or under it where there is no room.
    // The names of the groups, and under the open one its maps.
    const lines: { group?: Group | typeof OVER; row: number }[] = this.groups.flatMap(g => [...many ? [{ group: g, row: -1 }] : [], ...g !== opened ? [] : g === OVER ? shows.map((_, i) => ({ row: maps.length + i })) : maps.flatMap((x, i) => x.group === g ? [{ row: i }] : [])]), lit = lines.findIndex(l => l.row === Math.max(0, p.row));
    const begin = f.narrow ? foot + 18 : top, end = f.bottom, fits = Math.max(1, Math.floor((end - begin + 4) / ROW)); p.top = Math.max(0, Math.min(p.top, lines.length - fits)); if (lit < p.top) p.top = lit; if (lit >= p.top + fits) p.top = lit - fits + 1;
    lines.slice(p.top, p.top + fits).forEach((l, k) => {
      const i = l.row, Y = begin + k * ROW;
      if (l.group) { const g = l.group, wide = measure(g), open = g === opened; d.text(g, f.right - wide, Y, open ? GREEN : GREY); z.push({ id: 'maps-' + g.toLowerCase().replaceAll(' ', '-'), label: g, x: f.right - wide - 4, y: Y - 5, w: wide + 8, h: ROW - 1, on: open, act: () => { if (!open) this.group(g); } }); return; }
      const pin = i < maps.length ? null : shows[i - maps.length]!, r = pin ?? maps[i]!, wide = measure(r.name), X = f.right - wide - (many ? 8 : 0), on = i === Math.max(0, p.row); if (on) d.rect(X - 3, Y - 2, wide + 6, 12, this.picking ? GREY : WHITE); d.text(r.name, X, Y, on ? BLACK : pin && !pin.on ? GREY : WHITE); if (pin?.on) d.rect(X - 9, Y + 2, 3, 3, GREEN);
      z.push({ id: (pin ? 'row-show-' : 'row-map-') + r.id, label: r.name, x: X - 4, y: Y - 5, w: wide + 8, h: ROW - 1, on: pin ? pin.on : on, act: () => { p.row = i; if (pin) { pin.run(); return; } this.picking = false; this.mark = null; m.sound('move'); m.touch(); } });
    });
    if (p.top) d.icon('tri-up', f.right - names - 12, begin + 1); if (p.top + fits < lines.length) d.icon('tri-down', f.right - names - 12, begin + (fits - 1) * ROW + 2);
    laid.list = { x: f.right - names - 14, y: begin - 6, w: names + 18, h: end - begin + 6 }; laid.areas.push(room({ x, y, w, h: foot + 12 - y }), room(laid.list));
  }
  private map(d: Dots, map: WorldMap, x: number, y: number, w: number, h: number) {
    const step = this.at(map), over = this.laidOver, overs = over.map(o => o.id).join(), how = this.how; if (this.laid?.map !== map || this.laid.over !== overs || this.laid.how !== how || this.laid.at !== step || this.laid.w !== w || this.laid.h !== h) { this.laid = { map, over: overs, how, at: step, w, h, dots: flat(map, w, h, this.m.engine!.seaOf(), step, how) }; for (const o of over) lay(o, w, h, this.laid.dots, LINE, how); }
    if (how === 'plain') d.rect(x, y, w, h, BLACK); const { dots } = this.laid; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const c = dots[j * w + i]!; if (how === 'plain') d.data[(y + j) * d.w + x + i] = c; else if (c) d.dot(x + i, y + j, c); }
    for (const o of [map, ...over]) for (const a of arrows(o, Math.round(w / 16), .036, this.at(o), how)) { const X = x + a.to[0] * w, Y = y + a.to[1] * h; if (X < x + 1 || X > x + w - 2 || a.from[0] < 0 || a.from[0] > 1) continue; d.line(x + a.from[0] * w, y + a.from[1] * h, X, Y, WHITE); d.rect(Math.round(X) - 1, Math.round(Y) - 1, 2, 2, WHITE); }
    let first = 0; for (const o of [map, ...over]) { marks(o, this.at(o), first, MARKS, BLACK, w, h, (a, b, c) => d.dot(x + a, y + b, c), how); first += (o.edges?.names.length ?? 0) + (o.spots?.names.length ?? 0); }
    const here = this.here(), at = (p: Place): [number, number] => { const [a, b] = pointAt(...p, how); return [Math.round(x + a * (w - 1)), Math.round(y + b * (h - 1))]; };
    // Dark round the marks, so that they show on every colour.
    if (here) { const [X, Y] = at(here); for (const r of [6, 4]) d.ring(X, Y, r, BLACK); d.ring(X, Y, 5, GREEN); d.rect(X - 1, Y - 1, 3, 3, BLACK); d.dot(X, Y, GREEN); }
    if (this.mark) { const [X, Y] = at(this.mark); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { d.rect(X + (a > 0 ? 2 : a < 0 ? -8 : -1), Y + (b > 0 ? 2 : b < 0 ? -8 : -1), a ? 7 : 3, b ? 7 : 3, BLACK); d.line(X + 3 * a, Y + 3 * b, X + 7 * a, Y + 7 * b, WHITE); } }
  }
  /** The steps of the scale with their numbers, or the kinds with their names. Returns the line under it. */
  private scale(d: Dots, map: WorldMap, x: number, y: number, w: number): number {
    const s = map.scale; if (s.of === 'regions') return y;
    const c = coloursOf(s).map(hex), bare = (t: string) => t.replace(/^([+−-]?[\d.,]+)[ °].*$/, '$1');
    if (s.of === 'kinds') { const third = Math.floor(w / 3); s.names.forEach((n, i) => { const X = x + i % 3 * third, Y = y + 13 * Math.floor(i / 3); d.rect(X, Y, 7, 7, c[i]!); d.text(fit(n, third - 14), X + 11, Y); }); return y + 13 * Math.ceil(s.names.length / 3); }
    // The unit stands behind the last number and must fit beside the map's edge.
    const ends = [0, .5, 1].map(t => told(map, valueAt(s, t))), unit = measure(ends[2]!) - measure(bare(ends[2]!)), each = Math.max(2, Math.floor(Math.min(w - unit, 220) / c.length)); c.forEach((v, i) => d.rect(x + i * each, y, each, 6, v)); d.frame(x - 1, y - 1, each * c.length + 2, 8, GREY);
    const wide = each * c.length;
    d.text(bare(ends[0]!), x, y + 10, GREY); if (s.of !== 'amount' || !s.log) d.textMid(bare(ends[1]!), x + wide / 2, y + 10, GREY); const end = ends[2]!, X = x + wide - measure(bare(end)); d.text(fit(end, x + w - X), X, y + 10, GREY); return y + 22;
  }
  /** The key of the map on the globe, when this page is shut. */
  key(d: Dots, f: Frame) {
    const e = this.m.engine!, o = e.laidMap, map = o && e.worldMaps()?.find(x => x.id === o.id); if (!map || map.scale.of === 'regions') return;
    const kinds = map.scale.of === 'kinds' ? 13 * Math.ceil(map.scale.names.length / 3) : 22, w = Math.min(150, f.W - 40), y = f.H - 24 - kinds; d.text(map.name, 14, y - 12, WHITE); this.scale(d, map, 14, y, w);
  }
  /** What the lines and places are, and the steps of a map that has several. Returns the line under it. */
  private under(d: Dots, map: WorldMap, laid: Laid, x: number, y: number, w: number): number {
    const own = [map, ...this.laidOver].flatMap(o => [...(o.edges?.names ?? []).map(n => ({ n, line: true })), ...(o.spots?.names ?? []).map(n => ({ n, line: false }))]), names = own.map(o => o.n);
    if (names.length) { let X = x; names.forEach((n, i) => { const wide = measure(n) + 22; if (X + wide > x + w) return; if (own[i]!.line) d.rect(X, y + 3, 8, 1, MARKS[i % MARKS.length]!); else d.ring(X + 3, y + 3, 3, MARKS[i % MARKS.length]!); d.text(n, X + 12, y, GREY); X += wide; }); y += 13; }
    const a = map.along; if (!a) return y;
    const at = this.at(map), name = a.names[at]!, wide = Math.max(...a.names.map(n => measure(n))), z = laid.zones; if (at) d.icon('tri-left', x, y + 1); d.text(name, x + 10, y, WHITE); if (at < a.names.length - 1) d.icon('tri-right', x + wide + 16, y + 1);
    z.push({ id: 'map-less', label: 'Back', x: x - 5, y: y - 5, w: 15, h: 17, act: () => this.walk(map, -1) }, { id: 'map-more', label: 'On', x: x + wide + 11, y: y - 5, w: 15, h: 17, act: () => this.walk(map, 1) }); return y + 13;
  }
  /** The place under the pointer, or the mark, or where one is, with the number there. */
  private value(d: Dots, map: WorldMap, x: number, w: number, y: number, h: number) {
    void h; const at = this.over ?? this.mark ?? this.here(); if (!at) return; const to: V3 = toward(...at), step = this.at(map), text = map.says?.(to, step) ?? told(map, map.read(to, step)), a = placeWords(at); d.text(a, x, y, this.over || this.mark ? WHITE : GREEN); if (text) d.text(fit(text, w - measure(a) - 10), x + measure(a) + 10, y);
  }
}

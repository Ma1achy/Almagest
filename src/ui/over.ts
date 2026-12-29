/** What lies over the scene once the engine runs: marks of flight and the ball, the gauge of the light, the way of the light, the album. It comes with the engine. */
import type { ActionId } from '../controls/actions';
import type { Digicam } from './digicam';
import type { Engine } from './engine';
import { cap, room, type Frame, type Laid, type Zone } from './paint';
import type { Row } from './rows';
import * as say from './say';
import { AMBER, BLACK, DIM, FAINT, GREEN, GREY, WHITE, fit, ink, measure, type Dots } from './screen';
import { add, cross, dot, len, unit, type V3 } from './travel';

const RED = ink('#ff5a4a'), LEAF = ink('#4fe06a'), BLUE = ink('#5a9cff');

/** Kept pictures in lines of four with the name of the place, or the day, before each group. */
export function album(d: Dots, m: Digicam, rows: Row[], f: Frame, top: number, foot: number, z: Zone[]) {
  const p = m.page!, lines = m.albumLines(), tight = f.right < 330, w = tight ? 34 : 48, h = tight ? 24 : 32, gap = tight ? 3 : 4, step = h + 8, fits = Math.max(1, Math.floor((foot - top) / step)), now = Math.max(0, lines.findIndex(l => l.at.includes(p.row))), x0 = f.right - 4 * w - 3 * gap;
  if (now < p.top) p.top = now; if (now >= p.top + fits) p.top = now - fits + 1;
  p.top = Math.min(Math.max(0, p.top), Math.max(0, lines.length - fits));
  if (p.top > 0) d.icon('tri-up', f.right + 5, top + 1, GREY); if (p.top + fits < lines.length) d.icon('tri-down', f.right + 5, top + (fits - 1) * step + h - 6, GREY);
  lines.slice(p.top, p.top + fits).forEach((l, j) => {
    const y = top + j * step;
    // A group that began above what is shown still says whose it is.
    const full = l.label || (j ? '' : lines.slice(0, p.top + 1).reverse().find(q => q.label)?.label ?? '');
    const short = (day: string) => day.replace(/^(\d+ \p{L}{3})\p{L}* \d+$/u, '$1'), label = tight && p.sub === 1 ? short(full) : full, day = !p.sub && l.label ? short(say.date(rows[l.at[0]!]!.picture!.when, false)) : '';
    if (label) d.textEnd(fit(label, x0 - 16), x0 - 7, y + Math.floor(h / 2) - (day ? 9 : 3));
    if (day) d.textEnd(day, x0 - 7, y + Math.floor(h / 2) + 2);
    l.at.forEach((i, k) => {
      const r = rows[i]!, x = x0 + k * (w + gap), on = i === p.row;
      if (r.picture?.small) d.insets.push({ image: r.picture.small, x: x + 1, y: y + 1, w: w - 2, h: h - 2 });
      d.frame(x, y, w, h, on ? GREEN : GREY);
      if (r.chosen !== undefined) { d.rect(x + 2, y + 2, 9, 9, BLACK); d.frame(x + 2, y + 2, 9, 9, WHITE); if (r.chosen) d.rect(x + 4, y + 4, 5, 5, WHITE); }
      if (r.picture?.bookmark) d.rect(x + w - 7, y + 3, 4, 4, GREEN);
      z.push({ id: 'row-' + r.id, label: r.name + (r.text ? ', ' + r.text : ''), x, y, w, h, on: r.chosen ?? on, act: () => { const again = m.page!.row === i; m.choose(i); if (again || r.chosen !== undefined) m.press('set'); } });
    });
  });
}

/** Of the universe that is lit: its last picture, its name, the last place and how many pictures there are. */
export function universe(d: Dots, f: Frame, u: NonNullable<ReturnType<NonNullable<Digicam['universe']>['shown']>>) {
  const x = 25, y = f.H - 76, w = 77, h = 48, X = u.small ? x + w + 5 : x, n = u.pictures;
  if (u.small?.small) { d.insets.push({ image: u.small.small, x: x + 1, y: y + 1, w: w - 2, h: h - 2 }); d.frame(x, y, w, h, WHITE); }
  d.text(fit(u.made.name, 150), X, y + 27, GREEN);
  d.text(fit([u.last, n ? n + (n > 1 ? ' pictures' : ' picture') : ''].filter(Boolean).join(', '), 150), X, y + 39);
}

/** The picture just taken, small at the lower left with how its light is spread, its number and its time. */
export function fresh(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const p = m.fresh!, x = f.narrow ? 8 : 25, y = (f.narrow ? f.bottom - 4 : f.H - (f.H < 330 ? 38 : 28)) - 48, w = 77, h = 48, X = x + w + 5;
  if (y < 20) return;
  if (p.small) d.insets.push({ image: p.small, x: x + 1, y: y + 1, w: w - 2, h: h - 2, part: m.freshPart });
  d.frame(x, y, w, h, WHITE);
  // On a narrow screen the ball stands where the curve would.
  if (!f.narrow) p.light?.forEach((v, i) => { const n = Math.round(v * 28); if (n) d.rect(X + i * 2, y + 34 - n, 2, n, WHITE); });
  d.text(String(Math.abs(p.id)).padStart(3, '0'), X, y + 39, GREEN); d.text(new Date(p.when).toTimeString().slice(0, 5), X + 24, y + 39);
  const z: Zone = { id: 'fresh', label: 'Open the picture just taken', x, y, w, h, act: () => m.view(p, false) };
  laid.zones.push(z); laid.areas.push(room(z));
}

/** The stages one under the other, a picture of the light after each, and the line it goes along. */
export function path(d: Dots, m: Digicam, rows: Row[], f: Frame, top: number, foot: number, z: Zone[]) {
  const p = m.page!, h = Math.min(28, Math.max(18, Math.floor((foot - top) / rows.length))), two = h >= 26, w = Math.round((h - 4) * 5 / 3), X = f.right - w - 12, fits = Math.max(1, Math.floor((foot - top) / h)), left = Math.max(8, X - 150), mid = X + w / 2;
  if (p.row < p.top) p.top = p.row; if (p.row >= p.top + fits) p.top = p.row - fits + 1;
  p.top = Math.min(Math.max(0, p.top), Math.max(0, rows.length - fits));
  const at = (i: number) => top + (i - p.top) * h, shown = (i: number) => i >= p.top && i < p.top + fits, past = rows.findIndex(r => r.held);
  for (let i = p.top; i < Math.min(rows.length, p.top + fits); i++) {
    const r = rows[i]!, y = at(i), on = i === p.row, image = r.image?.(), c = r.held ? DIM : WHITE;
    if (image) d.insets.push({ image, x: X + 1, y: y + 1, w: w - 2, h: h - 6 });
    d.frame(X, y, w, h - 4, on ? WHITE : r.held ? DIM : FAINT);
    if (on) d.frame(X - 2, y - 2, w + 4, h, WHITE);
    if (i && i !== past && i - 1 !== past) d.rect(mid, y - 4, 1, 4, GREEN);
    // Name over value, or beside it where there is less room.
    const Y = y + (two ? 3 : Math.floor((h - 12) / 2)), nw = measure(r.name), value = r.text ? fit(r.text, X - 7 - left - (two ? 0 : nw + 8)) : '', end = X - 7 - (two || !value ? 0 : measure(value) + 6);
    if (on) { d.rect(end - nw - 3, Y - 2, nw + 6, 12, WHITE); d.text(r.name, end - nw, Y, BLACK); } else d.textEnd(r.name, end, Y, c);
    if (value) d.textEnd(value, X - 7, two ? y + 14 : Y, r.held ? DIM : GREY);
    z.push({ id: 'row-' + r.id, label: r.name + (r.text ? ', ' + r.text : ''), x: left, y: y - 1, w: X + w - left, h: h - 1, on: on, act: () => { const again = m.page!.row === i; m.choose(i); if (again) m.press('set'); } });
  }
  // Past what bends it: round the outside, from the one before to the one after.
  if (past > 0 && shown(past - 1) && shown(past)) {
    const x = X + w + 6, half = Math.floor((h - 4) / 2), a = at(past - 1) + half, b = shown(past + 1) ? at(past + 1) + half : at(past) + h - 4;
    d.rect(X + w, a, 7, 1, GREEN); d.rect(x, a, 1, b - a + 1, GREEN); if (shown(past + 1)) d.rect(X + w, b, 7, 1, GREEN);
  }
  // The one line that can be laid otherwise is taken hold of beside its stage.
  const i = rows.findIndex(r => r.id === 'step-Propagation');
  if (i >= 0 && shown(i)) { const y = at(i) + Math.floor((h - 9) / 2); if (past < 0) { d.rect(X + w + 4, y, 5, 5, DIM); d.rect(X + w + 5, y + 1, 3, 3, BLACK); } z.push({ id: 'pass-by', label: past < 0 ? 'Lead the light past the lens' : 'Lead the light through the lens', x: X + w + 1, y: at(i), w: 12, h: h - 1, act: () => { m.choose(i); rows[i]!.remove!(); } }); }
}

/** Radio below, gamma above, visible light stretched. [longest um, height it begins at]. */
const AXIS: readonly [number, number][] = [[1e8, 0], [1e3, .2], [25, .32], [.7, .45], [.4, .62], [.01, .74], [1e-5, .89], [1e-12, 1]];

export function height(um: number): number {
  for (let i = 1; i < AXIS.length; i++) if (um >= AXIS[i]![0]) { const [a, p] = AXIS[i - 1]!, [b, q] = AXIS[i]!; return Math.min(1, Math.max(0, p + (q - p) * Math.log(a / um) / Math.log(a / b))); }
  return 1;
}

export function umAt(h: number): number {
  for (let i = 1; i < AXIS.length; i++) if (h <= AXIS[i]![1]) { const [a, p] = AXIS[i - 1]!, [b, q] = AXIS[i]!; return a * (b / a) ** ((h - p) / (q - p)); }
  return AXIS.at(-1)![0];
}

const RAINBOW = ['#8b0a0a', '#e8261b', '#ff7a1a', '#f7e01e', '#3fc53f', '#19b9d6', '#3560ff', '#6a2be0', '#3a0a70'].map(c => parseInt(c.slice(1), 16));

/** `bare`: without its numbers, where a list stands beside it. */
export function gauge(d: Dots, m: Digicam, e: Engine, f: Frame, laid: Laid, bare = false) {
  const w = 20, h = Math.min(230, f.bottom - f.top - 14), x = f.right - w - (f.narrow ? 34 : 6), y = f.top, at = (v: number) => y + Math.round((1 - v) * (h - 1));
  for (let j = 0; j < h; j++) {
    const v = 1 - j / (h - 1), t = (v - .45) / .17;
    if (t > -.15 && t < 1.15) {
      const k = Math.min(.9999, Math.max(0, t)) * (RAINBOW.length - 1), a = RAINBOW[Math.floor(k)]!, b = RAINBOW[Math.floor(k) + 1]!, q = k % 1, fade = Math.max(0, 1 - Math.max(-t, t - 1, 0) / .15);
      const c = [16, 8, 0].map(s => Math.round((((a >> s) & 255) * (1 - q) + ((b >> s) & 255) * q) * fade));
      d.rect(x, y + j, w, 1, ((255 << 24) | (Math.max(11, c[2]!) << 16) | (Math.max(12, c[1]!) << 8) | Math.max(10, c[0]!)) >>> 0);
    } else d.rect(x, y + j, w, 1, BLACK);
  }
  // Its wave grows shorter towards gamma rays.
  let turn = 0, was = x + w / 2 + 3;
  for (let j = h - 1; j >= 0; j--) {
    turn += 4 * Math.PI / (56 * .15 ** ((h - 1 - j) / h));
    // One unbroken line, in the right half: the left one is for the colours.
    const now = Math.round(x + w / 2 + 3 + 4 * Math.sin(turn)); d.rect(Math.min(was, now), y + j, Math.abs(now - was) + 1, 1, WHITE); was = now;
  }
  d.frame(x - 1, y - 1, w + 2, h + 2, WHITE);
  const film = e.session.obs.filmDevice && e.session.obs.filmDevice !== 'telescope', seen = e.channels();
  const um = seen[1]!.um, needle = at(height(um)), ends = seen.map(c => [c.um * Math.exp(-c.width / 2), c.um * Math.exp(c.width / 2)] as const);
  if (!bare) d.textEnd(film ? 'Film' : say.region(um) + ' ' + say.wavelength(um), f.right, y - 20);
  d.text('Gamma', x + w + 5, y + 1); d.text('Radio', x + w + 5, y + h - 8);
  if (!film) {
    // Inside, at the left: which colour of the picture stands for which light.
    const from = Math.min(...ends.map(v => at(height(v[0])))), to = Math.max(...ends.map(v => at(height(v[1])))); d.rect(x, from - 1, 8, to - from + 3, BLACK);
    seen.forEach((_, i) => { const a = at(height(ends[i]![0])), b = at(height(ends[i]![1])); d.rect(x + 1 + i * 2, Math.min(a, b), 2, Math.max(2, Math.abs(b - a) + 1), [RED, LEAF, BLUE][i]!); });
    d.rect(x - 5, needle, w + 10, 1, WHITE); d.rect(x + w + 4, needle - 1, 1, 3, WHITE);
    // The shortest and the longest light that is seen, clear of each other.
    const least = Math.min(...ends.map(v => v[0])), most = Math.max(...ends.map(v => v[1])), a = Math.min(at(height(least)), needle - 8), b = Math.max(at(height(most)), needle + 8);
    if (!bare) { d.textEnd(say.wavelength(least), x - 9, a - 3); d.textEnd(say.wavelength(most), x - 9, b - 3); }
  }
  let last = -1;
  laid.zones.push({ id: 'gauge', label: 'Wavelength', x: x - 6, y, w: w + 22, h, act: () => {}, slide: (_x, v) => { const to = umAt(1 - v); if (Math.abs(1 - v - last) < .002) return; last = 1 - v; e.sweep(Math.log(to / e.session.obs.bandWavelengthsUm[1])); m.stirred(); } });
  e.missing().slice(0, 2).forEach((t, i) => d.textEnd(fit(t, f.right - 12), f.right, y + h + 6 + i * 11, AMBER));
}

/** Name and the few facts, all beginning at one line. */
/** The five keys to begin with, lower left, until something is pressed. */
/** Every key at its place: the modes' beside their signs on the wheel, the moving ones in three lines at the lower left. */
export function letters(d: Dots, m: Digicam, f: Frame, signs: readonly { id: ActionId; x: number; y: number }[]) {
  for (const { id, x, y } of signs) { const k = m.sign(id); if (!k) continue; const w = measure(k) + 6, side = Math.abs(y - f.cy) < 4; cap(d, k, Math.min(f.W - 2 - w, side ? x - (w >> 1) : x >= f.cx ? x + 8 : x - 8 - w), y - (side ? 20 : 12)); }
  const one = (text: string, ...ids: string[]): [string[], string] => [ids.map(i => m.sign(i)).filter(Boolean), text], whole = m.hand === 'pad';
  const lines = [[whole ? one('Move', 'move:whole') : one('Move', 'move:up', 'move:left', 'move:down', 'move:right'), one('Height', 'rise:+', 'rise:-'), one('Roll', 'roll:-', 'roll:+')], [one('Faster', 'fast'), one('Stop', 'stop'), one('Level', 'level'), one('Look', 'look')], [one('Shutter', 'shutter'), one('Places', 'places'), one('Find', 'find'), one('Map', 'map'), one('Hide', 'hide')]];
  lines.forEach((l, i) => { let x = 24; const y = f.H - 31 - (2 - i) * 15; for (const [caps, text] of l) { if (!caps.length) continue; for (const c of caps) x += cap(d, c, x, y - 2) + 1; d.text(text, x + 2, y); x += measure(text) + 11; } });
}
export function firstKeys(d: Dots, m: Digicam, f: Frame) {
  if (f.narrow || f.H < 330) return;
  const go = m.hand === 'keys' ? ['up', 'left', 'down', 'right'].map(id => m.sign('move:' + id)).filter(Boolean) : [];
  const lines: [string[], string][] = [[go, 'Move'], ...([['shutter', 'Picture'], ['find', 'Find'], ['hide', 'Hide'], ['keys', 'Keys']] as const).map(([id, text]): [string[], string] => [[m.sign(id)].filter(Boolean), text])];
  lines.filter(l => l[0].length).forEach(([caps, text], i, all) => { let x = 24; const y = f.H - 31 - (all.length - 1 - i) * 17; for (const c of caps) x += cap(d, c, x, y - 2) + 2; d.text(text, x + 3, y); });
}

export const toDots = (d: Dots, e: Engine, p: readonly number[]): [number, number] => { const c = e.session.camera; return [p[0]! * d.w / c.width, p[1]! * d.h / c.height]; };

/** Green corners round what is meant. */
export function brackets(d: Dots, x: number, y: number, w: number, h: number, arm: number, c = GREEN) {
  for (const a of [-1, 1]) for (const b of [-1, 1]) { d.line(x + a * w, y + b * h, x + a * (w - arm), y + b * h, c); d.line(x + a * w, y + b * h, x + a * w, y + b * (h - arm), c); }
}

/**
 * The horizon as the ball below draws it: two pieces beside the middle, their ends pointing to the ground. Every point is looked for by
 * itself, so it is right however low it lies and however wide the lens.
 */
function horizon(d: Dots, e: Engine, r: readonly V3[], up: V3, dip: number) {
  const k = e.focal() / e.session.camera.height * d.h, a = dot(r[0]!, up), b = dot(r[1]!, up), c = -dot(r[2]!, up), n = Math.hypot(a, b), mx = d.w / 2, my = d.h / 2;
  if (n < .05) return;
  const [nx, ny] = [a / n, b / n], at = (q: number): [number, number] | null => {
    let t = -k * c / n; for (let i = 0; i < 12; i++) t = (dip * Math.sqrt(t * t + q * q + k * k) - k * c) / n;
    return Number.isFinite(t) ? [mx + t * nx - q * ny, my + t * ny + q * nx] : null;
  };
  for (const side of [-1, 1]) {
    for (let q = 42; q <= 105; q++) { const p = at(side * q); if (p) d.dot(p[0], p[1], WHITE); }
    const end = at(side * 105); if (end) d.line(end[0], end[1], end[0] - 4 * nx, end[1] - 4 * ny, WHITE);
  }
}

export function corners(d: Dots, e: Engine) {
  const n = e.nearest(), named = n && e.name() !== 'Two suns' ? e.project(n.position) : null, s = named ? Math.min(d.h * .42, e.size(n!.id) * d.h + 6) : d.h * .3, [x, y] = named ? toDots(d, e, named) : [d.w / 2, d.h / 2];
  brackets(d, x, y, s, s, 8);
}

export function marks(d: Dots, m: Digicam, e: Engine, f: Frame) {
  const c = e.session.camera, r = e.axes(), x = Math.round(d.w / 2), y = Math.round(d.h / 2), n = e.system && e.nearest(), high = n && n.albedo !== undefined ? e.over(n).height : null;
  d.ring(x, y, 5, WHITE); d.line(x - 16, y, x - 7, y, WHITE); d.line(x + 7, y, x + 16, y, WHITE);
  if (m.mode !== 'orbit' || e.trip) {
    d.textEnd(say.speed(e.speed()), x - 24, y - 3);
    d.text(fit(e.trip ? e.trip.name : say.length(high !== null && high < 1e8 ? high : e.distance()), x - 30), x + 25, y - 3);
  }
  const v = (c.flyVel ?? [0, 0, 0]) as V3;
  if (n && high !== null && m.mode !== 'orbit') {
    // The ground falls away from a height: the horizon lies lower than level.
    const ratio = n.radiusM / (n.radiusM + Math.max(0, high)); if (ratio > .3) horizon(d, e, r, e.up(), -Math.sqrt(1 - ratio * ratio));
    const climb = e.trip || !len(v) ? 0 : e.speed() * dot(unit(v), e.up());
    if (Math.abs(climb) > Math.max(1, .02 * e.speed())) { d.icon(climb < 0 ? 'tri-down' : 'tri-up', x + 25, y + 10); d.text(say.speed(Math.abs(climb)), x + 33, y + 9); }
  }
  if (m.mode !== 'orbit' || e.trip) aimed(d, m, e);
  if (!e.trip && len(v) > 0 && !e.walking) { const u = unit(v), z = -dot(r[2], u); if (z > .2) { const k = e.focal() / c.height * d.h, px = x + dot(r[0], u) / z * k, py = y + dot(r[1], u) / z * k; d.ring(px, py, 3, GREEN); d.dot(px, py - 5, GREEN); d.dot(px - 5, py, GREEN); d.dot(px + 5, py, GREEN); } }
  if (m.settings.marks >= 2) ball(d, m, e, f, r, v);
}

/** The goal of a flight, or what lies ahead of the middle: green brackets, name, distance and how long at this pace. */
function aimed(d: Dots, m: Digicam, e: Engine) {
  if (!e.system || m.mode === 'walk' || m.aimed()) return;
  const near = e.targets().filter(t => t.at).map(t => ({ t, p: toDots(d, e, t.at!) })), goal = e.trip ? near.find(x => x.t.name === e.trip!.name) : near.filter(x => Math.hypot(x.p[0] - d.w / 2, x.p[1] - d.h / 2) < 40).sort((a, b) => Math.hypot(a.p[0] - d.w / 2, a.p[1] - d.h / 2) - Math.hypot(b.p[0] - d.w / 2, b.p[1] - d.h / 2))[0];
  if (!goal) return;
  const { t, p } = goal, s = Math.min(d.h * .4, Math.max(11, e.size(t.id) * d.h + 5)), pace = e.speed(), time = pace > 0 && !e.trip ? t.distance / pace : 0;
  // So near that its brackets would frame the whole picture: then it needs none.
  if (s >= d.h * .4) return;
  brackets(d, p[0], p[1], s, s * .8, Math.min(7, s * .5));
  const y = p[1] + s * .8 + 6; d.text(t.name, p[0] - s, y, GREEN); d.text(say.length(t.distance) + (time > 0 && time < 1e7 ? '  ' + say.duration(time) : ''), p[0] - s, y + 12);
}

/** [sky, sky at the rim, lines in it, ground, ground at the rim, lines in it]. The second set is the brighter ball. */
const BALLS = [['#1b2730', '#131c23', '#8fa3ad', '#6b5442', '#4c3b2e', '#c9b39d'], ['#2c7bc8', '#1f5896', '#a1ccfa', '#865735', '#5e3b22', '#d2ad92']].map(s => s.map(c => ink(c)));

/** Above the wheel, on its axis. Up is away from the ground, or from the galaxy's plane. Sizes and colours: D02-pages, P01 Flight c and g. */
function ball(d: Dots, m: Digicam, e: Engine, f: Frame, r: readonly V3[], v: V3) {
  const R = 21.6, C = 22, x0 = f.cx, y0 = f.cy - (f.narrow ? 112 : 85), up = e.up(), pole: V3 = [0, 0, 1], [sky, skyRim, skyLine, ground, groundRim, groundLine] = BALLS[m.settings.marks - 2]! as [number, number, number, number, number, number];
  // The words of Look come down to here in a low window.
  if (y0 - 38 < (m.looking ? f.top + 10 * (e.facts().length + (m.further ? e.further().length : 0) + 1) + 4 : 2)) return;
  let north = add(pole, up, -dot(pole, up)); north = len(north) > 1e-3 ? unit(north) : unit(cross(up, [1, 0, 0]));
  const east = cross(north, up), deg = 180 / Math.PI, near = (a: number, step: number, within: number) => Math.abs(((a % step) + step * 1.5) % step - step / 2) < within;
  for (let j = -C; j <= C; j++) for (let i = -C; i <= C; i++) {
    const X = i / R, Y = j / R, q = X * X + Y * Y;
    if (q > 1.06) continue;
    if (q > .955) { d.dot(x0 + i, y0 + j, WHITE); continue; }
    const w = add(add(add([0, 0, 0], r[0]!, X), r[1]!, Y), r[2]!, -Math.sqrt(1 - q)), a = Math.asin(Math.min(1, Math.max(-1, dot(w, up)))) * deg, o = Math.atan2(dot(w, east), dot(w, north)) * deg, flat = Math.cos(a / deg);
    const line = near(o, 90, 1.7 / Math.max(flat, .25)) && Math.abs(a) < 74 || near(a, 30, 1.6) && Math.abs(a) > 10 && near(o, 30, 8 / Math.max(flat, .3));
    d.dot(x0 + i, y0 + j, Math.abs(a) < 1.8 ? WHITE : line ? a > 0 ? skyLine : groundLine : a > 0 ? q > .62 ? skyRim : sky : q > .62 ? groundRim : ground);
  }
  for (const x of [-10, 4]) d.rect(x0 + x, y0 - 1, 7, 3, BLACK);
  d.rect(x0 - 1, y0 - 1, 3, 3, BLACK); d.rect(x0 - 9, y0, 5, 1, WHITE); d.rect(x0 + 5, y0, 5, 1, WHITE); d.dot(x0, y0, WHITE);
  if (len(v) > 0) { const u = unit(v), z = -dot(r[2]!, u); if (z > 0) d.ring(x0 + dot(r[0]!, u) * (R - 3), y0 + dot(r[1]!, u) * (R - 3), 3, GREEN); }
  const said = m.mode === 'orbit' && !e.trip ? 'Orbit' : (Math.round(Math.atan2(-dot(r[2]!, east), -dot(r[2]!, north)) * deg) + 360) % 360 + '°';
  // On a phone the numbers beside the reticle come down to here.
  if (f.narrow) d.textEnd(said, x0 - 27, y0 - 3); else d.textMid(said, x0, y0 - 37);
}

/** A dotted way through these places. The dots are counted along the whole of it, so that short pieces do not run together. Null: not in the picture. */
export function dotted(d: Dots, way: readonly ([number, number] | null)[], c: number, every = 4, shown?: (x: number, y: number) => boolean) {
  let left = 0;
  for (let i = 1; i < way.length; i++) {
    const a = way[i - 1], b = way[i]; if (!a || !b) { left = 0; continue; }
    const n = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(n < d.w)) { left = 0; continue; }
    for (; left < n; left += every) { const x = a[0] + (b[0] - a[0]) * left / n, y = a[1] + (b[1] - a[1]) * left / n; if (x >= 0 && y >= 0 && x < d.w && y < d.h && (!shown || shown(x, y))) d.dot(x, y, c); }
    left -= n;
  }
}

/** Of a leaf or a drop near by: what carries the picture, what is seen, and a length to go by. No picture of the small world is without them. */
export function says(d: Dots, e: Engine, f: Frame) {
  const s = e.says(); if (!s) return;
  const x = 10, y = f.H - (f.narrow ? 150 : 48), most = f.narrow ? f.W - 20 : f.right - 130;
  d.text(fit(s.eye, most), x, y); d.text(fit(s.what, most), x, y + 12, GREY); scaleBar(d, e, x, y + 26);
}

const NICE = [1, 2, 5];
/** A round length no longer than `most` dots at the distance looked at. */
export function scaleBar(d: Dots, e: Engine, x: number, y: number) {
  const each = e.perPixel() * e.session.camera.height / d.h;
  if (!(each > 0) || !Number.isFinite(each)) return;
  const LY = 9.4607304725808e15, u = each * 80 > .5 * LY ? LY : each * 80 > 3e10 ? 149597870700 : each * 80 > 1000 ? 1000 : 1, most = each * 80 / u, ten = 10 ** Math.floor(Math.log10(most)), n = [...NICE].reverse().find(k => k * ten <= most)! * ten, w = Math.round(n * u / each);
  d.rect(x, y + 4, w, 1, WHITE); d.rect(x, y, 1, 5, WHITE); d.rect(x + w, y, 1, 5, WHITE);
  d.text(say.length(n * u), x + w + 6, y - 1);
}

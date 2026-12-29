/** Draws the interface into its field of dots and lists what can be pressed, where. Everything in dots; the same for tests and browsers. */
import { ICONS, type Icon } from './dots';
import type { ActionId } from '../controls/actions';
import { AMBER, BLACK, DIM, FAINT, GREEN, GREY, WHITE, fit, ink, measure, type Box, type Dots } from './screen';
import { MARKS, MEASURES, MODES, type Digicam, type Dir } from './digicam';
import type { Engine } from './engine';
import type { Row } from './rows';
import * as say from './say';
import type { Bar } from './wait';
import { add, cross, dot, len, unit, type V3 } from './travel';

export interface Zone extends Box {
  id: string; label: string; act: () => void;
  /** Chosen, switched on. */ on?: boolean;
  /** Dragged or clicked along its length: 0 to 1 across, 0 to 1 down. */ slide?: (x: number, y: number, again: boolean) => void;
  /** A field to type in. */ field?: { text: string; hint: string };
  /** Turned by the wheel of a mouse. */ list?: boolean;
}
interface Walked extends Box { walk: (by: number) => void }
export interface Laid { /** Rows of tabs. */ bars?: Walked[]; /** Where the interface stands: what a hand begins here is never the scene's. */ areas: Box[]; zones: Zone[]; list: Box | null; /** What a screen reader is told. */ said: string }
const RED = ink('#ff5a4a'), LEAF = ink('#4fe06a'), BLUE = ink('#5a9cff');

const RING = 40;
export interface Frame { W: number; H: number; cx: number; cy: number; /** Where lists end at the right. */ right: number; /** Where short words at the top do. */ edge: number; top: number; bottom: number; narrow: boolean }
export function frameOf(W: number, H: number): Frame {
  const narrow = W < 330, low = H < 330, side = narrow ? 52 : 56;
  const beside = low && !narrow, edge = W - (narrow ? 10 : 45);
  // Too low for lists above the wheel: they stand to the left of it and its four signs.
  return { W, H, cx: W - side, cy: H - (low ? 52 : 56), right: beside ? W - side - 108 : edge, edge, top: low ? 46 : narrow ? 60 : Math.min(102, Math.round(H * .22)), bottom: H - (beside ? 38 : narrow ? 136 : 118), narrow };
}

export function paint(d: Dots, m: Digicam): Laid {
  d.clear(); d.pale = !!m.engine?.pale;
  const laid: Laid = { zones: [], areas: [], list: null, said: '' }, f = frameOf(d.w, d.h), e = m.engine;
  if (m.opening && !m.fault) { opens(d, m, laid); d.finish(); return laid; }
  if (m.running) { running(d, m, f, laid); d.finish(); return laid; }
  if (m.fault) { fault(d, m, f, laid); d.finish(); return laid; }
  if (m.hidden) { if (m.said) { const k = m.sign('hide'); cap(d, k, f.W - 34 - measure(k) + 5, f.H - 20); d.text('Show', f.W - 22, f.H - 18); } laid.zones.push({ id: 'show', label: 'Show the interface', x: f.W - 40, y: f.H - 28, w: 40, h: 28, act: () => m.act('hide') }); d.finish(); return laid; }
  if (e) {
    if (e.mapped) chart(d, m, e, f);
    else { if (m.settings.marks && (e.trip || m.mode === 'fly' || m.mode === 'walk' || m.mode === 'orbit' && e.system) && !m.page) marks(d, m, e, f); if (m.corners && !m.page) corners(d, e); }
    if (m.measure) ruler(d, m, e, f, laid);
    if (m.awake && m.mode === 'camera' && !m.page && !m.measure && !e.mapped) finder(d, m, f, laid);
    if (m.awake && m.mode === 'light' && !m.page && !m.measure && !e.mapped) gauge(d, m, e, f, laid);
    if (m.awake && m.mode === 'time' && !m.page && !m.measure && !e.mapped && e.time().kind !== 'none') {
      const t = e.time(), w = measure(t.text); d.textEnd(t.text, f.edge, f.top, t.playing ? GREEN : WHITE);
      if (t.kind === 'system') { const z: Zone = { id: 'date', label: 'Date', x: f.edge - w - 4, y: f.top - 5, w: w + 8, h: 17, act: () => m.open('date') }; laid.zones.push(z); laid.areas.push(room(z)); }
    }
    if (m.looking) facts(d, e, f, m.further);
  }
  if (e && m.awake) chosen(d, m, e, laid);
  const begun = laid.zones.length;
  if (m.fresh && m.awake && (!m.page || m.page.id === 'edit') && !e?.mapped) fresh(d, m, f, laid);
  const shown = !e?.mapped && m.awake ? m.universe?.shown() : null; if (shown && f.H >= 330 && !f.narrow) universe(d, f, shown);
  const listed = laid.zones.length;
  if (m.page && (m.page.id === 'picture' || m.page.id === 'share')) {
    for (const [X, Y, a, b] of [[12, 12, 1, 1], [f.W - 13, 12, -1, 1], [12, f.H - 13, 1, -1], [f.W - 13, f.H - 13, -1, -1]] as const) { d.line(X, Y, X + 10 * a, Y, WHITE); d.line(X, Y, X, Y + 10 * b, WHITE); }
    // The sign that the place is inside.
    if (m.placeInside) { d.frame(25, 23, 13, 13, GREEN); d.rect(30, 25, 3, 1, GREEN); d.rect(29, 26, 5, 3, GREEN); d.rect(31, 27, 1, 1, BLACK); d.rect(30, 29, 3, 2, GREEN); d.rect(31, 31, 1, 2, GREEN); }
  }
  if (m.page && !e?.mapped) {
    list(d, m, f, laid);
    // From the title to the last line, as wide as the lines may get.
    const own = laid.zones.slice(listed), { x, w } = laid.list!, end = Math.max(f.top + 12, ...own.map(z => z.y + z.h));
    laid.areas.push(room({ x, y: f.top - 44, w, h: end - f.top + 44 }), ...own.filter(z => z.x < x).map(room));
  } else if (begun) laid.areas.push(room(round(laid.zones.slice(0, begun))));
  const wheels = laid.zones.length;
  wheel(d, m, f, laid); laid.areas.push(room(round(laid.zones.slice(wheels))));
  bottom(d, m, f, laid); const bar = m.wait.bar; if (bar?.failed) missed(d, m, bar.failed, f, laid);
  laid.said = [m.told?.text, bar?.failed && bar.failed.file + ' did not load', ...m.state()].filter(Boolean).join(', ');
  d.finish();
  return laid;
}

/** A key in its outline; returns its width. */
function cap(d: Dots, name: string, x: number, y: number, c = GREEN): number {
  const w = measure(name) + 6;
  d.rect(x + 1, y + 1, w - 2, 9, BLACK); d.frame(x, y, w, 11, c); d.text(name, x + 3, y + 2, c);
  return w;
}
/** How wide a line's value is drawn. */
const valueWidth = (r: Row) => r.caps?.length ? r.caps.reduce((w, k) => w + measure(k) + 8, -2) : measure(r.text ?? '');
/** Ten squares and a mark; hollow where the value stood before it was changed. */
function meter(d: Dots, x: number, y: number, share: number, held: boolean, was?: number) {
  const at = (s: number) => x + Math.round(s * (METER - 4));
  for (let k = 0; k < METER; k += 4) d.rect(x + k, y + 5, 2, 2, held ? DIM : WHITE);
  if (was !== undefined) { d.rect(at(was) - 1, y, 5, 7, BLACK); d.frame(at(was), y, 4, 7, WHITE); }
  d.rect(at(share), y, 3, 7, held ? DIM : was !== undefined ? GREEN : WHITE);
}

// ---------------------------------------------------------------- the wheel

/** Round all of these. */
function round(l: readonly Box[]): Box { const x = Math.min(...l.map(b => b.x)), y = Math.min(...l.map(b => b.y)); return { x, y, w: Math.max(...l.map(b => b.x + b.w)) - x, h: Math.max(...l.map(b => b.y + b.h)) - y }; }
/** With the margin a hand needs. */
const room = (b: Box): Box => ({ x: b.x - 6, y: b.y - 6, w: b.w + 12, h: b.h + 12 });
function wheel(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const { cx, cy } = f, at = Math.max(0, MODES.findIndex(x => x[0] === m.mode)), z = laid.zones;
  if (!m.awake) { d.icon('orbit', cx - 7, cy - 7); z.push({ id: 'wake', label: 'Open the interface', x: cx - 18, y: cy - 18, w: 36, h: 36, act: () => m.wake() }); return; }
  // Over an opened picture only the present mode stays.
  const opened = !m.ring && (m.page?.id === 'picture' || m.page?.id === 'share'), lit = m.ring || !m.quiet && !opened, e = m.engine;
  MODES.forEach(([id, name], i) => {
    const k = (i - at + 8) % 8, a = (k / 8) * 2 * Math.PI, x = Math.round(cx + RING * Math.sin(a)), y = Math.round(cy - RING * Math.cos(a)), on = !k;
    const off = !e && id !== 'settings' || id === 'walk' && !!e && !e.system || id === 'time' && !!e && e.time().kind === 'none';
    if (on) { const shown: Icon = m.page?.id === 'find' ? 'find' : m.measure ? 'measure' : id; d.rect(x - 8, y - 8, 17, 17, WHITE); d.rows(ICONS[shown], x - 7, y - 7, BLACK); d.icon('tri-down', x - 2, y - 14); }
    else if (lit) d.icon(id, x - 7, y - 7, off ? FAINT : WHITE);
    if (on || !opened) z.push({ id: 'mode-' + id, label: name, x: x - 11, y: y - 11, w: 22, h: 22, on, act: () => m.turn(id) });
  });
  const duty = m.duty();
  for (const [dir, x, y, name] of [['left', -19, 0, 'Left'], ['right', 19, 0, 'Right'], ['up', 0, -19, 'Up'], ['down', 0, 19, 'Down'], ['set', 0, 0, 'Middle']] as const) {
    const can = !!duty[dir][1], c = m.lit === dir ? GREEN : can ? WHITE : FAINT;
    if (dir === 'set') d.icon('tri-set', cx - 2, cy - 2, c); else d.icon(('arm-' + dir) as Icon, cx + x - 4, cy + y - 4, c);
    z.push({ id: 'pad-' + dir, label: duty[dir][0] || name, x: cx + x - 9, y: cy + y - 9, w: 18, h: 18, act: () => m.press(dir) });
  }
  if (!e || opened) return;
  // Measure and Map stand outside the wheel.
  const out: [ActionId, Icon, string, boolean][] = [['map', 'map', 'Map', e.mapped], ['measure', 'measure', 'Measure', !!m.measure], ['find', 'find', 'Find', m.page?.id === 'find'], ['places', 'places', 'Places', m.page?.id === 'places']];
  const x = cx - 58;
  if (m.ring || !m.quiet || e.mapped || m.measure) out.slice(0, 2).forEach(([id, icon, name, on], i) => {
    const y = cy - 48 + i * 24;
    if (on) { d.rect(x - 8, y - 8, 17, 17, WHITE); d.rows(ICONS[icon], x - 7, y - 7, BLACK); } else d.icon(icon, x - 7, y - 7);
    z.push({ id: 'tool-' + id, label: name, x: x - 10, y: y - 10, w: 20, h: 20, on, act: () => m.act(id) });
  });
  // Find and Places stand on the bottom line, which has no room for them on a phone.
  if (f.narrow) for (const [i, [id, icon, name, on]] of out.slice(2).entries()) {
    const y = cy - 48 + i * 24, X = x - 24;
    if (on) { d.rect(X - 8, y - 8, 17, 17, WHITE); d.rows(ICONS[icon], X - 7, y - 7, BLACK); } else if (lit) d.icon(icon, X - 7, y - 7);
    z.push({ id: 'tool-' + id, label: name, x: X - 10, y: y - 10, w: 20, h: 20, on, act: () => m.act(id) });
  }
}

// ---------------------------------------------------------------- the bottom line

function bottom(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const edge = f.narrow ? f.W - 8 : f.cx - 66, y = f.narrow ? f.cy - 74 : f.H - 31, e = m.engine;
  type Bit = { w: number; draw: (x: number) => void; zone?: Omit<Zone, 'x' | 'y' | 'w' | 'h'> };
  const bits: Bit[] = [], words = (text: string, c: number): Bit => ({ w: measure(text), draw: x => { d.text(text, x, y, c); } });
  const key = (id: ActionId, text: string, sign?: string): Bit => {
    const name = sign ?? m.sign(id), touch = m.hand === 'touch' || !name, w = (touch ? 0 : measure(name) + 10) + measure(text);
    return { w, draw: x => { if (!touch) x += cap(d, name, x, y - 2) + 4; d.text(text, x, y); }, zone: { id: 'line-' + id + (sign ?? ''), label: text, act: () => sign ? void m.esc() : m.act(id) } };
  };
  if (!m.awake) {
    if (m.told) { const t = m.told; d.textEnd(t.text, f.cx - 16, f.cy - 3, t.colour === 'green' ? GREEN : t.colour === 'amber' ? AMBER : WHITE); }
    else if (!e && m.starting && !m.wait.bar) d.textEnd(m.starting, f.cx - 16, f.cy - 3);
    return;
  }
  if (m.question) bits.push(words(m.question, AMBER));
  else if (m.told) bits.push(words(m.told.text, m.told.colour === 'green' ? GREEN : m.told.colour === 'amber' ? AMBER : WHITE));
  else {
    const [a, b] = m.state();
    if (a) bits.push(words(a, GREEN));
    if (b) bits.push(words(b, e?.trip || e?.mapped ? WHITE : GREY));
  }
  if (!m.quiet && !m.told) {
    const duty = m.duty();
    for (const dir of ['left', 'right', 'up', 'down', 'set'] as Dir[]) {
      const [text, deed] = duty[dir];
      if (text && deed) bits.push({ w: 8 + measure(text), draw: x => { d.icon(('tri-' + dir) as Icon, x, y + 1, m.lit === dir ? GREEN : WHITE); d.text(text, x + 8, y, m.lit === dir ? GREEN : WHITE); }, zone: { id: 'line-' + dir, label: text, act: () => m.press(dir) } });
    }
    if (m.listen?.clash || m.typing || m.page || m.measure || m.looking) bits.push(key('stop', m.listen || m.typing ? 'Cancel' : 'Back', m.sign('back')));
    if (m.page?.id === 'places' && m.page.tab === 0 && m.page.row >= 0 && m.pictures.length || m.page?.id === 'picture') { const c = m.page.chosen; bits.push(key('save', 'Save')); if (m.page.id === 'places') bits.push(key('several', !c ? 'Choose' : c.size < m.pictures.length ? 'All' : 'None')); }
    if (e?.mapped) bits.push(key('map', 'Back'));
    else if (e && !m.page && !m.measure && (m.mode === 'fly' || m.mode === 'walk' || e.trip)) bits.push(key('marks', MARKS[m.settings.marks] === 'None' ? 'Marks' : MARKS[m.settings.marks]));
    if (e && !m.page && !m.measure && !f.narrow) bits.push(key('places', 'Places'), key('find', 'Find'));
    if (e && !m.page && !m.measure && m.hand !== 'touch') bits.push(key('keys', 'Keys'));
  }
  const gap = 9, most = edge - 6;
  let total = bits.reduce((w, b) => w + b.w + gap, -gap);
  // The least needed go first: from the end, but never the state and the way back.
  while (total > most && bits.length > 1) { const i = bits.length > 3 && m.page ? bits.length - 2 : bits.length - 1; total -= bits[i]!.w + gap; bits.splice(i, 1); }
  let x = Math.max(4, edge - total);
  if (bits.length) laid.areas.push(room({ x, y: y - 5, w: total, h: 17 }));
  for (const b of bits) { b.draw(x); if (b.zone) laid.zones.push({ ...b.zone, x: x - 3, y: y - 5, w: b.w + 6, h: 17 }); x += b.w + gap; }
}

// ---------------------------------------------------------------- lists

const ROW = 18, METER = 38;
function list(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const p = m.page!, rows = m.rows(), tabs = m.tabs(), z = laid.zones, most = Math.min(f.narrow ? f.W - 20 : 250, f.right - 8), left = f.right - most;
  // The settings, places and Find say what they are by themselves; a thing that is changed is named.
  if (!['settings', 'places', 'find', 'picture', 'share', 'date'].includes(p.id)) d.textEnd(fit(m.title(), most), f.right, f.top - (tabs.length ? 40 : 21));
  const subs = m.subs(), bars: Walked[] = laid.bars = [];
  if (tabs.length) bars.push(tabRow(d, tabs, p.tab, p.row === (subs.length ? -2 : -1), f.top - 20, 'tab', f, most, z, (by, to) => m.tab(by, to)));
  let top = f.top;
  if (subs.length) { bars.push(tabRow(d, subs, p.sub ?? 0, p.row === -1, top, 'sub', f, most, z, (by, to) => m.sub(by, to))); top += 20; }
  if (p.id === 'find') { field(d, f, top, most, p.q ?? '', 'Name, place, seed or setting', z, 'find-field', () => {}); top += 24; }
  const foot = f.bottom;
  laid.list = { x: left - 4, y: top - 6, w: most + 8, h: foot - top };
  if (!rows.length) { const say = { places: 'No pictures yet', find: 'Nothing found', edit: 'No changes' }[p.id as 'find']; if (say) d.textEnd(say, f.right, top, GREY); return; }
  if (m.pictured && p.id === 'places') return album(d, m, rows, f, top, foot, z);
  if (m.pictured) return gallery(d, m, rows, f, top, foot, z);
  if (p.id === 'path') return path(d, m, rows, f, top, foot, z);
  const fits = Math.max(1, Math.floor((foot - top - 4) / ROW)), n = rows.length;
  if (p.row >= 0) { if (p.row < p.top) p.top = p.row; if (p.row >= p.top + fits) p.top = p.row - fits + 1; }
  p.top = Math.min(Math.max(0, p.top), Math.max(0, n - fits));
  const meters = rows.some(r => r.share !== undefined), end = meters ? f.right - METER - 8 : f.right;
  if (p.top > 0) d.icon('tri-up', f.right + 5, top + 1, GREY);
  if (p.top + fits < n) d.icon('tri-down', f.right + 5, top + (fits - 1) * ROW + 2, GREY);
  // Values that stand alone begin at one line down the page. What is edited ends at its slider instead.
  const wide = (r: Row) => r.text && !r.head ? valueWidth(r) + (r.share !== undefined ? METER + 8 : 0) : 0, names = Math.max(0, ...rows.map(r => r.text ? measure(r.name) : 0));
  const column = p.id === 'edit' || p.id === 'body' ? null : f.right - Math.min(Math.max(0, ...rows.map(wide)), Math.max(most - names - 10, Math.round(most * .4)));
  for (let i = p.top; i < Math.min(n, p.top + fits); i++) {
    const r = rows[i]!, y = top + (i - p.top) * ROW;
    row(d, m, r, i, y, r.chosen === undefined ? end : end - 15, left, f.right, z, column);
    // A box to switch it.
    if (r.chosen !== undefined) { const c = r.chosen ? GREEN : WHITE, x = f.right - 9; d.frame(x, y - 1, 9, 9, c); if (r.chosen) { d.line(x + 2, y + 3, x + 3, y + 5, c); d.line(x + 4, y + 4, x + 6, y + 1, c); } z.push({ id: 'box-' + r.id, label: r.name + (r.chosen ? ', off' : ', on'), x: x - 3, y: y - 5, w: 15, h: ROW - 1, on: r.chosen, act: () => { m.choose(i); m.press('set'); } }); }
  }
}
/** One row of tabs. Where it stands, and how a wheel over it walks it. */
function tabRow(d: Dots, tabs: string[], now: number, lit: boolean, y: number, id: string, f: Frame, most: number, z: Zone[], go: (by: number, to?: number) => void): Walked {
  const gap = 11, w = tabs.map(t => measure(t));
  // As many as fit, the present one among them.
  let a = now, b = now, total = w[a]!;
  for (;;) { const r = b + 1 < tabs.length ? w[b + 1]! + gap : Infinity, l = a > 0 ? w[a - 1]! + gap : Infinity; if (r <= l && total + r <= most - 20) { b++; total += r; } else if (l < Infinity && total + l <= most - 20) { a--; total += l; } else if (r < Infinity && total + r <= most - 20) { b++; total += r; } else break; }
  let x = f.right - total - (b < tabs.length - 1 ? 8 : 0);
  if (b < tabs.length - 1) { d.icon('tri-right', f.right - 4, y + 1, GREY); z.push({ id: id + 's-on', label: 'Next tab', x: f.right - 8, y: y - 5, w: 16, h: 17, act: () => go(1) }); }
  if (a > 0) { d.icon('tri-left', x - 10, y + 1, GREY); z.push({ id: id + 's-back', label: 'Tab before', x: x - 18, y: y - 5, w: 14, h: 17, act: () => go(-1) }); }
  for (let i = a; i <= b; i++) {
    const on = i === now;
    if (on && lit) { d.rect(x - 3, y - 2, w[i]! + 6, 12, WHITE); d.text(tabs[i]!, x, y, BLACK); } else { d.text(tabs[i]!, x, y); if (on) d.rect(x - 1, y + 10, w[i]! + 2, 1, WHITE); }
    z.push({ id: id + '-' + tabs[i], label: tabs[i]!, x: x - 4, y: y - 5, w: w[i]! + 8, h: 17, on, act: () => go(0, i) });
    x += w[i]! + gap;
  }
  return { x: f.right - most, y: y - 6, w: most + 8, h: 18, walk: by => { if (now + by >= 0 && now + by < tabs.length) go(by); } };
}
function field(d: Dots, f: Frame, y: number, most: number, text: string, hint: string, z: Zone[], id: string, act: () => void) {
  const w = Math.min(most, 170), x = f.right - w;
  d.rect(x, y + 11, w, 1, WHITE);
  let shown = text;
  while (measure(shown) > w - 14) shown = shown.slice(1);
  const end = text ? d.text(shown, x + 2, y) : x + 2;
  d.rect(end + 1, y - 1, 1, 10, GREEN);
  if (!text) d.text(fit(hint, w - 10), x + 7, y, DIM);
  z.push({ id, label: 'Find', x, y: y - 5, w, h: 18, act, field: { text, hint } });
}
function row(d: Dots, m: Digicam, r: Row, i: number, y: number, end: number, left: number, right: number, z: Zone[], column: number | null) {
  const apart = column !== null && column > left + 20 ? column : null;
  if (r.head) { d.textEnd(fit(r.name, end - left), apart ? apart - 7 : end, y + 2, DIM); return; }
  const p = m.page!, on = i === p.row, typing = m.typing?.id === r.id ? m.typing : null, colour = r.held ? DIM : r.lit ? GREEN : WHITE;
  const stop = r.share !== undefined ? right - METER - 8 : apart ? right : end, was = r.was && !typing ? r.was.text : '', room = (apart ? stop - apart : Math.round((end - left) * .62)) - (was ? measure(was) + 14 : 0), value = typing || !r.text ? '' : fit(r.text, room);
  // Where the name ends. Lines that only do something stand at the right edge.
  let x = apart ? r.text || typing ? apart - 7 : right : end;
  if (typing) {
    const w = 60, X = apart ?? end - w; let shown = typing.text;
    while (measure(shown) > w - 6) shown = shown.slice(1);
    d.rect(X, y + 9, w, 1, GREEN); const at = d.text(shown, X + 1, y); d.rect(at + 1, y - 1, 1, 10, GREEN); if (!apart) x = X - 6;
    z.push({ id: 'type-' + r.id, label: r.name, x: X, y: y - 5, w, h: 17, act: () => {}, field: { text: typing.text, hint: '' } });
  } else if (value && r.caps?.length) {
    let X = apart ?? end - valueWidth(r); if (!apart) x = X - 7;
    for (const k of r.caps) {
      if (r.wait) { d.rect(X, y - 2, measure(k) + 6, 11, GREEN); d.text(k, X + 3, y, BLACK); X += measure(k) + 8; }
      else if (k === 'None' && !r.none) { d.text(k, X, y, DIM); X += measure(k) + 8; }
      else X += cap(d, k, X, y - 2, r.none ? AMBER : GREEN) + 2;
    }
  } else if (value) {
    const now = r.was && r.chosen !== false ? GREEN : colour, X = apart ? apart + (was ? measure(was) + 14 : 0) : end - measure(value);
    d.text(value, X, y, now);
    if (was) { d.text(was, X - 14 - measure(was), y, GREY); d.icon('tri-right', X - 9, y + 1, GREY); }
    if (!apart) x = X - 7 - (was ? measure(was) + 14 : 0);
  }
  const name = fit(r.name, x - left), w = measure(name);
  if (on) { d.rect(x - w - 3, y - 2, w + 6, 12, WHITE); d.text(name, x - w, y, BLACK); } else d.text(name, x - w, y, colour);
  z.push({ id: 'row-' + r.id, label: r.name + (r.text ? ', ' + r.text : ''), x: x - w - 4, y: y - 5, w: Math.max(stop, x) - x + w + 8, h: ROW - 1, on: r.lit, act: () => { const again = m.page!.row === i; m.choose(i); if (r.run && (!r.step || again)) m.press('set'); else if (again && r.type) m.press('set'); } });
  if (r.share !== undefined) {
    meter(d, right - METER, y, r.share, !!r.held, r.was?.share);
    if (r.set) z.push({ id: 'meter-' + r.id, label: r.name + ' from least to most', x: right - METER - 2, y: y - 5, w: METER + 4, h: ROW - 1, act: () => {}, slide: (sx, _y, again) => { m.choose(i); r.set!(Math.min(1, Math.max(0, (sx * (METER + 4) - 4) / (METER - 4))), again); m.stirred(); } });
  }
}
/** Kept pictures in lines of four with the name of the place, or the day, before each group. */
function album(d: Dots, m: Digicam, rows: Row[], f: Frame, top: number, foot: number, z: Zone[]) {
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
function universe(d: Dots, f: Frame, u: NonNullable<ReturnType<NonNullable<Digicam['universe']>['shown']>>) {
  const x = 25, y = f.H - 76, w = 77, h = 48, X = u.small ? x + w + 5 : x, n = u.pictures;
  if (u.small?.small) { d.insets.push({ image: u.small.small, x: x + 1, y: y + 1, w: w - 2, h: h - 2 }); d.frame(x, y, w, h, WHITE); }
  d.text(fit(u.made.name, 150), X, y + 27, GREEN);
  d.text(fit([u.last, n ? n + (n > 1 ? ' pictures' : ' picture') : ''].filter(Boolean).join(', '), 150), X, y + 39);
}
/** The picture just taken, small at the lower left with how its light is spread, its number and its time. */
function fresh(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const p = m.fresh!, x = f.narrow ? 8 : 25, y = (f.narrow ? f.bottom - 4 : f.H - (f.H < 330 ? 38 : 28)) - 48, w = 77, h = 48, X = x + w + 5;
  if (y < 20) return;
  if (p.small) d.insets.push({ image: p.small, x: x + 1, y: y + 1, w: w - 2, h: h - 2 });
  d.frame(x, y, w, h, WHITE);
  // On a narrow screen the ball stands where the curve would.
  if (!f.narrow) p.light?.forEach((v, i) => { const n = Math.round(v * 28); if (n) d.rect(X + i * 2, y + 34 - n, 2, n, WHITE); });
  d.text(String(Math.abs(p.id)).padStart(3, '0'), X, y + 39, GREEN); d.text(new Date(p.when).toTimeString().slice(0, 5), X + 24, y + 39);
  const z: Zone = { id: 'fresh', label: 'Open the picture just taken', x, y, w, h, act: () => m.view(p, false) };
  laid.zones.push(z); laid.areas.push(room(z));
}
function gallery(d: Dots, m: Digicam, rows: Row[], f: Frame, top: number, foot: number, z: Zone[]) {
  const p = m.page!, cols = 3, w = f.narrow ? 60 : 66, h = 42, gap = 6, fits = Math.max(1, Math.floor((foot - top - 18) / (h + gap))), first = Math.max(0, Math.floor(Math.max(0, p.row) / cols));
  if (first < p.top) p.top = first; if (first >= p.top + fits) p.top = first - fits + 1;
  rows.slice(p.top * cols, (p.top + fits) * cols).forEach((r, k) => {
    const i = p.top * cols + k, x = f.right - (cols - k % cols) * (w + gap) + gap, y = top + Math.floor(k / cols) * (h + gap), on = i === p.row;
    const image = r.image ? r.image() : r.picture?.small;
    if (image) d.insets.push({ image, x: x + 1, y: y + 1, w: w - 2, h: h - 2 });
    d.frame(x, y, w, h, r.lit ? GREEN : on ? WHITE : FAINT);
    if (on) d.frame(x - 2, y - 2, w + 4, h + 4, WHITE);
    if (r.chosen !== undefined) { d.rect(x + 3, y + 3, 9, 9, BLACK); d.frame(x + 3, y + 3, 9, 9, WHITE); if (r.chosen) d.rect(x + 5, y + 5, 5, 5, WHITE); }
    if (r.picture?.bookmark) d.rect(x + w - 9, y + 3, 5, 5, GREEN);
    z.push({ id: 'row-' + r.id, label: r.name + (r.text ? ', ' + r.text : ''), x, y, w, h, on: r.chosen ?? on, act: () => { const again = m.page!.row === i; m.choose(i); if (again || r.chosen !== undefined) m.press('set'); } });
  });
  const r = rows[p.row];
  if (r) d.textEnd(fit(r.name + (r.text ? ' ' + r.text : ''), f.right - 8), f.right, Math.min(foot - 10, top + Math.min(fits, Math.ceil(rows.length / cols) - p.top) * (h + gap) + 2));
}

// ---------------------------------------------------------------- the way of the light

/** The stages one under the other, a picture of the light after each, and the line it goes along. */
function path(d: Dots, m: Digicam, rows: Row[], f: Frame, top: number, foot: number, z: Zone[]) {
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

// ---------------------------------------------------------------- light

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
function gauge(d: Dots, m: Digicam, e: Engine, f: Frame, laid: Laid) {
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
  d.textEnd(film ? 'Film' : say.region(um) + ' ' + say.wavelength(um), f.right, y - 20);
  d.text('Gamma', x + w + 5, y + 1); d.text('Radio', x + w + 5, y + h - 8);
  if (!film) {
    // Inside, at the left: which colour of the picture stands for which light.
    const from = Math.min(...ends.map(v => at(height(v[0])))), to = Math.max(...ends.map(v => at(height(v[1])))); d.rect(x, from - 1, 8, to - from + 3, BLACK);
    seen.forEach((_, i) => { const a = at(height(ends[i]![0])), b = at(height(ends[i]![1])); d.rect(x + 1 + i * 2, Math.min(a, b), 2, Math.max(2, Math.abs(b - a) + 1), [RED, LEAF, BLUE][i]!); });
    d.rect(x - 5, needle, w + 10, 1, WHITE); d.rect(x + w + 4, needle - 1, 1, 3, WHITE);
    // The shortest and the longest light that is seen, clear of each other.
    const least = Math.min(...ends.map(v => v[0])), most = Math.max(...ends.map(v => v[1])), a = Math.min(at(height(least)), needle - 8), b = Math.max(at(height(most)), needle + 8);
    d.textEnd(say.wavelength(least), x - 9, a - 3); d.textEnd(say.wavelength(most), x - 9, b - 3);
  }
  let last = -1;
  laid.zones.push({ id: 'gauge', label: 'Wavelength', x: x - 6, y, w: w + 22, h, act: () => {}, slide: (_x, v) => { const to = umAt(1 - v); if (Math.abs(1 - v - last) < .002) return; last = 1 - v; e.sweep(Math.log(to / e.session.obs.bandWavelengthsUm[1])); m.stirred(); } });
  e.missing().slice(0, 2).forEach((t, i) => d.textEnd(fit(t, f.right - 12), f.right, y + h + 6 + i * 11, AMBER));
}

// ---------------------------------------------------------------- camera

/** What stands for each value beside the viewfinder. */
const SMALL: Record<string, Icon> = { device: 'small-body', program: 'small-exposure', displayGainMult: 'small-exposure', exposureTimeSec: 'small-clock', filmSeconds: 'small-clock', apertureDiameterM: 'small-lens', filmAperture: 'small-lens', focalLength_mm: 'small-lens', digitalZoom: 'small-lens', iso: 'small-film' };
/** The viewfinder of D02: values in a column at the left, corners at the edge of the picture, brackets in the middle with what the exposure is. */
function finder(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const c = m.taking ? GREEN : WHITE, X1 = f.W - 13, Y1 = f.H - 13;
  for (const [x, y, a, b] of [[X1, 12, -1, 1], [12, Y1, 1, -1], [X1, Y1, -1, -1]] as const) { d.line(x, y, x + 10 * a, y, c); d.line(x, y, x, y + 10 * b, c); }
  const mx = Math.round(f.W / 2), my = Math.round(f.H / 2);
  for (const a of [-1, 1]) for (const b of [-1, 1]) { d.line(mx + a * 24, my + b * 17, mx + a * 17, my + b * 17, c); d.line(mx + a * 24, my + b * 17, mx + a * 24, my + b * 10, c); }
  if (m.exposure) d.textMid(fit(m.exposure, f.W - 20), mx, my + 24, c);
  const rows = m.quick(), left = f.narrow ? 8 : 25, foot = f.narrow ? f.bottom : f.H - 44, high = rows.length * ROW, top = Math.max(26, Math.min(f.narrow ? my + 40 : my - 5, foot - high)), most = Math.min(150, f.W - left - 26);
  rows.forEach((r, i) => {
    const y = top + i * ROW, on = i === m.quickRow, icon = SMALL[r.id], x = left + 19;
    if (y > foot - 9) return;
    if (icon) d.icon(icon, left, y - 2);
    const text = fit(icon ? r.text ?? r.name : r.name + (r.text ? ' ' + r.text : ''), most - (r.share !== undefined ? METER + 10 : 0)), w = measure(text);
    if (on) { d.rect(x - 3, y - 2, w + 6, 12, WHITE); d.text(text, x, y, BLACK); } else d.text(text, x, y);
    laid.zones.push({ id: 'quick-' + r.id, label: r.name + (r.text ? ', ' + r.text : ''), x: left - 3, y: y - 5, w: w + 26, h: ROW - 1, on, act: () => { const again = m.quickRow === i; m.chooseQuick(i); if (r.id === 'all' || again && r.run) r.run!(); } });
    // The slider stands beside the lit value only: the others are read, not turned.
    if (on && r.share !== undefined) {
      const at = x + w + 10;
      meter(d, at, y, r.share, false);
      if (r.set) laid.zones.push({ id: 'meter-' + r.id, label: r.name + ' from least to most', x: at - 2, y: y - 5, w: METER + 4, h: ROW - 1, act: () => {}, slide: (sx, _y, again) => { r.set!(Math.min(1, Math.max(0, (sx * (METER + 4) - 4) / (METER - 4))), again); m.stirred(); } });
    }
  });
}

// ---------------------------------------------------------------- look and marks

/** Name and the few facts, all beginning at one line. */
function facts(d: Dots, e: Engine, f: Frame, further: boolean) {
  const lines = [e.name(), ...e.facts(), ...(further ? e.further() : [])].map(t => fit(t, f.edge - 10)), x = Math.min(f.edge - Math.max(...lines.map(t => measure(t))), f.W - 165);
  lines.forEach((t, i) => d.text(t, Math.max(6, x), f.top + i * 12, i ? WHITE : GREEN));
}
const toDots = (d: Dots, e: Engine, p: readonly number[]): [number, number] => { const c = e.session.camera; return [p[0]! * d.w / c.width, p[1]! * d.h / c.height]; };
/** Green corners round what is meant. */
function brackets(d: Dots, x: number, y: number, w: number, h: number, arm: number) {
  for (const a of [-1, 1]) for (const b of [-1, 1]) { d.line(x + a * w, y + b * h, x + a * (w - arm), y + b * h, GREEN); d.line(x + a * w, y + b * h, x + a * w, y + b * (h - arm), GREEN); }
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
function corners(d: Dots, e: Engine) {
  const n = e.nearest(), named = n && e.name() !== 'Two suns' ? e.project(n.position) : null, s = named ? Math.min(d.h * .42, e.size(n!.id) * d.h + 6) : d.h * .3, [x, y] = named ? toDots(d, e, named) : [d.w / 2, d.h / 2];
  brackets(d, x, y, s, s, 8);
}
function marks(d: Dots, m: Digicam, e: Engine, f: Frame) {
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
/** The ball chosen by a click: its brackets, name, distance, and Go. */
function chosen(d: Dots, m: Digicam, e: Engine, laid: Laid) {
  const t = m.aimed(); if (!t) return;
  const [x, y] = toDots(d, e, t.at!), s = Math.min(d.h * .4, Math.max(11, e.size(t.id) * d.h + 5)), far = say.length(t.distance), w = Math.max(measure(t.name), measure(far)) + 4;
  brackets(d, x, y, s, s * .8, Math.min(7, s * .5));
  // Beside it, on the side where there is room.
  const X = Math.round(x + s + 6 + w < d.w - 4 ? x + s + 6 : Math.max(4, x - s - 6 - w)), Y = Math.round(Math.min(d.h - 40, Math.max(4, y - s * .8)));
  d.text(t.name, X, Y, GREEN); d.text(far, X, Y + 11); d.icon('tri-set', X, Y + 25, GREEN); d.text('Go', X + 8, Y + 23, GREEN);
  const z: Zone = { id: 'aim-go', label: 'Go to ' + t.name, x: X - 3, y: Y + 18, w: measure('Go') + 14, h: 17, act: () => m.goAim() }; laid.zones.push(z); laid.areas.push(room(z));
}
/** [sky, sky at the rim, lines in it, ground, ground at the rim, lines in it]. The second set is the brighter ball. */
const BALLS = [['#1b2730', '#131c23', '#8fa3ad', '#6b5442', '#4c3b2e', '#c9b39d'], ['#2c7bc8', '#1f5896', '#a1ccfa', '#865735', '#5e3b22', '#d2ad92']].map(s => s.map(c => ink(c)));
/** Above the wheel, on its axis. Up is away from the ground, or from the galaxy's plane. Sizes and colours: D02-pages, P01 Flight c and g. */
function ball(d: Dots, m: Digicam, e: Engine, f: Frame, r: readonly V3[], v: V3) {
  const R = 21.6, C = 22, x0 = f.cx, y0 = f.cy - (f.narrow ? 112 : 85), up = e.up(), pole: V3 = [0, 0, 1], [sky, skyRim, skyLine, ground, groundRim, groundLine] = BALLS[m.settings.marks - 2]! as [number, number, number, number, number, number];
  // The words of Look come down to here in a low window.
  if (y0 - 38 < (m.looking ? f.top + 12 * (e.facts().length + (m.further ? e.further().length : 0) + 1) + 4 : 2)) return;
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
function ruler(d: Dots, m: Digicam, e: Engine, f: Frame, laid: Laid) {
  const M = m.measure!, [x, y] = toDots(d, e, M.at), p = M.points.map(q => { const s = e.project(q); return s && toDots(d, e, s); });
  d.line(x - 8, y, x - 3, y, WHITE); d.line(x + 3, y, x + 8, y, WHITE); d.line(x, y - 8, x, y - 3, WHITE); d.line(x, y + 3, x, y + 8, WHITE);
  if (m.awake) {
    d.textEnd(fit(e.name(), f.right - 10), f.right, f.top - 40);
    tabRow(d, MEASURES, M.kind, false, f.top - 20, 'measure', f, Math.min(250, f.right - 8), laid.zones, (by, to) => m.measureBy(to ?? M.kind + by));
  }
  if (p[0] && p[1]) d.line(...p[0], ...p[1], GREEN);
  // On the side that the line leans away from.
  if (M.kind === 1 && p[0] && p[1]) d.text(say.length(e.span(M.points[0]!, M.points[1]!)), Math.round((p[0][0] + p[1][0]) / 2) + 6, Math.round((p[0][1] + p[1][1]) / 2) + ((p[1][0] - p[0][0]) * (p[1][1] - p[0][1]) > 0 ? -13 : 5), GREEN);
  if (M.kind === 2 && p[0] && p[1] && p[2]) {
    d.line(...p[1], ...p[2], GREEN);
    // The angle is that of the places in space; the arc is where it stands in the picture.
    const [a, b, c] = M.points as [V3, V3, V3], u = a.map((v, i) => v - b[i]!) as V3, w = c.map((v, i) => v - b[i]!) as V3, n = len(u) * len(w);
    const from = Math.atan2(p[0][1] - p[1][1], p[0][0] - p[1][0]); let turn = Math.atan2(p[2][1] - p[1][1], p[2][0] - p[1][0]) - from; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    const R = Math.min(26, .6 * Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]), .6 * Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1])), on = (k: number, r = R): [number, number] => [p[1]![0] + r * Math.cos(from + turn * k), p[1]![1] + r * Math.sin(from + turn * k)];
    for (let k = 0; k < 12; k++) d.line(...on(k / 12), ...on((k + 1) / 12), GREEN);
    if (n > 0) { const q = on(.5, Math.abs(turn) < 1 ? -14 : R + 13); d.textMid(say.value(Math.acos(Math.min(1, Math.max(-1, dot(u, w) / n))) * 180 / Math.PI) + '°', q[0], q[1] - 3, GREEN); }
  }
  for (const s of p) if (s) { d.rect(s[0] - 2, s[1] - 2, 5, 5, BLACK); d.frame(s[0] - 2, s[1] - 2, 5, 5, GREEN); }
  if (!M.kind) e.sizes().forEach(([name, value], i) => { const Y = f.top + i * 14; if (Y > f.bottom - 10) return; const X = d.textEnd(value, f.right, Y); d.textEnd(name, X - 5, Y, GREY); });
  // In a low window the bottom line comes this far to the left.
  scaleBar(d, e, 10, d.h - (!f.narrow && d.h < 330 ? 48 : 24));
}
const NICE = [1, 2, 5];
/** A round length no longer than `most` dots at the distance looked at. */
function scaleBar(d: Dots, e: Engine, x: number, y: number) {
  const each = e.perPixel() * e.session.camera.height / d.h;
  if (!(each > 0) || !Number.isFinite(each)) return;
  const LY = 9.4607304725808e15, u = each * 80 > .5 * LY ? LY : each * 80 > 3e10 ? 149597870700 : each * 80 > 1000 ? 1000 : 1, most = each * 80 / u, ten = 10 ** Math.floor(Math.log10(most)), n = [...NICE].reverse().find(k => k * ten <= most)! * ten, w = Math.round(n * u / each);
  d.rect(x, y + 4, w, 1, WHITE); d.rect(x, y, 1, 5, WHITE); d.rect(x + w, y, 1, 5, WHITE);
  d.text(say.length(n * u), x + w + 6, y - 1);
}

// ---------------------------------------------------------------- the map

function chart(d: Dots, m: Digicam, e: Engine, f: Frame) {
  const shown = e.trip ? 0 : 1, at = (p: V3) => { const s = e.project(p); return s && toDots(d, e, s); };
  const taken: Box[] = [], name = (text: string, x: number, y: number, c = WHITE) => { const w = measure(text), b = { x: x + 7, y: y - 4, w, h: 10 }; if (b.x + w > d.w - 4) b.x = x - 7 - w; if (b.x < 2 || b.y < 2 || b.y > d.h - 12 || taken.some(t => t.x < b.x + b.w + 3 && b.x < t.x + t.w + 3 && t.y < b.y + b.h && b.y < t.y + t.h)) return; taken.push(b); d.text(text, b.x, b.y, c); };
  const loop = (p: (a: number) => V3, c: number, gap = 2) => { let last: [number, number] | null = null; for (let i = 0; i <= 96; i++) { const s = at(p(i / 96 * 2 * Math.PI)); if (s && last && Math.hypot(s[0] - last[0], s[1] - last[1]) < d.w) d.line(...last, ...s, c, gap); last = s; } };
  if (shown) {
    const you = e.you(), mark = you && at(you);
    if (mark) { d.icon('cross', Math.round(mark[0]) - 2, Math.round(mark[1]) - 2, GREEN); name('You', ...mark, GREEN); }
    for (const [label, r] of e.rings()) { loop(a => r(a), FAINT, 3); const s = at(r(.6)); if (s) name(label, ...s, GREY); }
    if (e.system) {
      const b = e.mapStep === 0 ? e.globe() : null;
      if (b) for (const line of b.lines) { let last: [number, number] | null = null; for (const p of line.points) { const s = b.sees(p) ? at(p) : null; if (s && last) d.line(...last, ...s, line.main ? GREY : FAINT, line.main ? 0 : 2); last = s; } if (line.name) { const q = line.points.find(p => b.sees(p)), s = q && at(q); if (s) name(line.name, ...s, GREY); } }
      for (const t of e.targets()) {
        const s = t.at && toDots(d, e, t.at);
        if (!s) continue;
        const on = m.mapPick?.id === t.id, c = on ? GREEN : WHITE;
        if (e.size(t.id) * d.h < 10) { if (t.kind === 'Star') { d.rect(s[0] - 1, s[1] - 1, 3, 3, c); d.line(s[0] - 4, s[1], s[0] + 4, s[1], c); d.line(s[0], s[1] - 4, s[0], s[1] + 4, c); } else d.ring(s[0], s[1], t.kind === 'Moon' ? 2 : 4, c); }
        name(t.name, ...s, c);
      }
    } else {
      const s = at([0, 0, 0]);
      if (s) { d.ring(s[0], s[1], 4, WHITE); name(e.name(), ...s); }
      if (e.sun) { const q = at(e.sun); if (q) { d.rect(q[0] - 1, q[1] - 1, 3, 3, WHITE); name('Sun', ...q); } }
    }
    for (const p of m.pictures.slice(0, 12)) { const q = e.whereWas(p), s = q && at(q); if (s) { d.frame(Math.round(s[0]) - 3, Math.round(s[1]) - 2, 7, 5, WHITE); name(p.name, ...s, GREY); } }
    if (m.mapPick?.at) { const s = at(m.mapPick.at); if (s) { d.ring(s[0], s[1], 5, GREEN); d.dot(s[0], s[1], GREEN); } }
    scaleBar(d, e, 10, d.h - 24);
  }
  const p = m.mapPick;
  if (p) { d.textEnd(p.name, f.edge, f.top); d.textEnd(p.id && p.distance < .01 * e.sphere(p.id)!.radiusM ? 'Here' : say.length(p.distance) + ' from you', f.edge, f.top + 13, GREY); }
}

// ---------------------------------------------------------------- faults and long runs

function fault(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const x = f.W - 10, words = m.fault!.text.split(' '), lines: string[] = [''];
  for (const w of words) { const t = (lines.at(-1) + ' ' + w).trim(); if (measure(t) > Math.min(230, f.W - 20) && lines.length < 6) lines.push(w); else lines[lines.length - 1] = t; }
  const y = f.H - 34 - lines.length * 12;
  lines.forEach((t, i) => d.textEnd(fit(t, f.W - 20), x, y + i * 12, AMBER));
  if (m.fault!.retry) { const again = m.fault!.label ?? 'Try again', w = measure(again); d.rect(x - w - 4, f.H - 26, w + 8, 13, WHITE); d.text(again, x - w, f.H - 23, BLACK); laid.zones.push({ id: 'retry', label: again, x: x - w - 6, y: f.H - 30, w: w + 12, h: 20, act: () => m.fault?.retry?.() }); }
  laid.said = m.fault!.text;
}
/** The first screen: the mark and the bar, nothing else. A file that fails has a word and a button under them. */
function opens(d: Dots, m: Digicam, laid: Laid) {
  const b = m.wait.bar, w = 90, x = Math.round((d.w - w) / 2), y = Math.round(d.h / 2);
  d.icon('orbit', Math.round(d.w / 2) - 7, y - 22);
  d.frame(x, y + 4, w, 6, WHITE); d.rect(x + 2, y + 6, Math.round((w - 4) * (b?.share ?? 0)), 2, GREEN);
  laid.said = b?.failed ? b.failed.file + ' did not load' : b?.word ?? '';
  if (!b?.failed) return;
  const full = b.failed.file + ' did not load', text = measure(full) > d.w - 16 ? 'A file did not load' : full, again = measure('Retry'), X = Math.round((d.w - again) / 2);
  d.textMid(text, d.w / 2, y + 22, AMBER); d.rect(X - 4, y + 35, again + 8, 13, WHITE); d.text('Retry', X, y + 38, BLACK);
  laid.zones.push({ id: 'retry-file', label: 'Retry', x: X - 6, y: y + 32, w: again + 12, h: 19, act: b.failed.retry });
}
/** A file that failed after the start: beside the sign at rest, under the bottom line otherwise. */
function missed(d: Dots, m: Digicam, failed: NonNullable<Bar['failed']>, f: Frame, laid: Laid) {
  const rest = !m.awake, left = !rest && f.narrow, right = rest ? f.cx - 16 : f.cx - 66, y = rest ? f.cy - 3 + (m.told ? 14 : 0) : f.H - 14, again = measure('Retry');
  const full = failed.file + ' did not load', text = measure(full) > (left ? f.cx - 66 : right - again - 14) ? 'A file did not load' : full, at = left ? 8 : right - again - 10 - measure(text), X = left ? 12 : right - again;
  d.text(text, at, left ? y - 15 : y, AMBER); d.rect(X - 4, y - 3, again + 8, 13, WHITE); d.text('Retry', X, y, BLACK);
  laid.zones.push({ id: 'retry-file', label: 'Retry', x: X - 6, y: y - 6, w: again + 12, h: 19, act: failed.retry });
}
function running(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const r = m.running!, w = Math.min(200, f.W - 20), x = f.W - 10 - w, y = f.H - 34;
  d.textEnd(fit(r.text, w), f.W - 10, y - 12); d.frame(x, y, w, 5, WHITE); d.rect(x + 1, y + 1, Math.round((w - 2) * r.share), 3, GREEN);
  const s = measure('Stop'); d.text('Stop', f.W - 10 - s, y + 11);
  laid.zones.push({ id: 'stop', label: 'Stop', x: f.W - 16 - s, y: y + 5, w: s + 12, h: 18, act: r.stop });
  laid.said = r.text;
}

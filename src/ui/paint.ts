/** Draws the interface into its field of dots and lists what can be pressed, where. Everything in dots; the same for tests and browsers. */
import { ICONS, type Icon } from './dots';
import type { ActionId } from '../controls/actions';
import { AMBER, BLACK, DIM, FAINT, GREEN, GREY, WHITE, fit, measure, type Box, type Dots } from './screen';
import { MODES, type Digicam, type Dir } from './digicam';
import type { Row } from './rows';
import type { Bar } from './wait';
import { HEAD, ROW, WHEEL, frameOf, inside, type Frame } from './form';
import { sheetOf } from './sheet';

export interface Zone extends Box {
  id: string; label: string; act: () => void;
  /** Chosen, switched on. */ on?: boolean;
  /** Dragged or clicked along its length: 0 to 1 across, 0 to 1 down. */ slide?: (x: number, y: number, again: boolean) => void; /** A handle in the scene: the hand may go beyond it. */ loose?: true;
  /** Told where the pointer is over it, shares of its size, and null when it has gone. */ over?: (x: number | null, y?: number) => void; /** Pressed at a place of it. */ at?: (x: number, y: number, finger: boolean) => void;
  /** A field to type in. */ field?: { text: string; hint: string };
  /** Told when a slide is let go. */ done?: () => void;
  /** The wheel of a mouse over it, in its own amounts. */ turn?: (delta: number) => void;
  /** Where its value stands now, shares across and down: a finger that takes hold of it anywhere moves it from there. */ now?: readonly [number | null, number | null];
  /** A finger has rested on it for half a second: this instead of its press. */ held?: () => void;
  /** Held down and let go. */ hold?: (on: boolean) => void;
  /** While it slides, the rest of its sheet is out of the way. */ folds?: true;
}
interface Walked extends Box { walk: (by: number) => void }
export interface Laid { /** Rows of tabs. */ bars?: Walked[]; /** Where the interface stands: what a hand begins here is never the scene's. */ areas: Box[]; zones: Zone[]; list: Box | null; /** Lines in view, and all there are. */ fits?: number; count?: number; /** The sheet, and the strip by which it is drawn. */ sheet?: ReturnType<typeof sheetOf>; /** Strips of a sheet that a finger slides sideways; told how far, in dots. */ pulls?: { box: Box; by: (dx: number) => void }[]; /** Middle of a wheel that a thumb turns. */ wheel?: [number, number]; /** What a screen reader is told. */ said: string }

const RING = 40;
export { frameOf, ROW, type Frame } from './form';

export function paint(d: Dots, m: Digicam): Laid {
  d.clear(); d.pale = !!m.engine?.pale;
  const laid: Laid = { zones: [], areas: [], list: null, said: '' }, menu = m.menu?.shown ? m.menu : null, plain = frameOf(d.w, d.h, m.hold, m.page), f = menu ? menu.frame(plain) : plain, e = m.engine;
  if (m.opening && !m.fault) { opens(d, m, laid); d.finish(); return laid; }
  if (m.running) { running(d, m, f, laid); d.finish(); return laid; }
  if (m.fault) { fault(d, m, f, laid); d.finish(); return laid; }
  if (m.hidden) { const k = m.sign('hide'), end = f.line.to, y = f.line.y, w = measure('Show') + (k ? measure(k) + 10 : 0); if (m.said) { if (k) cap(d, k, end - w, y - 2); d.textEnd('Show', end, y); } laid.zones.push({ id: 'show', label: 'Show the interface', x: end - w - 6, y: y - 8, w: w + 12, h: 24, act: () => m.act('hide') }); d.finish(); return laid; }
  if (menu && m.page && menu.draw(d, f, laid)) { d.finish(); return laid; }
  if (e) {
    if (e.mapped) e.chart(d, m, e, f);
    else { if (m.settings.marks && (m.awake || !m.settings.hiding[4]) && (e.trip || m.mode === 'fly' || m.mode === 'walk' || m.mode === 'orbit' && e.system) && !m.page) e.lays.marks(d, m, e, f); if (m.corners && !m.page) e.lays.corners(d, e); }
    if (m.measure) m.rule!.draw(d, e, f, laid);
    if (m.page?.id === 'body' || m.page?.id === 'edit') m.changes!.draw(d, e, laid);
    if (m.awake && m.mode === 'camera' && (!m.page || m.page.id === 'quick') && !m.measure && !m.fresh && !e.mapped || m.page?.id === 'quick' && !e.mapped) m.camera!.draw(d, f, laid);
    if (m.awake && m.mode === 'light' && !m.page && !m.measure && !e.mapped) e.lays.gauge(d, m, e, f, laid);
    if (m.awake && m.mode === 'time' && !m.page && !m.measure && !e.mapped && e.time().kind !== 'none' && !m.observe!.on && !m.day!.draw(d, f, laid)) {
      const t = e.time(), w = measure(t.text); d.textEnd(t.text, f.edge, f.top, t.playing ? GREEN : WHITE);
      if (t.kind === 'system') { const z: Zone = { id: 'date', label: 'Date', x: f.edge - w - 4, y: f.top - 5, w: w + 8, h: 17, act: () => m.open('date') }; laid.zones.push(z); laid.areas.push(room(z)); }
    }
    if (m.page?.id === 'find' && !e.mapped) m.search!.mark(d, e, f);
    if (m.awake && e.riden && !m.page) m.journey!.riding(d, e, f);
    if (m.awake) m.observe!.draw(d, f, laid);
    if (m.looking) m.facts!.draw(d, e, f, laid);
    if (m.beginning) e.lays.firstKeys(d, m, f); else if (!m.page && !m.measure && !e.mapped) e.lays.says(d, e, f);
    if (m.awake && !m.page && e.laidMap && !e.mapped && f.form !== 'upright') m.worlds!.key(d, f);
  }
  if (e && m.awake) m.facts!.chosen(d, e, laid);
  const begun = laid.zones.length;
  if (e && m.fresh && m.awake && (!m.page || m.page.id === 'edit') && !e.mapped) e.lays.fresh(d, m, f, laid);
  const listed = laid.zones.length;
  if (m.page && ['picture', 'share', 'when'].includes(m.page.id)) {
    for (const [X, Y, a, b] of [[12, 12, 1, 1], [f.W - 13, 12, -1, 1], [12, f.H - 13, 1, -1], [f.W - 13, f.H - 13, -1, -1]] as const) { d.line(X, Y, X + 10 * a, Y, WHITE); d.line(X, Y, X, Y + 10 * b, WHITE); }
    // The sign that the place is inside.
    if (m.placeInside && m.page.id !== 'when') { d.frame(25, 23, 13, 13, GREEN); d.rect(30, 25, 3, 1, GREEN); d.rect(29, 26, 5, 3, GREEN); d.rect(31, 27, 1, 1, BLACK); d.rect(30, 29, 3, 2, GREEN); d.rect(31, 31, 1, 2, GREEN); }
  }
  if (m.page?.id === 'leaf') m.guide!.draw(d, f, laid);
  else if (m.page?.id === 'maps') m.worlds!.draw(d, f, laid);
  else if (m.page && !['strip', 'quick', 'films', 'devices'].includes(m.page.id) && !e?.mapped && !m.lettered(f.W, f.H)) {
    if (f.sheet) headOf(d, m, f, laid);
    list(d, m, f, laid);
    // From the title to the last line, as wide as the lines may get.
    const own = laid.zones.slice(listed), { x, w } = laid.list!, end = Math.max(f.top + 12, ...own.map(z => z.y + z.h));
    if (!f.sheet) laid.areas.push(room({ x, y: f.top - 44, w, h: end - f.top + 44 }), ...own.filter(z => z.x < x).map(room));
  } else if (begun) laid.areas.push(room(round(laid.zones.slice(0, begun))));
  if (e && m.page?.id === 'gear' && !e.mapped) m.camera!.under(d, f, laid);
  if (e && m.camera?.list.on && !e.mapped) m.camera.list.draw(d, f, laid);
  if (e) m.photos?.draw(d, e, f, laid);
  const wheels = laid.zones.length;
  // A slider in the hand has the picture to itself.
  const alone = !!e && !e.mapped && !!m.camera?.alone(f);
  if (!menu && !f.sheet && !alone && !m.camera?.ownFoot(f)) { (f.form === 'wide' ? wheel : thumbWheel)(d, m, f, laid); if (laid.zones.length > wheels) laid.areas.push(room(round(laid.zones.slice(wheels)))); }
  if (m.stick) thumbRing(d, m); else if (!alone) bottom(d, m, e && m.camera?.ownFoot(f) ? { ...f, line: { y: f.H - f.inset.b - 18, from: Math.max(10, f.inset.l), to: f.W - Math.max(10, f.inset.r) } } : f, laid);
  const bar = m.wait.bar; if (bar?.failed) missed(d, m, bar.failed, f, laid);
  laid.said = [m.told?.text, bar?.failed && bar.failed.file + ' did not load', ...m.state()].filter(Boolean).join(', ');
  d.finish();
  return laid;
}

/** A key in its outline; returns its width. */
export function cap(d: Dots, name: string, x: number, y: number, c = GREEN): number {
  const w = measure(name) + 6;
  d.rect(x + 1, y + 1, w - 2, 9, BLACK); d.frame(x, y, w, 11, c); d.text(name, x + 3, y + 2, c);
  return w;
}
/** How wide a line's value is drawn. */
const valueWidth = (r: Row) => r.caps?.length ? r.caps.reduce((w, k) => w + measure(k) + 8, -2) : measure(r.text ?? '');
/** Ten squares and a mark; hollow where the value stood before it was changed. */
export function meter(d: Dots, x: number, y: number, share: number, held: boolean, was?: number, long = METER) {
  const at = (s: number) => x + Math.round(s * (long - 4));
  for (let k = 0; k < long; k += 4) d.rect(x + k, y + 5, 2, 2, held ? DIM : WHITE);
  if (was !== undefined) { d.rect(at(was) - 1, y, 5, 7, BLACK); d.frame(at(was), y, 4, 7, WHITE); }
  d.rect(at(share), y, 3, 7, held ? DIM : was !== undefined ? GREEN : WHITE);
}

// ---------------------------------------------------------------- the wheel

/** Round all of these. */
function round(l: readonly Box[]): Box { const x = Math.min(...l.map(b => b.x)), y = Math.min(...l.map(b => b.y)); return { x, y, w: Math.max(...l.map(b => b.x + b.w)) - x, h: Math.max(...l.map(b => b.y + b.h)) - y }; }
/** With the margin a hand needs. */
export const room = (b: Box): Box => ({ x: b.x - 6, y: b.y - 6, w: b.w + 12, h: b.h + 12 });
/** Over an opened picture, in the map and in Find only the present mode stays. */
const covered = (m: Digicam, f: Frame) => !!m.fault || !m.ring && (['picture', 'share', 'when', 'strip', 'find', 'edit', 'body', 'settings', 'devices', 'parts', 'gear', 'quick', 'camera', 'films', 'places', 'leaf', 'maps', 'colours', 'keys', 'date'].includes(m.page?.id ?? '') || !!m.measure || m.looking || !!m.photos?.alone || m.mode === 'camera' && !!m.fresh || m.beginning && !m.quiet && f.form === 'wide' || !!m.engine?.mapped && !m.page);
const shut = (m: Digicam, id: string) => { const e = m.engine; return !e && id !== 'settings' || id === 'walk' && !!e && !e.system || id === 'time' && !!e && e.time().kind === 'none'; };
const signOf = (m: Digicam, id: Icon, letters: boolean): Icon => m.page?.id === 'find' ? 'find' : m.measure ? 'measure' : { edit: 'make', body: 'make', settings: 'settings', keys: letters ? id : 'settings', gear: 'camera', quick: 'camera', camera: 'camera', films: 'camera', devices: 'camera', parts: 'camera', colours: 'light', date: 'time' }[m.page?.id as 'edit'] as Icon | undefined ?? id;
function wheel(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const letters = m.lettered(f.W, f.H), signs: { id: ActionId; x: number; y: number }[] = [];
  const { cx, cy } = f, at = Math.max(0, MODES.findIndex(x => x[0] === m.mode)), z = laid.zones;
  if (!m.awake) { if (!m.settings.hiding[3] && m.settings.hiding[0] !== 2) d.icon('orbit', cx - 7, cy - 7); z.push({ id: 'wake', label: 'Open the interface', x: cx - 18, y: cy - 18, w: 36, h: 36, act: () => m.wake() }); return; }
  const opened = covered(m, f), lit = (m.ring || letters) && !m.fault, e = m.engine;
  MODES.forEach(([id, name], i) => {
    const k = (i - at + 8) % 8, a = (k / 8) * 2 * Math.PI, x = Math.round(cx + RING * Math.sin(a)), y = Math.round(cy - RING * Math.cos(a)), on = !k;
    const off = shut(m, id);
    if (on) { const shown = signOf(m, id, letters); d.rect(x - 8, y - 8, 17, 17, WHITE); d.rows(ICONS[shown], x - 7, y - 7, BLACK); d.icon('tri-down', x - 2, y - 14); }
    else if (lit) d.icon(id, x - 7, y - 7, off ? FAINT : WHITE);
    if (letters) signs.push({ id, x, y });
    if (on || lit) z.push({ id: 'mode-' + id, label: name, x: x - 11, y: y - 11, w: 22, h: 22, on, act: () => m.turn(id) });
  });
  const duty = m.duty();
  for (const [dir, x, y, name] of [['left', -19, 0, 'Left'], ['right', 19, 0, 'Right'], ['up', 0, -19, 'Up'], ['down', 0, 19, 'Down'], ['set', 0, 0, 'Middle']] as const) {
    const can = !!duty[dir][1], c = m.lit === dir || dir === 'set' && can && /^(Go|Turn|Find|Make|Place|Retry)$/.test(duty.set[0]) ? m.lit !== dir && m.changes?.adder.bad ? AMBER : GREEN : can ? WHITE : FAINT;
    if (dir === 'set') d.icon('tri-set', cx - 2, cy - 2, c); else d.icon(('arm-' + dir) as Icon, cx + x - 4, cy + y - 4, c);
    z.push({ id: 'pad-' + dir, label: duty[dir][0] || name, x: cx + x - 9, y: cy + y - 9, w: 18, h: 18, act: () => m.press(dir) });
  }
  if (letters) return e!.lays.letters(d, m, f, signs);
  if (!e || opened && !e.mapped) return;
  // Measure and Map stand outside the wheel.
  const out: [ActionId, Icon, string, boolean][] = [['map', 'map', 'Map', e.mapped], ['measure', 'measure', 'Measure', !!m.measure], ['find', 'find', 'Find', m.page?.id === 'find'], ['places', 'places', 'Places', m.page?.id === 'places']];
  const x = cx - 58;
  if (lit || e.mapped || m.measure) out.slice(0, opened ? 1 : 2).forEach(([id, icon, name, on], i) => {
    const y = cy - 48 + i * 24;
    if (on) { d.rect(x - 8, y - 8, 17, 17, WHITE); d.rows(ICONS[icon], x - 7, y - 7, BLACK); } else d.icon(icon, x - 7, y - 7);
    z.push({ id: 'tool-' + id, label: name, x: x - 10, y: y - 10, w: 20, h: 20, on, act: () => m.act(id) });
  });
  // Without keys Find and Places stand there too.
  if (lit && m.hand === 'touch' && !opened) for (const [i, [id, icon, name, on]] of out.slice(2).entries()) {
    const y = cy - 48 + i * 24, X = x - 24;
    if (on) { d.rect(X - 8, y - 8, 17, 17, WHITE); d.rows(ICONS[icon], X - 7, y - 7, BLACK); } else d.icon(icon, X - 7, y - 7);
    z.push({ id: 'tool-' + id, label: name, x: X - 10, y: y - 10, w: 20, h: 20, on, act: () => m.act(id) });
  }
}

const lampOf = (d: Dots, icon: Icon, x: number, y: number, on: boolean, c = WHITE) => { if (on) { d.rect(x - 8, y - 8, 17, 17, WHITE); d.rows(ICONS[icon], x - 7, y - 7, BLACK); } else d.icon(icon, x - 7, y - 7, c); };
/** Up, down and how fast, at the edge under the thumb that looks. */
function flying(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const F = f.finger, e = m.engine!, off = (F >> 1) + (f.form === 'low' ? 2 * WHEEL + 8 : 2), x = f.side === 'right' ? f.W - f.inset.r - off : f.inset.l + off, foot = f.bottom - 4, long = Math.min(54, foot - f.top - 2 * F - 8), y0 = foot - F - long - F, X = x - (F >> 1);
  for (const [k, y, name, slot] of [['up', y0, 'Up', 'rise:+'], ['down', foot - F, 'Down', 'rise:-']] as const) { const on = m.risen === slot; d.icon(('arm-' + k) as Icon, x - 4, y + (F >> 1) - 4, on ? GREEN : WHITE); laid.zones.push({ id: 'rise-' + k, label: name, x: X, y, w: F, h: F, act: () => {}, hold: on => { m.risen = on ? slot : null; m.hands.force(slot, on); m.touch(); } }); }
  if (long < 30) return;
  const top = y0 + F, at = Math.log(e.pace / .001) / Math.log(5e4), y = Math.round(top + 4 + (1 - Math.min(1, Math.max(0, at))) * (long - 8)); for (let k = 0; k <= long - 8; k += 4) d.rect(x - 1, top + 4 + k, 2, 2, GREY); d.rect(x - 5, y, 11, 3, WHITE);
  laid.zones.push({ id: 'speed', label: 'Speed', x: X, y: top, w: F, h: long, act: () => {}, now: [null, (y - top) / long], slide: (_x, sy) => { const to = .001 * 5e4 ** (1 - Math.min(1, Math.max(0, (sy * long - 4) / (long - 8)))); e.approach(Math.log(to / e.pace)); m.touch(); } });
}
/** The ring under the thumb that moves one, and where the thumb is on it. */
function thumbRing(d: Dots, m: Digicam) { const s = m.stick!, dx = s.x - s.x0, dy = s.y - s.y0, l = Math.max(1, Math.hypot(dx, dy) / s.reach); d.ring(s.x0, s.y0, s.reach, GREY); d.ring(s.x0 + dx / l, s.y0 + dy / l, 7, WHITE); }
/** Which mode lies under a thumb on the ring, by the way it points; null in the middle and outside. */
export function modeAt(m: Digicam, x: number, y: number): number | null { const r = Math.hypot(x, y); if (r < 20 || r > 1.6 * WHEEL) return null; const at = Math.max(0, MODES.findIndex(x => x[0] === m.mode)); return (Math.round(Math.atan2(x, -y) / (Math.PI / 4)) + at + 8) % 8; }
/**
 * The wheel of a phone: the same eight signs in the same places, each with the room a thumb needs, and its middle a button. No arrows: what they do is done with the fingers
 * on the picture, or stands as a word on the line. At the other side the things one takes up: picture, Find, Places, Map, Measure.
 */
function thumbWheel(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const { cx, cy, finger: F } = f, z = laid.zones, e = m.engine, h = F >> 1, at = Math.max(0, MODES.findIndex(x => x[0] === m.mode));
  if (!m.awake) { if (!m.settings.hiding[3] && m.settings.hiding[0] !== 2) d.icon('orbit', cx - 7, cy - 7); z.push({ id: 'wake', label: 'Open the interface', x: cx - 20, y: cy - 20, w: 40, h: 40, act: () => m.wake() }); return; }
  // The camera brings its own shutter and slider: beside them only its sign stays, in the corner away from the shutter, and opens the wheel.
  const bare = !!m.camera?.byTouch?.(f) && !m.ring; if (bare) { const X = f.side === 'right' ? f.inset.l + 6 + h : f.W - f.inset.r - 6 - h, Y = f.H - f.inset.b - h - 1; lampOf(d, 'camera', X, Y, true); z.push({ id: 'mode-camera', label: 'Modes', x: X - h, y: Y - h, w: F, h: F, on: true, act: () => m.ringUp() }); return; }
  if (e && !m.page && !m.measure && !e.mapped && m.mode === 'fly') flying(d, m, f, laid);
  if (m.stick) return;
  const opened = covered(m, f), lit = m.ring && !m.fault || m.aiming !== null; laid.wheel = [cx, cy];
  MODES.forEach(([id, name], i) => {
    const k = (i - at + 8) % 8, a = k / 8 * 2 * Math.PI, x = Math.round(cx + RING * Math.sin(a)), y = Math.round(cy - RING * Math.cos(a)), on = m.aiming === null ? !k : m.aiming === i; if (k && !lit) return;
    lampOf(d, on ? signOf(m, id, false) : id, x, y, on, shut(m, id) ? FAINT : WHITE); if (!k) d.icon('tri-down', x - 2, y - 14);
    z.push({ id: 'mode-' + id, label: name, x: x - h, y: y - h, w: F, h: F, on: !k, act: () => m.turn(id) });
  });
  const set = m.duty().set; if (set[1]) { const c = m.lit === 'set' ? GREEN : WHITE; d.ring(cx, cy, 11, c); d.icon('tri-set', cx - 2, cy - 2, c); z.push({ id: 'pad-set', label: set[0] || 'Middle', x: cx - 15, y: cy - 15, w: 31, h: 31, act: () => m.press('set') }); }
  if (!e || opened && !e.mapped) return;
  const near = f.side === 'right', tools: [ActionId, Icon, string, boolean][] = [['find', 'find', 'Find', false], ['places', 'places', 'Places', false], ['map', 'map', 'Map', e.mapped], ['shutter', 'camera', 'Take picture', false], ['measure', 'measure', 'Measure', !!m.measure]];
  if (lit || e.mapped || m.measure) for (const [i, [id, icon, name, on]] of tools.entries()) {
    if (opened && !on) continue;
    const col = i % 3, x = near ? f.inset.l + 6 + h + col * F : f.W - f.inset.r - 6 - h - col * F, y = cy + (i < 3 ? -h : h + 1) + 14;
    if (id === 'shutter') { d.ring(x, y, 8, WHITE); for (let r = 0; r < 5; r += .5) d.ring(x, y, r, WHITE); } else lampOf(d, icon, x, y, on);
    z.push({ id: 'tool-' + id, label: name, x: x - h, y: y - h, w: F, h: F, on, act: () => m.act(id) });
  }
}

// ---------------------------------------------------------------- the bottom line

/** What the fingers do on the picture itself, or a sign beside the wheel says, needs no word on a phone. */
const BY_HAND = new Set(['Turn', 'Faster', 'Slower', 'Look up', 'Look down', 'Shorter', 'Longer', 'Map']);
function bottom(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const touch = f.form !== 'wide', edge = f.line.to, y = f.line.y, e = m.engine;
  type Bit = { w: number; draw: (x: number, y: number) => void; zone?: Omit<Zone, 'x' | 'y' | 'w' | 'h'> };
  const bits: Bit[] = [], words = (text: string, c: number): Bit => ({ w: measure(text), draw: (x, y) => { d.text(text, x, y, c); } });
  const key = (id: ActionId, text: string, sign?: string): Bit => {
    const name = sign ?? m.sign(id), touch = m.hand === 'touch' || !name, w = (touch ? 0 : measure(name) + 10) + measure(text);
    return { w, draw: (x, y) => { if (!touch) x += cap(d, name, x, y - 2) + 4; d.text(text, x, y); }, zone: { id: 'line-' + id + (sign ?? ''), label: text, act: () => sign ? void m.esc() : m.act(id) } };
  };
  if (!m.awake && !m.fault) {
    if (m.told) { const t = m.told; d.textEnd(t.text, f.cx - 16, f.cy - 3, t.colour === 'green' ? GREEN : t.colour === 'amber' ? AMBER : WHITE); }
    else if (e?.preparing && !m.wait.bar) d.textEnd('Preparing', f.cx - 16, f.cy - 3);
    else if (!e && m.starting && !m.wait.bar) d.textEnd(m.starting, f.cx - 16, f.cy - 3);
    return;
  }
  if (m.fault && !m.told) bits.push(words(m.fault.short ?? 'Graphics lost', AMBER));
  else if (!m.told && m.page?.id === 'strip' && m.pictures[m.page.row]?.missing) bits.push(words('Picture missing', AMBER));
  else if (m.question) bits.push(words(m.question, AMBER));
  else if (m.told) bits.push(words(m.told.text, m.told.colour === 'green' ? GREEN : m.told.colour === 'amber' ? AMBER : WHITE));
  else {
    const [a, b] = m.state();
    // At night the date itself opens its page.
    if (a && !(f.sheet && m.byFinger && !m.page?.chosen)) bits.push({ ...words(a, GREEN), ...m.mode === 'time' && m.observe?.on && !m.page ? { zone: { id: 'date', label: 'Date', act: () => m.open('date') } } : {} });
    if (b && !f.sheet) bits.push(words(b, e?.trip || e?.mapped ? WHITE : GREY));
  }
  const alone = !!m.photos?.alone || m.mode === 'camera' && !!m.fresh && !m.page;
  if (m.fault || !m.quiet && !m.told && !(m.beginning && f.W >= 330 && f.H >= 330)) {
    const duty = m.duty();
    // A line of a list is pressed itself; words stay for what a press cannot do: a little less, a little more, a number typed.
    const r = m.page && m.rows()[m.page.row], turns = !!r && (r.share !== undefined || !!r.step && !r.run), by: Partial<Record<Dir, boolean>> | null = f.sheet && m.byFinger && laid.fits !== undefined ? { left: turns, right: turns, set: !!r?.type && !r.run } : null;
    // What was dropped has its Go beside it, and on the way there is only the moment one goes to.
    if (!(m.photos?.dropped || m.photos?.going)) for (const dir of (m.camera?.ownFoot(f) ? ['set'] : touch && m.page ? f.sheet ? ['left', 'right', 'set'] : ['left', 'right', 'up', 'down', 'set'] : ['left', 'right', 'up', 'down', 'set']) as Dir[]) {
      const [text, deed] = duty[dir];
      if (text && deed && !(touch && !m.page && BY_HAND.has(text)) && !(by && !by[dir])) bits.push({ w: 10 + measure(text), draw: (x, y) => { d.icon(('tri-' + dir) as Icon, x, y + 1, m.lit === dir ? GREEN : WHITE); d.text(text, x + 10, y, m.lit === dir ? GREEN : WHITE); }, zone: { id: (m.fault ? { set: 'retry', down: m.fault.bare ? 'copy-link' : 'copy-report' } as Record<string, string> : {})[dir] ?? 'line-' + dir, label: text, act: () => m.press(dir) } });
    }
    if (!m.fault) {
    if (m.typing?.id === 'place') { const w = 10 + measure('Copy'); bits.push({ w, draw: (x, y) => { d.icon('tri-grid', x, y + 1, WHITE); d.text('Copy', x + 10, y); }, zone: { id: 'line-copy', label: 'Copy', act: () => m.heard(m.out.copy(e!.placeText(true)).then(ok => m.tell(ok ? 'Place copied' : 'Not copied', ok ? 'green' : 'amber')), 'Not copied') } }); }
    if (m.typing && (m.typing.id !== 'place' || m.hand === 'touch') || m.page && (!['find', 'strip', 'when', 'date', 'edit', 'body', 'picture', 'places'].includes(m.page.id) || m.hand === 'touch') || m.photos?.dropped && m.hand === 'touch' || (m.measure || m.looking) && m.hand === 'touch') bits.push(key('stop', m.typing ? 'Cancel' : 'Back', m.sign('back')));
    if (m.page?.id === 'places' && m.page.tab === 0 && m.page.row >= 0 && m.pictures.length && (m.page.chosen || m.hand === 'touch')) { const c = m.page.chosen; bits.push(key('save', 'Save')); bits.push(key('several', !c ? 'Choose' : c.size < m.pictures.length ? 'All' : 'None')); }
    if (m.page?.id === 'when') bits.push(key('jump', 'Jump'));
    if (e && m.page?.id === 'find' && !m.page.letter && m.rows()[m.page.row]?.goal) { const sign = m.hand === 'touch' ? '' : m.hand === 'keys' ? 'Shift Enter' : m.sign('look'), w = (sign ? measure(sign) + 10 : 0) + measure('Look'); bits.push({ w, draw: (x, y) => { if (sign) x += cap(d, sign, x, y - 2) + 4; d.text('Look', x, y); }, zone: { id: 'line-look', label: 'Look', act: () => m.act('look') } }); }
    if (e && m.page?.id === 'find' && m.hand === 'pad') { if (m.page.letter !== undefined && m.page.q) bits.push(key('erase', 'Delete')); bits.push(key('several', m.page.letter === undefined ? 'Letters' : 'Done')); }
    if (m.measure?.points.length) bits.push(key('erase', 'Undo')); else if ((m.page?.id === 'edit' || m.page?.id === 'body') && !m.typing && m.changes?.count()) { bits.push(key('undo', 'Undo')); if (m.hand === 'keys') bits.push(key('before', 'Before')); }
    if (e?.mapped) bits.push(key('map', 'Back'));
    if (e && !alone && m.looking && !m.page && !m.typing) bits.push(key('make', 'Edit'));
    if (m.mode === 'time' && m.hand === 'touch' && !m.page && m.dates?.been.length) bits.push(key('erase', 'Before'));
    }
  }
  if (m.camera?.byTouch?.(f) && !m.ring) return;
  if (f.sheet && (m.sliding || m.page?.id === 'find' && m.byFinger)) return;
  if (touch) return wordsOf(f, laid, bits);
  const gap = 9, most = edge - 6;
  let total = bits.reduce((w, b) => w + b.w + gap, -gap);
  // The least needed go first: from the end, but never the state and the way back.
  while (total > most && bits.length > 1) { const i = bits.length > 3 && m.page ? bits.length - 2 : bits.length - 1; total -= bits[i]!.w + gap; bits.splice(i, 1); }
  let x = Math.max(4, edge - total);
  if (bits.length) laid.areas.push(room({ x, y: y - 5, w: total, h: 17 }));
  for (const b of bits) { b.draw(x, y); if (b.zone) laid.zones.push({ ...b.zone, x: x - 3, y: y - 5, w: b.w + 6, h: 17 }); x += b.w + gap; }
}

/** The line of a phone: what is said at one end, what can be done at the other, each word with room for a finger. What has no room goes to a line above it, never away. */
function wordsOf(f: Frame, laid: Laid, all: { w: number; draw: (x: number, y: number) => void; zone?: Omit<Zone, 'x' | 'y' | 'w' | 'h'> }[]) {
  const F = f.finger, { from, to } = f.line, wide = to - from, y0 = f.line.y, said = all.filter(b => !b.zone), done = all.filter(b => b.zone && !(f.sheet && b.zone.id.startsWith('line-stop'))), GAP = 13;
  const lines: (typeof all)[] = [[]]; let used = said.reduce((w, b) => w + b.w + GAP, 0); if (said.length && done.length && used + done[0]!.w > wide) { lines.unshift([]); used = 0; }
  // Words that act stand at the right, the lowest line first.
  for (const b of done) { const l = lines.at(-1)!; if (l.length && used + b.w + GAP > wide) { lines.push([b]); used = b.w + GAP; } else { l.push(b); used += b.w + GAP; } }
  const n = lines.length;
  lines.forEach((l, i) => {
    const y = y0 - (n - 1 - i) * (F - 6), total = l.reduce((w, b) => w + b.w + GAP, -GAP); let x = to - total;
    for (const b of l) { b.draw(x, y); const more = Math.max(0, Math.ceil((F - b.w) / 2)), pad = Math.max(GAP >> 1, Math.min(more, GAP >> 1)); laid.zones.push({ ...b.zone!, x: x - pad, y: y - 10, w: b.w + 2 * pad, h: n > 1 ? F - 6 : F }); x += b.w + GAP; }
  });
  let x = from; for (const b of said) { b.draw(x, y0 - (n - 1) * (F - 6)); x += b.w + GAP; }
}

// ---------------------------------------------------------------- lists

export const METER = 38;
/** What stands over an open page of a phone: the way back, its name, and the arrow by which it is drawn up. The letters stand on the picture itself, as everywhere. */
function headOf(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const s = f.sheet!, F = f.finger, up = f.form === 'upright', l = inside(f).left, y = f.top - HEAD, p = m.page!;
  laid.areas.push(s); laid.sheet = sheetOf(f, s); if (m.sliding) return;
  d.icon('tri-left', l, y + 16, WHITE); d.text(m.typing ? 'Cancel' : 'Back', l + 9, y + 15);
  laid.zones.push({ id: 'sheet-back', label: m.typing ? 'Cancel' : 'Back', x: l - 6, y: y + 5, w: Math.max(F, 9 + measure('Cancel') + 6), h: F, act: () => { m.act('back'); } });
  let free = up ? s.w - 2 * (f.W - f.right) - 9 - measure('Cancel') - 24 : f.right - l - 76;
  if (up && !m.hold.keys && p.id !== 'find') {
    const high = !!p.step, word = high ? 'Lower' : 'Raise', w = 10 + measure(word), x = Math.round(s.x + s.w / 2 - w / 2) - 8; d.icon(high ? 'tri-down' : 'tri-up', x, y + 16, WHITE); d.text(word, x + 10, y + 15); free = f.right - x - w - 14;
    laid.zones.push({ id: 'sheet-step', label: word, x: x - 7, y: y + 5, w: w + 14, h: F, act: () => { p.step = high ? 0 : 1; m.sound('detent'); m.touch(); } });
  }
  if (p.id !== 'find' && !(!up && m.tabs().length)) d.textEnd(fit(NAMES[p.id] ?? m.title(), free), f.right, y + 15);
}
/** Pages that have no name of their own in the wide form, where their tabs say it. */
const NAMES: Partial<Record<string, string>> = { date: 'Date', when: 'Then or now' };
/** Whether any line of this page wants a word under it: a little less or more, a number to type, what can be done with pictures. */
const wordy = (m: Digicam, rows: readonly Row[]) => !!m.typing || !m.byFinger || ['find', 'places', 'when', 'date', 'edit', 'body'].includes(m.page!.id) || rows.some(r => r.share !== undefined || !!r.type || !!r.step && !r.run);
function list(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const p = m.page!, rows = m.rows(), tabs = m.tabs(), z = laid.zones, sheet = !!f.sheet, P = f.pitch, half = (P - 8) >> 1, most = sheet ? f.right - inside(f).left : Math.min(250, f.right - 8), left = f.right - most;
  // The settings, places and Find say what they are by themselves; a thing that is changed is named.
  if (!sheet && !['settings', 'places', 'find', 'picture', 'share', 'date', 'when'].includes(p.id)) d.textEnd(fit(m.title(), most), f.right, f.top - (tabs.length ? 40 : 21));
  const subs = m.subs(), bars: Walked[] = laid.bars = [];
  /** Tabs and the field; returns where the lines begin. On a sheet it is drawn over lines that are pushed up under it. */
  const head = (z: Zone[]): number => {
    if (sheet) {
      let y = f.top; const beside = f.form === 'low' && tabs.length > 0 && p.id !== 'find';
      if (p.id === 'find') { field(d, f, y - HEAD + 13, most - 54, p.q ?? '', 'Name, kind, place or date', z, 'find-field', () => {}); if (p.letter !== undefined) y = m.search!.pen.draw(d, f, y, z); }
      if (tabs.length) { bars.push(tabRow(d, tabs, p.tab, p.row === (subs.length ? -2 : -1), beside ? y - HEAD + 15 : y + half, 'tab', f, beside ? most - 40 : most, z, (by, to) => m.tab(by, to), p.id === 'find' && !!p.q)); if (!beside) y += P; }
      if (subs.length) { bars.push(tabRow(d, subs, p.sub ?? 0, p.row === -1, y + half - 2, 'sub', f, most, z, (by, to) => m.sub(by, to))); y += P - 2; }
      return y + half;
    }
    if (tabs.length) bars.push(tabRow(d, tabs, p.tab, p.row === (subs.length ? -2 : -1), f.top - 18, 'tab', f, most, z, (by, to) => m.tab(by, to), p.id === 'find' && !!p.q));
    // The first line: under the tabs, or in their place where there are neither tabs nor a title.
    let top = f.top + (tabs.length ? 1 : p.id === 'date' ? -17 : 0);
    if (subs.length) { bars.push(tabRow(d, subs, p.sub ?? 0, p.row === -1, top, 'sub', f, most, z, (by, to) => m.sub(by, to))); top += 20; }
    if (p.id !== 'find' && (tabs.length || ['picture', 'when', 'share'].includes(p.id))) top += tabs.length ? 6 : 7;
    if (p.id === 'find') { field(d, f, top + 4, most, p.q ?? '', 'Name, kind, place or date', z, 'find-field', () => {}); top += 25; if (p.letter !== undefined) top = m.search!.pen.draw(d, f, top, z); }
    return top;
  };
  // While a slider is held, nothing else stands on the picture.
  const alone = sheet ? m.sliding : null, top = head(alone ? [] : z); if (alone) d.rect(f.sheet!.x, f.sheet!.y, f.sheet!.w, f.H - f.sheet!.y, 0);
  const foot = sheet && !wordy(m, rows) ? f.foot!.y + f.foot!.h - 2 : f.bottom, slip = sheet ? p.slip ?? 0 : 0;
  laid.list = { x: left - 4, y: top - 6, w: most + 8, h: foot - top };
  if (!rows.length) { const say = { places: 'No pictures yet', find: 'Nothing found', edit: 'No changes' }[p.id as 'find']; if (say && !m.changes?.strip) d.textEnd(say, f.right, top, GREY); return; }
  if (m.pictured && p.id === 'places') return m.engine!.lays.album(d, m, rows, f, top, foot, z);
  if (p.id === 'path') return m.engine!.lays.path(d, m, rows, f, top, foot, z);
  const fits = Math.max(1, Math.floor((foot - top - (sheet ? -half : 4)) / P)), n = rows.length;
  if (p.row >= 0 && !(sheet && p.loose)) { if (p.row < p.top) { p.top = p.row; p.slip = 0; } if (p.row >= p.top + fits) p.top = p.row - fits + 1; }
  p.top = Math.min(Math.max(0, p.top), Math.max(0, n - fits)); if (p.top === Math.max(0, n - fits)) p.slip = 0;
  laid.fits = fits; laid.count = n;
  const plain = (r: Row) => r.text && !r.head ? valueWidth(r) + (r.was ? measure(r.was.text) + 14 : 0) : 0, L = sheet ? Math.max(METER, Math.min(122, 4 * Math.floor((most - 24 - Math.max(0, ...rows.map(r => r.text ? measure(r.name) : 0)) - Math.max(0, ...rows.map(plain))) / 4))) : METER, meters = rows.some(r => r.share !== undefined), end = meters ? f.right - L - 8 : f.right;
  if (!sheet) {
    if (p.top > 0) d.icon('tri-up', f.right + 5, top + 1, GREY);
    if (p.top + fits < n) d.icon('tri-down', f.right + 5, top + (fits - 1) * P + 2, GREY);
  } else if (n > fits && !alone) { const x = f.right + 5, room = foot - top, h = Math.max(12, Math.round(room * fits / n)); d.rect(x, top - half + Math.round((room - h) * (p.top + (p.slip ?? 0) / P) / Math.max(1, n - fits)), 1, h, GREY); }
  // Values that stand alone begin at one line down the page. What is edited ends at its slider instead.
  const wide = (r: Row) => r.text && !r.head ? valueWidth(r) + (r.share !== undefined ? L + 8 : 0) : 0, names = Math.max(0, ...rows.map(r => r.text ? measure(r.name) : 0));
  // Small pictures of the places stand at the right end.
  const views = rows.some(r => r.image) && p.id === 'date' ? 48 : 0;
  const column = sheet || p.id === 'edit' || p.id === 'body' ? null : f.right - views - Math.min(Math.max(0, ...rows.map(wide)), Math.max(most - names - 10, Math.round(most * .4)));
  // What follows from the values stands a little apart from them, while there is room.
  const gaps = p.id === 'edit' || p.id === 'body' ? rows.filter((r, i) => i && r.apart).length : 0, gap = gaps && n + gaps / 2 <= fits ? 8 : 0; let down = 0;
  const push = z.length, held = d.insets.length;
  for (let i = p.top; i < Math.min(n, p.top + fits + (slip ? 1 : 0)); i++) {
    const r = rows[i]!; if (i && r.apart) down += gap; const y = top + (i - p.top) * P + down - slip; if (alone && alone !== 'meter-' + r.id) continue;
    if (r.sign || r.spot) { m.search!.line(d, r, i, y, left, f, z); continue; }
    row(d, m, r, i, y, (sheet ? f.right : end) - (r.chosen === undefined ? views : 15), left, f.right - views, z, column, P, L, sheet);
    if (views) { const X = f.right - 44, image = r.image?.(); if (image) d.insets.push({ image, x: X + 1, y: y - 3, w: 42, h: 13 }); d.frame(X, y - 4, 44, 15, i === p.row ? WHITE : GREY); }
    // A box to switch it.
    if (r.chosen !== undefined) { const c = r.chosen ? GREEN : WHITE, x = f.right - 9; d.frame(x, y - 1, 9, 9, c); if (r.chosen) { d.line(x + 2, y + 3, x + 3, y + 5, c); d.line(x + 4, y + 4, x + 6, y + 1, c); } z.push({ id: 'box-' + r.id, label: r.name + (r.chosen ? ', off' : ', on'), x: x - (sheet ? 14 : 3), y: y - half, w: sheet ? P : 15, h: P - 1, on: r.chosen, act: () => { m.choose(i); m.press('set'); } }); }
  }
  if (!sheet) return;
  // A finger hits the line anywhere along it, and only where it is seen.
  const a = top - half, b = foot;
  for (const q of z.slice(push)) { if (q.id.startsWith('row-')) { const right = q.x + q.w; q.x = f.sheet!.x; q.w = Math.max(right, rows.find(r => 'row-' + r.id === q.id)?.share === undefined ? f.sheet!.x + f.sheet!.w : right) - q.x; } if (!q.slide) { q.y = Math.max(q.y, a); } if (q.y + q.h > b) q.h = Math.max(0, b - q.y); }
  if (slip && !alone) {
    d.insets = d.insets.filter((q, i) => i < held || q.y >= a && q.y + q.h <= b);
    d.rect(f.sheet!.x, f.top, f.sheet!.w, a - f.top, 0); d.rect(f.sheet!.x, b, f.sheet!.w, f.H - b, 0); bars.length = 0; head([]);
  }
}
/** One row of tabs. Where it stands, and how a wheel over it walks it. */
export function tabRow(d: Dots, tabs: string[], now: number, lit: boolean, y: number, id: string, f: Frame, most: number, z: Zone[], go: (by: number, to?: number) => void, none = false): Walked {
  const F = f.sheet ? f.finger : 0, gap = F ? 15 : 11, w = tabs.map(t => measure(t)), up = F ? (F - 8) >> 1 : 5, high = F ? F - 1 : 17, pad = F ? 7 : 4;
  // As many as fit, the present one among them.
  let a = now, b = now, total = w[a]!;
  for (;;) { const r = b + 1 < tabs.length ? w[b + 1]! + gap : Infinity, l = a > 0 ? w[a - 1]! + gap : Infinity; if (r <= l && total + r <= most - 20) { b++; total += r; } else if (l < Infinity && total + l <= most - 20) { a--; total += l; } else if (r < Infinity && total + r <= most - 20) { b++; total += r; } else break; }
  // On a phone held up they begin at the left, as the lines do.
  let x = f.form === 'upright' && f.sheet ? f.right - most + (a > 0 ? 10 : 0) : f.right - total - (b < tabs.length - 1 ? 8 : 0);
  if (b < tabs.length - 1) { d.icon('tri-right', f.right - 4, y + 1, GREY); z.push({ id: id + 's-on', label: 'Next tab', x: f.right - (F ? 18 : 8), y: y - up, w: F || 16, h: high, act: () => go(1) }); }
  if (a > 0) { d.icon('tri-left', x - 10, y + 1, GREY); z.push({ id: id + 's-back', label: 'Tab before', x: x - (F ? 26 : 18), y: y - up, w: F ? 19 : 14, h: high, act: () => go(-1) }); }
  for (let i = a; i <= b; i++) {
    const on = i === now;
    if (on && lit) { d.rect(x - 3, y - 2, w[i]! + 6, 12, WHITE); d.text(tabs[i]!, x, y, BLACK); } else { d.text(tabs[i]!, x, y); if (on && !none) d.rect(x - 1, y + 10, w[i]! + 2, 1, WHITE); }
    z.push({ id: id + '-' + tabs[i], label: tabs[i]!, x: x - pad, y: y - up, w: w[i]! + 2 * pad, h: high, on, act: () => go(0, i) });
    x += w[i]! + gap;
  }
  return { x: f.right - most, y: y - 6, w: most + 8, h: 18, walk: by => { if (now + by >= 0 && now + by < tabs.length) go(by); } };
}
function field(d: Dots, f: Frame, y: number, most: number, text: string, hint: string, z: Zone[], id: string, act: () => void) {
  const w = f.sheet ? most : Math.min(most, 170, Math.max(112, measure(text) + 12)), x = f.right - w;
  d.rect(x, y + 11, w, 1, WHITE);
  let shown = text;
  while (measure(shown) > w - 14) shown = shown.slice(1);
  const end = text ? d.text(shown, x + 2, y) : x + 2;
  d.rect(end + 2, y - 1, 4, 9, GREEN);
  z.push({ id, label: 'Find', x, y: y - (f.sheet ? 9 : 5), w, h: f.sheet ? f.finger : 18, act, field: { text, hint } });
}
function row(d: Dots, m: Digicam, r: Row, i: number, y: number, end: number, left: number, right: number, z: Zone[], column: number | null, P = ROW, L = METER, /** On a phone the name begins at the left, and what it says stands at the right. */ spread = false) {
  if (spread) end = r.share !== undefined ? right - L - 8 : end;
  const half = (P - 8) >> 1, apart = column !== null && column > left + 20 ? column : null;
  if (r.head && spread) { d.text(fit(r.name, end - left), left, y + 2, GREY); return; }
  if (r.head) { const find = m.page!.id === 'find'; d.textEnd(fit(r.name, end - left), find ? right : apart ? apart - 7 : end, y + 2, find ? GREY : DIM); return; }
  const p = m.page!, on = i === p.row && !m.changes?.strip, typing = m.typing?.id === r.id ? m.typing : null, colour = r.held ? DIM : r.lit ? GREEN : WHITE;
  const stop = r.share !== undefined ? right - L - 8 : apart ? right : end, was = r.was && !typing ? r.was.text : '', room = (apart ? stop - apart : Math.round((end - left) * .62)) - (was ? measure(was) + 14 : 0), value = typing || !r.text ? '' : fit(r.text, room);
  // Where the name ends. Lines that only do something stand at the right edge.
  let x = apart ? r.text || typing ? apart - 7 : right : end;
  if (typing) {
    const w = 60, X = apart ?? end - w; let shown = typing.text;
    while (measure(shown) > w - 6) shown = shown.slice(1);
    d.rect(X, y + 9, w, 1, GREEN); const at = d.text(shown, X + 1, y); d.rect(at + 1, y - 1, 1, 10, GREEN); if (!apart) x = X - 6;
    z.push({ id: 'type-' + r.id, label: r.name, x: X, y: y - half, w, h: P - 1, act: () => {}, field: { text: typing.text, hint: '' } });
  } else if (value && r.caps?.length) {
    let X = apart ?? end - valueWidth(r); if (!apart) x = X - 7;
    for (const k of r.caps) {
      if (r.wait) { d.rect(X, y - 2, measure(k) + 6, 11, GREEN); d.text(k, X + 3, y, BLACK); X += measure(k) + 8; }
      else if (k === 'None' && !r.none) { d.text(k, X, y, DIM); X += measure(k) + 8; }
      else X += cap(d, k, X, y - 2, r.none ? AMBER : GREEN) + 2;
    }
  } else if (value) {
    const now = r.was && r.chosen !== false && !r.result ? GREEN : colour, X = apart ? apart + (was ? measure(was) + 14 : 0) : end - measure(value);
    d.text(value, X, y, now);
    if (was) { d.text(was, X - 14 - measure(was), y, GREY); d.icon('tri-right', X - 9, y + 1, GREY); }
    if (!apart) x = X - 7 - (was ? measure(was) + 14 : 0);
  }
  const name = fit(r.name, x - left), w = measure(name); if (spread) x = left + w;
  if (on) { d.rect(x - w - 3, y - 2, w + 6, 12, WHITE); d.text(name, x - w, y, BLACK); } else d.text(name, x - w, y, colour);
  if (r.lead && spread) { const free = (value ? end - measure(value) : end) - x - 14; if (free > 20) d.text(fit(r.lead, free), x + 7, y, GREY); }
  else if (r.lead && x - w - 7 > left) d.textEnd(fit(r.lead, x - w - 7 - left), x - w - 7, y, GREY);
  z.push({ id: 'row-' + r.id, label: r.name + (r.text ? ', ' + r.text : ''), x: x - w - 4, y: y - half, w: Math.max(stop, x) - x + w + 8, h: P - 1, on: r.lit, act: () => { const again = m.page!.row === i; m.choose(i); if (r.run && (!r.step || again || m.byFinger)) m.press('set'); else if (again && r.type) m.press('set'); } });
  if (r.share !== undefined) {
    meter(d, right - L, y, r.share, !!r.held, r.was?.share, L);
    if (r.set) z.push({ id: 'meter-' + r.id, label: r.name + ' from least to most', x: right - L - 2, y: y - half, w: L + 4, h: P - 1, act: () => {}, now: [(r.share * (L - 4) + 4) / (L + 4), null], slide: (sx, _y, again) => { m.choose(i); r.set!(Math.min(1, Math.max(0, (sx * (L + 4) - 4) / (L - 4))), again); m.stirred(); } });
  }
}

// ---------------------------------------------------------------- faults and long runs

/** What went wrong stands in the bottom line, with what can be done; more words than fit there stand over it. */
function fault(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const o = m.fault!, s = m.stills, edge = f.line.to, foot = f.line.y;
  if (m.engine) (f.form === 'wide' ? wheel : thumbWheel)(d, m, f, laid); bottom(d, m, f, laid); laid.said = o.said ?? o.text;
  const lines: string[] = [''], most = Math.min(230, edge - 8);
  // A lost card has said all on the line.
  if (!o.bare && (o.short || o.label === 'Save report')) { for (const w of o.text.split(' ')) { const t = (lines.at(-1) + ' ' + w).trim(); if (measure(t) > most && lines.length < 6) lines.push(w); else lines[lines.length - 1] = t; } lines.forEach((t, i) => d.textEnd(fit(t, most), edge, foot - 8 - (lines.length - i) * 12, AMBER)); }
  if (s) { laid.zones.push({ id: 'next-still', label: `Next picture, ${s.name}, ${s.at + 1} of ${s.of}`, x: 0, y: 0, w: f.W, h: foot - 30 - lines.length * 12, act: () => s.step(1) }); }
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
  const rest = !m.awake, left = !rest && f.form === 'upright', right = rest ? f.cx - 16 : f.line.to, y = rest ? f.cy - 3 + (m.told ? 14 : 0) : f.form === 'wide' ? f.H - 14 : f.line.y - 16, again = measure('Retry');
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

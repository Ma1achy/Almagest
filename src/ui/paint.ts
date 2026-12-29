/** Draws the interface into its field of dots and lists what can be pressed, where. Everything in dots; the same for tests and browsers. */
import { ICONS, type Icon } from './dots';
import type { ActionId } from '../controls/actions';
import { AMBER, BLACK, DIM, FAINT, GREEN, GREY, WHITE, fit, measure, type Box, type Dots } from './screen';
import { MODES, type Digicam, type Dir } from './digicam';
import type { Row } from './rows';
import type { Bar } from './wait';
import { NO_INSET, type Inset } from './inset';

export interface Zone extends Box {
  id: string; label: string; act: () => void;
  /** Chosen, switched on. */ on?: boolean;
  /** Dragged or clicked along its length: 0 to 1 across, 0 to 1 down. */ slide?: (x: number, y: number, again: boolean) => void; /** A handle in the scene: the hand may go beyond it. */ loose?: true;
  /** Told where the pointer is over it, shares of its size, and null when it has gone. */ over?: (x: number | null, y?: number) => void; /** Pressed at a place of it. */ at?: (x: number, y: number, finger: boolean) => void;
  /** A field to type in. */ field?: { text: string; hint: string };
  /** Turned by the wheel of a mouse. */ list?: boolean;
}
interface Walked extends Box { walk: (by: number) => void }
export interface Laid { /** Rows of tabs. */ bars?: Walked[]; /** Where the interface stands: what a hand begins here is never the scene's. */ areas: Box[]; zones: Zone[]; list: Box | null; /** Lines in view, and all there are, of a plain list. */ fits?: number; count?: number; /** What a screen reader is told. */ said: string }

const RING = 40;
export interface Frame { /** Where things may begin at the left. */ from: number; W: number; H: number; cx: number; cy: number; /** Where lists end at the right. */ right: number; /** Where short words at the top do. */ edge: number; top: number; bottom: number; narrow: boolean }
/** W and H end where the system's own edges begin; the picture's middle is that of the dots. */
export function frameOf(wide: number, high: number, inset: Inset = NO_INSET): Frame {
  const W = wide - inset.r, H = high - inset.b, narrow = W < 330, low = H < 330, side = narrow ? 52 : 56;
  const beside = low && !narrow, edge = W - (narrow ? 10 : 45);
  // Too low for lists above the wheel: they stand to the left of it and its four signs.
  return { from: inset.l, W, H, cx: W - side, cy: H - (low ? 52 : 56), right: beside ? W - side - 108 : edge, edge, top: low ? Math.max(46, inset.t + 40) : narrow ? Math.max(60, inset.t + 46) : Math.min(102, Math.round(H * .22)), bottom: H - (beside ? 38 : narrow ? 136 : 118), narrow };
}

export function paint(d: Dots, m: Digicam): Laid {
  d.clear(); d.pale = !!m.engine?.pale;
  const laid: Laid = { zones: [], areas: [], list: null, said: '' }, menu = m.menu?.shown ? m.menu : null, plain = frameOf(d.w, d.h, m.inset), f = menu ? menu.frame(plain) : plain, e = m.engine;
  if (m.opening && !m.fault) { opens(d, m, laid); d.finish(); return laid; }
  if (m.running) { running(d, m, f, laid); d.finish(); return laid; }
  if (m.fault) { fault(d, m, f, laid); d.finish(); return laid; }
  if (m.hidden) { const k = m.sign('hide'), end = f.narrow ? f.W - 8 : f.cx - 66, y = f.narrow ? f.cy - 74 : f.H - 31, w = measure('Show') + (k ? measure(k) + 10 : 0); if (m.said) { if (k) cap(d, k, end - w, y - 2); d.textEnd('Show', end, y); } laid.zones.push({ id: 'show', label: 'Show the interface', x: end - w - 6, y: y - 8, w: w + 12, h: 24, act: () => m.act('hide') }); d.finish(); return laid; }
  if (menu && m.page && menu.draw(d, f, laid)) { d.finish(); return laid; }
  if (e) {
    if (e.mapped) e.chart(d, m, e, f);
    else { if (m.settings.marks && (m.awake || !m.settings.hiding[4]) && (e.trip || m.mode === 'fly' || m.mode === 'walk' || m.mode === 'orbit' && e.system) && !m.page) e.lays.marks(d, m, e, f); if (m.corners && !m.page) e.lays.corners(d, e); }
    if (m.measure) m.rule!.draw(d, e, f, laid);
    if (m.page?.id === 'body' || m.page?.id === 'edit') m.changes!.draw(d, e, laid);
    if (m.awake && m.mode === 'camera' && (!m.page || m.page.beside) && !m.measure && !m.fresh && !e.mapped) m.camera!.draw(d, f, laid);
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
    if (m.awake && !m.page && e.laidMap && !e.mapped && !f.narrow) m.worlds!.key(d, f);
  }
  if (e && m.awake) m.facts!.chosen(d, e, laid);
  const begun = laid.zones.length;
  if (e && m.fresh && m.awake && (!m.page || m.page.id === 'edit') && !e.mapped) e.lays.fresh(d, m, f, laid);
  const listed = laid.zones.length;
  if (m.page && ['picture', 'share', 'when'].includes(m.page.id)) {
    for (const [X, Y, a, b] of [[12 + f.from, 12 + m.inset.t, 1, 1], [f.W - 13, 12 + m.inset.t, -1, 1], [12 + f.from, f.H - 13, 1, -1], [f.W - 13, f.H - 13, -1, -1]] as const) { d.line(X, Y, X + 10 * a, Y, WHITE); d.line(X, Y, X, Y + 10 * b, WHITE); }
    // The sign that the place is inside.
    if (m.placeInside && m.page.id !== 'when') { d.frame(25, 23, 13, 13, GREEN); d.rect(30, 25, 3, 1, GREEN); d.rect(29, 26, 5, 3, GREEN); d.rect(31, 27, 1, 1, BLACK); d.rect(30, 29, 3, 2, GREEN); d.rect(31, 31, 1, 2, GREEN); }
  }
  if (m.page?.id === 'leaf') m.guide!.draw(d, f, laid);
  else if (m.page?.id === 'maps') m.worlds!.draw(d, f, laid);
  else if (m.page && m.page.id !== 'strip' && !e?.mapped && !m.camera?.open && !m.lettered(f.W, f.H)) {
    list(d, m, f, laid);
    // From the title to the last line, as wide as the lines may get.
    const own = laid.zones.slice(listed), { x, w } = laid.list!, end = Math.max(f.top + 12, ...own.map(z => z.y + z.h));
    laid.areas.push(room({ x, y: f.top - 44, w, h: end - f.top + 44 }), ...own.filter(z => z.x < x).map(room));
  } else if (begun) laid.areas.push(room(round(laid.zones.slice(0, begun))));
  if (e) m.photos?.draw(d, e, f, laid);
  const wheels = laid.zones.length;
  if (!menu) { wheel(d, m, f, laid); laid.areas.push(room(round(laid.zones.slice(wheels)))); }
  bottom(d, m, f, laid); const bar = m.wait.bar; if (bar?.failed) missed(d, m, bar.failed, f, laid);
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
export function meter(d: Dots, x: number, y: number, share: number, held: boolean, was?: number) {
  const at = (s: number) => x + Math.round(s * (METER - 4));
  for (let k = 0; k < METER; k += 4) d.rect(x + k, y + 5, 2, 2, held ? DIM : WHITE);
  if (was !== undefined) { d.rect(at(was) - 1, y, 5, 7, BLACK); d.frame(at(was), y, 4, 7, WHITE); }
  d.rect(at(share), y, 3, 7, held ? DIM : was !== undefined ? GREEN : WHITE);
}

// ---------------------------------------------------------------- the wheel

/** Round all of these. */
function round(l: readonly Box[]): Box { const x = Math.min(...l.map(b => b.x)), y = Math.min(...l.map(b => b.y)); return { x, y, w: Math.max(...l.map(b => b.x + b.w)) - x, h: Math.max(...l.map(b => b.y + b.h)) - y }; }
/** With the margin a hand needs. */
export const room = (b: Box): Box => ({ x: b.x - 6, y: b.y - 6, w: b.w + 12, h: b.h + 12 });
function wheel(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const letters = m.lettered(f.W, f.H), signs: { id: ActionId; x: number; y: number }[] = [];
  const { cx, cy } = f, at = Math.max(0, MODES.findIndex(x => x[0] === m.mode)), z = laid.zones;
  if (!m.awake) { if (!m.settings.hiding[3] && m.settings.hiding[0] !== 2) d.icon('orbit', cx - 7, cy - 7); z.push({ id: 'wake', label: 'Open the interface', x: cx - 18, y: cy - 18, w: 36, h: 36, act: () => m.wake() }); return; }
  // Over an opened picture, in the map and in Find only the present mode stays.
  const opened = !!m.fault || !m.ring && (['picture', 'share', 'when', 'strip', 'find', 'edit', 'body', 'settings', 'devices', 'parts', 'gear', 'places', 'leaf', 'maps', 'colours', 'keys', 'date'].includes(m.page?.id ?? '') || !!m.measure || m.looking || !!m.photos?.alone || m.mode === 'camera' && !!m.fresh || m.beginning && !m.quiet && f.W >= 330 && f.H >= 330 || !!m.engine?.mapped && !m.page), lit = (m.ring || letters) && !m.fault, e = m.engine;
  MODES.forEach(([id, name], i) => {
    const k = (i - at + 8) % 8, a = (k / 8) * 2 * Math.PI, x = Math.round(cx + RING * Math.sin(a)), y = Math.round(cy - RING * Math.cos(a)), on = !k;
    const off = !e && id !== 'settings' || id === 'walk' && !!e && !e.system || id === 'time' && !!e && e.time().kind === 'none';
    if (on) { const shown: Icon = m.page?.id === 'find' ? 'find' : m.measure ? 'measure' : { edit: 'make', body: 'make', settings: 'settings', keys: letters ? id : 'settings', gear: 'camera', devices: 'camera', parts: 'camera', colours: 'light', date: 'time' }[m.page?.id as 'edit'] as Icon | undefined ?? id; d.rect(x - 8, y - 8, 17, 17, WHITE); d.rows(ICONS[shown], x - 7, y - 7, BLACK); d.icon('tri-down', x - 2, y - 14); }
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
  if (lit && (f.narrow || m.hand === 'touch') && !opened) for (const [i, [id, icon, name, on]] of out.slice(2).entries()) {
    const y = cy - 48 + i * 24, X = x - 24;
    if (on) { d.rect(X - 8, y - 8, 17, 17, WHITE); d.rows(ICONS[icon], X - 7, y - 7, BLACK); } else d.icon(icon, X - 7, y - 7);
    z.push({ id: 'tool-' + id, label: name, x: X - 10, y: y - 10, w: 20, h: 20, on, act: () => m.act(id) });
  }
}

// ---------------------------------------------------------------- the bottom line

function bottom(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const edge = f.narrow ? f.W - 8 : f.cx - 66, y = f.narrow ? f.cy - 74 : f.H - 31, e = m.engine;
  type Bit = { w: number; draw: (x: number, y: number) => void; zone?: Omit<Zone, 'x' | 'y' | 'w' | 'h'> };
  const bits: Bit[] = [], words = (text: string, c: number): Bit => ({ w: measure(text), draw: (x, y) => { d.text(text, x, y, c); } });
  const key = (id: ActionId, text: string, sign?: string): Bit => {
    const name = sign ?? m.sign(id), touch = m.hand === 'touch' || !name, w = (touch ? 0 : measure(name) + 10) + measure(text);
    return { w, draw: (x, y) => { if (!touch) x += cap(d, name, x, y - 2) + 4; d.text(text, x, y); }, zone: { id: 'line-' + id + (sign ?? ''), label: text, act: () => sign ? void m.esc() : m.act(id) } };
  };
  if (!m.awake && !m.fault) {
    if (m.told) { const t = m.told; d.textEnd(t.text, f.cx - 16, f.cy - 3, t.colour === 'green' ? GREEN : t.colour === 'amber' ? AMBER : WHITE); }
    else if (!e && m.starting && !m.wait.bar) d.textEnd(m.starting, f.cx - 16, f.cy - 3);
    else if (e?.preparing && !m.wait.bar) d.textEnd('Preparing', f.cx - 16, f.cy - 3);
    return;
  }
  if (m.fault && !m.told) bits.push(words(m.fault.short ?? 'Graphics lost', AMBER));
  else if (!m.told && m.page?.id === 'strip' && m.pictures[m.page.row]?.missing) bits.push(words('Picture missing', AMBER));
  else if (m.question) bits.push(words(m.question, AMBER));
  else if (m.told) bits.push(words(m.told.text, m.told.colour === 'green' ? GREEN : m.told.colour === 'amber' ? AMBER : WHITE));
  else {
    const [a, b] = m.state();
    // At night the date itself opens its page.
    if (a) bits.push({ ...words(a, GREEN), ...m.mode === 'time' && m.observe?.on && !m.page ? { zone: { id: 'date', label: 'Date', act: () => m.open('date') } } : {} });
    if (b) bits.push(words(b, e?.trip || e?.mapped ? WHITE : GREY));
  }
  const alone = !!m.photos?.alone || m.mode === 'camera' && !!m.fresh && !m.page;
  if (m.fault || !m.quiet && !m.told && !(m.beginning && f.W >= 330 && f.H >= 330)) {
    const duty = m.duty();
    // What was dropped has its Go beside it, and on the way there is only the moment one goes to.
    if (!(m.photos?.dropped || m.photos?.going)) for (const dir of ['left', 'right', 'up', 'down', 'set'] as Dir[]) {
      const [text, deed] = duty[dir];
      if (text && deed) bits.push({ w: 10 + measure(text), draw: (x, y) => { d.icon(('tri-' + dir) as Icon, x, y + 1, m.lit === dir ? GREEN : WHITE); d.text(text, x + 10, y, m.lit === dir ? GREEN : WHITE); }, zone: { id: (m.fault ? { set: 'retry', down: m.fault.bare ? 'copy-link' : 'copy-report' } as Record<string, string> : {})[dir] ?? 'line-' + dir, label: text, act: () => m.press(dir) } });
    }
    if (!m.fault) {
    if (m.typing?.id === 'place') { const w = 10 + measure('Copy'); bits.push({ w, draw: (x, y) => { d.icon('tri-grid', x, y + 1, WHITE); d.text('Copy', x + 10, y); }, zone: { id: 'line-copy', label: 'Copy', act: () => m.heard(m.out.copy(e!.placeText(true)).then(ok => m.tell(ok ? 'Place copied' : 'Not copied', ok ? 'green' : 'amber')), 'Not copied') } }); }
    if (m.typing && (m.typing.id !== 'place' || m.hand === 'touch') || m.page && (!['find', 'strip', 'when', 'date', 'edit', 'body', 'picture', 'places'].includes(m.page.id) || m.hand === 'touch') || m.photos?.dropped && m.hand === 'touch' || (m.measure || m.looking) && m.hand === 'touch') bits.push(key('stop', m.typing ? 'Cancel' : 'Back', m.sign('back')));
    if (m.page?.id === 'places' && m.page.tab === 0 && m.page.row >= 0 && m.pictures.length && (m.page.chosen || m.hand === 'touch')) { const c = m.page.chosen; bits.push(key('save', 'Save')); bits.push(key('several', !c ? 'Choose' : c.size < m.pictures.length ? 'All' : 'None')); }
    if (m.page?.id === 'when') bits.push(key('jump', 'Jump'));
    if (e && m.page?.id === 'find' && m.hand === 'pad') { if (m.page.letter !== undefined && m.page.q) bits.push(key('erase', 'Delete')); bits.push(key('several', m.page.letter === undefined ? 'Letters' : 'Done')); }
    if (m.measure?.points.length) bits.push(key('erase', 'Undo')); else if ((m.page?.id === 'edit' || m.page?.id === 'body') && !m.typing && m.changes?.count()) { bits.push(key('undo', 'Undo')); if (m.hand === 'keys') bits.push(key('before', 'Before')); }
    if (e?.mapped) bits.push(key('map', 'Back'));
    if (e && !alone && m.looking && !m.page && !m.typing) bits.push(key('make', 'Edit'));
    if (m.mode === 'time' && m.hand === 'touch' && !m.page && m.dates?.been.length) bits.push(key('erase', 'Before'));
    }
  }
  const gap = 9, most = edge - 6 - f.from;
  // With no keys to fall back on nothing may be left out: what has no room stands in a line above.
  if ((f.narrow || m.hand === 'touch') && !m.page && bits.length > 1) {
    const lines: Bit[][] = [[]]; let used = 0; for (const b of bits) { if (used && used + b.w > most) { lines.push([]); used = 0; } lines.at(-1)!.push(b); used += b.w + gap; }
    if (lines.length > 1) { lines.forEach((l, i) => { const w = l.reduce((a, b) => a + b.w + gap, -gap), Y = y - (lines.length - 1 - i) * 17; let x = Math.max(f.from + 4, edge - w); laid.areas.push(room({ x, y: Y - 5, w, h: 17 })); for (const b of l) { b.draw(x, Y); if (b.zone) laid.zones.push({ ...b.zone, x: x - 3, y: Y - 5, w: b.w + 6, h: 17 }); x += b.w + gap; } }); return; }
  }
  let total = bits.reduce((w, b) => w + b.w + gap, -gap);
  // The least needed go first: from the end, but never the state and the way back.
  while (total > most && bits.length > 1) { const i = bits.length > 3 && m.page ? bits.length - 2 : bits.length - 1; total -= bits[i]!.w + gap; bits.splice(i, 1); }
  let x = Math.max(f.from + 4, edge - total);
  if (bits.length) laid.areas.push(room({ x, y: y - 5, w: total, h: 17 }));
  for (const b of bits) { b.draw(x, y); if (b.zone) laid.zones.push({ ...b.zone, x: x - 3, y: y - 5, w: b.w + 6, h: 17 }); x += b.w + gap; }
}

// ---------------------------------------------------------------- lists

export const ROW = 18, METER = 38;
function list(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const p = m.page!, rows = m.rows(), tabs = m.tabs(), z = laid.zones, most = Math.min(f.narrow ? f.W - 20 : 250, f.right - 8), left = f.right - most;
  // The settings, places and Find say what they are by themselves; a thing that is changed is named.
  if (!['settings', 'places', 'find', 'picture', 'share', 'date', 'when'].includes(p.id)) d.textEnd(fit(m.title(), most), f.right, f.top - (tabs.length ? 40 : 21));
  const subs = m.subs(), bars: Walked[] = laid.bars = [];
  if (tabs.length) bars.push(tabRow(d, tabs, p.tab, p.row === (subs.length ? -2 : -1), f.top - 18, 'tab', f, most, z, (by, to) => m.tab(by, to), p.id === 'find' && !!p.q));
  // The first line: under the tabs, or in their place where there are neither tabs nor a title.
  let top = f.top + (tabs.length ? 1 : p.id === 'date' ? -17 : 0);
  if (subs.length) { bars.push(tabRow(d, subs, p.sub ?? 0, p.row === -1, top, 'sub', f, most, z, (by, to) => m.sub(by, to))); top += 20; }
  if (p.id !== 'find' && (tabs.length || ['picture', 'when', 'share'].includes(p.id))) top += tabs.length ? 6 : 7;
  if (p.id === 'find') { field(d, f, top + 4, most, p.q ?? '', 'Name, place, seed or setting', z, 'find-field', () => {}); top += 25; if (p.letter !== undefined) top = m.search!.pen.draw(d, f, top, z); }
  const foot = f.bottom;
  laid.list = { x: left - 4, y: top - 6, w: most + 8, h: foot - top };
  if (!rows.length) { const say = { places: 'No pictures yet', find: 'Nothing found', edit: 'No changes' }[p.id as 'find']; if (say && !m.changes?.strip) d.textEnd(say, f.right, top, GREY); return; }
  if (m.pictured && p.id === 'places') return m.engine!.lays.album(d, m, rows, f, top, foot, z);
  if (p.id === 'path') return m.engine!.lays.path(d, m, rows, f, top, foot, z);
  const fits = Math.max(1, Math.floor((foot - top - 4) / ROW)), n = rows.length;
  laid.fits = fits; laid.count = n;
  if (p.row >= 0 && !p.loose) { if (p.row < p.top) p.top = p.row; if (p.row >= p.top + fits) p.top = p.row - fits + 1; }
  p.top = Math.min(Math.max(0, p.top), Math.max(0, n - fits));
  const meters = rows.some(r => r.share !== undefined), end = meters ? f.right - METER - 8 : f.right;
  if (p.top > 0) d.icon('tri-up', f.right + 5, top + 1, GREY);
  if (p.top + fits < n) d.icon('tri-down', f.right + 5, top + (fits - 1) * ROW + 2, GREY);
  // Values that stand alone begin at one line down the page. What is edited ends at its slider instead.
  const wide = (r: Row) => r.text && !r.head ? valueWidth(r) + (r.share !== undefined ? METER + 8 : 0) : 0, names = Math.max(0, ...rows.map(r => r.text ? measure(r.name) : 0));
  // Small pictures of the places stand at the right end.
  const views = rows.some(r => r.image) && p.id === 'date' ? 48 : 0;
  const column = p.id === 'edit' || p.id === 'body' ? null : f.right - views - Math.min(Math.max(0, ...rows.map(wide)), Math.max(most - names - 10, Math.round(most * .4)));
  // What follows from the values stands a little apart from them, while there is room.
  const gaps = p.id === 'edit' || p.id === 'body' ? rows.filter((r, i) => i && r.apart).length : 0, gap = gaps && n + gaps / 2 <= fits ? 8 : 0; let down = 0;
  for (let i = p.top; i < Math.min(n, p.top + fits); i++) {
    const r = rows[i]!; if (i && r.apart) down += gap; const y = top + (i - p.top) * ROW + down;
    if (r.sign || r.spot) { m.search!.line(d, r, i, y, left, f, z); continue; }
    row(d, m, r, i, y, r.chosen === undefined ? end - views : end - 15, left, f.right - views, z, column);
    if (views) { const X = f.right - 44, image = r.image?.(); if (image) d.insets.push({ image, x: X + 1, y: y - 3, w: 42, h: 13 }); d.frame(X, y - 4, 44, 15, i === p.row ? WHITE : GREY); }
    // A box to switch it.
    if (r.chosen !== undefined) { const c = r.chosen ? GREEN : WHITE, x = f.right - 9; d.frame(x, y - 1, 9, 9, c); if (r.chosen) { d.line(x + 2, y + 3, x + 3, y + 5, c); d.line(x + 4, y + 4, x + 6, y + 1, c); } z.push({ id: 'box-' + r.id, label: r.name + (r.chosen ? ', off' : ', on'), x: x - 3, y: y - 5, w: 15, h: ROW - 1, on: r.chosen, act: () => { m.choose(i); m.press('set'); } }); }
  }
}
/** One row of tabs. Where it stands, and how a wheel over it walks it. */
export function tabRow(d: Dots, tabs: string[], now: number, lit: boolean, y: number, id: string, f: Frame, most: number, z: Zone[], go: (by: number, to?: number) => void, none = false): Walked {
  const gap = 11, w = tabs.map(t => measure(t));
  // As many as fit, the present one among them.
  let a = now, b = now, total = w[a]!;
  for (;;) { const r = b + 1 < tabs.length ? w[b + 1]! + gap : Infinity, l = a > 0 ? w[a - 1]! + gap : Infinity; if (r <= l && total + r <= most - 20) { b++; total += r; } else if (l < Infinity && total + l <= most - 20) { a--; total += l; } else if (r < Infinity && total + r <= most - 20) { b++; total += r; } else break; }
  let x = f.right - total - (b < tabs.length - 1 ? 8 : 0);
  if (b < tabs.length - 1) { d.icon('tri-right', f.right - 4, y + 1, GREY); z.push({ id: id + 's-on', label: 'Next tab', x: f.right - 8, y: y - 5, w: 16, h: 17, act: () => go(1) }); }
  if (a > 0) { d.icon('tri-left', x - 10, y + 1, GREY); z.push({ id: id + 's-back', label: 'Tab before', x: x - 18, y: y - 5, w: 14, h: 17, act: () => go(-1) }); }
  for (let i = a; i <= b; i++) {
    const on = i === now;
    if (on && lit) { d.rect(x - 3, y - 2, w[i]! + 6, 12, WHITE); d.text(tabs[i]!, x, y, BLACK); } else { d.text(tabs[i]!, x, y); if (on && !none) d.rect(x - 1, y + 10, w[i]! + 2, 1, WHITE); }
    z.push({ id: id + '-' + tabs[i], label: tabs[i]!, x: x - 4, y: y - 5, w: w[i]! + 8, h: 17, on, act: () => go(0, i) });
    x += w[i]! + gap;
  }
  return { x: f.right - most, y: y - 6, w: most + 8, h: 18, walk: by => { if (now + by >= 0 && now + by < tabs.length) go(by); } };
}
function field(d: Dots, f: Frame, y: number, most: number, text: string, hint: string, z: Zone[], id: string, act: () => void) {
  const w = Math.min(most, 170, Math.max(112, measure(text) + 12)), x = f.right - w;
  d.rect(x, y + 11, w, 1, WHITE);
  let shown = text;
  while (measure(shown) > w - 14) shown = shown.slice(1);
  const end = text ? d.text(shown, x + 2, y) : x + 2;
  d.rect(end + 2, y - 1, 4, 9, GREEN);
  z.push({ id, label: 'Find', x, y: y - 5, w, h: 18, act, field: { text, hint } });
}
function row(d: Dots, m: Digicam, r: Row, i: number, y: number, end: number, left: number, right: number, z: Zone[], column: number | null) {
  const apart = column !== null && column > left + 20 ? column : null;
  if (r.head) { d.textEnd(fit(r.name, end - left), apart ? apart - 7 : end, y + 2, DIM); return; }
  const p = m.page!, on = i === p.row && !m.changes?.strip, typing = m.typing?.id === r.id ? m.typing : null, colour = r.held ? DIM : r.lit ? GREEN : WHITE;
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
    const now = r.was && r.chosen !== false && !r.result ? GREEN : colour, X = apart ? apart + (was ? measure(was) + 14 : 0) : end - measure(value);
    d.text(value, X, y, now);
    if (was) { d.text(was, X - 14 - measure(was), y, GREY); d.icon('tri-right', X - 9, y + 1, GREY); }
    if (!apart) x = X - 7 - (was ? measure(was) + 14 : 0);
  }
  const name = fit(r.name, x - left), w = measure(name);
  if (on) { d.rect(x - w - 3, y - 2, w + 6, 12, WHITE); d.text(name, x - w, y, BLACK); } else d.text(name, x - w, y, colour);
  if (r.lead && x - w - 7 > left) d.textEnd(fit(r.lead, x - w - 7 - left), x - w - 7, y, GREY);
  z.push({ id: 'row-' + r.id, label: r.name + (r.text ? ', ' + r.text : ''), x: x - w - 4, y: y - 5, w: Math.max(stop, x) - x + w + 8, h: ROW - 1, on: r.lit, act: () => { const again = m.page!.row === i; m.choose(i); if (r.run && (!r.step || again)) m.press('set'); else if (again && r.type) m.press('set'); } });
  if (r.share !== undefined) {
    meter(d, right - METER, y, r.share, !!r.held, r.was?.share);
    if (r.set) z.push({ id: 'meter-' + r.id, label: r.name + ' from least to most', x: right - METER - 2, y: y - 5, w: METER + 4, h: ROW - 1, act: () => {}, slide: (sx, _y, again) => { m.choose(i); r.set!(Math.min(1, Math.max(0, (sx * (METER + 4) - 4) / (METER - 4))), again); m.stirred(); } });
  }
}

// ---------------------------------------------------------------- faults and long runs

/** What went wrong stands in the bottom line, with what can be done; more words than fit there stand over it. */
function fault(d: Dots, m: Digicam, f: Frame, laid: Laid) {
  const o = m.fault!, s = m.stills, edge = f.narrow ? f.W - 8 : f.cx - 66, foot = f.narrow ? f.cy - 74 : f.H - 31;
  if (m.engine) wheel(d, m, f, laid); bottom(d, m, f, laid); laid.said = o.said ?? o.text;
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

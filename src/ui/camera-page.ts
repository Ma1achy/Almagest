/**
 * The camera in the hand: the viewfinder, a short column of what is set, and one slider for the value that is lit. While a slider is held all
 * else leaves the picture. Behind Menu a grid of the settings that matter, and the groups with all of them. It comes with the engine.
 */
import { currentGraph } from '../engine/camera/graph/observe';
import type { WhiteTorch } from '../engine/light/carried-lamps';
import { TORCH } from '../engine/export';
import { ChoosePage } from './choose-page';
import { OwnCameras } from './own-cameras';
import { CameraValues, plainStrip, type Metered, type Turn, type ValueId } from './camera-values';
import type { Digicam, Dir, Duty, Page } from './digicam';
import type { Icon } from './dots';
import { ROW, room, type Frame, type Laid } from './paint';
import { rowOf, textOf, type Row } from './rows';
import { grouped } from './say';
import type { Control, Value } from './schema';
import { BLACK, FAINT, GREEN, GREY, WHITE, fit, measure, type Box, type Dots } from './screen';
import { strip } from './strip';

const WEAR = ['filmDust', 'filmHair', 'filmScratches'];
/** One line of the column, one cell of the menu. */
interface Line { id: string; icon?: Icon; name: string; text: string; auto?: boolean; tail?: string; turn?: Turn; run?: () => void; step?: (d: number) => void }
const COLS = 4;
/** What a group begins with; the rest stands behind All. */
const FIRST: Record<string, readonly string[]> = {
  Exposure: ['program', 'meteringMode', 'filmIndex', 'filmTracking', 'stackCount', 'filmLong', 'alexaLong', 'cineFrame'],
  Lens: ['slot-lens', 'slot-body', 'imaxLens', 'focalLength_mm', 'filmAperture', 'apertureDiameterM', 'zoomLens', 'digitalZoom', 'unlockOptics', 'motionBlurStrength'],
  Film: ['slot-stock', 'slot-reader', 'filmLeak', 'wear', 'filmAgeYears', 'filmDevelopmentMin', 'filmTemperatureC', 'filmPresentation'],
  Sensor: ['fullWellElectrons', 'readNoiseElectrons'],
  Look: ['drawn', 'drawnLines', 'drawnDots', 'drawnSketch', 'drawnPen', 'drawnSlip', 'whiteBalance', 'whiteKelvin', 'tonemapMode', 'displayGainMult', 'pressSaturation', 'pressDetail', 'presentMode'],
};

export class CameraPage {
  readonly values: CameraValues;
  readonly mine: OwnCameras;
  readonly list: ChoosePage;
  /** The value in the hand: since when nothing else is shown, and what the meter said before. */
  private held: { id: string; before: Metered | null; drag: boolean } | null = null;
  private pressed = { id: '', at: -1e9, share: 0 };
  private helps = { histogram: false, grid: false };
  /** How much of the picture is dark to bright, in 24 steps. */ private light: { bins: number[]; at: number; asked: boolean } = { bins: [], at: -1e9, asked: false };
  constructor(private readonly m: Digicam) {
    this.mine = new OwnCameras(m.out.store); this.values = new CameraValues(m.engine!, this.mine); this.list = new ChoosePage(m, this); m.camRow = 1;
    try { Object.assign(this.helps, (JSON.parse(m.out.store?.getItem(KEPT) ?? '{}') as { helps?: object }).helps); } catch { /* none of them */ }
  }
  /** The choice used to stand beside the column; it has a page of its own. */ get open() { return false; }
  metered(x: Metered | null) { const was = this.values.metered; this.values.metered = x; if (JSON.stringify(was) !== JSON.stringify(x)) this.m.touch(); }
  /** Whether wheel and bottom line leave the picture to the slider that is held. */ alone(_f: Frame) { const m = this.m; return m.awake && !!this.held && (m.mode === 'camera' && !m.page || m.page?.id === 'quick' || m.page?.id === 'gear'); }
  /** Held in the hand and used with a finger: no wheel and no line of words here, but a button to press. */ byTouch(f: Frame) { const m = this.m; return m.hand === 'touch' && m.mode === 'camera' && m.awake && !m.page && !m.measure && f.form !== 'wide'; }
  /** The menu and the sheet of pictures take the room of the wheel. */ ownFoot(f: Frame) { const id = this.m.page?.id; return this.m.hand === 'touch' && f.form !== 'wide' && (id === 'quick' || id === 'films' || id === 'devices'); }

  // ---------------------------------------------------------------- what stands there

  private device(): Line { const m = this.m, e = m.engine!, S = e.session, film = e.film.onFilm(S), n = this.values.changed().length; return { id: 'device', icon: 'small-body', name: 'Camera', text: S.obs.ownCamera ? S.obs.ownCamera.slice(0, 40) : film ? e.film.partName(S, 'body').replace(/ (·|\().*$/, '') : e.film.deviceInUse(S), tail: n ? 'Changed' : undefined, run: () => this.choose('devices') }; }
  private part(slot: 'lens' | 'stock', name: string, icon: Icon): Line { const m = this.m, e = m.engine!; return { id: 'slot-' + slot, icon, name, text: e.film.partName(e.session, slot).replace(/^(Kodak|Fujifilm|Canon) /, '').replace(/ ?ƒ.*$/, ''), run: () => slot === 'stock' ? this.choose('films') : this.choose('parts', slot) }; }
  private value(id: ValueId): Line | null { const t = this.values.get(id); return t && { id, icon: t.icon, name: t.name, text: t.text, auto: t.auto, turn: t }; }
  private filters(): Line { const m = this.m, e = m.engine!; return { id: 'filters', icon: 'small-film', name: 'Filters', text: e.film.steps(e.session).find(s => s.id === 'Filters')?.text.replace(/\bf\d+[a-z]+\b/g, t => t.toUpperCase()) ?? '', run: () => m.open('colours', {}, !!m.page) }; }
  private choose(id: 'devices' | 'films' | 'parts', slot?: string) {
    const m = this.m; m.open(id, slot ? { slot } : {}, !!m.page); this.list.follow(); if (!this.list.on) m.page!.row = Math.max(0, m.rows().findIndex(r => r.lit)); m.touch();
  }
  /** The column. */
  lines(): Line[] {
    const m = this.m, e = m.engine!, S = e.session, film = e.film.onFilm(S), some = (...l: (Line | null)[]) => l.filter((x): x is Line => !!x), v = (id: ValueId) => this.value(id), drawn = m.drawing!.line().map((r): Line => ({ id: r.id, icon: 'small-film', name: r.name, text: r.text ?? '', run: r.run }));
    const body = film ? some(v('focal'), v('aperture'), v('time'), this.part('stock', 'Film', 'small-film'), v('exposure')) : some(v('focal'), v('aperture'), v('focal') ? null : this.filters(), v('time'), v('iso'), v('iso') ? null : v('stack'), v('exposure'), v('zoom'));
    return [this.device(), ...body, ...drawn, { id: 'all', name: 'Menu', text: 'Menu', run: () => m.open('quick', { row: 0 }) }];
  }
  /** For whoever reads the column as rows. */
  rows(): Row[] { return this.lines().map(l => ({ id: l.id, name: l.name, text: l.text, run: l.run, share: l.turn?.share, step: l.turn?.step, set: l.turn?.set })); }
  get at() { return this.m.camRow % this.lines().length; }
  get now(): Row | undefined { return this.rows()[this.at]; }
  /** The menu: a dozen settings, and the groups. */
  cells(): Line[] {
    const m = this.m, e = m.engine!, S = e.session, film = e.film.onFilm(S), v = (id: ValueId) => this.value(id), row = (r: Row | undefined, icon: Icon): Line | null => r ? { id: r.id, icon, name: r.name, text: r.text ?? '', step: r.step && (d => r.step!(d)) } : null;
    const lamp = this.lamp()[0], tracking = m.from(['filmTracking'])[0], drawn = m.from(['drawn'])[0];
    const kept: Line | null = this.device().tail || S.obs.ownCamera ? { id: 'own', icon: 'small-body', name: 'Own camera', text: 'Save', run: () => m.open('camera', {}, true) } : null;
    return [this.device(), kept, film ? this.part('lens', 'Lens', 'small-lens') : this.filters(), film ? this.part('stock', 'Film', 'small-film') : null, row(m.programRow(), 'small-mode'), v('focal'), v('aperture'), v('time'), v('iso'), v('exposure'), v('white'),
      row(m.from(['meteringMode'])[0], 'small-meter'), row(lamp, 'small-lamp'), v('stack'), v('zoom'), row(tracking, 'small-turn'), row(drawn, 'small-film')].filter((x): x is Line => !!x).slice(0, 16);
  }
  /** The lines of the menu for the page: the cells, then the groups. */
  menuRows(): Row[] { return [...this.cells().map((l): Row => ({ id: 'cell-' + l.id, name: l.name, text: l.text, run: () => this.use(l) })), ...this.groups().map((g, i): Row => ({ id: 'group-' + g, name: g, run: () => this.m.open('gear', { tab: i }, true) }))]; }
  private use(l: Line) { const p = this.m.page!; if (l.turn) p.more = !p.more; else if (l.run) l.run(); else l.step?.(1); }

  // ---------------------------------------------------------------- the groups

  groups(): string[] { const e = this.m.engine!, film = e.film.onFilm(e.session); return ['Exposure', 'Lens', film ? 'Film' : 'Sensor', 'Look', 'Bands', ...this.lamp().length ? ['Lamps'] : [], 'Helps'].filter(g => this.all(g).length); }
  /** Every line of a group. */
  private all(group: string): Row[] {
    const m = this.m, e = m.engine!, S = e.session, film = e.film.onFilm(S), of = (test: (c: Control) => boolean) => e.controls.filter(c => test(c) && (c.visibleWhen?.() ?? true)).map(c => rowOf(c, m.edits)), stage = (...names: string[]) => of(c => c.tab === 'observation' && names.includes(c.section));
    const slot = (s: 'lens' | 'body' | 'stock' | 'reader', name: string): Row[] => film ? [{ id: 'slot-' + s, name, text: e.film.partName(S, s), run: () => { if (s === 'stock') this.choose('films'); else m.open('parts', { slot: s }, true); }, does: 'List' }] : [];
    const flip = (id: 'histogram' | 'grid', name: string): Row => { const go = () => { this.helps[id] = !this.helps[id]; this.keep(); m.touch(); }; return { id: 'help-' + id, name, text: this.helps[id] ? 'On' : 'Off', step: go, run: go, does: this.helps[id] ? 'Off' : 'On' }; };
    switch (group) {
      case 'Exposure': return [m.programRow(), ...stage('Exposure')];
      case 'Lens': return [...slot('lens', 'Lens'), ...slot('body', 'Body'), ...stage('Optics'), ...m.from(['digitalZoom', 'motionBlurStrength'])];
      case 'Film': return [...slot('stock', 'Film'), ...slot('reader', 'Print or scan'), ...this.wear(), ...stage('Medium', 'Processing')];
      case 'Sensor': return stage('Medium');
      case 'Look': return [...stage(...film ? ['Display'] : ['Processing', 'Display']), m.pathRow()];
      case 'Bands': return [...stage('Filters'), ...of(c => c.section === 'Other senses')];
      case 'Lamps': return this.lamp();
      default: return [flip('histogram', 'Histogram'), flip('grid', 'Grid')];
    }
  }
  group(p: Page): Row[] {
    const name = this.groups()[p.tab] ?? 'Exposure', all = this.all(name), first = FIRST[name], few = first ? all.filter(r => first.includes(r.id)).sort((a, b) => first.indexOf(a.id) - first.indexOf(b.id)).slice(0, 8) : all;
    if (few.length >= all.length - 1) return all;
    return [...p.more ? [...few, ...all.filter(r => !few.includes(r))] : few, { id: 'all-of', name: p.more ? 'Fewer' : 'All', text: p.more ? undefined : String(all.length), run: () => { p.more = !p.more; if (!p.more) p.row = 0; this.m.touch(); }, does: p.more ? 'Fewer' : 'All' }];
  }
  /** What was changed of the preset, and the way to keep it: a name, back to the preset, and each value with what it was. */
  own(): Row[] {
    const m = this.m, e = m.engine!, S = e.session, off = this.values.changed(), known = this.mine.of(S.obs.ownCamera), name = known?.name ?? this.mine.fresh(this.device().text), p = this.values.preset();
    const save = (n: string) => { const c = m.out.small?.() as HTMLCanvasElement | undefined, ok = this.mine.save(S, n, c?.toDataURL?.('image/jpeg', .8)); m.sound(ok ? 'saved' : 'no'); m.tell(ok ? 'Camera kept' : 'Not kept on this device', ok ? 'green' : 'amber'); e.changed(); m.closePage(); m.touch(); return true; };
    const rows: Row[] = [{ id: 'own-save', name: 'Save as', text: name, typed: name, type: t => !!t.trim() && save(t) }];
    if (off.length) rows.push({ id: 'own-back', name: 'Back to preset', run: () => { e.history.edit(() => this.back()); e.changed(); m.sound('ok'); m.closePage(); m.touch(); }, does: 'Back' });
    if (known) rows.push({ id: 'own-drop', name: 'Delete ' + known.name, run: () => { this.mine.drop(known.id); delete S.obs.ownCamera; m.sound('back'); m.tell('Deleted'); m.closePage(); m.touch(); }, does: 'Delete' });
    for (const k of off) {
      const c = e.control(k); if (!c?.read || !(c.visibleWhen?.() ?? true)) continue;
      const v = Reflect.get(p.obs, k) as Value | null | undefined, { share: _share, set: _set, ...line } = rowOf(c, m.edits), say = (t: string) => k === 'filmAperture' ? 'F' + t.replace(' f-number', '') : t; void _share; void _set;
      rows.push({ ...line, text: say(line.text ?? ''), ...v !== undefined && v !== null && typeof v !== 'object' ? { was: { text: say(textOf(c, v)) } } : {}, apart: k === off[0] });
    }
    return rows;
  }
  /** All as the preset, or the own camera, has it. */
  private back() { const e = this.m.engine!, S = e.session, own = this.mine.of(S.obs.ownCamera), chosen = S.obs.lookChosen; if (own) this.mine.use(S, own); else { e.film.useDevice(S, currentGraph(S.obs).device); S.obs.lookChosen = chosen; } S.customBands = [...S.obs.bandIds]; }
  /** The first of the films: none of them, each scene in its own. */
  automatic(): Row {
    const m = this.m, e = m.engine!, S = e.session;
    return { id: 'film-automatic', name: 'Automatic', lit: e.film.automatic(S), does: 'Use', run: () => { m.sound('ok'); e.history.edit(() => e.film.useAutomatic(S)); S.customBands = [...S.obs.bandIds]; e.changed(); m.touch(); } };
  }
  /** The flashlight: on or off, and while it is on how bright, how wide and how warm. Only where something can be near. */
  lamp(): Row[] {
    const m = this.m, e = m.engine!, t = e.torch, white = t && 'lumens' in t ? t : null; if (!e.system) return [];
    const flip = () => { e.lightTorch(!e.torch); m.sound('ok'); m.touch(); }, put = (set: Partial<WhiteTorch>) => { e.history.edit(() => e.lightTorch(true, set)); e.changed(); m.touch(); };
    const other = () => put({ kelvin: white && white.kelvin >= 4000 ? 2900 : 5000 });
    const line = (id: 'lumens' | 'degrees', name: string, text: string, log: boolean, d: number): Row => { const [lo, hi] = TORCH[id], v = id === 'lumens' ? white!.lumens : t!.degrees, share = log ? Math.log(v / lo) / Math.log(hi / lo) : (v - lo) / (hi - lo), to = (s: number) => { const x = Math.min(1, Math.max(0, s)), n = log ? lo * (hi / lo) ** x : lo + (hi - lo) * x; put({ [id]: log ? Number(n.toPrecision(2)) : Math.round(n) }); }; return { id: 'torch-' + id, name, text, share, step: k => to(share + k * d), set: to }; };
    return [{ id: 'torch', name: 'Flashlight', text: t ? 'On' : 'Off', step: flip, run: flip, does: t ? 'Off' : 'On' },
      ...t ? [...white ? [line('lumens', 'Brightness', grouped(white.lumens) + ' lm', true, .05)] : [], line('degrees', 'Width', t.degrees + '°', false, .04), { id: 'torch-colour', name: 'Bulb', text: !white ? 'Infrared' : white.kelvin < 4000 ? 'Warm' : 'White', step: other, run: other, does: '' } as Row] : []];
  }
  /** Dust, hair and scratches together; each has its own line behind All. */
  private wear(): Row[] {
    const m = this.m, e = m.engine!, all = WEAR.map(id => e.control(id)).filter(c => c && (c.visibleWhen?.() ?? true)); if (all.length < WEAR.length) return [];
    const now = all.reduce((s, c) => s + Number(c!.read!()), 0) / all.length, put = (v: number) => { const to = Math.round(20 * Math.min(1, Math.max(0, v))) / 20; e.history.edit(() => { for (const c of all) c!.write!(to); }); e.changed(); m.touch(); };
    return [{ id: 'wear', name: 'Wear', text: Math.round(100 * now) + ' %', share: now, step: d => put(now + d * .05), set: put }];
  }
  private keep() { try { this.m.out.store?.setItem(KEPT, JSON.stringify({ helps: this.helps })); } catch { /* for this visit */ } }

  // ---------------------------------------------------------------- the hands

  private hold(id: string, drag: boolean, ms = 0) {
    const m = this.m; if (this.held?.id !== id) this.held = { id, before: this.values.metered, drag }; this.held.drag = drag;
    m.later('camera-hold', drag ? 60_000 : ms, () => { this.held = null; }); m.touch();
  }
  /** By a key, a button or the wheel of a mouse: to the next stop. */
  private stepped(t: Turn, d: number, again: boolean) { this.hold(t.id, false, 1100); this.m.later('camera-glide', 0, () => {}); t.step(d, again); }
  private near(t: Turn, share: number, dots: number, w: number) { return t.stops.filter(s => Math.abs(s.at - share) * w <= dots).sort((a, b) => Math.abs(a.at - share) - Math.abs(b.at - share))[0]; }
  /** Goes there in a few steps, softly at the end; at once where motion is unwelcome. */
  private glide(id: ValueId, to: number) {
    const m = this.m, from = this.values.get(id)?.share; if (from === undefined) return;
    if (m.engine!.still || Math.abs(from - to) < .01) { this.values.get(id)?.set(to, true); return; }
    let k = 0; const on = () => { k++; const s = 1 - (1 - k / 5) ** 2; this.values.get(id)?.set(k === 5 ? to : from + (to - from) * s, true); if (k < 5) m.later('camera-glide', 22, on); }; on();
  }
  private slide(t: Turn, w: number, x: number, again: boolean) {
    const m = this.m, id = t.id, share = Math.min(1, Math.max(0, x)), now = m.now(); this.hold(id, true);
    if (!again) {
      const twice = this.pressed.id === id && now - this.pressed.at < 350 && Math.abs(this.pressed.share - share) * w < 5; this.pressed = { id, at: twice ? -1e9 : now, share };
      if (twice && t.home) { m.later('camera-glide', 0, () => {}); t.home(); m.sound('ok'); return; }
      t.set(t.share, false); this.glide(id, this.near(t, share, 6, w)?.at ?? share); m.sound('gauge'); return;
    }
    // A finger that only rests does not break the way to where it was put down.
    if (Math.abs(share - this.pressed.share) * w < 1.5) return; this.pressed.at = -1e9; m.later('camera-glide', 0, () => {});
    const stop = this.near(t, share, 2, w), to = stop?.at ?? share, was = t.share; if (Math.abs(to - was) < 1e-4) return;
    this.pressed.share = -1; t.set(to, true); if (t.stops.some(s => s.at > Math.min(was, to) && s.at < Math.max(was, to) || s === stop)) { m.sound('gauge'); m.out.buzz?.(8); }
  }
  private let(t: ValueId, w: number) { const x = this.values.get(t); if (x && !x.auto) { const s = this.near(x, x.share, 5, w); if (s && Math.abs(s.at - x.share) > 1e-4) this.glide(t, s.at); } this.hold(t, false, 700); }
  /** What was typed in place of a value. */
  enter(): boolean { const m = this.m, t = this.typing(); if (!t) return false; const ok = t.type?.(m.typing!.text) ?? false; if (ok) m.typing = null; m.sound(ok ? 'ok' : 'no'); m.touch(); return true; }
  private typing(): Turn | null { const id = this.m.typing?.id; return id?.startsWith('value-') ? this.values.get(id.slice(6) as ValueId) : null; }

  duty(): Record<Dir, Duty> {
    const m = this.m, rows = this.lines(), l = rows[this.at]!, go = (d: number) => () => { m.camRow = (this.at + d + rows.length) % rows.length; this.held = null; m.sound('move'); m.touch(); }, t = l.turn;
    const step = (d: number): Duty => t ? [d > 0 ? t.auto ? 'Set' : 'Turn' : '', again => this.stepped(t, d, again), 'gauge'] : d < 0 && l.tail ? ['Changes', () => m.open('camera')] : d > 0 && l.run ? [l.id === 'all' ? 'Open' : 'Change', () => l.run!()] : ['', null];
    return { up: m.observe!.on ? ['Night', () => m.turn('time')] : ['', go(-1)], down: ['Next', go(1)], left: step(-1), right: step(1),
      set: m.typing ? ['Set', () => m.enter()] : l.id === 'all' ? ['Open', () => l.run!()] : ['Take', () => m.heard(m.shoot(), 'No picture')] };
  }
  /** In the menu the arrows go from cell to cell; the middle takes a value into the hand, and then left and right turn it. */
  menuDuty(): Record<Dir, Duty> {
    const m = this.m, p = m.page!, cells = this.cells(), n = cells.length, g = this.groups().length, c = cells[p.row], to = (i: number) => () => { p.row = i; p.more = false; m.sound('move'); m.touch(); }, t = c?.turn, last = Math.floor((n - 1) / COLS) * COLS;
    if (m.typing) return { up: ['', null], down: ['', null], left: ['', null], right: ['', null], set: ['Set', () => m.enter()] };
    if (t && p.more) { const by = (d: number): Duty => [d > 0 ? 'Turn' : '', again => this.stepped(t, d, again), 'gauge']; return { up: ['', null], down: ['', null], left: by(-1), right: by(1), set: ['Done', () => { p.more = false; this.held = null; m.touch(); }] }; }
    const under = p.row < n ? p.row + COLS < n ? p.row + COLS : p.row < last ? n - 1 : n : null;
    return { left: ['', p.row > 0 ? to(p.row - 1) : null], right: ['Next', p.row < n + g - 1 ? to(p.row + 1) : null], up: ['', p.row >= n ? to(last) : p.row >= COLS ? to(p.row - COLS) : null], down: ['', under === null ? null : to(under)],
      set: [t ? 'Turn' : c?.step ? 'Change' : 'Open', () => m.runRow()] };
  }

  // ---------------------------------------------------------------- drawing

  /** Where the slider lies: over the bottom line, in the middle; on a narrow screen as wide as that. */
  private lies(f: Frame): [x: number, y: number, w: number] {
    if (this.ownFoot(f)) return f.form === 'upright' ? [14, f.H - f.inset.b - 76, f.W - 28] : [Math.round(f.W / 2) - 140, f.H - f.inset.b - 62, 280];
    if (this.byTouch(f)) return f.form === 'upright' ? [14, f.H - f.inset.b - 94, f.W - 28] : [Math.round(f.W / 2) - 140, f.H - f.inset.b - 44, 280];
    return (f.form === 'upright') ? [12, f.cy - 130, f.W - 24] : f.form === 'low' ? [Math.round(f.W / 2) - 150, f.H - 80, 270] : [Math.round(f.W / 2) - 150, f.H - 90, 300];
  }
  private lay(d: Dots, f: Frame, laid: Laid, t: Turn) {
    const m = this.m, [x, y, w] = this.lies(f), held = this.held?.id === t.id, typing = m.typing?.id === 'value-' + t.id, at = strip(d, t, x, y, w, held, typing ? m.typing!.text : undefined), b = at.band, deep = m.hand === 'touch' ? 6 : 3;
    laid.zones.push({ id: 'strip-' + t.id, label: `${t.name}, ${t.text}`, x: b.x - 6, y: b.y - deep, w: b.w + 12, h: b.h + 8 + deep, act: () => {}, now: [(t.share * (b.w - 1) + 6) / (b.w + 12), null], slide: (sx, _y, again) => { this.slide(t, b.w, (sx * (b.w + 12) - 6) / (b.w - 1), again); m.stirred(); }, done: () => this.let(t.id, b.w), turn: by => { this.rolled += by; const n = Math.trunc(this.rolled / 40); this.rolled -= n * 40; if (n) this.stepped(t, Math.sign(n), true); }, folds: true });
    if (at.self && t.self) laid.zones.push({ id: 'self-' + t.id, label: `${t.name}, automatic`, ...at.self, on: t.auto, act: () => { t.self!(); m.sound('ok'); this.hold(t.id, false, 700); } });
    if (typing) laid.zones.push({ id: 'type-value-' + t.id, label: t.name, ...at.label, act: () => {}, field: { text: m.typing!.text, hint: '' } });
    else if (t.type) laid.zones.push({ id: 'value-' + t.id, label: `${t.name}: type a value`, ...at.label, act: () => { m.typing = { id: 'value-' + t.id, text: t.typed ?? '' }; m.sound('open'); m.touch(); } });
    laid.areas.push(room({ x, y: y - 24, w, h: 60 }));
    if (held) this.along(d, x, y - 40, w, t.id);
  }
  private rolled = 0;
  /** What the camera moved because of what is turned. */
  private along(d: Dots, x: number, y: number, w: number, id: ValueId) {
    const before = this.held?.before, bits: [Icon, string, string][] = [];
    for (const other of ['aperture', 'time', 'iso'] as const) if (other !== id && (id === 'aperture' || id === 'time' || id === 'iso' || id === 'exposure')) {
      const t = this.values.get(other); if (!t?.auto) continue; const was = before && (other === 'aperture' ? 'F' + Number(before.f.toPrecision(2)) : other === 'time' ? this.values.sayTime(before.seconds) : before.iso ? String(Math.round(before.iso)) : ''); bits.push([t.icon, was && was !== t.text ? was : t.text, was && was !== t.text ? t.text : '']);
    }
    let X = Math.round(x + (w - bits.reduce((a, b) => a + 15 + measure(b[1]) + (b[2] ? measure(b[2]) + 12 : 0) + 16, -16)) / 2);
    for (const [icon, a, b] of bits) { d.icon(icon, X, y - 2, GREY); X = d.text(a, X + 15, y, GREY); if (b) { d.icon('tri-right', X + 3, y + 1, GREY); X = d.text(b, X + 11, y, WHITE); } X += 16; }
  }
  /** Every second or so while it is shown: the last picture, in 24 steps from dark to bright. */
  private histogram(d: Dots, x: number, y: number) {
    const m = this.m, L = this.light, now = m.now();
    if (now - L.at > 400 && !L.asked && m.out.peek) { L.asked = true; m.out.peek(small => { L.asked = false; L.at = m.now(); const c = small as HTMLCanvasElement, p = c.getContext('2d', { willReadFrequently: true })?.getImageData(0, 0, c.width, c.height).data; if (!p) return; const n = new Array<number>(24).fill(0); for (let i = 0; i < p.length; i += 4) n[Math.min(23, Math.floor((.2126 * p[i]! + .7152 * p[i + 1]! + .0722 * p[i + 2]!) / 256 * 24))]!++; const top = Math.max(1, ...n.slice(1)); L.bins = n.map(v => Math.min(1, v / top)); m.touch(); }); }
    if (!L.bins.length) return; L.bins.forEach((v, i) => { const h = Math.round(v * 14); if (h) d.rect(x + i * 2, y + 14 - h, 2, h, WHITE); }); d.rect(x - 1, y + 15, 50, 1, WHITE);
  }
  /** The viewfinder and what is set. */
  draw(d: Dots, f: Frame, laid: Laid) {
    const m = this.m, touch = this.byTouch(f), c = m.taking ? GREEN : WHITE, X1 = f.W - 13, Y1 = f.H - 13, held = this.held, lines = this.lines(), lit = lines[this.at]!, t = lit.turn, mx = Math.round(f.W / 2), my = Math.round(f.H / 2) - (f.form === 'low' ? 24 : 0);
    if (!touch) for (const [x, y, a, b] of [[12, 12, 1, 1], [X1, 12, -1, 1], [12, Y1, 1, -1], [X1, Y1, -1, -1]] as const) { d.line(x, y, x + 10 * a, y, c); d.line(x, y, x, y + 10 * b, c); }
    if (this.helps.grid) for (const k of [1, 2]) { d.line(Math.round(f.W * k / 3), 0, Math.round(f.W * k / 3), f.H, FAINT, 2); d.line(0, Math.round(f.H * k / 3), f.W, Math.round(f.H * k / 3), FAINT, 2); }
    const light = this.helps.histogram || !!held && ['aperture', 'time', 'iso', 'exposure'].includes(held.id); if (light) this.histogram(d, (f.form === 'upright') ? f.W - 64 : f.W - 76, 24);
    if (!m.page && !(held && held.id === 'focal')) for (const a of [-1, 1]) for (const b of [-1, 1]) { d.line(mx + a * 24, my + b * 17, mx + a * 17, my + b * 17, held ? GREEN : c); d.line(mx + a * 24, my + b * 17, mx + a * 24, my + b * 10, held ? GREEN : c); }
    if (m.page?.id === 'quick') { this.menu(d, f, laid); return; }
    // The wheel is up for a moment: it has the lower corner to itself.
    if (touch && m.ring) return;
    if (t) this.lay(d, f, laid, t);
    if (held && t) return;
    if (touch) this.fingers(d, f, laid, lines); else if (f.form === 'wide' || !m.ring) this.column(d, f, laid, lines);
  }
  private column(d: Dots, f: Frame, laid: Laid, lines: Line[]) {
    const m = this.m, [, y0] = this.lies(f), left = (f.form === 'upright') ? 12 : 25, x = left + 19, foot = (f.form === 'upright') ? y0 - 32 : f.form === 'low' ? y0 - 26 : y0 + 26, top = foot - lines.length * ROW + 6, most = (f.form === 'upright') ? f.W - x - 12 : Math.min(150, Math.round(f.W / 2) - 160 - x);
    lines.forEach((l, i) => {
      const y = top + i * ROW, on = i === this.at, text = fit(l.text || l.name, most), w = measure(text); if (y < 14) return;
      if (l.icon) d.icon(l.icon, left, y - 2, l.auto ? GREY : WHITE);
      if (on) { d.rect(x - 3, y - 2, w + 6, 12, WHITE); d.text(text, x, y, BLACK); } else d.text(text, x, y, l.auto ? GREY : WHITE);
      if (l.tail) { d.text(l.tail, x + w + 8, y, GREEN); laid.zones.push({ id: 'changes', label: 'What was changed', x: x + w + 5, y: y - 5, w: measure(l.tail) + 7, h: ROW - 1, act: () => m.open('camera') }); }
      laid.zones.push({ id: 'quick-' + l.id, label: l.name + (l.text && l.text !== l.name ? ', ' + l.text : ''), x: left - 3, y: y - 5, w: w + 26, h: ROW - 1, on, act: () => { const again = this.at === i; m.camRow = i; this.held = null; if (l.run && (again || l.id === 'all')) l.run(); m.touch(); } });
    });
  }
  /** For fingers: the settings in one row over the slider, and a button that takes the picture. */
  private fingers(d: Dots, f: Frame, laid: Laid, lines: Line[]) {
    const m = this.m, [x0, y0, w0] = this.lies(f), y = y0 - 48, short = (l: Line, on: boolean) => on || l.turn || !l.icon ? fit(l.text || l.name, 80) : '', signed = (l: Line, on: boolean) => !!l.icon && (on || !l.turn), wide = (l: Line) => { const on = l === lines[this.at], t = short(l, on); return (signed(l, on) ? 11 : 0) + (signed(l, on) && t ? 4 : 0) + (t ? measure(t) : 0); }, gap = 13, all = lines.reduce((a, l) => a + wide(l) + gap, -gap), at = this.at;
    // Too long for the screen: the lit one comes to the middle.
    let before = 0; for (let i = 0; i < at; i++) before += wide(lines[i]!) + gap; let x = all <= w0 ? Math.round(x0 + (w0 - all) / 2) : Math.round(Math.min(x0, Math.max(x0 + w0 - all, x0 + w0 / 2 - before - wide(lines[at]!) / 2)));
    lines.forEach((l, i) => {
      const on = i === at, w = wide(l), text = short(l, on), sign = signed(l, on), X = x; x += w + gap; if (X < x0 - 4 || X + w > x0 + w0 + 4) return;
      const c = on ? BLACK : l.auto ? GREY : WHITE; if (on) d.rect(X - 4, y - 5, w + 8, 18, WHITE); if (sign) d.icon(l.icon!, X, y - 2, c); if (text) d.text(text, X + (sign ? 15 : 0), y, c);
      laid.zones.push({ id: 'quick-' + l.id, label: l.name + ', ' + l.text, x: X - 7, y: y - 10, w: w + gap, h: 27, on, act: () => { const again = this.at === i; m.camRow = i; if (l.run && (again || l.id === 'all')) l.run(); m.touch(); } });
    });
    const X0 = f.side === 'right' ? f.W - f.inset.r - 48 : f.inset.l + 12, b: Box = { x: X0, y: f.form === 'upright' ? f.H - f.inset.b - 42 : Math.round(f.H / 2) - 18, w: 36, h: 36 }, cx = b.x + 17.5, cy = b.y + 17.5;
    for (let j = 0; j < 36; j++) for (let i = 0; i < 36; i++) { const r = Math.hypot(i - 17.5, j - 17.5); if (r > 15.4 && r < 17.4 || r < 12.6) d.dot(b.x + i, b.y + j, r < 12.6 && m.taking ? GREEN : WHITE); }
    laid.zones.push({ id: 'shutter', label: 'Take a picture', x: Math.round(cx) - 20, y: Math.round(cy) - 20, w: 40, h: 40, act: () => m.heard(m.shoot(), 'No picture') });
    laid.areas.push(room({ x: x0, y: y - 8, w: w0, h: 24 }), room(b));
  }
  private menu(d: Dots, f: Frame, laid: Laid) {
    const m = this.m, p = m.page!, cells = this.cells(), low = f.form === 'low', [, y0] = this.lies(f), x0 = (f.form === 'upright') ? 12 : 25, cw = (f.form === 'upright') ? Math.floor((f.W - 22) / COLS) : 64, ch = low ? 33 : 38, h = Math.ceil(cells.length / COLS) * ch + 22, top = (f.form === 'upright') ? y0 - 34 - h : low ? 16 : Math.round(f.H / 2 - h / 2), turning = this.held && cells[p.row]?.turn;
    if (cells[p.row]?.turn) this.lay(d, f, laid, cells[p.row]!.turn!);
    if (turning) return;
    cells.forEach((l, k) => {
      const x = x0 + (k % COLS) * cw, y = top + Math.floor(k / COLS) * ch, on = k === p.row, c = on ? BLACK : l.auto ? GREY : WHITE;
      if (on) { d.rect(x, y, cw - 3, ch - 3, WHITE); if (p.more) d.frame(x - 2, y - 2, cw + 1, ch + 1, GREEN); } if (l.icon) d.icon(l.icon, x + 5, y + 5, c); if (l.auto) d.textEnd('A', x + cw - 9, y + 7, c); if (l.tail) d.rect(x + cw - 13, y + 7, 4, 4, GREEN);
      d.text(measure(l.text) <= cw - 9 ? l.text : fit(l.text.split(' ').slice(0, l.id === 'slot-lens' ? 3 : 1).join(' '), cw - 9), x + 5, y + ch - 14, c);
      laid.zones.push({ id: 'cell-' + l.id, label: `${l.name}, ${l.text}`, x, y, w: cw - 3, h: ch - 3, on, act: () => { const again = p.row === k; p.row = k; p.more = false; if (!l.turn || again) this.use(l); m.touch(); } });
    });
    let x = x0; const y = top + Math.ceil(cells.length / COLS) * ch + 8;
    this.groups().forEach((g, i) => { const w = measure(g), on = p.row === cells.length + i; if (on) { d.rect(x - 3, y - 2, w + 6, 12, WHITE); d.text(g, x, y, BLACK); } else d.text(g, x, y); laid.zones.push({ id: 'group-' + g, label: g, x: x - 4, y: y - 6, w: w + 9, h: 19, act: () => m.open('gear', { tab: i }, true) }); x += w + ((f.form === 'upright') ? 7 : 12); });
    laid.areas.push(room({ x: x0, y: top, w: COLS * cw, h }));
  }
  /** Under a group: the slider of the line that is lit. */
  under(d: Dots, f: Frame, laid: Laid) {
    const m = this.m, r = m.rows()[m.page!.row]; if (m.page?.id !== 'gear' || !r?.set || r.share === undefined || f.form === 'low' || (f.form === 'upright')) return;
    const own = ({ focalLength_mm: 'focal', filmAperture: 'aperture', apertureDiameterM: 'aperture', filmSeconds: 'time', exposureTimeSec: 'time', iso: 'iso', whiteKelvin: 'white', stackCount: 'stack', digitalZoom: 'zoom', displayGainMult: 'exposure', filmIndex: 'exposure' } as Partial<Record<string, ValueId>>)[r.id], t = own && this.values.get(own); if (t) { this.lay(d, f, laid, t); return; }
    const [x, y, w] = this.lies(f), at = strip(d, plainStrip(r.name, r.text ?? '', r.share, r.was?.share), x, y, w), b = at.band;
    laid.zones.push({ id: 'strip-' + r.id, label: `${r.name}, ${r.text}`, x: b.x - 6, y: b.y - 3, w: b.w + 12, h: b.h + 11, act: () => {}, slide: (sx, _y, again) => { r.set!(Math.min(1, Math.max(0, (sx * (b.w + 12) - 6) / (b.w - 1))), again); m.stirred(); }, folds: true }); laid.areas.push(room({ x, y: y - 24, w, h: 60 }));
  }
}
const KEPT = 'almagest.camera';

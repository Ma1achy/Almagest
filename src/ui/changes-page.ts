/** What was changed of a galaxy, each with a box to switch it, and what can be done with all of it. It comes with the engine. */
import { DISCS, type DiscState } from '../universe/systems/hole';
import type { Edits } from '../universe/systems/edit';
import type { Digicam, Dir, Duty } from './digicam';
import type { PageEngine as Engine } from './page-engine';
import { fitsMap } from './chart';
import { drawLimits } from './map-lines';
import { dotted, toDots } from './over';
import { frameOf, type Laid } from './paint';
import { SeedsPage } from './seeds-page';
import { rowOf, shareOf, textOf, type Row } from './rows';
import type { Control, Value } from './schema';
import * as say from './say';
import { BLACK, GREEN, GREY, type Dots } from './screen';
import type { V3 } from './travel';
import { AddPage, belongs, farWords, wordOf } from './add-page';

/** What a galaxy comes from, by the words of the page: the rest of its values are under More. */
const CAUSES = [['intrinsicLum1e6LsunR', 'Mass'], ['gasFraction', 'Gas'], ['bulge', 'Bulge'], ['bar', 'Bar'], ['arms', 'Arms'], ['companions', 'Companions']] as const;
const MAIN = ['orbit.a', 'radius', 'mass', 'day', 'tilt', 'air', 'temperature'];
/** Shorter here than in the record. */
const SHORT: Record<string, string> = { day: 'Day', tilt: 'Tilt', radius: 'Size' };
/** km across, of a world as wide as the Earth. */
const EARTH = 12742;
const suns = (m: number) => m >= 1e12 ? say.value(m / 1e12) + ' trillion suns' : m >= 1e9 ? say.value(m / 1e9) + ' billion suns' : say.value(m / 1e6) + ' million suns', percent = (v: number) => (v > 0 && v < .01 ? say.value(v * 100) : Math.round(v * 100)) + ' %';

/** A cause in the words of the page. */
const caused = (id: string, v: number, mass: number) => id === 'intrinsicLum1e6LsunR' ? suns(mass) : id === 'arms' ? String(v) : percent(v);

/** Far enough from the edge of the picture to be taken hold of. */
const inside = (d: Dots, p: [number, number] | null) => !!p && p[0] >= 9 && p[1] >= 9 && p[0] <= d.w - 9 && p[1] <= d.h - 9;
const solid = (d: Dots, way: readonly ([number, number] | null)[], c: number) => { for (let i = 1; i < way.length; i++) { const a = way[i - 1], b = way[i]; if (!a || !b) continue; const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), 1)); if (n > 2000) continue; for (let k = 0; k <= n; k++) d.dot(Math.round(a[0] + (b[0] - a[0]) * k / n), Math.round(a[1] + (b[1] - a[1]) * k / n), c); } };

export class ChangesPage {
  readonly adder: AddPage; readonly seeded: SeedsPage;
  constructor(private readonly m: Digicam) { this.adder = new AddPage(m, this); this.seeded = new SeedsPage(m, e => this.kept(e)); }
  /** The strip of new seeds is open. */
  get strip() { const p = this.m.page; return p?.id === 'edit' && p.tab === 2 && !!this.m.engine && !this.m.engine.record; }
  /** The lines of a tab; a star system has Add where a galaxy has its seeds. */
  tab(n: number): Row[] { const own = !!this.m.engine!.record; return !n ? this.values() : own && n === 1 ? this.adder.rows() : own || n === 1 ? this.rows() : this.seeded.rows(); }
  // ---------------------------------------------------------------- values

  further(more: boolean) { const p = this.m.page!; p.more = more; p.sub = 0; p.top = 0; p.row = 0; this.m.sound('open'); this.m.touch(); }
  private more(): Row { const on = !!this.m.page!.more; return { id: 'more', name: on ? 'Less' : 'More', run: () => this.further(!on), does: on ? 'Less' : 'More', apart: true }; }
  /** With the list shut, a galaxy's values stand one at a time on the bottom line. A system has none of its own: null. */
  one(): { text: string; duty: Record<Dir, Duty> } | null {
    const m = this.m, e = m.engine!; if (e.record || e.system) return null;
    const rows = this.causes(e).filter(r => r.step && !r.held); if (!rows.length) return null;
    const at = this.lone % rows.length, r = rows[at]!, next = rows[(at + 1) % rows.length]!, go = (d: number) => () => { this.lone = (at + d + rows.length) % rows.length; m.sound('move'); m.touch(); }, by = (d: number, name: string): Duty => r.share === (d > 0 ? 1 : 0) ? ['', null] : [name, again => r.step!(d, again), 'detent'];
    return { text: r.name + ' ' + r.text, duty: { left: by(-1, 'Less'), right: by(1, 'More'), up: ['', go(-1)], down: [next.name, go(1)], set: ['New', () => m.act('new')] } };
  }
  private lone = 0;
  /** What was changed: of the galaxy, or of the system one is in. */
  count() { const e = this.m.engine; return !e ? 0 : e.record ? this.own(e).length + this.added(e).length : e.changes().length; }
  /** Bodies that were put there, and the changes that belong to none of them. */
  private added(e: Engine) { return Object.keys(e.edits).filter(k => k[0] === '+').map(k => k.slice(1)); }
  private own(e: Engine) { const added = this.added(e); return Object.keys(e.edits).filter(k => !added.some(id => belongs(id, k))); }
  private causes(e: Engine, f = e.follows()): Row[] {
    const m = this.m; return CAUSES.flatMap(([id, name]): Row[] => {
      const c = e.control(id); if (!c || !(c.visibleWhen?.() ?? true)) return [];
      const r = rowOf(c, m.edits), was = r.was && Number(e.was(c));
      return [{ ...r, name, text: caused(id, Number(c.read!()), f.now.mass), ...(r.was ? { was: { ...r.was, text: caused(id, was!, f.was.mass) } } : {}) }];
    });
  }
  /** The causes, and under them what follows from a change. In a star system: those of the world one is at. */
  values(): Row[] {
    const m = this.m, e = m.engine!; if (e.record) return this.world(e.nearest()!.id);
    const f = e.follows(), rows = this.causes(e, f), out: Row[] = [];
    if (e.changes().length && Math.abs(f.now.births - f.was.births) > .02 * Math.max(f.now.births, f.was.births)) out.push({ id: 'result-births', name: 'New stars', text: say.value(f.now.births) + ' suns a year', was: { text: say.value(f.was.births) }, result: true, apart: true, ...this.cause('gasFraction', 'Gas') });
    return [...rows, ...out, this.more()];
  }
  /** A result leads to the value it follows from. */
  private cause(id: string, name: string): Partial<Row> { return { does: name, run: () => { const m = this.m, at = () => m.rows().findIndex(r => r.id === id); if (at() < 0) { this.further(true); m.touch(); } if (at() < 0) return m.sound('no'); m.page!.row = at(); m.sound('move'); m.touch(); } }; }
  private world(id: string): Row[] { const all = this.body(id), key = (r: Row) => r.id.slice(('value-' + id + '.').length); return this.m.page!.more ? [...all, ...this.seed(), this.more()] : [...MAIN.flatMap(k => all.filter(r => key(r) === k)), ...all.filter(r => r.result), this.more()]; }
  /** Every value of a body, each with what the seed gave it, and what follows. */
  body(id: string): Row[] {
    const m = this.m, e = m.engine!, MAKES = ['rock', 'ice', 'sea', 'cloud', 'neptune', 'giant', 'soot'], first = new Map(e.valuesBefore(id).map(v => [v.path, v])), words = (n: number, u: string) => say.value(n) + (u === '°' ? '°' : u ? ' ' + u : '');
    const rows = e.valuesOf(id).map((v): Row => {
      const own = v.path in e.edits, n = Number(v.value), [lo, hi] = v.range ?? [0, 1], put = (x: number | string | undefined, again?: boolean) => { e.setValue(v, x, again); m.touch(); };
      const base = { id: 'value-' + v.path, name: SHORT[v.path.slice(id.length + 1)] ?? v.name, lit: own, ...(own ? { remove: () => put(undefined) } : {}) };
      if (v.path.endsWith('.fed.disc')) { const all = Object.keys(DISCS) as DiscState[], next = (d: number) => put(all[(all.indexOf(v.value as DiscState) + d + all.length) % all.length]!); return { ...base, text: DISCS[v.value as DiscState].name, step: next, run: () => next(1), does: 'Next' }; }
      if (v.path.endsWith('.make')) { const next = (d: number) => put(MAKES[(MAKES.indexOf(String(v.value)) + d + MAKES.length) % MAKES.length]); return { ...base, text: String(v.value), step: next, run: () => next(1), does: 'Next' }; }
      const said = v.path.endsWith('.name') && !own ? e.targets().find(t => t.id === id)?.name ?? String(v.value) : String(v.value);
      if (!v.range) return { ...base, text: said, typed: said, type: t => { if (!t.trim() || t.length > 40) return false; put(t.trim()); return true; } };
      const share = (n: number) => Math.min(1, Math.max(0, v.log ? Math.log(n / lo) / Math.log(hi / lo) : (n - lo) / (hi - lo))), was = own ? Number(first.get(v.path)?.value ?? NaN) : NaN;
      // A world's size is said across, in km.
      const across = v.path.endsWith('.radius') && v.unit === 'Earths' ? EARTH : 1, told = (n: number) => across > 1 ? say.length(n * EARTH * 1000) : words(n, v.unit), old = told(was);
      return { ...base, text: told(n), share: share(n), ...(v.path.endsWith('orbit.a') ? { turns: ['Nearer', 'Farther'] as const } : {}), ...(Number.isFinite(was) && was !== n ? { was: { text: v.unit === '°' ? old : old.replace(/ \S+$/, ''), share: share(was) } } : {}), typed: String(Number((n * across).toPrecision(6))), type: t => { const x = Number(t.replace(/,/g, '')) / across; if (!Number.isFinite(x) || !t.trim()) return false; put(x); return true; },
        step: (d, again) => put(v.log ? n * 1.05 ** d : n + d * (hi - lo) / 100, again), set: (s, again) => put(v.log ? lo * (hi / lo) ** s : lo + s * (hi - lo), again) };
    }), f = e.followsOf(id), changed = Object.keys(e.edits).length > 0;
    if (!f) return rows;
    // What follows is always there; beside it what it was, where it has changed.
    const said = (what: string, name: string, now: string, was: string | null, cause: [string, string]): Row => ({ id: 'result-' + what, name, text: now, ...changed && was !== null ? { was: { text: was.replace(/ \S+$/, '') } } : {}, result: true, ...this.cause(`value-${id}.${cause[0]}`, cause[1]) });
    const moved = (a: number, b: number, to: (v: number) => string) => Math.abs(b - a) > .005 * Math.abs(a) ? to(a) : null, gravity = (v: number) => say.value(v / 9.80665) + ' g', days = (v: number) => say.value(v) + ' days', far: [string, string] = ['orbit.a', 'Distance'], w = changed && e.waters(id);
    const share = (name: string, a: number, b: number): Row[] => Math.abs(b - a) < .005 ? [] : [said(name.toLowerCase(), name, percent(b), percent(a), far)];
    return [...rows, { ...said('gravity', 'Gravity', gravity(f.now.gravity), moved(f.was.gravity, f.now.gravity, gravity), ['mass', 'Mass']), apart: true }, said('warmth', 'Warmth', say.heat(f.now.warmth), Math.abs(f.now.warmth - f.was.warmth) >= 1 ? say.heat(f.was.warmth) : null, far), said('year', 'Year', days(f.now.year), moved(f.was.year, f.now.year, days), far), ...w ? [...share('Seas', w.was.seas, w.now.seas), ...share('Ice', w.was.ice, w.now.ice)] : []];
  }
  /** The seed of the star system one is in; it opens the page of systems. */
  private seed(): Row[] { const m = this.m, own = m.sceneRows().find(r => r.id === 'scene-system'); return own ? [{ ...own, name: 'Seed', text: String(m.engine!.record!.spec.seed), lit: false, apart: true }] : []; }
  /** What was changed of the galaxy, as lines to read: it stays while everything else is rolled again. */
  private kept(e: Engine): Row[] {
    const f = e.follows();
    return e.changes().map(({ control: c, was, is }): Row => {
      const own = CAUSES.find(x => x[0] === c.id)?.[1], told = (v: Value, mass: number) => own ? caused(c.id, Number(v), mass) : textOf(c, v), text = told(is, f.now.mass), old = told(was, f.was.mass), unit = text.replace(/^\S+/, '');
      const at = (v: Value) => typeof v === 'number' && c.range ? { share: shareOf(c, v, c.range) } : {};
      // The same words after both are said once.
      return { id: 'kept-' + c.id, name: own ?? c.label, text, ...at(is), was: { text: unit.length > 2 && old.endsWith(unit) ? old.slice(0, -unit.length) : old, ...at(was) }, lit: true, result: true };
    });
  }
  /** Where a handle was when a hand took it, and where in it. */
  private held: { x: number; y: number; dx: number; dy: number } | null = null;
  /** A square to drag: `at` says where it would be for a value, and the value nearest to the hand is taken. */
  handle(d: Dots, laid: Laid, id: string, label: string, p: [number, number], values: readonly number[], at: (v: number) => [number, number] | null, put: (v: number, again: boolean) => void, c = GREEN) {
    const x = Math.round(p[0]), y = Math.round(p[1]), S = 16; if (!inside(d, p)) return; d.rect(x - 2, y - 2, 5, 5, BLACK); d.frame(x - 3, y - 3, 7, 7, c);
    laid.zones.push({ id, label, x: x - S / 2, y: y - S / 2, w: S, h: S, act: () => {}, loose: true, slide: (sx, sy, again) => {
      if (!again || !this.held) { this.dragged = false; this.held = { x, y, dx: sx - .5, dy: sy - .5 }; return; }
      const h = this.held, X = h.x + (sx - .5 - h.dx) * S, Y = h.y + (sy - .5 - h.dy) * S; let best = Infinity, to = values[0]!;
      for (const v of values) { const q = at(v); if (!q) continue; const far = Math.hypot(q[0] - X, q[1] - Y); if (far < best) { best = far; to = v; } }
      put(to, true); this.m.stirred(); this.m.touch();
    } });
  }
  /** The axis of the world, while its tilt is lit: through its poles, and dotted where it was. */
  private axis(d: Dots, e: Engine, laid: Laid, id: string, row: Row) {
    const b = e.sphere(id), now = e.poleOf(id), was = row.was && e.poleOf(id, null); if (!b || !now) return;
    const out = (pole: V3, k: number) => { const s = e.project(b.position.map((x, i) => x + pole[i]! * k * b.radiusM) as V3); return s && toDots(d, e, s); }, seen = (pole: V3, k: number) => e.behind(id, b.position.map((x, i) => x + pole[i]! * k * b.radiusM) as V3) ? null : out(pole, k), line = (pole: V3, a: number, z: number) => Array.from({ length: 9 }, (_, i) => seen(pole, a + (z - a) * i / 8));
    // As long as there is room for it.
    const far = [1.25, 1.2, 1.15, 1.1, 1.06].find(k => inside(d, out(now, k))) ?? 1.25; if (was) dotted(d, line(was, 1.02, far - .03), GREY); solid(d, line(now, 1.02, far), GREEN); solid(d, line(now, -1.02, -1.15), GREEN);
    const tip = out(now, far); if (tip) this.handle(d, laid, 'axis', 'Tilt', tip, Array.from({ length: 181 }, (_, i) => i), v => { const p = e.poleOf(id, v); return p && out(p, far); }, (v, again) => { const x = e.valuesOf(id).find(q => q.path === id + '.tilt'); if (x) e.setValue(x, v, again && this.dragged); this.dragged = true; });
  }
  private dragged = false;
  /** An arm of the galaxy, while its angle is lit: along its crest, and dotted as it was. */
  private arm(d: Dots, e: Engine, laid: Laid, row: Row) {
    const c = e.control('pitchDeg'), a = e.arm(); if (!c || !a) return; const now = Number(c.read!()), old = row.was && Number(e.was(c)), tan = (v: number) => Math.tan(v * Math.PI / 180);
    const place = (r: number, angle: number) => { const s = e.project([r * Math.cos(angle), r * Math.sin(angle), 0]); return s && toDots(d, e, s); }, way = (v: number) => a.way.map(([r, t]) => place(r, a.way[0]![1] + (t - a.way[0]![1]) * tan(now) / tan(v)));
    if (old) dotted(d, way(old), GREY); solid(d, way(now), GREEN);
    const [r, t] = a.way.at(-1)!, end = (v: number) => place(r, a.way[0]![1] + (t - a.way[0]![1]) * tan(now) / tan(v)), tip = end(now), [lo, hi, step] = c.range!; if (tip) this.handle(d, laid, 'arm', 'Arm angle', tip, Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step), end, (v, again) => { this.m.edits.write(c, v, again && this.dragged); this.dragged = true; });
  }
  /** What the lit value means in the scene: a handle to drag. Then where water would stay water, and the way of the planet that is changed. */
  draw(d: Dots, e: Engine, laid: Laid) {
    const lit = this.m.rows()[this.m.page!.row]; if (lit?.id.endsWith('.tilt') && lit.id.startsWith('value-')) this.axis(d, e, laid, lit.id.slice(6, -5), lit); else if (lit?.id === 'pitchDeg') this.arm(d, e, laid, lit);
    if (this.strip) this.seeded.draw(d, e, frameOf(d.w, d.h, this.m.hold), laid);
    if (!e.record) return;
    if (this.m.page!.id === 'edit' && this.m.page!.tab === 1) this.adder.draw(d, e, laid);
    const p = this.m.page!, id = p.id === 'body' ? p.slot! : e.nearest()?.id, z = id && e.mild(id); if (!z) return;
    drawLimits(d, e, z.edges, GREEN);
    if (!e.mapped) {
      const way = z.way.map(q => { const s = e.project(q); return s && toDots(d, e, s); });
      if (fitsMap(way, d.w)) dotted(d, way, GREY);
    }
  }

  // ---------------------------------------------------------------- changes

  /** Changes that are switched off for now: what they were set to. They belong to one galaxy. */
  private off = new Map<string, { control: Control; value: Value }>(); private offOf = '';
  /** Every change with a box to switch it, then what can be done with all of them. */
  rows(): Row[] {
    if (this.m.engine!.record) return this.worlds();
    const e = this.m.engine!, of = e.session.activeScenario.id + '/' + e.session.params.seed, on = e.changes(), go = (work: () => void) => () => { work(); this.m.sound('detent'); this.m.touch(); };
    if (this.offOf !== of) { this.offOf = of; this.off.clear(); }
    for (const x of on) this.off.delete(x.control.id);
    const { now: { mass: now }, was: { mass: before } } = e.follows(), told = (c: Control, v: Value, mass: number) => CAUSES.some(x => x[0] === c.id) ? caused(c.id, Number(v), mass) : textOf(c, v);
    const line = (control: Control, was: Value, value: Value, chosen: boolean, run: () => void): Row => ({ id: 'was-' + control.id, name: CAUSES.find(c => c[0] === control.id)?.[1] ?? control.label, lead: e.name(), text: told(control, value, now), was: { text: told(control, was, before) }, chosen, run: go(run), does: chosen ? 'Off' : 'On' });
    const all: Row[] = [...on.map(({ control: c, was, is }) => line(c, was, is, true, () => { this.m.edits.write(c, was, false); this.off.set(c.id, { control: c, value: is }); })),
      ...[...this.off.values()].map(({ control: c, value }) => line(c, c.read!(), value, false, () => { this.off.delete(c.id); this.m.edits.write(c, value, false); }))].sort((a, b) => e.controls.findIndex(c => 'was-' + c.id === a.id) - e.controls.findIndex(c => 'was-' + c.id === b.id));
    if (!all.length) return [];
    return [...all,
      ...(on.length ? [{ id: 'undo-all', name: 'Undo all', run: go(() => { e.history.editChange(() => { e.session.galaxy.change(() => { for (const x of on) if (x.control.id !== 'seed') x.control.write!(x.was); e.light0(); }); for (const x of on) if (x.control.id === 'seed') x.control.write!(x.was); }, 'also'); this.off.clear(); e.changed(); this.m.tell('All undone'); }), does: 'Undo', apart: true }] : []),
      { id: 'keep', name: 'Keep', run: () => this.m.heard(this.m.shoot(true), 'Not kept'), does: 'Keep', apart: !on.length },
      { id: 'link', name: 'Copy link', run: () => this.m.heard(this.m.copyLink(), 'Not copied'), does: 'Copy' }];
  }
  /** Changes of a star system, each with a box: the world, the value, what it was; and those that are switched off for now. */
  private offWorlds = new Map<string, { value: number | string; row: Row }>(); private offStar: unknown = null;
  private offAdded = new Map<string, { all: Edits; row: Row }>();
  private worlds(): Row[] {
    const m = this.m, e = m.engine!, star = e.record!.spec.seed, ids = [...new Set(this.own(e).map(k => k.split('.')[0]!))]; if (this.offStar !== star) { this.offStar = star; this.offWorlds.clear(); this.offAdded.clear(); }
    const name = (id: string) => e.targets().find(t => t.id === id)?.name ?? '', set = (path: string, v: number | string | undefined) => { e.setRaw(path, v); m.sound('detent'); m.touch(); };
    const on = ids.flatMap(id => this.body(id).filter(r => r.lit).map((r): Row => {
      const path = r.id.slice(6), line: Row = { id: r.id, name: r.name, ...name(id) ? { lead: name(id) } : {}, text: r.text, ...r.was ? { was: r.was } : {}, ...e.sphere(id) ? { right: ['Go there', () => m.goTo(id, name(id))] } : {} };
      this.offWorlds.delete(path); return { ...line, chosen: true, does: 'Off', run: () => { this.offWorlds.set(path, { value: e.edits[path] as number | string, row: line }); set(path, undefined); } };
    }));
    const off = [...this.offWorlds].map(([path, x]): Row => ({ ...x.row, chosen: false, does: 'On', run: () => { this.offWorlds.delete(path); set(path, x.value); } })), put = this.added(e).map((id): Row => {
      const v = e.edits['+' + id] as number | string, all = Object.fromEntries(Object.entries(e.edits).filter(([k]) => belongs(id, k))) as Edits, far = typeof v === 'number' ? v : Number(e.edits[id + '.orbit.a'] ?? e.edits['AB.orbit.a'] ?? 0);
      const line: Row = { id: 'added-' + id, name: wordOf(id, v), ...name(id) ? { lead: name(id) } : {}, ...far ? { text: farWords(id, far) } : {}, ...e.sphere(id) ? { right: ['Go there', () => m.goTo(id, name(id))] } : {} }; this.offAdded.delete(id);
      return { ...line, chosen: true, does: 'Off', run: () => { this.offAdded.set(id, { all, row: line }); e.setAll(Object.fromEntries(Object.keys(all).map(k => [k, undefined]))); m.sound('detent'); m.touch(); } };
    }), out = [...this.offAdded].map(([id, x]): Row => ({ ...x.row, right: undefined, chosen: false, does: 'On', run: () => { this.offAdded.delete(id); e.setAll(x.all); m.sound('detent'); m.touch(); } }));
    const all = [...on, ...off, ...put, ...out].sort((a, b) => a.id < b.id ? -1 : 1);
    return !all.length ? [] : [...all, ...on.length + put.length ? [{ id: 'undo-all', name: 'Undo all', run: () => { this.offWorlds.clear(); this.offAdded.clear(); e.undoEdits(); m.sound('detent'); m.tell('All undone'); }, does: 'Undo', apart: true }] : [], { id: 'keep', name: 'Keep', run: () => m.heard(m.shoot(true), 'Not kept'), does: 'Keep', apart: !(on.length + put.length) }, { id: 'link', name: 'Copy link', run: () => m.heard(m.copyLink(), 'Not copied'), does: 'Copy' }];
  }
}

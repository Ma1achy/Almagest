/** What was changed of a galaxy, each with a box to switch it, and what can be done with all of it. It comes with the engine. */
import type { Digicam } from './digicam';
import type { Engine } from './engine';
import { fitsMap } from './chart';
import { dotted, toDots } from './paint';
import { rowOf, textOf, type Row } from './rows';
import type { Control, Value } from './schema';
import * as say from './say';
import { GREEN, GREY, type Dots } from './screen';

/** What a galaxy comes from, by the words of the page: the rest of its values are under More. */
const CAUSES = [['intrinsicLum1e6LsunR', 'Mass'], ['gasFraction', 'Gas'], ['bulge', 'Bulge'], ['bar', 'Bar'], ['arms', 'Arms'], ['companions', 'Companions']] as const;
const MAIN = ['orbit.a', 'radius', 'mass', 'day', 'tilt', 'air', 'temperature'];
const suns = (m: number) => m >= 1e12 ? say.value(m / 1e12) + ' trillion suns' : m >= 1e9 ? say.value(m / 1e9) + ' billion suns' : say.value(m / 1e6) + ' million suns', percent = (v: number) => (v > 0 && v < .01 ? say.value(v * 100) : Math.round(v * 100)) + ' %';

export class ChangesPage {
  constructor(private readonly m: Digicam) {}
  // ---------------------------------------------------------------- values

  further(more: boolean) { const p = this.m.page!; p.more = more; p.sub = 0; p.top = 0; p.row = 0; this.m.sound('open'); this.m.touch(); }
  private more(): Row { const on = !!this.m.page!.more; return { id: 'more', name: on ? 'Less' : 'More', run: () => this.further(!on), does: on ? 'Less' : 'More', apart: true }; }
  /** What was changed: of the galaxy, or of the system one is in. */
  count() { const e = this.m.engine; return !e ? 0 : e.record ? Object.keys(e.edits).length : e.changes().length; }
  /** The causes, and under them what follows from a change. In a star system: those of the world one is at. */
  values(): Row[] {
    const m = this.m, e = m.engine!; if (e.record) return this.world(e.nearest()!.id);
    const f = e.follows(), rows = CAUSES.flatMap(([id, name]): Row[] => {
      const c = e.control(id); if (!c || !(c.visibleWhen?.() ?? true)) return [];
      const r = rowOf(c, m.edits), was = r.was && Number(e.was(c)), as = (v: number, mass: number) => id === 'intrinsicLum1e6LsunR' ? suns(mass) : id === 'arms' ? String(v) : percent(v);
      return [{ ...r, name, text: as(Number(c.read!()), f.now.mass), ...(r.was ? { was: { ...r.was, text: as(was!, f.was.mass) } } : {}) }];
    }), out: Row[] = [];
    if (e.changes().length && Math.abs(f.now.births - f.was.births) > .02 * Math.max(f.now.births, f.was.births)) out.push({ id: 'result-births', name: 'New stars', text: say.value(f.now.births) + ' suns a year', was: { text: say.value(f.was.births) }, result: true, apart: true });
    return [...rows, ...out, this.more()];
  }
  private world(id: string): Row[] { const all = this.body(id), key = (r: Row) => r.id.slice(('value-' + id + '.').length); return this.m.page!.more ? [...all, this.more()] : [...MAIN.flatMap(k => all.filter(r => key(r) === k)), ...all.filter(r => r.result), this.more()]; }
  /** Every value of a body, each with what the seed gave it, and what follows. */
  body(id: string): Row[] {
    const m = this.m, e = m.engine!, MAKES = ['rock', 'ice', 'sea', 'cloud', 'neptune', 'giant', 'soot'], first = new Map(e.valuesBefore(id).map(v => [v.path, v])), words = (n: number, u: string) => say.value(n) + (u === '°' ? '°' : u ? ' ' + u : '');
    const rows = e.valuesOf(id).map((v): Row => {
      const own = v.path in e.edits, n = Number(v.value), [lo, hi] = v.range ?? [0, 1], put = (x: number | string | undefined, again?: boolean) => { e.setValue(v, x, again); m.touch(); };
      const base = { id: 'value-' + v.path, name: v.name, lit: own, ...(own ? { remove: () => put(undefined) } : {}) };
      if (v.path.endsWith('.make')) { const next = (d: number) => put(MAKES[(MAKES.indexOf(String(v.value)) + d + MAKES.length) % MAKES.length]); return { ...base, text: String(v.value), step: next, run: () => next(1), does: 'Next' }; }
      const said = v.path.endsWith('.name') && !own ? e.targets().find(t => t.id === id)?.name ?? String(v.value) : String(v.value);
      if (!v.range) return { ...base, text: said, typed: said, type: t => { if (!t.trim() || t.length > 40) return false; put(t.trim()); return true; } };
      const share = (n: number) => Math.min(1, Math.max(0, v.log ? Math.log(n / lo) / Math.log(hi / lo) : (n - lo) / (hi - lo))), was = own ? Number(first.get(v.path)?.value ?? NaN) : NaN;
      return { ...base, text: words(n, v.unit), share: share(n), ...(Number.isFinite(was) && was !== n ? { was: { text: say.value(was), share: share(was) } } : {}), typed: String(Number(n.toPrecision(6))), type: t => { const x = Number(t); if (!Number.isFinite(x) || !t.trim()) return false; put(x); return true; },
        step: (d, again) => put(v.log ? n * 1.05 ** d : n + d * (hi - lo) / 100, again), set: (s, again) => put(v.log ? lo * (hi / lo) ** s : lo + s * (hi - lo), again) };
    }), f = Object.keys(e.edits).length ? e.followsOf(id) : null;
    const line = (name: string, was: number, now: number, unit: string, apart: boolean): Row[] => Math.abs(now - was) > .005 * Math.max(1, Math.abs(was)) ? [{ id: 'result-' + name.toLowerCase(), name, text: say.value(now) + unit, was: { text: say.value(was) }, result: true, apart }] : [];
    const warmth: Row[] = f && Math.abs(f.now.warmth - f.was.warmth) >= 1 ? [{ id: 'result-warmth', name: 'Warmth', text: say.heat(f.now.warmth), was: { text: say.heat(f.was.warmth).replace(/ \S+$/, '') }, result: true, apart: true }] : [];
    const w = f && e.waters(id), pct = (name: string, a: number, b: number): Row[] => Math.abs(b - a) < .005 ? [] : [{ id: 'result-' + name.toLowerCase(), name, text: percent(b), was: { text: percent(a) }, result: true }];
    if (w) warmth.push(...pct('Seas', w.was.seas, w.now.seas), ...pct('Ice', w.was.ice, w.now.ice));
    return [...rows, ...warmth, ...(f ? line('Year', f.was.year, f.now.year, ' days', !warmth.length) : [])];
  }
  /** Another seed of the same kind of galaxy, or of a star system. */
  seeds(): Row[] {
    const m = this.m, e = m.engine!, S = e.session, own = e.record ? m.sceneRows().find(r => r.id === 'scene-system') : null;
    if (own) return [{ ...own, name: 'Seed', text: String(e.record!.spec.seed), lit: false }];
    return [
      { id: 'seed', name: 'Seed', text: String(S.params.seed), typed: String(S.params.seed), type: t => { const n = parseInt(t, 10); if (!(n > 0)) return false; e.setSeed(n); return true; }, step: d => e.setSeed(S.params.seed + d) },
      ...e.seeds().map((n, i): Row => ({ id: 'seed-' + i, name: String(n), run: () => { m.sound('ok'); e.setSeed(n); }, does: 'Use', apart: !i })),
      { id: 'new', name: 'New galaxy', run: () => m.act('new'), does: 'Make', apart: true },
    ];
  }
  /** Where water would stay water, and the way of the planet that is changed. */
  draw(d: Dots, e: Engine) {
    const p = this.m.page!, id = p.id === 'body' ? p.slot! : e.nearest()?.id, z = id && e.mild(id); if (!z) return;
    // From close by such a way would only be a straight line.
    const way = (l: [number, number, number][], c: number) => { const w = l.map(q => { const s = e.project(q); return s && toDots(d, e, s); }); if (fitsMap(w, d.w)) dotted(d, w, c); };
    for (const l of z.edges) way(l, GREEN); way(z.way, GREY);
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
    const line = (control: Control, was: Value, value: Value, chosen: boolean, run: () => void): Row => ({ id: 'was-' + control.id, name: control.label, text: textOf(control, value), was: { text: textOf(control, was) }, chosen, run: go(run), does: chosen ? 'Off' : 'On' });
    const all: Row[] = [...on.map(({ control: c, was, is }) => line(c, was, is, true, () => { this.m.edits.write(c, was, false); this.off.set(c.id, { control: c, value: is }); })),
      ...[...this.off.values()].map(({ control: c, value }) => line(c, c.read!(), value, false, () => { this.off.delete(c.id); this.m.edits.write(c, value, false); }))].sort((a, b) => e.controls.findIndex(c => 'was-' + c.id === a.id) - e.controls.findIndex(c => 'was-' + c.id === b.id));
    if (!all.length) return [];
    return [...all,
      ...(on.length ? [{ id: 'undo-all', name: 'Undo all', run: go(() => { e.history.edit(() => { for (const x of on) x.control.write!(x.was); e.light0(); }); this.off.clear(); e.changed(); this.m.tell('All undone'); }), does: 'Undo', apart: true }] : []),
      { id: 'keep', name: 'Keep', run: () => this.m.heard(this.m.shoot(true), 'Not kept'), does: 'Keep', apart: !on.length },
      { id: 'link', name: 'Copy link', run: () => this.m.heard(this.m.copyLink(), 'Not copied'), does: 'Copy' }];
  }
  /** Changes of a star system: the world, the value, what it was. */
  private worlds(): Row[] {
    const e = this.m.engine!, ids = [...new Set(Object.keys(e.edits).map(k => k.split('.')[0]!))];
    const rows = ids.flatMap(id => { const name = e.targets().find(t => t.id === id)?.name; return this.body(id).filter(r => r.lit).map((r): Row => ({ ...r, name: (name ? name + ', ' : '') + r.name[0]!.toLowerCase() + r.name.slice(1), step: undefined, set: undefined, type: undefined, run: () => { r.remove!(); this.m.sound('detent'); }, does: 'Undo' })); });
    return rows.length ? [...rows, { id: 'undo-all', name: 'Undo all', run: () => { e.undoEdits(); this.m.sound('detent'); this.m.tell('All undone'); }, does: 'Undo', apart: true }] : [];
  }
}

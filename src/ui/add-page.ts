/** Edit, Add: a body more in the system, shown on its path before it is put there. Amber where not all would last; it may be put there all the same. It comes with the engine. */
import { begin, placeFor, unsettled, type Added, type Place } from '../universe/systems/add';
import { edited, type Edits } from '../universe/systems/edit';
import { AU, type StarSystem } from '../universe/systems/record';
import { fitsMap } from './chart';
import type { ChangesPage } from './changes-page';
import type { Digicam } from './digicam';
import type { PageEngine as Engine } from './page-engine';
import { brackets, dotted, toDots } from './over';
import { ROW, frameOf, type Laid } from './paint';
import type { Row } from './rows';
import * as say from './say';
import { AMBER, GREEN, measure, type Dots } from './screen';
import type { V3 } from './travel';

export const KINDS: readonly [Added, string][] = [['planet', 'Planet'], ['moon', 'Moon'], ['twin', 'Double planet'], ['ring', 'Ring'], ['belt', 'Belt'], ['star', 'Second star']];
/** What it was called, from the edit that put it there. */
export const wordOf = (id: string, v: number | string) => typeof v === 'number' ? 'Belt' : KINDS.find(k => k[0] === v && k[0] !== 'ring')?.[1] ?? id;
/** The keys that belong to a body that was added: its own, and for a second star those of the pair. */
export const belongs = (id: string, key: string) => key === '+' + id || key.startsWith(id + '.') || id === 'B' && /^[A-F]B\./.test(key);
export const farWords = (id: string, a: number) => id.includes('-') ? say.length(a) : say.value(a / AU) + ' AU';

interface Shown { key: string; place: Place; a: number; bad: boolean; /** Of the scene, m: its way, or both edges of a belt; where it would be; what it goes round. */ ways: V3[][]; at: V3 | null; middle: V3 | null }
export class AddPage {
  /** The distance last chosen for each kind, m, in the system and from the body it was chosen at. */
  private far = new Map<string, number>(); private kept: Shown | null = null;
  constructor(private readonly m: Digicam, private readonly page: ChangesPage) {}

  private from(e: Engine, kind: Added): { s: StarSystem; place: Place; key: string } | null {
    const s = e.record, near = e.nearest()?.id; if (!s || !near) return null;
    const place = placeFor(s, kind, near); return place && { s, place, key: [s.spec.seed, kind, place.id].join('/') };
  }
  private shown(e: Engine, kind: Added): Shown | null {
    const x = this.from(e, kind); if (!x) return null;
    let a = this.far.get(x.key); if (a === undefined) this.far.set(x.key, a = begin(x.s, x.place, this.sees(e, x.s, x.place)));
    const key = [x.key, a, JSON.stringify(e.edits), e.session.clock.now].join('/'); if (this.kept?.key === key) return this.kept;
    const after = edited(x.s, x.place.at(a)), map = e.mapOf(after), belt = map?.belts.find(b => b.id === x.place.id), of = (id: string) => map?.bodies.find(b => b.id === id)?.at ?? null;
    return this.kept = { key, place: x.place, a, bad: unsettled(x.s, after), ways: belt ? belt.edges : [map?.orbits.find(o => o.id === x.place.id)?.points ?? []], at: belt ? belt.edges[1][0] ?? null : of(x.place.id), middle: of(x.place.about) ?? [0, 0, 0] };
  }
  /** Whether a distance is in the picture, clear of its edges. */
  private sees(e: Engine, s: StarSystem, p: Place): (a: number) => boolean {
    if (!p.range) return () => true;
    const a0 = Math.sqrt(p.range[0] * p.range[1]), map = e.mapOf(edited(s, p.at(a0))), of = (id: string) => map?.bodies.find(b => b.id === id)?.at, at = map?.belts.find(b => b.id === p.id)?.edges[1][0] ?? of(p.id), o = of(p.about) ?? [0, 0, 0], c = e.session.camera; if (!at) return () => true;
    return a => { const q = e.project(at.map((v, i) => o[i]! + (v - o[i]!) * a / a0) as V3); return !!q && q[0] > .06 * c.width && q[0] < .72 * c.width && q[1] > .06 * c.height && q[1] < .8 * c.height; };
  }
  private kind(): Added | null { const id = this.m.rows()[this.m.page!.row]?.id; return KINDS.find(k => 'add-' + k[0] === id)?.[0] ?? null; }
  /** What stands in the scene would not last. */
  get bad(): boolean { const m = this.m, k = m.page?.id === 'edit' && m.engine?.record && m.page.tab === 1 ? this.kind() : null; return !!k && !!this.shown(m.engine!, k)?.bad; }

  private put(e: Engine, kind: Added, a: number) { const x = this.from(e, kind); if (!x?.place.range) return; const [lo, hi] = x.place.range; this.far.set(x.key, Math.min(hi, Math.max(lo, a))); this.m.touch(); }
  rows(): Row[] {
    const m = this.m, e = m.engine!;
    return KINDS.map(([kind, name]): Row => {
      const x = this.from(e, kind); if (!x) return { id: 'add-' + kind, name, held: true };
      const go = () => { const s = this.shown(e, kind)!, edits: Edits = s.place.at(s.a); e.setAll(edits); this.far.delete(x.key); m.sound('ok'); m.tell(name + ' added', s.bad ? 'amber' : 'green'); m.touch(); };
      return { id: 'add-' + kind, name, run: go, does: 'Place', ...x.place.range ? { turns: ['Nearer', 'Farther'] as const, step: (d: number, again?: boolean) => this.put(e, kind, this.shown(e, kind)!.a * (again ? 1.06 : 1.02) ** d) } : {} };
    });
  }
  draw(d: Dots, e: Engine, laid: Laid) {
    const kind = this.kind(), s = kind && this.shown(e, kind); if (!s?.place.range) return;
    const c = s.bad ? AMBER : GREEN, seen = (p: V3) => { const q = e.project(p); return q && toDots(d, e, q); };
    const f = frameOf(d.w, d.h, this.m.hold), left = f.right - 118, foot = f.top + 14 + KINDS.length * ROW, clear = (x: number, y: number) => !(x > left && y > f.top - 50 && y < foot) && !(x > f.cx - 74 && y > f.cy - 64) && y < f.H - 42;
    for (const w of s.ways) { const l = w.length ? [...w, w[0]!].map(seen) : []; if (fitsMap(l, d.w)) dotted(d, l, c, s.bad ? 4 : 2, clear); }
    const p = s.at && seen(s.at), words = [farWords(s.place.id, s.a), ...s.bad ? ['Unstable'] : []];
    if (!p || p[0] < 0 || p[1] < 0 || p[0] > d.w || p[1] > d.h) { words.forEach((t, i) => d.textEnd(t, f.right, f.top + 7 + KINDS.length * ROW + 8 + 11 * i, c)); return; }
    brackets(d, p[0], p[1], 11, 11, 5, c); 
    const wide = Math.max(...words.map(t => measure(t))), X = p[0] + 16 + wide < d.w - 4 ? p[0] + 16 : p[0] - 16 - wide; words.forEach((t, i) => d.text(t, Math.round(X), Math.round(p[1]) - 9 + 11 * i, c));
    // Its place on the way stays the same as it is dragged in and out.
    const o = s.middle!, at = (a: number) => seen(s.at!.map((v, i) => o[i]! + (v - o[i]!) * a / s.a) as V3), [lo, hi] = s.place.range;
    this.page.handle(d, laid, 'add-far', 'Distance', p, Array.from({ length: 241 }, (_, i) => lo * (hi / lo) ** (i / 240)), at, (a, again) => { if (again) this.put(e, kind!, a); }, c);
  }
}

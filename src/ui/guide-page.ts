/** The guide that photographs fill: what a picture shows opens its page, and nothing else is told. It comes with the engine. */
import type { Guide, Page as Leaf } from '../guide/record';
import { universeGuide } from '../guide/layers/universe';
import { Book, type News } from '../guide/keep';
import { leaf } from '../guide/open';
import { bodyOfPage, ourSystems } from '../guide/ours';
import type { Picture, Sight } from '../guide/seen';
import { findOf, nodsGuide } from '../guide/nods/guide';
import { bodyOf, stars, type StarSystem } from '../universe/systems/record';
import { starKind } from '../search/find';
import type { Digicam, Dir, Duty } from './digicam';
import type { Row } from './rows';
import { scrollBar } from './scroll-bar';
import type { Dots } from './screen';
import { GREEN, GREY, WHITE, measure } from './screen';
import type { Frame, Laid } from './paint';

const KIND: Record<string, string> = { 'red dwarf': 'red-dwarf', 'sunlike star': 'sunlike-star', 'white star': 'white-star' };
/** Lines of text no wider than this. */
export function wrapped(text: string, wide: number): string[] { const out: string[] = []; let line = ''; for (const w of text.split(/\s+/)) { const next = line ? line + ' ' + w : w; if (line && measure(next) > wide) { out.push(line); line = w; } else line = next; } return line ? [...out, line] : out; }

export class GuidePage {
  private book: Book | null = null;
  private made: { key: string; guides: Guide[] } | null = null;
  private all: Guide | null = null;
  constructor(private readonly m: Digicam) {}
  get on() { return !!this.m.engine?.guides; }
  /** What this universe's pictures have opened. */
  private get kept(): Book { const e = this.m.engine!, seed = String(e.universe); if (this.book?.seed !== seed) this.book = new Book({ get: k => { try { return this.m.out.store?.getItem(k) ?? null; } catch { return null; } }, set: (k, v) => { try { this.m.out.store?.setItem(k, v); } catch { /* for this visit */ } } }, seed); return this.book; }
  private get kinds(): Guide { return this.all ??= universeGuide(); }
  /** The small find one stands at, by its id there. */
  private get find(): string | null { const m = /^made (.+)$/.exec(this.m.engine?.system?.frame.id ?? ''); return m && findOf(m[1]!); }
  /** The guides of where one is: the star system's, and that of the small finds, at one or once there was one. */
  private here(): Guide[] { const n = nodsGuide(); return this.find || n.pages.some(p => this.kept.find(n.id, p.id)) ? [...this.system(), n] : this.system(); }
  /** The guides of the star system one is in. */
  private system(): Guide[] {
    const e = this.m.engine!, s = e.record; if (!s) return [];
    const id = 's' + s.spec.seed, key = id + '/' + s.bodies.length + '/' + e.sysName(); if (this.made?.key !== key) this.made = { key, guides: ourSystems(s, id, e.sysName(), x => e.targets().find(t => t.id === x)?.name ?? bodyOf(s, x)?.name ?? '') };
    return this.made.guides;
  }
  /** What is in the frame, from the record and the camera: the engine drew it, so it knows. */
  sights(): Sight[] {
    const e = this.m.engine!, c = e.session.camera, W = c.width, H = c.height, out: Sight[] = [], add = (id: string, kinds: string[], x: number, y: number, r: number, light: number, sure: boolean, distance: number) => {
      const w = Math.max(0, Math.min(W, x + r) - Math.max(0, x - r)), h = Math.max(0, Math.min(H, y + r) - Math.max(0, y - r)), whole = Math.PI * r * r; if (!(w > 0 && h > 0)) return;
      out.push({ id, kinds, pixels: whole * Math.min(1, w * h / (4 * r * r)), across: Math.min(2 * r, Math.max(w, h)), whole, blur: 0, light, signal: sure ? 100 : 0, distance });
    };
    const s = e.record, g = this.system(), find = this.find; if (find) add(`nods/${find}`, [], W / 2, H / 2, H / 4, .3, true, 1);
    if (s && g.length) {
      const at = new Map(g.flatMap(x => x.pages).flatMap(p => { const b = p.kind === 'belt' || p.kind === 'rings' ? undefined : bodyOfPage(s, p.id); return b ? [[b.id, p.id] as const] : []; }));
      for (const t of e.targets()) { if (!t.at) continue; const b = bodyOf(s, t.id), page = at.get(t.id); if (!b) continue; add(page ?? 'x/' + t.id, b.kind === 'star' ? this.starKinds(s, t.id) : [], t.at[0], t.at[1], Math.max(1, e.size(t.id) * H), b.kind === 'star' ? .5 : .4 * e.litShare(t.id), b.kind === 'star', t.distance); }
    } else if (!s) {
      // As wide as its disc is drawn; from inside it nothing of its shape is seen.
      const k = this.galaxyKind(), ends = e.extents()[0]?.ends.map(p => e.project(p)), [a, b] = ends ?? []; if (k && a && b) add('g', [k], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(a[0] - b[0], a[1] - b[1]) / 2, .3, true, e.distance());
    }
    return out;
  }
  private starKinds(s: StarSystem, id: string): string[] {
    const b = bodyOf(s, id)!; if (b.fed) return ['black-hole', 'black-hole-disc']; const kind = starKind(b), out = KIND[kind] ? [KIND[kind]!] : kind === 'giant star' && b.temperature < 5200 ? ['red-giant'] : [];
    const seen = stars(s).filter(x => { const t = this.m.engine!.targets().find(q => q.id === x.id)?.at, c = this.m.engine!.session.camera; return t && t[0] >= 0 && t[1] >= 0 && t[0] <= c.width && t[1] <= c.height; }); return seen.length > 1 ? [...out, 'double-star'] : out;
  }
  private galaxyKind(): string | null { const p = this.m.engine!.session.params, o = this.m.engine!.session.obs; if (p.subjectMode !== undefined || o.enableLensing) return null; if (p.mergerActive) return 'merger'; if (p.arms < .5) return p.bulge > .75 ? 'elliptical' : 'lens-galaxy'; return p.bar > .2 ? 'barred-spiral' : (p.flocc ?? 0) > .5 ? 'patchy-spiral' : 'grand-spiral'; }
  /** At the shutter: what is seen now. `keep` once the picture has its number. */
  look(): Omit<Picture, 'id'> | null { const e = this.m.engine!; if (!this.on) return null; const c = e.session.camera; return { time: e.session.clock.now, band: 'visible', width: c.width, height: c.height, span: 0, sights: this.sights() }; }
  keep(p: Omit<Picture, 'id'>, id: number): News[] { return this.kept.take({ ...p, id: String(id) }, [this.kinds, ...this.here()]); }
  forBody(id: string) {
    const s = this.m.engine!.record;
    if (!this.on || !s) return;
    for (const guide of this.system()) {
      const page = guide.pages.find(p => !p.hides && p.kind !== 'rings' && p.kind !== 'belt' && bodyOfPage(s, p.id)?.id === id);
      if (page && this.kept.find(guide.id, page.id)) return () => this.m.open('leaf', { slot: guide.id + '|' + page.id });
    }
  }
  /** Pages found, and a blank line for each that is not, without a word of what it would be. */
  rows(): Row[] {
    const out: Row[] = [], line = (guide: Guide, p: Leaf): Row | null => { const f = this.kept.find(guide.id, p.id); return f ? { id: 'leaf-' + p.id, name: f.name, text: this.sort(guide, p), run: () => this.m.open('leaf', { slot: guide.id + '|' + p.id }, true), does: 'Read' } : null; };
    const kinds = this.kinds.pages.map(p => line(this.kinds, p)).filter((r): r is Row => !!r);
    for (const g of this.here()) { const l = g.pages.filter(p => !p.hides || this.kept.find(g.id, p.id)).map(p => line(g, p)), had = l.filter((r): r is Row => !!r); if (had.length) out.push({ id: 'head-' + g.id, name: g.title, head: true }, ...had, ...(had.length < l.length ? [{ id: 'blank-' + g.id, name: '. . .', result: true }] : [])); }
    if (kinds.length) out.push({ id: 'guide-kinds', name: 'Universe', head: true }, ...kinds);
    return out.some(r => r.run) ? out : [{ id: 'guide-none', name: 'Take a picture', result: true }];
  }
  private sort(g: Guide, p: Leaf) { const t = g === this.kinds ? p.group : p.kind; return t[0]!.toUpperCase() + t.slice(1); }
  /** How far a long page can be turned on. */ private more = 0;
  duty(): Record<Dir, Duty> { const p = this.m.page!, by = (d: number) => () => { p.top = Math.min(this.more, Math.max(0, p.top + d)); this.m.touch(); }, none: Duty = ['', null]; return { left: none, right: none, up: ['', p.top > 0 ? by(-3) : null], down: ['More', p.top < this.more ? by(3) : null], set: ['Close', () => this.m.esc()] }; }
  private opened() { const [g, p] = (this.m.page?.slot ?? '').split('|'), guide = [this.kinds, ...this.here()].find(x => x.id === g), page = guide?.pages.find(x => x.id === p); return guide && page ? { guide, page } : null; }
  /** A world of the atlas: what its record says, once it has come. */
  private words: { id: string; name: string; parts: string[] } | null = null; private coming = '';
  /** The atlas world one is at, by its id there. */
  get atlas(): string | null { return /^atlas-(.+)$/.exec(this.m.engine?.system?.frame.id ?? '')?.[1] ?? null; }
  /** Opens the page of the atlas world one is at. */
  tell() { const id = this.atlas; if (id) this.m.open('leaf', { slot: 'atlas|' + id }, true); }
  private world(id: string) {
    if (this.words?.id === id) return this.words;
    if (this.coming !== id) { this.coming = id; import('../guide/atlas/words').then(w => { this.words = { id, ...w.wordsOf(id) }; this.m.touch(); }, (e: unknown) => { console.error(e); this.coming = ''; this.m.tell('This page did not load', 'amber'); this.m.esc(); }); }
    return null;
  }
  /** The page's words, and the picture that opened it. */
  draw(d: Dots, f: Frame, laid: Laid) {
    const [g, id] = (this.m.page?.slot ?? '').split('|'); if (g === 'atlas') { const w = this.world(id!); if (w) this.write(d, f, laid, w.name, 'Imagined', w.parts); return; }
    const o = this.opened(); if (!o) return; const l = leaf(o.guide, o.page, this.kept); if (l?.state !== 'found') return;
    this.write(d, f, laid, l.shown.find.name, this.sort(o.guide, o.page), l.shown.parts.flatMap(p => p.source && o.guide.id === 'nods' ? [p.text, `After ${p.source}`] : [p.text]), this.m.pictures.find(p => String(p.id) === l.shown.find.plate)?.small);
  }
  private write(d: Dots, f: Frame, laid: Laid, name: string, sort: string, parts: string[], small?: CanvasImageSource) {
    const most = Math.min(230, f.right - 12), x = f.right - most; d.text(name, x, f.top - 20, GREEN); d.text(sort, x, f.top - 8, GREY); let y = f.top + 10;
    if (small) { const w = 96, h = 60; d.frame(x, y, w, h, GREY); d.insets.push({ image: small, x: x + 1, y: y + 1, w: w - 2, h: h - 2 }); y += h + 10; }
    const lines = parts.flatMap(t => [...wrapped(t, most), '']), fits = Math.max(1, Math.floor((f.bottom - y) / 12)), last = this.more = Math.max(0, lines.length - 1 - fits), top = this.m.page!.top = Math.min(last, Math.max(0, this.m.page!.top));
    lines.slice(top, top + fits).forEach((t, i) => { if (t) d.text(t, x, y + i * 12, WHITE); });
    scrollBar(d, this.m, laid, f.right + 7, y, fits * 12 - 4, last + fits, fits);
    laid.list = { x: x - 12, y: f.top - 24, w: most + 24, h: f.bottom - f.top + 24 }; laid.areas.push(laid.list);
  }
}

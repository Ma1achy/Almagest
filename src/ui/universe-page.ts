/**
 * The page where universes are made and found again. It comes with the engine and is entered in one place, `Digicam.attach`: without the
 * `UNIVERSES` there, no line leads here and no file is taken.
 */
import type { Digicam } from './digicam';
import type { Picture, Row } from './rows';
import type { Made } from './universes';
import { commonIn, setCommon, share, type Common, type Kind, type Settings } from '../universe/common';

/** How common a thing is, in a word. */
export const often = (v: number) => v <= 0 ? 'None' : v < .34 ? 'Rare' : v < .67 ? 'Some' : 'Common';
/** Those that something in the picture answers to by now (`Body.carries`). A kind goes in with the first maker that reads it: until then its row would change nothing and is left out. */
export const ANSWERED: readonly Kind[] = [];
/** One press of a key. */
const BY = .1;

export class UniversePage {
  /** The one that is being thought up. `words`: what was typed for its seed; they stay here, only the number is kept. */
  draft: { name: string; seed: number; words: string; start: Made['start'] } & Settings | null = null;
  /** Which of the two settings have a row. */ settings = new Set<Kind>(ANSWERED);
  /** One is being made. */
  making = false;
  constructor(private readonly m: Digicam) {}
  tabs() { return ['New', 'Saved ' + (this.m.engine!.shelf.list.length + 1)]; }
  /** Lines of the page, or of one universe. */
  rows(): Row[] {
    const p = this.m.page!; if (p.id === 'universe') return p.tab ? this.saved() : this.fresh();
    const u = this.m.engine!.shelf.of(Number(p.slot)); return u ? this.one(u) : [];
  }
  title() { const p = this.m.page!; return p.id === 'universe' ? 'Universe' : this.m.engine!.shelf.of(Number(p.slot))?.name ?? ''; }
  entry(): Row { return { id: 'universe', name: 'Universe', text: this.name(), run: () => this.m.open('universe', {}, true), does: 'Open' }; }
  private name() { const e = this.m.engine!; return e.shelf.list.find(u => u.seed === e.universe)?.name ?? (e.universe === e.universes.first.seed ? e.universes.first.name : 'Seed ' + e.universe); }
  private fresh(): Row[] {
    const U = this.m.engine!.universes, d = this.draft ??= { name: '', seed: U.random(), words: '', start: 'spiral' }, at = U.starting.findIndex(s => s[0] === d.start);
    const seed = (n: number, words = '') => { d.seed = n; d.words = words; this.m.touch(); }, start = (by: number) => { d.start = U.starting[(at + by + U.starting.length) % U.starting.length]![0]; this.m.touch(); };
    return [
      { id: 'name', name: 'Name', text: d.name || 'No name', typed: d.name, type: t => { d.name = t.trim().slice(0, 40); return true; } },
      { id: 'universe-seed', name: 'Seed', text: d.words || String(d.seed), typed: d.words || String(d.seed), step: by => { const n = U.seedOf(String(d.seed + by)); if (n) seed(n); },
        type: t => { const n = U.seedOf(t); if (!n) { this.m.tell('From 1 to 2,147,483,647, or words', 'amber', 6000); return false; } seed(n, String(n) === t.trim() ? '' : t.trim().slice(0, 40)); return true; } },
      { id: 'random', name: 'Random', run: () => { seed(U.random()); this.m.sound('detent'); }, does: 'Random' },
      { id: 'start-in', name: 'Start in', text: U.starting[at]![1], step: start, run: () => start(1), does: 'Next', apart: true },
      ...this.commonRows(commonIn(d), how => setCommon(d, how)),
      { id: 'create', name: 'Create', run: () => this.create(), does: 'Create', apart: true, held: this.making },
    ];
  }
  /** How common imagined life and peoples are; none unless somebody raises them. `put` gets both. */
  private commonRows(now: Common, put: (how: Common) => void): Row[] {
    const row = (k: Kind, name: string): Row => { const set = (v: number) => { const to = share(Math.round(Math.min(1, Math.max(0, v)) / BY) * BY); if (to === now[k]) return; put({ ...now, [k]: to }); this.m.touch(); }; return { id: 'common-' + k, name, text: often(now[k]), share: now[k], step: d => set(now[k] + d * BY), set }; };
    return [row('imagined', 'Imagined life'), row('peoples', 'Peoples')].filter((_, i) => this.settings.has(i ? 'peoples' : 'imagined')).map((r, i) => i ? r : { ...r, apart: true });
  }
  private saved(): Row[] {
    const e = this.m.engine!, here = e.shelf.list.find(u => u.seed === e.universe) ?? e.universes.first;
    return [...e.shelf.list, e.universes.first].map((u): Row => ({ id: 'made-' + u.id, name: u.name, text: 'Seed ' + u.seed, lit: u === here && u.seed === e.universe, run: () => this.m.open('made', { slot: String(u.id) }, true), does: 'More' }))
      .concat({ id: 'universe-file', name: 'Open a file', run: () => this.m.out.openFile(), does: 'Open', apart: true });
  }
  /** Pictures that go with a universe: those of its seed, unless another one here has the same. */
  private picturesOf(u: Made) { return this.m.pictures.filter(x => (x.universe ?? 1) === u.seed); }
  private one(u: Made): Row[] {
    const e = this.m.engine!, S = e.shelf, first = u === e.universes.first, alone = u.seed !== e.universes.first.seed && S.list.filter(x => x.seed === u.seed).length === 1, n = alone ? this.picturesOf(u).length : 0, sure = this.m.sure === 'made-' + u.id;
    const drop = () => {
      if (!sure) { this.m.sure = 'made-' + u.id; this.m.sound('no'); this.m.touch(); return; }
      if (alone) for (const p of this.picturesOf(u)) { this.m.out.dropPicture(p.id); this.m.pictures = this.m.pictures.filter(x => x !== p); }
      S.drop(u.id); this.m.sure = ''; this.m.esc(); this.m.sound('back'); this.m.tell('Deleted');
    };
    return [
      { id: 'enter', name: 'Open', run: () => this.enter(u), does: 'Open', held: this.making },
      ...(first ? [] : [{ id: 'rename', name: 'Name', text: u.name, typed: u.name, type: (t: string) => { if (!t.trim()) return false; u.name = t.trim().slice(0, 40); S.write(); return true; } }]),
      // The universe one is in follows at once; another one has them when it is opened.
      ...(u.seed === e.universe && (first ? !e.madeHere() : e.madeHere() === u) ? this.commonRows(e.common, how => e.setCommon(how)) : first ? [] : this.commonRows(commonIn(u), how => { setCommon(u, how); S.write(); })),
      { id: 'copy-made', name: 'Copy', run: () => { const c = S.add({ ...u, name: (u.name + ' 2').slice(0, 40) }); this.m.sound('ok'); this.m.tell('Copied', 'green'); this.m.page!.slot = String(c.id); this.m.touch(); }, does: 'Copy' },
      { id: 'made-file', name: 'Save as a file', run: () => { this.m.out.download(new Blob([e.universes.toFile(u)], { type: 'application/json' }), `almagest-universe-${u.seed}.json`); this.m.sound('ok'); this.m.tell('Saved', 'green'); }, does: 'Save' },
      ...(first ? [] : [{ id: 'delete-made', name: 'Delete', ...(sure ? { text: n ? `With ${n} picture${n > 1 ? 's' : ''}?` : 'Sure?' } : {}), run: drop, does: 'Delete', apart: true }]),
    ];
  }
  /** Small picture, last place and number of pictures of the universe that is lit in the list, or open. */
  shown(): { made: Made; last: string; pictures: number; small?: Picture } | null {
    const p = this.m.page, e = this.m.engine; if (!e || !p || p.id !== 'made' && !(p.id === 'universe' && p.tab)) return null;
    const u = e.shelf.of(Number(p.id === 'made' ? p.slot : /^made-(\d+)$/.exec(this.m.rows()[p.row]?.id ?? '')?.[1] ?? NaN)); if (!u) return null;
    const all = this.picturesOf(u); return { made: u, last: u.last?.name ?? '', pictures: all.length, small: all.find(x => x.small) };
  }
  /** Notes where one is in the universe that is open, for the next time. Also when the page goes away. */
  stamp() { const e = this.m.engine, u = e?.madeHere(); if (e && u && !this.making) { u.last = e.saved(); e.shelf.write(); } }
  private create() {
    const e = this.m.engine!, d = this.draft!, how = commonIn(d), u: Omit<Made, 'id'> = { name: d.name || (d.words || 'Universe ' + d.seed), seed: d.seed, start: d.start }; setCommon(u, how);
    this.goInto(u.name, u.seed, u.start, () => { e.entered = e.shelf.add(u).id; this.draft = null; }, how);
  }
  private enter(u: Made) {
    const e = this.m.engine!;
    if (!u.last) return this.goInto(u.name, u.seed, u.start, () => { e.entered = u.id; }, u);
    this.stamp(); this.m.closePage();
    if (e.restore({ ...u.last, universe: u.seed }, false, commonIn(u))) { e.entered = u.id; this.m.mode = e.mode; this.m.sound('ok'); this.m.tell(u.name, 'green'); } else this.goInto(u.name, u.seed, u.start, () => { e.entered = u.id; }, u);
  }
  /** The scene goes on until the first galaxy of the other universe is there. */
  private goInto(name: string, seed: number, start: Made['start'], then?: () => void, how: Settings = {}) {
    const e = this.m.engine!; if (this.making) return this.m.sound('no');
    this.stamp(); this.making = true; this.m.closePage(); this.m.sound('ok'); this.m.tell('Making ' + name, 'white', 120000);
    e.begin(seed, start, how).then(() => { this.making = false; then?.(); this.m.mode = e.mode; this.m.sound('ok'); this.m.tell(name, 'green'); },
      (x: unknown) => { console.error(x); this.making = false; e.history.undo(); this.m.sound('no'); this.m.tell(/Nothing like that within reach/.test(String(x)) ? 'No such galaxy near the middle. Try another start' : name + ' could not be made', 'amber', 8000); });
  }
  /** A universe from a file. False when it is none. */
  take(json: string): boolean {
    const e = this.m.engine, u = e?.universes.fromFile(json); if (!e || !u) return false;
    const { id: _id, ...rest } = u; void _id; const made = e.shelf.add(rest); this.m.open('universe', { tab: 1 }); this.m.open('made', { slot: String(made.id) }, true); this.m.tell('Universe added', 'green'); return true;
  }
}

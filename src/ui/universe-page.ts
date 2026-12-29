/**
 * The pages where universes are made and found again; the main menu leads to them (menu-page.ts). They come with the engine and are entered in one
 * place, `Digicam.attach`: without the `UNIVERSES` there, there is no menu and no file is taken.
 */
import { mark } from '../core/start';
import type { Digicam } from './digicam';
import type { Picture, Row } from './rows';
import type { Made } from './universes';
import type { StarAt } from '../names/where';
import { STARS, worldsNear, type Near } from './worlds-near';
import { barren, commonIn, LAW_KEYS, LAWS, setCommon, share, type Common, type Kind, type Law, type LawKey, type Settings } from '../universe/common';

/** How common a thing is, in a word. */
export const often = (v: number) => v <= 0 ? 'None' : v < .34 ? 'Rare' : v < .67 ? 'Some' : 'Common';
/** Those that something in the picture answers to by now (`Body.carries`). A kind goes in with the first maker that reads it: until then its row would change nothing and is left out. */
export const ANSWERED: readonly Kind[] = [];
/** One press of a key. */
const BY = .1;
/** Causes laid ready, each only a set of the lines under More. */
export const READY: readonly [name: string, how: Partial<Record<LawKey, number>>][] = [['Like ours', {}], ['Crowded', { planets: 2, metals: .3 }], ['Empty', { planets: .2, metals: -.6 }], ['Dry', { wet: .1 }]];
/** A cause as it is written on its line. */
export const lawText = (k: LawKey, v: number) => k === 'metals' ? (v > 0 ? '+' : '') + Number(v.toFixed(2)) + ' dex' : k === 'planets' || k === 'wet' ? Number(v.toFixed(2)) + '×' : Number(v.toFixed(2)) + ' ' + (LAWS[k] as Law).unit;

export class UniversePage {
  /** The one that is being thought up. `words`: what was typed for its seed; they stay here, only the number is kept. */
  draft: { name: string; seed: number; words: string; start: Made['start'] } & Settings | null = null;
  /** Which of the two settings have a row. */ settings = new Set<Kind>(ANSWERED);
  /** What stands behind the page of a new one, or is on its way: for which choice. */
  private seen: { stop?: () => void; key: string; there: boolean; comes: Promise<void> | null } | null = null;
  /** One is being made. */
  making = false;
  constructor(private readonly m: Digicam) {}
  /** Lines of the page, or of one universe. */
  rows(): Row[] {
    const p = this.m.page!; if (p.id === 'universe') return this.fresh(); if (p.id === 'causes') return this.causes(); if (p.id === 'universes') return this.saved();
    const u = this.m.engine!.shelf.of(Number(p.slot)); return u ? this.one(u) : [];
  }
  title() { const p = this.m.page!; return p.id === 'universe' ? 'New universe' : p.id === 'causes' ? 'More' : p.id === 'universes' ? 'Universes' : this.m.engine!.shelf.of(Number(p.slot))?.name ?? ''; }
  /** Of the one that one is in. */
  name() { const e = this.m.engine!; return e.madeHere()?.name ?? (e.universe === e.universes.first.seed ? e.universes.first.name : 'Seed ' + e.universe); }
  private fresh(): Row[] {
    const U = this.m.engine!.universes, d = this.draft ??= { name: '', seed: U.random(), words: '', start: 'spiral' }, at = U.starting.findIndex(s => s[0] === d.start);
    const seed = (n: number, words = '') => { d.seed = n; d.words = words; this.m.touch(); }, start = (by: number) => { d.start = U.starting[(at + by + U.starting.length) % U.starting.length]![0]; this.m.touch(); };
    return [
      { id: 'name', name: 'Name', text: d.name || 'No name', typed: d.name, type: t => { d.name = t.trim().slice(0, 40); return true; } },
      { id: 'universe-seed', name: 'Seed', text: d.words || String(d.seed), typed: d.words || String(d.seed), right: ['Random', () => { seed(U.random()); this.m.sound('detent'); }],
        type: t => { const n = U.seedOf(t); if (!n) { this.m.tell('From 1 to 2,147,483,647, or words', 'amber', 6000); return false; } seed(n, String(n) === t.trim() ? '' : t.trim().slice(0, 40)); return true; } },
      { id: 'start-in', name: 'Start in', text: U.starting[at]![1], step: start, run: () => start(1), does: 'Next', apart: true },
      ...this.commonRows(commonIn(d), how => setCommon(d, how)),
      { id: 'causes', name: 'More', text: this.kind(commonIn(d)), run: () => this.m.open('causes', {}, true), does: 'Open' },
      { id: 'create', name: 'Create', run: () => this.create(), does: 'Create', apart: true, held: this.making },
    ];
  }
  /** The causes that are not ours, in a word. */
  private kind(how: Common) { const n = LAW_KEYS.filter(k => how[k] !== undefined).length, at = this.ready(how); return at >= 0 ? READY[at]![0] : n + ' changed'; }
  private ready(how: Common) { return READY.findIndex(([, set]) => LAW_KEYS.every(k => (how[k] ?? LAWS[k].usual) === (set[k] ?? LAWS[k].usual))); }
  /** Causes of the one that is being thought up. */
  private causes(): Row[] {
    const d = this.draft; if (!d) return []; const how = commonIn(d), at = this.ready(how), put = (set: Partial<Common>) => { setCommon(d, set); this.m.touch(); };
    const kind = (by: number) => { const set = READY[at < 0 ? 0 : (at + by + READY.length) % READY.length]![1]; put({ imagined: how.imagined, peoples: how.peoples, ...set }); };
    return [{ id: 'ready', name: 'Kind', text: at < 0 ? 'Own' : READY[at]![0], step: kind, run: () => kind(1), does: 'Next' }, ...LAW_KEYS.map((k, i): Row => {
      const l: Law = LAWS[k], v = how[k] ?? l.usual, set = (x: number) => put({ ...how, [k]: x });
      return { id: 'law-' + k, name: l.name, text: lawText(k, v), lit: how[k] !== undefined, share: (v - l.least) / (l.most - l.least), step: by => set(v + by * l.step * 2), set: s => set(l.least + s * (l.most - l.least)), typed: String(v), apart: !i,
        type: t => { const n = Number(t.replace(',', '.').replace('−', '-').replace(/[^\d.eE+-]/g, '')); if (!/\d/.test(t) || !Number.isFinite(n)) return false; set(n); return true; } };
    })];
  }
  /** Plain lines for what cannot be in such a universe. */
  warns(): string[] { const id = this.m.page?.id; return this.draft && (id === 'causes' || id === 'universe') ? barren(commonIn(this.draft)) : []; }
  private waits = '';
  private near: { key: string; at: Near } | null = null; private stars: { key: string; list: StarAt[] } | null = null;
  /** Worlds of stars near the place where one begins, as the causes make them. None before that galaxy stands behind the page. */
  worlds(): Near | null {
    const d = this.draft, s = this.seen; if (!d || !s?.there || this.m.page?.id !== 'causes') return null;
    if (this.stars?.key !== s.key || !this.stars.list.length) this.stars = { key: s.key, list: this.m.engine!.starsNear(STARS * 2) };
    const how = commonIn(d), key = s.key + JSON.stringify(how) + this.stars.list.length; const make = () => { this.near = { key, at: worldsNear(this.stars!.list, how) }; };
    // Sixty systems are a tenth of a second or more: while a line is being drawn along, the last ones stay.
    if (this.near?.key !== key) { if (!this.near || !this.near.at.stars) make(); else if (this.waits !== key) { this.waits = key; this.m.later('worlds', 160, () => { if (this.waits === key && this.stars?.key === s.key) make(); }); } }
    // The stars of a galaxy that has just come may still be on their way.
    if (!this.stars.list.length) { this.m.later('stars', 700, () => {}); return null; } return this.near!.at;
  }
  /** How common imagined life and peoples are; none unless somebody raises them. `put` gets both. */
  private commonRows(now: Common, put: (how: Common) => void): Row[] {
    const row = (k: Kind, name: string): Row => { const set = (v: number) => { const to = share(Math.round(Math.min(1, Math.max(0, v)) / BY) * BY); if (to === now[k]) return; put({ ...now, [k]: to }); this.m.touch(); }; return { id: 'common-' + k, name, text: often(now[k]), share: now[k], step: d => set(now[k] + d * BY), set }; };
    return [row('imagined', 'Imagined life'), row('peoples', 'Peoples')].filter((_, i) => this.settings.has(i ? 'peoples' : 'imagined')).map((r, i) => i ? r : { ...r, apart: true });
  }
  private saved(): Row[] {
    const e = this.m.engine!, here = e.madeHere() ?? e.universes.first;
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
  /** The last picture of the universe that is lit in the list, or open; none of the one that turns behind the menu. */
  shown(): Picture | null {
    const p = this.m.page, e = this.m.engine; if (!e || !p || p.id !== 'made' && p.id !== 'universes') return null;
    const u = e.shelf.of(Number(p.id === 'made' ? p.slot : /^made-(\d+)$/.exec(this.m.rows()[p.row]?.id ?? '')?.[1] ?? NaN)); return u && u.seed !== e.universe ? this.picturesOf(u).find(x => x.file) ?? null : null;
  }
  /** Notes where one is in the universe that is open, for the next time. Also when the page goes away. */
  stamp() { const e = this.m.engine, u = e?.madeHere(); if (!e || this.making || this.m.outside) return; const view = e.saved(); e.shelf.leave({ made: u?.id ?? 0, view }); if (u) { u.last = view; e.shelf.write(); } }
  /** Called with every change: a choice that rests for a moment is shown, and what was there before comes back when the page is left. */
  follow() {
    const m = this.m, d = this.draft; if (this.making) return;
    if (!d || !m.outside || m.page?.id !== 'universe' && m.page?.id !== 'causes') { if (this.seen) { this.seen.stop?.(); this.seen = null; m.menu!.putBack(); } return; }
    const how = commonIn(d), key = [d.seed, d.start, how.began].join(' ');
    if (this.seen?.key === key) return;
    this.seen?.stop?.();
    const s: NonNullable<typeof this.seen> = { key, there: false, comes: null };
    this.seen = s;
    if (typeof Worker !== 'undefined') void import('../session/arrival').then(({ prepareOpening }) => {
      if (this.seen === s && !s.comes) s.stop = prepareOpening(m.engine!.session, d.seed, d.start, how);
    }).catch((error: unknown) => console.warn('Could not prepare the first galaxy', error));
    m.later('preview', 900, () => { if (this.seen === s && !this.making) this.show().catch((x: unknown) => { if (this.seen === s && !this.making) this.none(x); }); });
  }
  /** The galaxy it begins in, behind the page. */
  private show(): Promise<void> {
    const m = this.m, e = m.engine!, d = this.draft!, s = this.seen!; if (s.comes) return s.comes; m.menu!.goAway();
    return s.comes = new Promise<void>((yes, no) => {
      const go = () => { if (this.seen !== s) { no(new Error('Called off')); return; } const p = e.preview(d.seed, d.start, commonIn(d)); p.then(() => { s.there = true; yes(); }, (x: unknown) => { s.comes = null; no(x); }); return p; };
      if (m.out.hold) m.out.hold(go); else go()?.catch(() => {});
    });
  }
  private none(x: unknown, name = '') { const none = /Nothing like that within reach/.test(String(x)); if (!none) console.error(x); this.m.menu?.putBack(); this.m.sound('no'); this.m.tell(none ? 'No such galaxy near the middle. Try another start' : (name || 'It') + ' could not be made', 'amber', 8000); }
  /** Into what stands behind the page; it is made first where it is not there yet. */
  private create() {
    const m = this.m, e = m.engine!, d = this.draft!, how = commonIn(d), u: Omit<Made, 'id'> = { name: d.name || (d.words || 'Universe ' + d.seed), seed: d.seed, start: d.start }; setCommon(u, how);
    if (this.making) return m.sound('no'); this.follow(); if (!this.seen) return; mark('Create'); this.making = true; if (!this.seen.there) m.tell('Making ' + u.name, 'white', 120000);
    this.show().then(() => {
      this.making = false; this.seen = this.draft = null; e.entered = e.shelf.add(u).id; setCommon(e.session.obs, how); m.menu!.goInto(); m.sound('ok'); m.tell(u.name, 'green');
    }, (x: unknown) => { this.making = false; this.none(x, u.name); });
  }
  private enter(u: Made) {
    const e = this.m.engine!;
    if (!u.last) return this.goInto(u.name, u.seed, u.start, () => { e.entered = u.id; }, u);
    this.stamp(); const last = u.last, go = () => { if (e.restore({ ...last, universe: u.seed }, false, commonIn(u))) { e.entered = u.id; this.m.mode = e.mode; this.m.sound('ok'); this.m.tell(u.name, 'green'); } else this.goInto(u.name, u.seed, u.start, () => { e.entered = u.id; }, u); };
    if (this.m.out.hold) this.m.out.hold(go); else go();
  }
  /** The scene goes on until the first galaxy of the other universe is there. */
  private goInto(name: string, seed: number, start: Made['start'], then?: () => void, how: Settings = {}) {
    const e = this.m.engine!; if (this.making) return this.m.sound('no');
    this.stamp(); this.making = true; this.m.sound('ok'); this.m.tell('Making ' + name, 'white', 120000);
    e.begin(seed, start, how).then(() => { this.making = false; then?.(); this.m.menu!.leave(); this.m.mode = e.mode; this.m.sound('ok'); this.m.tell(name, 'green'); },
      (x: unknown) => { console.error(x); this.making = false; e.history.undo(); this.m.sound('no'); this.m.tell(/Nothing like that within reach/.test(String(x)) ? 'No such galaxy near the middle. Try another start' : name + ' could not be made', 'amber', 8000); });
  }
  /** A universe from a file. False when it is none. */
  take(json: string): boolean {
    const e = this.m.engine, u = e?.universes.fromFile(json); if (!e || !u) return false;
    const { id: _id, ...rest } = u; void _id; const made = e.shelf.add(rest); if (!this.m.outside) this.m.menu!.out(); this.m.open('universes', {}, true); this.m.open('made', { slot: String(made.id) }, true); this.m.tell('Universe added', 'green'); return true;
  }
}

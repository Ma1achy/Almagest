/**
 * The pages where universes are made and found again; the main menu leads to them (menu-page.ts). They come with the engine and are entered in one
 * place, `Digicam.attach`: without the `UNIVERSES` there, there is no menu and no file is taken.
 */
import { mark } from '../core/start';
import type { Digicam } from './digicam';
import type { Picture, Row } from './rows';
import { readFile, type Made } from './universes';
import { copySave, deleteSave, fileOfSave, renameSave, takeSave } from './saves';
import { saysOfSave, type SaveFault } from '../names/save-fault';
import type { Result } from '../core/result';
import { heard } from '../core/spawn';
import { WorldPreview, type MakeNear } from './world-preview';
import { GROUPS, kindName, lawRow, READY, readyIndex } from './universe-causes';
import { hasCode, readCode, universeCode } from './universe-code';
import { barren, commonIn, KINDS, NONE, setCommon, share, type Common, type Kind, type Settings } from '../universe/common';
export { READY, lawText } from './universe-causes';

/** How common a thing is, in a word. */
export const often = (v: number) => v <= 0 ? 'None' : v < .34 ? 'Rare' : v < .67 ? 'Some' : 'Common';
/** Those that something in the picture answers to by now (`Body.carries`). A kind goes in with the first maker that reads it: until then its row would change nothing and is left out. */
export const ANSWERED: readonly Kind[] = KINDS;
/** One press of a key. */
const BY = .1;
interface Preview {
  key: string; seed: number; start: Made['start']; how: Common;
  there: boolean; comes: Promise<void> | null;
  /** Calls off what was begun early for it. */ stop?: () => void;
}

export class UniversePage {
  /** The one that is being thought up. `words`: what was typed for its seed; they stay here, only the number is kept. */
  draft: { name: string; seed: number; words: string; start: Made['start'] } & Settings | null = null;
  /** Which of the two settings have a row. */ settings = new Set<Kind>(ANSWERED);
  /** What stands behind the page of a new one, or is on its way: for which choice. */
  private seen: Preview | null = null;
  private readonly near: WorldPreview;
  /** One is being made. */
  making = false;
  constructor(private readonly m: Digicam, make?: MakeNear) { this.near = new WorldPreview(m, make); }
  /** Lines of the page, or of one universe. */
  rows(): Row[] {
    const p = this.m.page!; if (p.id === 'universe') return this.fresh(); if (p.id === 'causes') return this.causes(); if (p.id === 'universes') return this.saved();
    const u = this.m.world!.shelf.of(Number(p.slot)); return u ? this.one(u) : [];
  }
  title() { const p = this.m.page!; return p.id === 'universe' ? 'New universe' : p.id === 'causes' ? GROUPS.find(g => g.id === p.slot)?.name ?? 'More' : p.id === 'universes' ? 'Universes' : this.m.world!.shelf.of(Number(p.slot))?.name ?? ''; }
  /** Of the one that one is in. */
  name() { const e = this.m.world!; return e.madeHere()?.name ?? (e.universe === e.universes.first.seed ? e.universes.first.name : 'Seed ' + e.universe); }
  private fresh(): Row[] {
    const U = this.m.world!.universes, d = this.draft ??= { name: '', seed: U.random(), words: '', start: 'spiral' }, at = U.starting.findIndex(s => s[0] === d.start);
    const seed = (n: number, words = '') => { d.seed = n; d.words = words; this.m.touch(); }, start = (by: number) => { d.start = U.starting[(at + by + U.starting.length) % U.starting.length]![0]; this.m.touch(); };
    return [
      { id: 'name', name: 'Name', text: d.name || 'No name', typed: d.name, type: t => { d.name = t.trim().slice(0, 40); return true; } },
      { id: 'universe-seed', name: 'Seed', says: 'Enter a number, words or a universe code', text: d.words || String(d.seed), typed: d.words || String(d.seed), right: ['Random', () => { seed(U.random()); this.m.sound('detent'); }],
        type: t => {
          if (hasCode(t)) {
            const choice = readCode(t);
            if (!choice) { this.m.tell('Check the universe code', 'amber'); return false; }
            setCommon(d, choice);
            d.start = choice.start;
            seed(choice.seed);
            return true;
          }
          const n = U.seedOf(t); if (!n) { this.m.tell('From 1 to 2,147,483,647, or words', 'amber', 6000); return false; } seed(n, String(n) === t.trim() ? '' : t.trim().slice(0, 40)); return true; } },
      ...this.onlyWithEngine([{ id: 'start-in', name: 'Start in', text: U.starting[at]![1], step: start, run: () => start(1), does: 'Next', apart: true },
      ...this.commonRows(commonIn(d), how => setCommon(d, how)),
      { id: 'causes', name: 'More', text: kindName(commonIn(d)), run: () => this.m.open('causes', {}, true), does: 'Open' }]),
      { id: 'create', name: 'Create', run: () => this.create(), does: 'Create', apart: true, held: this.making },
    ];
  }
  private onlyWithEngine(rows: Row[]): Row[] {
    return this.m.engine ? rows : rows.map(({ id, name, apart }) => ({ id, name, apart, text: 'Not in yet', held: true }));
  }
  private causes(): Row[] {
    const d = this.draft;
    if (!d) return [];
    const how = commonIn(d), group = GROUPS.find(g => g.id === this.m.page!.slot);
    const put = (set: Settings) => { setCommon(d, set); this.m.touch(); };
    if (group?.id === 'life') return this.commonRows(how, put);
    if (group) return group.keys.map(k => lawRow(k, how, put));
    const at = readyIndex(how);
    const kind = (by: number) => put(READY[at < 0 ? 0 : (at + by + READY.length) % READY.length]![1]);
    return [
      { id: 'ready', name: 'Kind', text: at < 0 ? 'Own' : READY[at]![0], step: kind, run: () => kind(1), does: 'Next' },
      ...GROUPS.map(({ id, name, keys }, i): Row => {
        const changed = keys.filter(k => how[k] !== NONE[k]).length;
        return { id: 'group-' + id, name, apart: i === 0, lit: !!changed, text: changed ? changed + ' changed' : '',
          run: () => this.m.open('causes', { slot: id }, true), does: 'Open' };
      }),
    ];
  }
  /** Plain lines for what cannot be in such a universe. */
  warns(): string[] { const id = this.m.page?.id; return this.draft && (id === 'causes' || id === 'universe') ? barren(commonIn(this.draft)) : []; }
  worlds() {
    const s = this.seen;
    return s && this.m.page?.id === 'causes' ? this.near.worlds(s.key, s.how, s.there) : null;
  }
  /** How common imagined life and peoples are; none unless somebody raises them. `put` gets both. */
  private commonRows(now: Common, put: (how: Common) => void): Row[] {
    const row = (k: Kind, name: string): Row => { const set = (v: number) => { const to = share(Math.round(Math.min(1, Math.max(0, v)) / BY) * BY); if (to === now[k]) return; put({ ...now, [k]: to }); this.m.touch(); }; return { id: 'common-' + k, name,
      says: k === 'imagined' ? 'Alien plants and fungi on living worlds' : 'Stations and ships near living worlds', text: often(now[k]), share: now[k], step: d => set(now[k] + d * BY), set }; };
    return [row('imagined', 'Imagined life'), row('peoples', 'Peoples')].filter((_, i) => this.settings.has(i ? 'peoples' : 'imagined')).map((r, i) => i ? r : { ...r, apart: true });
  }
  private saved(): Row[] {
    const e = this.m.world!, here = e.madeHere() ?? e.universes.first;
    const pictures = new Map<number, Picture>();
    for (const p of this.m.pictures) {
      const seed = p.universe ?? e.universes.first.seed;
      if (p.file && !pictures.has(seed)) pictures.set(seed, p);
    }
    return [...e.shelf.list, e.universes.first].map((u): Row => ({ id: 'made-' + u.id, name: u.name, picture: pictures.get(u.seed), text: 'Seed ' + u.seed, lit: u === here && u.seed === e.universe, run: () => this.m.open('made', { slot: String(u.id) }, true), does: 'More' }))
      .concat({ id: 'universe-file', name: 'Open a file', run: () => this.m.out.openFile(), does: 'Open', apart: true });
  }
  /** Pictures that go with a universe: those of its seed, unless another one here has the same. */
  private picturesOf(u: Made) { return this.m.pictures.filter(x => (x.universe ?? 1) === u.seed); }
  private one(u: Made): Row[] {
    const e = this.m.world!, S = e.shelf, first = u === e.universes.first, alone = u.seed !== e.universes.first.seed && S.list.filter(x => x.seed === u.seed).length === 1, n = alone ? this.picturesOf(u).length : 0, sure = this.m.sure === 'made-' + u.id;
    const drop = () => {
      if (!sure) { this.m.sure = 'made-' + u.id; this.m.sound('no'); this.m.touch(); return; }
      if (alone) for (const p of this.picturesOf(u)) { this.m.out.dropPicture(p.id); this.m.pictures = this.m.pictures.filter(x => x !== p); }
      this.answer(deleteSave(e, u.id), 'Deleted'); this.m.sure = ''; this.m.esc(); this.m.sound('back');
    };
    return [
      { id: 'enter', name: 'Open', run: () => this.enter(u), does: 'Open', held: this.making },
      ...(first ? [] : [{ id: 'rename', name: 'Rename', text: u.name, typed: u.name, type: (t: string) => !!t.trim() && this.rename(u, t) }]),
      // The universe one is in follows at once; another one has them when it is opened.
      ...this.onlyWithEngine(first ? [] : e.madeHere() === u
        ? this.commonRows(e.common, how => this.m.engine!.setCommon(how))
        : this.commonRows(commonIn(u), how => { setCommon(u, how); S.write(); })),

      ...(first ? [] : [{ id: 'copy-code', name: 'Copy code', run: () => this.copyCode(u), does: 'Copy' }]),
      { id: 'copy-made', name: 'Duplicate', run: () => this.duplicate(u), does: 'Copy' },
      { id: 'made-file', name: 'Save as a file', run: () => this.saveFile(u), does: 'Save' },
      ...(first ? [] : [{ id: 'delete-made', name: 'Delete', ...(sure ? { text: n ? `With ${n} picture${n > 1 ? 's' : ''}?` : 'Sure?' } : {}), run: drop, does: 'Delete', apart: true }]),
    ];
  }
  private answer(work: Promise<Result<unknown, SaveFault>>, done: string) {
    heard(work.then(result => {
      if (result.ok) this.m.tell(done, 'green'); else { this.m.sound('no'); this.m.tell(saysOfSave(result.error), 'amber', 8000); }
      this.m.touch();
    }), 'The universe could not be saved');
  }
  private rename(u: Made, to: string): boolean {
    const done = renameSave(this.m.world!.shelf, u.id, to);
    if (!done.ok) this.m.tell(saysOfSave(done.error), 'amber', 8000);
    return done.ok;
  }
  private duplicate(u: Made) {
    const e = this.m.world!;
    this.stamp();
    const id = e.shelf.newId();
    this.answer(copySave(e, u, u.name + ' 2', id), 'Copied');
    if (e.shelf.of(id)) { this.m.sound('ok'); this.m.page!.slot = String(id); }
    this.m.touch();
  }
  private saveFile(u: Made) {
    const e = this.m.world!;
    this.stamp();
    this.answer(fileOfSave(e, u).then(file => {
      if (file.ok) { this.m.out.download(new Blob([file.value], { type: 'application/json' }), `almagest-universe-${u.seed}.json`); this.m.sound('ok'); }
      return file;
    }), 'Saved');
  }
  private copyCode(u: Made) {
    const copied = (ok: boolean) => {
      this.m.sound(ok ? 'ok' : 'no');
      this.m.tell(ok ? 'Code copied' : 'Could not copy the code', ok ? 'green' : 'amber');
    };
    const pending = this.m.out.copyText?.(universeCode(u));
    if (pending) pending.then(copied, () => copied(false));
    else copied(false);
  }
  /** The last picture of the universe that is lit in the list, or open; none of the one that turns behind the menu. */
  shown(): Picture | null {
    const p = this.m.page, e = this.m.world; if (!e || !p || p.id !== 'made' && p.id !== 'universes') return null;
    const u = e.shelf.of(Number(p.id === 'made' ? p.slot : /^made-(\d+)$/.exec(this.m.rows()[p.row]?.id ?? '')?.[1] ?? NaN)); return u && u.seed !== e.universe ? this.picturesOf(u).find(x => x.file) ?? null : null;
  }
  /** Notes where one is in the universe that is open, for the next time. Also when the page goes away. */
  stamp() { const e = this.m.world, u = e?.madeHere(); if (!e || this.making || this.m.outside || e.leaving) return; const view = e.saved(); e.shelf.leave({ made: u?.id ?? 0, view }); if (u) { u.last = view; e.shelf.write(); } }
  /** Called with every change: a choice that rests for a moment is shown, and what was there before comes back when the page is left. */
  follow() {
    const m = this.m, d = this.draft; if (this.making || !m.engine) return;
    if (!d || !m.outside || m.page?.id !== 'universe' && m.page?.id !== 'causes') { if (this.seen) { this.seen.stop?.(); this.seen = null; this.near.stop(); m.menu!.putBack(); } return; }
    const { seed, start } = d, how = commonIn(d), key = JSON.stringify([seed, start, how]);
    if (this.seen?.key === key) return;
    const tuning = this.seen?.seed === seed && this.seen.start === start;
    this.seen?.stop?.();
    const s: Preview = this.seen = { seed, start, how, key, there: false, comes: null };
    if (typeof Worker !== 'undefined') void import('../session/arrival').then(({ prepareOpening }) => {
      if (this.seen === s && !s.comes) s.stop = prepareOpening(m.engine!.session, seed, start, how);
    }).catch((error: unknown) => console.warn('Could not prepare the first galaxy', error));
    m.later('preview', tuning ? 160 : 900, () => {
      if (this.seen !== s || this.making) return;
      this.show().catch((x: unknown) => { if (this.seen === s && !this.making) this.none(x); });
    });
  }
  /** The galaxy it begins in, behind the page. */
  private show(): Promise<void> {
    const m = this.m, e = m.engine!, s = this.seen!; if (s.comes) return s.comes; m.menu!.goAway();
    return s.comes = new Promise<void>((yes, no) => {
      const go = () => { if (this.seen !== s) { no(new Error('Called off')); return; } const p = e.preview(s.seed, s.start, s.how); p.then(() => { s.there = true; if (this.seen === s) m.touch(); yes(); }, (x: unknown) => { s.comes = null; no(x); }); return p; };
      if (m.out.hold) m.out.hold(go); else go()?.catch(no);
    });
  }
  private none(x: unknown, name = '') { const none = /Nothing like that within reach/.test(String(x)); if (!none) console.error(x); this.m.menu?.putBack(); this.m.sound('no'); this.m.tell(none ? 'No such galaxy near the middle. Try another start' : (name || 'It') + ' could not be made', 'amber', 8000); }
  /** Into what stands behind the page; it is made first where it is not there yet. */
  private create() {
    const m = this.m, d = this.draft!, how = commonIn(d);
    if (m.world!.shelf.full) { m.sound('no'); return m.tell(saysOfSave({ kind: 'too many saves' }), 'amber', 8000); }
    const u: Omit<Made, 'id'> = { name: d.name || (d.words || 'Universe ' + d.seed), seed: d.seed, start: d.start }; setCommon(u, how);
    if (!m.engine) return this.createBare(u);
    const e = m.engine;
    if (this.making) return m.sound('no'); this.follow(); if (!this.seen) return; mark('Create'); this.making = true; if (!this.seen.there) m.tell('Making ' + u.name, 'white', 120000);
    this.show().then(() => {
      this.making = false; this.seen = this.draft = null; this.near.stop(); e.entered = e.shelf.add(u).id; setCommon(e.session.obs, how); m.menu!.goInto(); m.sound('ok'); m.tell(u.name, 'green');
    }, (x: unknown) => { this.making = false; this.none(x, u.name); });
  }
  private createBare(u: Omit<Made, 'id'>) {
    const world = this.m.world!;
    this.stamp();
    const made = world.shelf.add(u);
    if (world.shelf.fault?.kind === 'storage full') { world.shelf.drop(made.id); this.m.sound('no'); this.m.tell(saysOfSave({ kind: 'storage full' }), 'amber', 8000); return; }
    this.draft = null; world.entered = made.id;
    this.m.tell('Making ' + u.name);
    world.begin(u.seed, u.start).catch((x: unknown) => this.none(x, u.name));
  }
  private enter(u: Made) {
    const e = this.m.world!;
    this.stamp();
    if (!this.m.engine) e.entered = u.id;
    if (!u.last) return this.goInto(u.name, u.seed, u.start, () => { e.entered = u.id; }, u);
    const last = u.last, go = () => { if (e.restore({ ...last, universe: u.seed }, false, commonIn(u))) { e.entered = u.id; this.m.mode = e.mode; this.m.sound('ok'); this.m.tell(u.name, 'green'); } else this.goInto(u.name, u.seed, u.start, () => { e.entered = u.id; }, u); };
    if (this.m.out.hold) this.m.out.hold(go); else go();
  }
  /** The scene goes on until the first galaxy of the other universe is there. */
  private goInto(name: string, seed: number, start: Made['start'], then?: () => void, how: Settings = {}) {
    const e = this.m.world!; if (this.making) return this.m.sound('no');
    this.making = true; this.m.sound('ok'); this.m.tell('Making ' + name, 'white', 120000);
    e.begin(seed, start, how).then(() => { this.making = false; then?.(); this.m.menu!.leave(); this.m.mode = e.mode; this.m.sound('ok'); this.m.tell(name, 'green'); },
      (x: unknown) => { console.error(x); this.making = false; e.history.undo(); this.m.sound('no'); this.m.tell(/Nothing like that within reach/.test(String(x)) ? 'No such galaxy near the middle. Try another start' : name + ' could not be made', 'amber', 8000); });
  }
  take(json: string): boolean {
    const e = this.m.world; if (!e) return false;
    const read = readFile(json);
    if (!read.ok) { this.m.sound('no'); this.m.tell(saysOfSave(read.error), 'amber', 8000); return false; }
    const id = e.shelf.newId(), taken = takeSave(e, read.value, id);
    if (e.shelf.of(id)) { if (!this.m.outside) this.m.menu!.out(); this.m.open('universes', {}, true); this.m.open('made', { slot: String(id) }, true); }
    const { refused, newerWorld } = read.value;
    this.answer(taken, refused ? `Universe added. ${refused} ${refused === 1 ? 'change' : 'changes'} could not be read` : newerWorld ? 'Universe added. It is from a newer version; some changes may find no place' : 'Universe added');
    return true;
  }
}

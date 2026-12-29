import type { Digicam } from '../camera/digicam';
import type { Row } from '../drawing/rows/index';
import { readFile, type Made } from './list';
import { copySave, deleteSave, fileOfSave, renameSave, takeSave } from '../saving/saves';
import { saysOfSave, type SaveFault } from '../../names/saving/fault';
import { attemptAsync, type Result } from '../../core/result';
import { heard, noteFault } from '../../core/workers/spawn';
import { hasCode, readCode, universeCode } from './code';
import { barren, commonIn, setCommon, type Settings } from '../../universe/common';

const waiting = (id: string, name: string, apart = false): Row => ({ id, name, apart, text: 'Not in yet', held: true });
const commonRows = () => [waiting('common-imagined', 'Imagined life', true), waiting('common-peoples', 'Peoples')];

export class UniversePage {
  draft: { name: string; seed: number; words: string; start: Made['start'] } & Settings | null = null;
  making = false;
  constructor(private readonly m: Digicam) {}
  rows(): Row[] {
    const p = this.m.page!; if (p.id === 'universe') return this.fresh(); if (p.id === 'universes') return this.saved();
    const u = this.m.world.shelf.of(Number(p.slot)); return u ? this.one(u) : [];
  }
  title() { const p = this.m.page!; return p.id === 'universe' ? 'New universe' : p.id === 'universes' ? 'Universes' : this.m.world.shelf.of(Number(p.slot))?.name ?? ''; }
  name() { const e = this.m.world; return e.madeHere()?.name ?? (e.universe === e.universes.first.seed ? e.universes.first.name : 'Seed ' + e.universe); }
  private fresh(): Row[] {
    const U = this.m.world.universes, d = this.draft ??= { name: '', seed: U.random(), words: '', start: 'spiral' };
    const seed = (n: number, words = '') => { d.seed = n; d.words = words; this.m.touch(); };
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
      waiting('start-in', 'Start in', true),
      ...commonRows(),
      waiting('causes', 'More'),
      { id: 'create', name: 'Create', run: () => this.create(), does: 'Create', apart: true, held: this.making },
    ];
  }
  warns() { return this.draft && this.m.page?.id === 'universe' ? barren(commonIn(this.draft)) : []; }
  private saved(): Row[] {
    const e = this.m.world, here = e.madeHere() ?? e.universes.first;
    return [...e.shelf.list, e.universes.first].map((u): Row => ({ id: 'made-' + u.id, name: u.name, text: 'Seed ' + u.seed, lit: u === here && u.seed === e.universe, run: () => this.m.open('made', { slot: String(u.id) }, true), does: 'More' }))
      .concat({ id: 'universe-file', name: 'Open a file', run: () => this.m.out.openFile(), does: 'Open', apart: true });
  }
  private one(u: Made): Row[] {
    const e = this.m.world, first = u === e.universes.first, sure = this.m.sure === 'made-' + u.id;
    const drop = () => {
      if (!sure) { this.m.sure = 'made-' + u.id; this.m.sound('no'); this.m.touch(); return; }
      this.answer(deleteSave(e, u.id), 'Deleted'); this.m.sure = ''; this.m.esc(); this.m.sound('back');
    };
    return [
      { id: 'enter', name: 'Open', run: () => this.enter(u), does: 'Open', held: this.making },
      ...(first ? [] : [{ id: 'rename', name: 'Rename', text: u.name, typed: u.name, type: (t: string) => !!t.trim() && this.rename(u, t) }]),
      ...(first ? [] : commonRows()),
      ...(first ? [] : [{ id: 'copy-code', name: 'Copy code', run: () => this.copyCode(u), does: 'Copy' }]),
      { id: 'copy-made', name: 'Duplicate', run: () => this.duplicate(u), does: 'Copy' },
      { id: 'made-file', name: 'Save as a file', run: () => this.saveFile(u), does: 'Save' },
      ...(first ? [] : [{ id: 'delete-made', name: 'Delete', ...(sure ? { text: 'Sure?' } : {}), run: drop, does: 'Delete', apart: true }]),
    ];
  }
  private answer(work: Promise<Result<unknown, SaveFault>>, done: string) {
    heard(work.then(result => {
      if (result.ok) this.m.tell(done, 'green'); else { this.m.sound('no'); this.m.tell(saysOfSave(result.error), 'amber', 8000); }
      this.m.touch();
    }), 'The universe could not be saved');
  }
  private rename(u: Made, to: string): boolean {
    const done = renameSave(this.m.world.shelf, u.id, to);
    if (!done.ok) this.m.tell(saysOfSave(done.error), 'amber', 8000);
    return done.ok;
  }
  private duplicate(u: Made) {
    const e = this.m.world;
    this.stamp();
    const id = e.shelf.newId();
    this.answer(copySave(e, u, u.name + ' 2', id), 'Copied');
    if (e.shelf.of(id)) { this.m.sound('ok'); this.m.page!.slot = String(id); }
    this.m.touch();
  }
  private saveFile(u: Made) {
    const e = this.m.world;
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
    const { out } = this.m;
    if (!out.copyText) return copied(false);
    const pending = attemptAsync(() => out.copyText!(universeCode(u)), cause => ({ kind: 'copy', cause } as const));
    heard(pending.then(result => {
      if (!result.ok) noteFault('Could not copy the code', String(result.error.cause));
      copied(result.ok && result.value);
    }), 'Could not show the result of copying the code');
  }
  stamp() {
    const { world } = this.m;
    if (this.making || this.m.outside || world.leaving) return;
    const kept = world.keep();
    if (!kept.ok) this.m.tell(saysOfSave(kept.error), 'amber', 8000);
  }
  private create() {
    const m = this.m, d = this.draft!, how = commonIn(d);
    const u: Omit<Made, 'id'> = { name: d.name || (d.words || 'Universe ' + d.seed), seed: d.seed, start: d.start }; setCommon(u, how);
    const made = m.world.shelf.add(u);
    if (!made.ok) { m.sound('no'); m.tell(saysOfSave(made.error), 'amber', 8000); return; }
    this.draft = null;
    this.enter(made.value);
  }

  private enter(u: Made) {
    const m = this.m;
    if (this.making) return m.sound('no');
    this.stamp();
    const entered = m.world.enter(u.id);
    if (!entered.ok) { m.sound('no'); m.tell(saysOfSave(entered.error), 'amber', 8000); return; }
    m.sound('ok');
    if (entered.value.reloads) m.tell('Making ' + u.name);
    else m.tell(u.name, 'green');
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

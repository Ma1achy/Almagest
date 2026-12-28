import { noteFault } from '../core/workers/spawn';
import { attempt, failed, succeeded, type Result } from '../core/result';
import { READINGS, VERSION, type Guide, type Page, type Reading } from './record';
import { learned, quality, type Before, type Picture } from './seen';

export interface Find {
    name: string; kind: string;
    got: number;
    at: string; last?: string;
    plate: string; good: number;
    beside?: string;
    theirs?: true;
  note?: string;
}
export type Empty = 'none' | 'blank' | 'hint';
export interface Settings { on: boolean;   empty: Empty; voice: string; drawing: boolean }
export const USUAL: Settings = { on: true, empty: 'blank', voice: 'naturalist', drawing: false };
export interface Kept { format: 1;   seed: string;   version: number; settings: Settings;   finds: Record<string, Record<string, Find>> }
export interface Store { get(key: string): string | null; set(key: string, value: string): void }
const KEY = 'rosse.guide.', LONG = 200;
export const bits = (r: readonly Reading[]) => r.reduce((a, q) => a | 1 << READINGS.indexOf(q), 0);
export const readingsOf = (got: number): Reading[] => READINGS.filter((_, i) => got >> i & 1);

export interface News { guide: string; page: string; name: string; opened: boolean; learned: Reading[];   better: boolean }

export class Book {
  private mayWrite = true;
  private kept: Kept; private more = new Map<string, Map<string, Before[]>>();
  constructor(private store: Store, readonly seed: string) {
    this.kept = { format: 1, seed, version: VERSION, settings: { ...USUAL }, finds: Object.create(null) as Kept['finds'] };
    const saved = attempt(() => store.get(KEY + seed), cause => ({ kind: 'read', cause } as const));
    if (!saved.ok) {
      this.mayWrite = false;
      noteFault('Your guide could not be read. Changes will last until this page closes.', String(saved.error.cause));
      return;
    }
    const text = saved.value;
    if (text === null) return;
    const book = readBook(text, seed);
    if (book.ok) { this.kept = book.value; return; }
    const copy = attempt(() => store.set(KEY + seed + '.broken', text), cause => ({ kind: 'backup', cause } as const));
    this.mayWrite = copy.ok;
    if (copy.ok) noteFault('This guide could not be opened. The original was kept.', book.error.kind);
    else noteFault('This guide could not be opened or backed up. Saving is off.', String(copy.error.cause));
  }
  get settings(): Readonly<Settings> { return this.kept.settings; }
  set(s: Partial<Settings>) { this.kept.settings = { ...this.kept.settings, ...s }; this.save(); }
  find(guide: string, page: string): Readonly<Find> | undefined { return this.kept.finds[guide]?.[page]; }
  lost(g: Guide): [string, Find][] { const here = new Set(g.pages.map(p => p.id)); return Object.entries(this.kept.finds[g.id] ?? {}).filter(([id]) => !here.has(id)); }

  take(p: Picture, guides: readonly Guide[], o: { turnS?: (page: Page) => number | undefined; theirs?: boolean } = {}): News[] {
    if (!this.kept.settings.on) return [];
    const out: News[] = [], sizes = new Map<string, number>();
    for (const g of guides) for (const q of g.pages) if (q.size && this.find(g.id, q.id)) sizes.set(q.id, q.size);
    for (const g of guides) {
      const pages = new Map(g.pages.map(q => [q.id, q]));
      for (const s of p.sights) for (const id of [s.id, ...(s.kinds ?? []).map(k => `u/${k}`)]) {
        const page = pages.get(id); if (!page) continue;
        const old = this.find(g.id, id), before = this.more.get(g.id)?.get(id) ?? [], turn = o.turnS?.(page), got = learned(page, { ...s, id }, p, { sizeOf: q => sizes.get(q), ...(turn && { turnS: turn }), before }, !!old && !old.theirs);
        if (!got.length) continue;
        if (!o.theirs) { const m = this.more.get(g.id) ?? new Map<string, Before[]>(); m.set(id, [...before.slice(-3), { time: p.time, band: p.band }]); this.more.set(g.id, m); }
        const mine = o.theirs ? got.filter(r => r === 'plain') : got, had = old?.got ?? 0, add = bits(mine) & ~had, good = quality(s, p), first = !old || !!old.theirs && !o.theirs;
        if (!first && !add) { if (!o.theirs && old && good > old.good * 1.25 + 0.05) out.push({ guide: g.id, page: id, name: page.name, opened: false, learned: [], better: true }); continue; }
        const beside = old?.beside ?? comparable(page, guides, sizes);
        (this.kept.finds[g.id] ??= {})[id] = { ...old, name: page.name, kind: page.kind, got: had | add, at: first ? String(p.time) : old!.at, ...(!first && { last: String(p.time) }), plate: first ? p.id : old!.plate, good: first ? good : old!.good, ...(beside && { beside }), ...(o.theirs ? { theirs: true as const } : { theirs: undefined }) };
        if (!o.theirs) delete this.kept.finds[g.id]![id]!.theirs;
        out.push({ guide: g.id, page: id, name: page.name, opened: first, learned: readingsOf(add), better: !first && good > old!.good * 1.25 + 0.05 });
      }
    }
    if (out.some(n => n.opened || n.learned.length)) this.save();
    return out;
  }
  plate(guide: string, page: string, picture: string, good = 0) { const f = this.kept.finds[guide]?.[page]; if (f) { f.plate = picture; f.good = good; this.save(); } }
  note(guide: string, page: string, note: string) { const f = this.kept.finds[guide]?.[page]; if (f) { if (note.trim()) f.note = note.trim().slice(0, 500); else delete f.note; this.save(); } }
  forget(guide: string, page?: string) { if (page) delete this.kept.finds[guide]?.[page]; else delete this.kept.finds[guide]; this.save(); }

  export(): string { return JSON.stringify(this.kept); }
  import(text: string): Result<number, GuideFault> {
    const book = readBook(text, this.seed);
    if (!book.ok) return book;
    const k = book.value;
    let n = 0;
    for (const [g, pages] of Object.entries(k.finds)) for (const [id, f] of Object.entries(pages)) {
      const here = (this.kept.finds[g] ??= {}), old = here[id];
      if (!old) { here[id] = f; n++; continue; }
      const own = old.theirs && !f.theirs ? f : f.theirs && !old.theirs ? old : BigInt(f.at) < BigInt(old.at) ? f : old, note = old.note ?? f.note; here[id] = { ...own, got: old.got | f.got, ...(note && { note }) };
    }
    this.save(); return succeeded(n);
  }
  private save() {
    if (!this.mayWrite) return;
    this.kept.version = VERSION;
    const saved = attempt(() => this.store.set(KEY + this.seed, this.export()), cause => ({ kind: 'save', cause } as const));
    if (!saved.ok) noteFault('The guide could not be saved', String(saved.error.cause));
  }
}
function comparable(p: Page, guides: readonly Guide[], sizes: ReadonlyMap<string, number>): string | undefined {
  if (!p.size) return undefined; let best: string | undefined, d = 7;
  for (const g of guides) if (g.layer === p.layer) for (const q of g.pages) { const s = sizes.get(q.id); if (!s || q.id === p.id) continue; const r = s > p.size ? s / p.size : p.size / s; if (r < d && r >= 1.5) { d = r; best = q.id; } }
  return best;
}

type InvalidGuide = { kind: 'invalid'; field: string };
type GuideFault = InvalidGuide | { kind: 'json'; cause: unknown } | { kind: 'large'; length: number }
  | { kind: 'universe'; seed: string };

function readBook(text: string, seed: string): Result<Kept, GuideFault> {
  if (text.length > 2e7) return failed({ kind: 'large', length: text.length });
  const data = attempt(() => JSON.parse(text) as unknown, cause => ({ kind: 'json', cause } as const));
  if (!data.ok) return data;
  const book = check(data.value);
  if (!book.ok) return book;
  if (book.value.seed !== seed) return failed({ kind: 'universe', seed: book.value.seed });
  return book;
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const short = (v: unknown): v is string => typeof v === 'string' && v.length <= LONG;

export function check(k: unknown): Result<Kept, InvalidGuide> {
  if (!object(k) || k.format !== 1) return failed({ kind: 'invalid', field: 'format' });
  if (!short(k.seed)) return failed({ kind: 'invalid', field: 'seed' });
  const s = k.settings ?? {};
  if (!object(s)) return failed({ kind: 'invalid', field: 'settings' });
  if (!object(k.finds)) return failed({ kind: 'invalid', field: 'finds' });
  const finds = Object.create(null) as Kept['finds'];
  let n = 0;
  for (const [g, pages] of Object.entries(k.finds)) {
    if (!short(g) || !object(pages)) return failed({ kind: 'invalid', field: 'pages' });
    const to = Object.create(null) as Record<string, Find>;
    finds[g] = to;
    for (const [id, f] of Object.entries(pages)) {
      if (++n > 200000 || !short(id) || !object(f)) return failed({ kind: 'invalid', field: 'find' });
      const { at, got } = f;
      if (typeof at !== 'string' || !/^-?\d+$/.test(at) || at.length > 40) return failed({ kind: 'invalid', field: 'time' });
      if (typeof got !== 'number' || !Number.isInteger(got) || got < 0 || got >= 1 << READINGS.length) return failed({ kind: 'invalid', field: 'readings' });
      if (!short(f.name) || !short(f.kind) || !short(f.plate)) return failed({ kind: 'invalid', field: 'description' });
      to[id] = { name: f.name, kind: f.kind, got: got as number, at, plate: f.plate, good: typeof f.good === 'number' && f.good >= 0 && f.good <= 1 ? f.good : 0, ...(typeof f.last === 'string' && /^-?\d{1,40}$/.test(f.last) && { last: f.last }), ...(typeof f.beside === 'string' && f.beside.length < LONG && { beside: f.beside }), ...(f.theirs === true && { theirs: true as const }), ...(typeof f.note === 'string' && { note: f.note.slice(0, 500) }) };
    }
  }
  return succeeded<Kept>({ format: 1, seed: k.seed, version: Number.isInteger(k.version) ? k.version as number : 0, finds, settings: { on: s.on !== false, empty: s.empty === 'none' || s.empty === 'hint' ? s.empty : 'blank', voice: typeof s.voice === 'string' ? s.voice.slice(0, 20) : USUAL.voice, drawing: s.drawing === true } });
}

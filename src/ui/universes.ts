/** The universes somebody made on this device: a name, a seed, where they were last. The seed alone makes it; the rest is for finding it again. */
import type { Start } from '../session/universe';
import { validMoment } from '../universe/clock';
import { commonIn, setCommon, type Settings } from '../universe/common';
import { USUAL_UNIVERSE, isUniverse } from '../names/universe';
import type { SavedView } from './engine';

/** With what it has beside its seed (universe/common.ts): left out for none and for ours. */
export interface Made extends Settings { id: number; name: string; seed: number; start: Start; /** Where one was last in it, and when. */ last?: SavedView }
export const STARTING: readonly [Start, string][] = [['spiral', 'Spiral galaxy'], ['barred', 'Barred galaxy'], ['elliptical', 'Elliptical galaxy'], ['cluster', 'Cluster'], ['void', 'Void']];
const SHELF = 'almagest.universes', LEFT = 'almagest.left', MOST = 200;
/** Where one was when the page was left: the view, and the number of the saved universe. */
export interface Left { made: number; view: SavedView }
const readView = (v: unknown): SavedView | undefined => { const x = v as SavedView | null; return x && typeof x === 'object' && typeof x.hash === 'string' && x.hash.length < 2 ** 20 && validMoment(x.moment) ? x : undefined; };
export const FIRST: Made = { id: 0, name: 'First', seed: USUAL_UNIVERSE, start: 'spiral' };

const text = (x: unknown) => typeof x === 'string' ? x.trim().slice(0, 40) : '';
/** What a file or the shelf says is a stranger's: whatever is no universe is left out. */
export function readMade(x: unknown): Made | null {
  const v = x as Partial<Made> | null;
  if (!v || typeof v !== 'object' || !isUniverse(v.seed) || !text(v.name)) return null;
  const last = readView(v.last);
  const how: Settings = {}; setCommon(how, commonIn(v));
  return { id: Number.isSafeInteger(v.id) && v.id! > 0 ? v.id! : 0, name: text(v.name), seed: v.seed, start: STARTING.find(s => s[0] === v.start)?.[0] ?? 'spiral', ...how, ...(last ? { last } : {}) };
}
export class Universes {
  list: Made[] = [];
  constructor(private readonly store?: Pick<Storage, 'getItem' | 'setItem'>) {
    try { const all = JSON.parse(store?.getItem(SHELF) ?? '[]') as unknown; if (Array.isArray(all)) for (const x of all.slice(0, MOST)) { const m = readMade(x); if (m) this.list.push({ ...m, id: m.id || this.free() }); } } catch { /* an unreadable shelf is an empty one */ }
  }
  /** Null where nobody was before, or the browser keeps nothing. */
  get left(): Left | null { try { const x = JSON.parse(this.store?.getItem(LEFT) ?? 'null') as Left | null, view = readView(x?.view); return view ? { made: Number.isSafeInteger(x!.made) ? x!.made : 0, view } : null; } catch { return null; } }
  leave(l: Left) { try { this.store?.setItem(LEFT, JSON.stringify(l)); } catch { /* for this visit */ } }
  private free() { return 1 + Math.max(0, ...this.list.map(m => m.id)); }
  /** False when this browser keeps nothing: then it lasts as long as the page. */
  write(): boolean { try { this.store?.setItem(SHELF, JSON.stringify(this.list)); return !!this.store; } catch { return false; } }
  add(m: Omit<Made, 'id'>): Made { const made = { ...m, id: this.free() }; this.list = [made, ...this.list].slice(0, MOST); this.write(); return made; }
  drop(id: number) { this.list = this.list.filter(m => m.id !== id); this.write(); }
  of(id: number): Made | undefined { return id === FIRST.id ? FIRST : this.list.find(m => m.id === id); }
}
/** One universe as a file: no date and no name of this device. */
export const toFile = (m: Made) => { const { last, name, seed, start } = m, { when: _when, name: _name, ...rest } = last ?? {} as SavedView, how: Settings = {}; void _when; void _name; setCommon(how, commonIn(m)); return JSON.stringify({ almagest: 'universe', version: 1, name, seed, start, ...how, ...(last ? { last: rest } : {}) }); };
export function fromFile(json: string): Made | null {
  try { const x = JSON.parse(json) as { almagest?: unknown; last?: object }; return x?.almagest === 'universe' ? readMade({ ...x, ...(x.last ? { last: { when: 0, name: '', ...x.last } } : {}) }) : null; } catch { return null; }
}
/** Any seed there is, each as likely. */
export const randomSeed = () => { const a = new Uint32Array(1); do crypto.getRandomValues(a); while (!isUniverse(a[0]! >>> 1)); return a[0]! >>> 1; };

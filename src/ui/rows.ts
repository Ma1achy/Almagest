/** A list's lines, and how one of the engine's controls becomes a line. */
import type { Where } from '../names/where';
import type { Control, Value } from './schema';
import type { SavedView } from './engine';
import * as say from './say';

/** A galaxy as its scene has it (makers/galaxy/types.ts), lengths in scale lengths of the disc; `tilt`: degrees from face-on. */
export interface Form { arms: number; armStrength: number; pitchDeg: number; flocc: number; bulge: number; bulgeFlat: number; bar: number; barLen: number; ring: number; ringR: number; dust: number; tilt: number; merging?: boolean }
/** `sun`: where the light comes from in the picture: right, down, towards the eye. */
export interface Sign { kind: 'rock' | 'cloud' | 'sea' | 'ice' | 'neptune' | 'giant' | 'soot' | 'lava' | 'moon' | 'comet' | 'hole' | 'star' | 'galaxy' | 'nebula' | 'picture'; ring?: boolean; heat?: string; /** Of a galaxy: its own form. */ form?: Form; sun?: [number, number, number]; image?: CanvasImageSource }
export interface Row {
  id: string; name: string; text?: string; where?: Where;
  /** Where it stands in its range, 0 to 1. */ share?: number;
  /** What it was before it was changed, and where that stood in its range. */ was?: { text: string; share?: number };
  /** The text is these keys, drawn as caps. `none`: a key was taken away here. `wait`: the next one pressed is taken. */ caps?: string[]; none?: boolean; wait?: boolean;
  /** Chosen, in use. */ lit?: boolean;
  /** Cannot be changed now. */ held?: boolean;
  /** Only a word over the lines below it. */ head?: boolean;
  /** Follows from the values above it: read, and lit only where it leads to its cause (`run`). */ result?: boolean;
  /** Stands apart from the line before. */ apart?: boolean;
  /** What Left and Right do to it, where Less and More say it badly. */ turns?: readonly [string, string];
  step?: (d: number, again?: boolean) => void;
  set?: (share: number, again?: boolean) => void;
  run?: () => void; /** What the middle does, one word. */ does?: string;
  type?: (text: string) => boolean; typed?: string;
  remove?: () => void;
  picture?: Picture;
  /** A word before the name (how far, what it is), and the small picture after it. */ lead?: string; sign?: Sign;
  /** How large or high it is: on the bottom line while it is lit. */ size?: string;
  /** The heading it stands under in Find. */ group?: string; /** What tells it from its neighbours, where the distance does not. */ differs?: string;
  /** Said to those who hear the page. */ says?: string;
  /** The ball of this system that is meant, or a place on the ground: shown in the scene while the line is lit. */ goal?: string; /** What Right does, where the line cannot be turned. */ right?: [name: string, go: () => void]; spot?: [lat: number, lon: number];
  /** While several are chosen: whether this one is. */ chosen?: boolean;
  /** How many lights a telescope tells apart: a strip of their colours. */ bands?: number;
  /** A small picture, asked for each time the line is drawn. */ image?: () => CanvasImageSource | undefined;
}
export interface Picture extends SavedView { id: number; /** How much of it is dark to bright, 0 to 1, in 24 steps. */ light?: number[]; /** A small drawing of it, and the file. */ small?: CanvasImageSource; file?: Blob; /** The file is gone or cannot be read; the place is still there. */ missing?: true; bookmark?: boolean; /** In units of the scene or m of the system, with what scene that is. */ at?: [number, number, number]; scene?: string }

type Span = [number, number, number];
const log = (c: Control, [a, b]: Span) => !!c.logarithmic && a > 0 && b > 0;
export const shareOf = (c: Control, v: number, r: Span) => Math.min(1, Math.max(0, log(c, r) ? Math.log(Math.max(v, r[0]) / r[0]) / Math.log(r[1] / r[0]) : (v - r[0]) / (r[1] - r[0] || 1)));
export function fromShare(c: Control, s: number, r: Span) {
  const v = log(c, r) ? r[0] * (r[1] / r[0]) ** s : r[0] + s * (r[1] - r[0]);
  return snap(v, r, log(c, r));
}
function snap(v: number, [a, b, step]: Span, ratio: boolean) {
  const q = ratio && step < v * .02 ? Number(v.toPrecision(3)) : a + Math.round((v - a) / step) * step;
  return Math.min(b, Math.max(a, Number(q.toPrecision(12))));
}
export function stepped(c: Control, v: number, d: number, r: Span) {
  if (log(c, r)) { const n = snap(v * 10 ** (d / Math.max(10, 60 / Math.log10(r[1] / r[0]))), r, true); return n === v ? Math.min(r[1], Math.max(r[0], v + d * r[2])) : n; }
  const by = Math.max(r[2], Math.round((r[1] - r[0]) / 40 / r[2]) * r[2]);
  return snap(v + d * by, r, false);
}
const optionsOf = (c: Control): [string, Value][] => c.deviceOptions ? c.deviceOptions().map(o => [o, o]) : Object.entries(c.options ?? {});
export const wordFor = (c: Control, v: Value): string => c.optionLabel?.(v) ?? optionsOf(c).find(([, x]) => x === v)?.[0] ?? String(v);
export function textOf(c: Control, v: Value = c.read!()): string {
  if (typeof v === 'boolean' && !c.options) return v ? 'On' : 'Off';
  if (c.options || c.deviceOptions) return wordFor(c, v);
  if (typeof v !== 'number') return String(v);
  if (c.id === 'log10LambdaUm' || c.id.startsWith('lambda')) return say.wavelength(v);
  return say.value(v) + (c.unit ? (/^[°×″%]/.test(c.unit) ? '' : ' ') + c.unit : '');
}
export interface Edits { /** Writes a value; `again`: part of the same turn, one step of undo. */ write(c: Control, v: Value, again: boolean): void; act(c: Control): void; choose(c: Control): void; /** The value the seed gave, where it was changed. */ was?(c: Control): Value | undefined }

export function rowOf(c: Control, e: Edits): Row {
  if (c.action && !c.read) return { id: c.id, name: c.caption?.() ?? c.label, run: () => e.act(c), does: 'Do' };
  const v = c.read!(), held = c.lockedWhen?.() ?? false, row: Row = { id: c.id, name: c.label, text: textOf(c, v), held };
  if (held) return row;
  const was = e.was?.(c);
  if (was !== undefined && was !== v) row.was = { text: textOf(c, was), ...(typeof was === 'number' && c.range ? { share: shareOf(c, was, c.deviceRange?.() ?? c.range) } : {}) };
  if (c.options || c.deviceOptions) {
    const all = optionsOf(c), at = all.findIndex(([, x]) => x === v);
    row.step = d => { const n = all[(Math.max(0, at) + d + all.length) % all.length]; if (n) e.write(c, n[1], false); };
    row.run = () => e.choose(c); row.does = 'List';
  } else if (typeof v === 'boolean') {
    row.step = () => e.write(c, !v, false); row.run = () => e.write(c, !v, false); row.does = v ? 'Off' : 'On';
  } else if (typeof v === 'number' && c.range) {
    const r = c.deviceRange?.() ?? c.range;
    row.share = shareOf(c, v, r);
    row.step = (d, again) => e.write(c, stepped(c, Number(c.read!()), d, r), !!again);
    row.set = (s, again) => e.write(c, fromShare(c, s, r), !!again);
    row.typed = String(Number(v.toPrecision(8)));
    row.type = text => {
      const n = Number(text.replace(',', '.').replace(/[^\d.eE+−-]/g, '').replace('−', '-'));
      if (!text.trim() || !Number.isFinite(n)) return false;
      const open = c.openRange?.();
      e.write(c, open ? Math.max(r[0] > 0 ? Number.MIN_VALUE : -Infinity, n) : Math.min(r[1], Math.max(r[0], n)), false);
      return true;
    };
  }
  return row;
}
export const choicesOf = (c: Control, e: Edits, done: () => void): Row[] => optionsOf(c).map(([name, v]) => ({ id: 'choice-' + name, name, lit: c.read!() === v, run: () => { e.write(c, v, false); done(); }, does: 'Choose' }));
export function albumLines(pictures: readonly Picture[], day: boolean): { label: string; at: number[] }[] {
  const out: { label: string; at: number[] }[] = [], groups = new Map<string, number[]>();
  pictures.forEach((x, i) => { const k = day ? say.date(x.when, false) : x.name || 'No name'; groups.set(k, [...groups.get(k) ?? [], i]); });
  for (const [label, l] of groups) for (let i = 0; i < l.length; i += 4) out.push({ label: i ? '' : label, at: l.slice(i, i + 4) });
  return out;
}

export function proofRows(menu: import('./digicam').Digicam, suites: Row[]): Row[] {
  const rows: Row[] = [];
  if (menu.engine) rows.push({ id: 'proof', name: 'Engine proof', does: 'Open',
    run: () => menu.heard(menu.runCommand('proof'), 'The proof tour did not open') });
  if (suites.length) rows.push({ id: 'head-bench', name: 'Benchmark', head: true }, ...suites);
  return rows;
}

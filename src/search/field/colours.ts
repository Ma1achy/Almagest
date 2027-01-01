import { failed, succeeded, type Result } from '../../core/result';
import { levelColour } from '../../engine/render/debug-picture/cells';
import type { Field, FieldValue, Limits } from '../field';

const steps = 9;
function ink(i: number, count: number) {
  const t = count > 1 ? i / (count - 1) : .5;
  return [Math.round(25 + t * 225), Math.round(45 + t * 175), Math.round(127 - 80 * t), 255];
}

export type Mixed = ReturnType<NonNullable<Field['mix']>>;

export function mixturePalette(labels: readonly string[]) {
  return new Map(labels.map((name, i) => [name, levelColour(i, 0, Math.max(1, labels.length - 1))]));
}

const channels = [0, 8, 16];
export function mixtureColour(mix: NonNullable<Mixed>, palette: ReadonlyMap<string, number>) {
  const inks = mix.names.map(name => palette.get(name)!);
  let colour = 0xff000000;
  for (const bit of channels) {
    const channel = inks.reduce((sum, ink, i) => sum + mix.share[i]! * (ink >>> bit & 255), 0);
    colour |= Math.min(255, Math.round(channel)) << bit;
  }
  return colour >>> 0;
}

function mixtures(samples: (FieldValue | null)[], mixes: Mixed[]): Colours {
  const labels = [...new Set(mixes.flatMap(m => m ? m.names : []))];
  const palette = mixturePalette(labels);
  const values = new Float64Array(samples.length), rgba = new Uint8Array(4 * samples.length);
  const bytes = (colour: number) => [...channels, 24].map(bit => colour >>> bit & 255);
  samples.forEach((v, at) => {
    const m = mixes[at];
    if (v === null || !m) return;
    values[at] = labels.indexOf(String(v));
    rgba.set(bytes(mixtureColour(m, palette)), 4 * at);
  });
  const key = labels.map(value => ({ value, rgba: bytes(palette.get(value)!) }));
  return { labels, values, rgba, key, mixed: true, mixes: mixes.map(mix => mix && { names: mix.names, share: mix.share }) };
}

type Samples = {
  labels: string[];
  values: Float64Array<ArrayBuffer>;
  rgba: Uint8Array<ArrayBuffer>;
  key: { value: FieldValue; rgba: number[] }[];
};
export type Colours = Samples & ({ mixed: true; mixes: Mixed[] } | { mixed: false });
export type ColourFault = { kind: 'samples'; message: string } | { kind: 'limits'; lo: number; hi: number; message: string };
export function colourSamples(field: Field, samples: (FieldValue | null)[], limits?: Limits, mixes?: Mixed[]): Result<Colours, ColourFault> {
  if (mixes) return succeeded(mixtures(samples, mixes));
  if (field.kinds) samples = samples.map(v => v === null ? v : String(v));
  const labels = [...new Set(samples.filter((v): v is string => typeof v === 'string'))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const numbers = samples.filter((v): v is number => typeof v === 'number');
  const log = field.colour === 'powers of ten';
  const values = new Float64Array(samples.length), rgba = new Uint8Array(4 * samples.length);
  const key: { value: FieldValue; rgba: number[] }[] = [];
  if (numbers.length && labels.length) return failed({ kind: 'samples', message: 'Use either numbers or labels for ' + field.id });
  const positive = log ? numbers.filter(x => x > 0) : numbers;
  const range = limits ?? (field.range === 'sample' ? null : field.range);
  const [lo, hi] = range ?? (positive.length ? [Math.min(...positive), Math.max(...positive)] : [0, 0]);
  if (![lo, hi].every(Number.isFinite) || lo > hi || log && (numbers.some(x => x < 0) || lo <= 0 && hi > 0)) {
    return failed({ kind: 'limits', lo, hi, message: 'Give ordered finite limits, both positive for powers of ten' });
  }
  const zero = log && numbers.includes(0);
  const start = log && lo > 0 ? Math.log10(lo) : lo;
  const end = log && hi > 0 ? Math.log10(hi) : hi;
  const n = labels.length || (positive.length ? lo === hi ? 1 : steps : 0);
  if (zero) key.push({ value: 0, rgba: [12, 12, 12, 255] });
  for (let i = 0; i < n; i++) {
    const x = start + (end - start) * i / Math.max(1, n - 1);
    const value = labels[i] ?? (i === 0 ? lo : i === n - 1 ? hi : log ? 10 ** x : x);
    key.push({ value, rgba: ink(i, n) });
  }
  samples.forEach((v, i) => {
    if (v === null) return;
    const x = typeof v === 'string' ? labels.indexOf(v) : v;
    values[i] = x;
    const t = n === 1 || log && !x ? 0 : ((log ? Math.log10(x) : x) - start) / (end - start);
    const bin = labels.length ? x : log && !x ? 0 : Number(zero) + Math.round(Math.max(0, Math.min(1, t)) * (n - 1));
    rgba.set(key[bin]!.rgba, 4 * i);
  });
  return succeeded({ labels, values, rgba, key, mixed: false });
}

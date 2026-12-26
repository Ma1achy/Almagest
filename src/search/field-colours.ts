import type { Field, FieldValue, Limits } from './field';

const steps = 9;
function ink(i: number, count: number) {
  const t = count > 1 ? i / (count - 1) : .5;
  return [Math.round(25 + t * 225), Math.round(45 + t * 175), Math.round(127 - 80 * t), 255];
}

export function colourSamples(field: Field, samples: (FieldValue | null)[], limits?: Limits) {
  const labels = [...new Set(samples.filter((v): v is string => typeof v === 'string'))].sort();
  const numbers = samples.filter((v): v is number => typeof v === 'number');
  const log = field.colour === 'powers of ten';
  const values = new Float64Array(samples.length), rgba = new Uint8Array(4 * samples.length);
  const key: { value: FieldValue; rgba: number[] }[] = [];
  if (numbers.length && labels.length) throw new Error('Use either numbers or labels for ' + field.id);
  const positive = log ? numbers.filter(x => x > 0) : numbers;
  const range = limits ?? (field.range === 'sample' ? null : field.range);
  const [lo, hi] = range ?? (positive.length ? [Math.min(...positive), Math.max(...positive)] : [0, 0]);
  if (![lo, hi].every(Number.isFinite) || lo > hi || log && (numbers.some(x => x < 0) || lo <= 0 && hi > 0)) {
    throw new RangeError('Give ordered finite limits, both positive for powers of ten');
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
  return { labels, values, rgba, key };
}

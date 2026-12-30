import { failed, succeeded, type Result } from '../../core/result';
import { difference, linear, LUMA } from '../../app/measure/capture/picture.dev';
import type { Picture } from '../../app/measure/capture/picture-data.dev';

export interface ViewStamp {
  readonly view?: string;
  readonly seed?: number;
  readonly address?: string;
  readonly moment?: string;
  readonly camera?: unknown;
  readonly exposure?: unknown;
}

export interface LawReading { readonly law: string; readonly value: unknown }
export interface Panel { readonly picture: Picture; readonly stamp?: ViewStamp; readonly laws?: readonly LawReading[] }

function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const left = Object.entries(a);
  return left.length === Object.keys(b).length && left.every(([key, value]) => Object.hasOwn(b, key) && same(value, (b as Record<string, unknown>)[key]));
}

function firstLaw(old?: readonly LawReading[], fresh?: readonly LawReading[]) {
  if (!old?.length || !fresh?.length) return { state: 'not in yet', next: 'why ADDRESS' };
  for (let index = 0; index < Math.max(old.length, fresh.length); index++) {
    const before = old[index], after = fresh[index];
    if (before?.law !== after?.law || !same(before?.value, after?.value)) return { state: 'different', index, old: before ?? null, new: after ?? null };
  }
  return { state: 'same', laws: old.length };
}

function lightOf(picture: Picture) {
  const light = new Float64Array(picture.width * picture.height);
  for (let i = 0, at = 0; i < light.length; i++, at += 4) {
    for (let channel = 0; channel < LUMA.length; channel++) light[i]! += LUMA[channel]! * linear[picture.data[at + channel]!]!;
  }
  const mean = light.reduce((sum, sample) => sum + sample, 0) / light.length;
  return { light, mean };
}

function tiles(light: Float64Array, width: number, height: number, sizePx: number) {
  const columns = Math.ceil(width / sizePx), rows = Math.ceil(height / sizePx);
  const sums = new Float64Array(columns * rows), counts = new Uint32Array(sums.length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const tile = Math.floor(y / sizePx) * columns + Math.floor(x / sizePx);
    sums[tile]! += light[y * width + x]!;
    counts[tile]!++;
  }
  return { columns, counts, values: sums.map((value, i) => value / counts[i]!) };
}

function measures(old: Picture, fresh: Picture) {
  const { width, height } = old, first = lightOf(old), second = lightOf(fresh), count = width * height;
  const scales = [];
  for (let sizePx = 1; sizePx <= Math.max(1, Math.min(width, height) / 4); sizePx *= 2) {
    const a = tiles(first.light, width, height, sizePx), b = tiles(second.light, width, height, sizePx);
    let form2 = 0, oldContrast2 = 0, newContrast2 = 0, oldEdges = 0, newEdges = 0, edgeChange = 0, edges = 0;
    function edge(index: number, next: number) {
      const left = a.values[index]! - a.values[next]!, right = b.values[index]! - b.values[next]!;
      oldEdges += Math.abs(left);
      newEdges += Math.abs(right);
      edgeChange += Math.abs(left - right);
      edges++;
    }
    for (let i = 0; i < a.values.length; i++) {
      const left = a.values[i]! - first.mean, right = b.values[i]! - second.mean, covered = a.counts[i]!;
      form2 += (left - right) * (left - right) * covered;
      oldContrast2 += left * left * covered;
      newContrast2 += right * right * covered;
      if (i % a.columns) edge(i, i - 1);
      if (i >= a.columns) edge(i, i - a.columns);
    }
    scales.push({ sizePx, formRms: Math.sqrt(form2 / count),
      contrast: { old: Math.sqrt(oldContrast2 / count), new: Math.sqrt(newContrast2 / count) },
      edges: edges ? { old: oldEdges / edges, new: newEdges / edges, change: edgeChange / edges } : null });
  }
  return { mean: { old: first.mean, new: second.mean, change: second.mean - first.mean }, scales };
}

function report(old: Panel, fresh: Panel, pixels: ReturnType<typeof difference> & { ok: true }, unverified: readonly string[]) {
  return { widthPx: old.picture.width, heightPx: old.picture.height,
    conditions: unverified.length ? { state: 'unverified', fields: unverified } : { state: 'matched', stamp: old.stamp },
    ...measures(old.picture, fresh.picture), pixels: pixels.value,
    firstLaw: unverified.length ? { state: 'unverified', next: 'Record matching conditions with both pictures.' } : firstLaw(old.laws, fresh.laws),
    units: { widthPx: 'px', heightPx: 'px', sizePx: 'px', mean: 'linear display luminance fraction',
      formRms: 'linear display luminance RMS', contrast: 'linear display luminance RMS', edges: 'linear display luminance difference' } };
}

type BesideFault = { kind: 'different-conditions'; fields: readonly string[]; next: string }
  | { kind: 'different-sizes' | 'invalid-picture'; reason: string; next: string };

export function comparePanels(old: Panel, fresh: Panel): Result<ReturnType<typeof report>, BesideFault> {
  if ([old.picture, fresh.picture].some(({ width, height, data }) => !Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || data.length !== 4 * width * height)) {
    return failed({ kind: 'invalid-picture', reason: 'A picture does not have a complete rectangle of RGBA pixels.', next: 'Use a complete RGB or RGBA PNG.' });
  }
  const keys = ['view', 'seed', 'address', 'moment', 'camera', 'exposure'] as const;
  const mismatch = keys.filter(key => old.stamp?.[key] != null && fresh.stamp?.[key] != null && !same(old.stamp[key], fresh.stamp[key]));
  if (mismatch.length) return failed({ kind: 'different-conditions', fields: mismatch, next: 'Take both pictures with matching ' + mismatch.join(', ') + '.' });
  const pixels = difference(old.picture, fresh.picture);
  if (!pixels.ok) return failed({ kind: 'different-sizes', reason: pixels.error.message, next: 'Use the same --size for both pictures.' });
  const unverified = keys.filter(key => old.stamp?.[key] == null || fresh.stamp?.[key] == null);
  return succeeded(report(old, fresh, pixels, unverified));
}

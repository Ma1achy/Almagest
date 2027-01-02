import { unreadable, type FileFault } from '../../../core/loading/held-file';
import { attempt, failed, succeeded, type Result } from '../../../core/result';
import { columnsFrom } from './column-file';
import { seen, tile, type Gain } from './columns';
import type { Sends, Sums } from './visible-bands';

export type BallLight =
  | { readonly kind: 'diffuse'; readonly albedo: number }
  | { readonly kind: 'columns'; readonly url: string; readonly column: string; readonly channels: Sums['channels'];
      readonly mean: Float32Array; readonly gain?: Gain };

export async function ballReflection(light: BallLight): Promise<Result<Sends, FileFault>> {
  if (light.kind === 'diffuse') return succeeded((star: number) => {
    const reflected = light.albedo * Math.max(star, 0);
    return [reflected, reflected, reflected];
  });
  const url = attempt(() => new URL(light.url), unreadable('weather columns'));
  if (!url.ok) return url;
  const opened = await columnsFrom(url.value);
  if (!opened.ok) return opened;
  const columns = opened.value[light.column];
  if (!columns) return failed(unreadable('weather columns')('No table for ' + light.column));
  const { channels, mean, gain } = light, count = mean.length / 2;
  const kept = new Map<number, Float32Array>();
  const tiles = (phase: number, column: number) => {
    const key = phase * columns.depths * columns.dyes + column;
    let made = kept.get(key);
    if (!made) kept.set(key, made = tile(columns, channels, phase, column, gain));
    return made;
  };
  return succeeded((star: number, eye: number, between: number, z: number) => {
    const latitude = Math.min(Math.floor((Math.asin(z) / Math.PI + .5) * count), count - 1);
    return seen(tiles, columns, mean[2 * latitude]!, mean[2 * latitude + 1]!, star, eye, between);
  });
}

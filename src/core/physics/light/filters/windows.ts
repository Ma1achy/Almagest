import { NATIVE_CURVES } from './cones';
import { lineFilterWeight } from '../gas/recombination';
import { bandAroundUm, bandWidthHz, type SpectralBand } from '../spectrum/bands';
import { nuOfUm } from '../spectrum/domain';
import { broken } from '../../../result';

export interface FilterWindow { readonly band: SpectralBand; readonly weight: number; readonly line: boolean }

const TILES = 24;
export const LINE_LN = .001;
const LEAST = 1e-3;
// source: NIST ASD, the bright lines of ionised gas, micrometres in air
const LINES_UM = [.43405, .43632, .46857, .48613, .49589, .50068, .58757, .63003, .65480, .65628, .65835, .67164, .67308] as const;

function windowAt(um: number, ln: number): SpectralBand {
  const made = bandAroundUm(um, ln);
  return made.ok ? made.value : broken('No band at ' + um + ' um');
}

// source: OURS, the continuum of a line is the mean of its two sides, clear of every line above: 79 angstroms from H alpha, and [N II] and [S II] keep to their own
const BESIDE_LN = .012;
const besideOf = (rest: number) => [-1, 1].map(side => { const um = rest * Math.exp(side * BESIDE_LN); return { um, band: windowAt(um, LINE_LN) }; });
const LINES = LINES_UM.map(rest => [rest, windowAt(rest, LINE_LN), besideOf(rest)] as const);
// source: AB magnitudes, one nanomaggie of even light through a filter
const evenHz = (windows: readonly FilterWindow[]) => windows.reduce((sum, { band, weight, line }) => sum + (line ? 0 : weight * bandWidthHz(band)), 0);

const MIXED_HZ = nuOfUm(1);

// source: a filter mixed into a picture counts by its own brightness, whatever its width; of a filter with the light beside its lines taken off only the lines are left
export function mixedWindows(id: string, share: number, linesOnly: boolean, z = 0): FilterWindow[] {
  const windows = filterWindows(id, z), even = share * MIXED_HZ / evenHz(windows);
  if (!linesOnly) return windows.map(window => ({ ...window, weight: window.weight * even }));
  return LINES.flatMap(([rest, band, beside]) => {
    const weight = lineFilterWeight(id, rest, z) * rest * (1 + z) * even;
    return weight > 0 ? [{ band, weight, line: true }, ...beside.map(({ um, band: side }) => ({ band: side, weight: -weight / beside.length * um / rest, line: true }))] : [];
  });
}

interface Response { readonly um: readonly number[]; readonly t: readonly number[]; readonly lnNorm: number }

export function responseAt({ um, t, lnNorm }: Response, x: number): number {
  if (x < um[0]! || x > um.at(-1)!) return 0;
  let i = 1;
  while (i < um.length - 1 && um[i]! < x) i++;
  return (t[i - 1]! + (t[i]! - t[i - 1]!) * (x - um[i - 1]!) / (um[i]! - um[i - 1]!)) / lnNorm;
}

// source: AB photon response, the mean of f_nu over T dln(lambda), as a sum of flat windows. A line is then set to the curve's own value at its wavelength.
export function responseWindows({ um, t, lnNorm }: Response, lineAt: (restUm: number) => number, z = 0): FilterWindow[] {
  const most = Math.max(...t), lit = um.filter((_, i) => Math.abs(t[i]!) > LEAST * most), from = Math.log(lit[0]!), step = (Math.log(lit.at(-1)!) - from) / TILES;
  const response = { um, t, lnNorm };
  const mean = (tile: number) => [.125, .375, .625, .875].reduce((sum, part) => sum + responseAt(response, Math.exp(from + (tile + part) * step)) / 4, 0);
  const tiles = Array.from({ length: TILES }, (_, tile) => ({ um: Math.exp(from + (tile + .5) * step), share: mean(tile) }));
  const windows = tiles.map(({ um: centre, share }) => ({ band: windowAt(centre / (1 + z), step), weight: share * centre, line: false }));
  const lines = LINES_UM.flatMap(rest => {
    const tile = Math.floor((Math.log(rest * (1 + z)) - from) / step), had = tiles[tile];
    return had ? [{ band: windowAt(rest, LINE_LN), weight: lineAt(rest) * rest * (1 + z) - had.share * had.um, line: true }] : [];
  });
  return [...windows, ...lines];
}

export const filterWindows = (id: string, z = 0): FilterWindow[] =>
  responseWindows(NATIVE_CURVES[id] ?? broken('No native curve for ' + id), rest => lineFilterWeight(id, rest, z), z);

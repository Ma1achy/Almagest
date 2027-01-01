import { expect, it } from 'vitest';
import { lightSpeedUmS } from '../../../../../src/core/physics/constants';
import { planckHz, relativeFrequencyWeight } from '../../../../../src/core/physics/light/planck';
import { integrateBandWatts } from '../../../../../src/core/physics/light/spectrum/bands';
import { filmProjection, lightAsked } from '../../../../../src/engine/render/camera/page-light';
import { observedBands } from '../../../../../src/engine/render/debug-picture/light/bands';
import { instrumentFromFilmId } from '../../../../../src/engine/render/film/record';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { filmDevice, sample, stockOptions, type FilmId } from '../../../../../src/makers/cosmos/galaxy/spectrum/film-device';
import chart from '../../../../fixtures/light/colour-chart.json';
import { present } from '../../../names/present';
import { valueOf } from '../../../names/value';

const films = [...new Set<FilmId>(['portra', 'ektar', 'cinestill', ...Object.values(stockOptions) as FilmId[]])].filter(id => { const { stock, reflection } = filmDevice(id); return stock.logSensitivity.length === 3 && !reflection; });
const PATCHES = Object.entries(chart.patches), reflects = (row: readonly number[], nm: number) => {
  const at = Math.min(row.length - 1.001, Math.max(0, (nm - chart.fromNm) / chart.stepNm)), i = Math.floor(at);
  return row[i]! + (at - i) * (row[i + 1]! - row[i]!);
};
type Light = (nm: number) => number;

// source: what a maker publishes, the energy of each wavelength times the sensitivity of the layer to it
function published(id: FilmId, light: Light): number[] {
  const { stock } = filmDevice(id), at = (rows: number[][], nm: number) => nm >= rows[0]![0]! && nm <= rows.at(-1)![0]! ? 10 ** sample(rows, nm) : 0;
  return stock.logSensitivity.map((rows, layer) => {
    let sum = 0;
    for (let nm = 300; nm <= 1100; nm++) {
      const own = at(rows, nm) - (layer === 0 && stock.fourthLayer ? stock.fourthLayer.k * at(stock.fourthLayer.logSensitivity, nm) : 0);
      sum += own * (stock.transmission?.length ? sample(stock.transmission, nm) : 1) * light(nm) * relativeFrequencyWeight(nm / 1000, stock.params.kelvin) / nm ** 2;
    }
    return sum;
  });
}
function exposed(id: FilmId, light: Light): number[] {
  const record = instrumentFromFilmId(id), channels = valueOf(channelsOf(observedBands(lightAsked(record, undefined)))), rows = present(filmProjection(channels, record) ?? null), { kelvin } = filmDevice(id).stock.params, seen = [0, 0, 0];
  for (const { band, weight, channel } of channels.windows) seen[channel]! += weight * integrateBandWatts(band, nu => light(1000 * lightSpeedUmS / nu) * planckHz(nu, kelvin)).watts;
  return seen.map((x, layer) => x * rows[4 * layer]!);
}

it.each(films)('exposes each layer of %s to a colour chart as its published sensitivity says', id => {
  const white = published(id, () => 1), plain = exposed(id, () => 1);
  expect(Math.max(...plain) / Math.min(...plain) - 1).toBeLessThan(1e-9);
  const off = PATCHES.map(([name, row]) => { const light: Light = nm => reflects(row, nm), right = published(id, light), got = exposed(id, light); return { name, stops: right.map((x, layer) => Math.log2(got[layer]! / plain[layer]! / (x / white[layer]!))) }; });
  console.log(id, 'worst stops', Math.max(...off.flatMap(({ stops }) => stops.map(Math.abs))).toFixed(3));
  // source: OURS, a twentieth of a stop, under what a laboratory can hold an exposure to
  for (const { name, stops } of off) for (const x of stops) expect(Math.abs(x), name).toBeLessThan(.05);
});

import { expect, it } from 'vitest';
import { unit, type Vector3 } from '../../../../../../src/core/math/vec';
import { COLUMN, CYCLONE_WORDS, FINE, TILE, type Grown, columnCode, pageWords, parted, tileWords } from '../../../../../../src/kinds/land/weather/columns/pages';
import { mapCodes, windowInputs } from '../../../../../../src/kinds/land/weather/columns/windows';
import { able, drawNative } from '../../../../helpers/native';
import { words } from '../../../../../../src/kinds/land/weather/sky/maker';
import { valueOf } from '../../../../names/value';
import { skyAt, type Sample } from './weather';

const worlds = ['Earth', 'Mars', 'Venus', 'Titan'];

async function compareWeather(id: string, hour: number, orbit: boolean) {
  const { core, fields, radiusKm, hours, seed } = skyAt(id, hour);
  const maxima = new Float64Array(COLUMN), low = maxima.map(() => Infinity), high = maxima.map(() => -Infinity);
  const interpolated = new Float64Array(COLUMN);
  async function compare(c: Vector3, half: number, grown?: Grown) {
    const size = TILE, sample = (read: Sample) => {
      expect(read(...c, half, size, 0, size)).toBe(0);
      return words(core);
    };
    const { fine, land } = parted(sample(core.inputs)), rust = sample(core.columns);
    const uniform = new Float32Array(pageWords({ c, half, size, radiusKm, hours, grown }));
    const tile = new Uint32Array(tileWords(0, 0, size));
    expect(core.stormy(...c, half, size, 0, 0, size)).toBe(0);
    const cyclones = words(core);
    expect(cyclones.length).toBe(size * size * CYCLONE_WORDS);
    const dispatch = (weather: Float32Array, ground: Float32Array) => {
      const output = new Float32Array(rust.length);
      return drawNative(columnCode(), [uniform, weather, ground, output, new Uint32Array(), new Uint32Array(), tile, cyclones], [size, size], 2, 3);
    };
    const chip = dispatch(fine, land);
    const { f, l, data } = windowInputs({ c, half, size }, fields, 0, 0, size);
    const maps = valueOf(await fields.cut(f, l));
    const inputs = [uniform, new Uint32Array(data), maps.fine, maps.land, new Float32Array(size ** 2 * FINE), new Float32Array(size ** 2 * 4)];
    const read = (binding: number) => drawNative(mapCodes()['cloud-window'], inputs, [size, size], 2, binding);
    const fromMaps = dispatch(read(4), read(5));
    rust.forEach((value, i) => {
      const field = i % COLUMN;
      maxima[field] = Math.max(maxima[field]!, Math.abs(chip[i]! - value));
      interpolated[field] = Math.max(interpolated[field]!, Math.abs(fromMaps[i]! - value));
      low[field] = Math.min(low[field]!, value);
      high[field] = Math.max(high[field]!, value);
    });
  }
  if (orbit) {
    // source: f32 spacing at Earth's radius is 0.49 m, enough to shift steep heaps in 1 km cells at hours 60 and 120.
    for (const km of hour === 48 ? [1, 15, 60] : [15, 60]) await compare(unit([-1, 0.1, -0.3]), km * TILE / 2);
  } else {
    if (hour === 48) await compare(unit([1, 0.2, 0.1]), 20);
    await compare(unit([-1, 0.1, -0.3]), radiusKm);
    if (hour === 48 && id === 'Earth') {
      const c = unit([1, 0.2, 0.1]), nearKm = 11.7, leastKm = 0.035;
      expect(core.vox_grow(...c, 13, 8, 4, nearKm, 0, leastKm, 0)).toBe(0);
      await compare(c, 20, { heaps: { c, reachKm: nearKm, leastKm }, storms: [] });
    }
  }
  const errors = maxima.map((error, i) => error === 0 ? 0 : error / (high[i]! - low[i]!));
  const sampled = interpolated.map((error, i) => error === 0 ? 0 : error / (high[i]! - low[i]!));
  console.log(id, seed, hours, 'sampled', [...sampled].join(' '));
  expect(Math.max(...sampled)).toBeLessThan(1e-3);
  console.log(id, seed, hours, 'max', [...maxima].join(' '), 'relative', [...errors].join(' '));
  expect(Math.max(...errors)).toBeLessThan(1e-3);
}

for (const hour of [48, 60, 120]) {
  it.skipIf(!able).each(worlds)('lays the weather of %s with the column numbers of the weather core at hour ' + hour, async id => {
    await compareWeather(id, hour, false);
  }, 60000);

  it.skipIf(!able).each(worlds)('samples low orbit over %s at hour ' + hour, async id => {
    await compareWeather(id, hour, true);
  }, 60000);
}

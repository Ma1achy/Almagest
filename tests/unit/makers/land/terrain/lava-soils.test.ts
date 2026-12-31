import { expect, it } from 'vitest';
import { samplePatch } from '../../../../../src/kinds/land/planet/land/ground/patch';
import { makePage } from '../../../../../src/kinds/land/planet/land/page/index';
import { world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { LAVA_WORLDS, lavaGlobe, lavaPlace } from '../../../../../src/makers/land/terrain/planet-lava/globe';
import { LAVA_SOILS, unmixed } from '../../../../../src/makers/land/terrain/planet-lava/soils';
import { mixed } from '../../../../../src/makers/land/terrain/patterns/light';
import { soilNames } from '../../../../../src/makers/land/planet-sites/made/soils';

const io = world({ seed: 4, gravity: 1.8, oldestGyr: 1, made: 'io' }, LAVA_WORLDS.io.radiusM);

it('names the same soils in the first coarse look at Io as in its pages', () => {
  const tile = { face: 0, level: 3, i: 2, j: 3 }, first = samplePatch(io, tile, 16), page = makePage(io, 0, 3, 2, 3);
  expect(first.names).toEqual(page.soilNames);
  for (let n = 0; n < 17 * 17; n++) {
    const parts = first.shares.subarray(6 * n, 6 * n + 6);
    expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 2);
  }
  expect(new Set(Array.from({ length: 289 }, (_, n) => first.shares.subarray(6 * n, 6 * n + 6)).map(p => p.indexOf(Math.max(...p)))).size).toBeGreaterThan(1);
});

const hue = (c: readonly number[]) => { const all = c[0]! + c[1]! + c[2]!; return c.map(x => x / all); };
const lie = Array.from({ length: 1500 }, (_, i) => { const z = 1 - (2 * i + 1) / 1500, w = Math.sqrt(1 - z * z), a = i * 2.399963; return [w * Math.cos(a), w * Math.sin(a), z]; });

it('lays on Io the sulphurs, frost, fallout and lava that send back the colours of its old map', () => {
  const globe = lavaGlobe('io'), sent = LAVA_SOILS.io.map(name => mixed(name));
  let off = 0, worst = 0, whole = 0, darkest = Infinity, brightest = 0;
  const seen = new Set<number>();
  for (const d of lie) {
    const place = lavaPlace(globe, d, 0.003), told = [0, 1, 2].map(c => sent.reduce((sum, s, i) => sum + place.soils[i]! * s[c]!, 0));
    LAVA_SOILS.io.forEach((_, i) => { if (place.soils[i]! > 0.2 * place.soils.slice(0, 6).reduce((a, b) => a + b, 0)) seen.add(i); });
    const a = hue(told), b = hue([place.r, place.g, place.b]), far = Math.hypot(...a.map((x, c) => x - b[c]!));
    const bright = (place.r + place.g + place.b) / (told[0]! + told[1]! + told[2]!);
    whole = Math.max(whole, place.soils.slice(0, 6).reduce((a, b) => a + b, 0)); darkest = Math.min(darkest, bright); brightest = Math.max(brightest, bright);
    off += far / lie.length; worst = Math.max(worst, far);
  }
  expect(whole).toBeLessThan(1.001);
  expect(darkest).toBeGreaterThan(0.4);
  expect(brightest).toBeLessThan(1.8);
  expect(off).toBeLessThan(0.012);
  expect(worst).toBeLessThan(0.12);
  expect(seen.size).toBe(LAVA_SOILS.io.length);
});

it('cannot send the orange of Io from the grounds of a wet world, the fault this mends', () => {
  expect(soilNames).not.toContain('orange sulphur');
  const orange = [0.5, 0.33, 0.13], told = unmixed(orange, LAVA_SOILS.io), dull = unmixed(orange, ['black lava crust', 'hot basalt']);
  const far = (parts: readonly number[], names: readonly (typeof LAVA_SOILS.io)[number][]) =>
    Math.hypot(...[0, 1, 2].map(c => names.reduce((sum, name, i) => sum + parts[i]! * mixed(name)[c]!, 0) - orange[c]!));
  expect(far(told, LAVA_SOILS.io)).toBeLessThan(0.01);
  expect(far(dull, ['black lava crust', 'hot basalt'])).toBeGreaterThan(0.1);
});

it('lays frost and not lava where the old map is white', () => {
  const [, , , frost] = unmixed([0.74, 0.71, 0.58], LAVA_SOILS.io);
  expect(frost).toBeGreaterThan(0.6);
});

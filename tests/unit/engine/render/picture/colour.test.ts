import { expect, it } from 'vitest';
import { fromScreen, linearRgb, reflectanceAt, rgbInBands, rgbSharesAt, toScreen, type LinearRgb } from '../../../../../src/core/physics/light/colour/crossing';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { coneOf, throughCones } from '../../../../../src/core/physics/light/filters/cones';
import { xyzToRgb } from '../../../../../src/core/physics/light/cie';
import { radiance } from '../../../../../src/core/physics/light/planck';
import { substance, SUBSTANCES } from '../../../../../src/core/physics/matter/substances/index';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { makeDefaultObs } from '../../../../../src/engine/render/camera/defaults';
import type { InstrumentRecord } from '../../../../../src/engine/render/camera/capture/records';
import { installLook } from '../../../../../src/engine/render/camera/graph/ideal';
import { coneProjection } from '../../../../../src/engine/render/camera/page-light';
import { observedBands } from '../../../../../src/engine/render/debug-picture/light/bands';
import { substanceFloats } from '../../../../../src/engine/render/matter/table';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { screenColourMatrix } from '../../../../../src/engine/render/picture/shader-code';
import { sumsOf } from '../../../../../src/engine/simulate/light/visible-bands';
import { channelsOf as giantChannels, columnsHere, columnsSoon } from '../../../../../src/kinds/land/planet/giants/look';
import { EYE, tile, PLACES } from '../../../../../src/kinds/land/planet/giants/columns';
import { KINDS } from '../../../../../src/kinds/land/planet/giants/kinds';
import { reflects } from '../../../../../src/kinds/cosmos/ring/tilted';
import { bandOf, type MadeThing } from '../../../../../src/makers/built/made/things';
import { JUPITER } from '../../../../../src/makers/land/planet-sites/living/record';
import { valueOf } from '../../../names/value';

const PATCHES: Readonly<Record<string, LinearRgb>> = {
  grey: linearRgb(.2, .2, .2), leaf: linearRgb(.067, .093, .011), orange: linearRgb(.55, .28, .13),
  stone: linearRgb(.33, .27, .2), sky: linearRgb(.05, .1, .4), snow: linearRgb(.84, .86, .885),
};
const obs = makeDefaultObs();
installLook(obs, 'signature');
const seenBy = observedBands(obs), channels = valueOf(channelsOf(seenBy));
const sunIn = (bands: Bands) => bands.channels.map(samples => samples.reduce((sum, [um, weight]) => sum + weight * radiance(5772, um, 0), 0));
function onScreen(shares: ArrayLike<number>, rows = screenColourMatrix(channels), sun = sunIn(seenBy).map((light, c) => light * channels.wm2PerNmgy[c]!)) {
  return rows.map(row => row.reduce((sum, k, c) => sum + k * shares[c]! * sun[c]!, 0) / row.reduce((sum, k, c) => sum + k * sun[c]!, 0));
}
const near = (seen: readonly number[], wanted: LinearRgb, name: string) => seen.forEach((light, c) => expect(Math.abs(light - wanted[c]!), name).toBeLessThan(.035));

it('gives a colour back through the bands of an eye, and grey as grey in any bands', () => {
  for (const [name, rgb] of Object.entries(PATCHES)) near(onScreen(rgbInBands(seenBy, rgb)), rgb, name);
  for (const bands of [seenBy, visibleBands]) for (const share of rgbInBands(bands, PATCHES.grey!)) expect(share).toBeCloseTo(.2, 9);
  Object.values(PATCHES).forEach(rgb => rgbInBands(visibleBands, rgb).forEach((share, c) => expect(share).toBeCloseTo(rgb[c]!, 9)));
  for (let um = .35; um < .9; um += .01) expect(rgbSharesAt(um).reduce((a, b) => a + b)).toBeCloseTo(1, 12);
});

it('takes the colours of a maker to the bands by the same law on the chip', () => {
  const rows = [1, 2, 3].map(k => substanceFloats(SUBSTANCES[substance(`maker colour ${k}`)]!, seenBy));
  for (const [name, rgb] of Object.entries(PATCHES)) {
    const shares = [0, 1, 2].map(c => rows.reduce((sum, row, k) => sum + rgb[k]! * row[c]!, 0));
    near(onScreen(shares), rgb, name);
    shares.forEach((share, c) => expect(Math.abs(share - rgbInBands(seenBy, rgb)[c]!)).toBeLessThan(.002));
  }
});

it('leaves for the screen by one matrix, with the exposure and with the camera', () => {
  const camera = valueOfDefined(coneProjection(channels, { medium: { kind: 'digital' }, tone: { kind: 'natural', whiteKelvin: 5772 } } as InstrumentRecord)), rows = [0, 3, 6].map(i => camera.slice(i, i + 3));
  for (const [name, rgb] of Object.entries(PATCHES)) near(onScreen(rgbInBands(seenBy, rgb), rows), rgb, name);
  expect(throughCones(seenBy)).toBe(true);
  expect(screenColourMatrix({ ...channels, bands: { ...seenBy, filters: [{ id: 'f814w', windows: [] }, { id: 'f555w', windows: [] }, { id: 'f435w', windows: [] }] } })).toEqual([[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  expect(coneOf('f814w')).toBe(-1);
});

it('shows rings and the haze of made scenes in the colours they were given', () => {
  const sums = sumsOf(seenBy, 5772, () => 1), haze = (day: LinearRgb) => bandOf({ stuffs: [], murk: { scatter: day, loss: day, fade: day, day, g: 0, up: [0, 0, 1], topM: 1, reachM: 1, sea: false } } as unknown as MadeThing, seenBy).veil_scatter as number[];
  for (const [name, rgb] of Object.entries(PATCHES)) {
    near(onScreen(reflects(rgb, sums)), rgb, name);
    near(onScreen(haze(rgb)), rgb, name);
  }
});

it('shows the clouds of Jupiter in the colours of their own spectra', async () => {
  valueOf(await columnsSoon());
  const columns = columnsHere()!.jupiter!, shares = giantChannels(JUPITER, seenBy, 5772);
  const lit = (dye: number) => {
    const texels = tile(columns, shares, 0, (columns.depths - 1) * columns.dyes + dye, KINDS.jupiter.gain), at = 3 * (PLACES - 40);
    return onScreen(texels.slice(at, at + 3));
  };
  const seen = Array.from({ length: columns.dyes }, (_, dye) => lit(dye));
  const white = EYE.map(row => row.reduce((sum, share) => sum + share, 0)), rgbOf = (dye: number) => {
    const texels = tile(columns, EYE, 0, (columns.depths - 1) * columns.dyes + dye, KINDS.jupiter.gain), at = 3 * (PLACES - 40), own = xyzToRgb(white);
    return xyzToRgb(texels.slice(at, at + 3) as unknown as number[]).map((light, c) => light / own[c]!);
  };
  seen.forEach((light, dye) => near(light, linearRgb(...rgbOf(dye) as [number, number, number]), 'dye ' + dye));
  const [pale, storm] = [seen[0]!, seen.at(-1)!];
  expect(storm[0]! / storm[1]!).toBeGreaterThan(1.3 * pale[0]! / pale[1]!);
});

it('encodes and decodes the numbers of a screen', () => {
  const back = fromScreen(toScreen(PATCHES.leaf!));
  back.forEach((light, c) => expect(light).toBeCloseTo(PATCHES.leaf![c]!, 6));
  expect(reflectanceAt(PATCHES.leaf!, .55)).toBeCloseTo(.093, 9);
});

function valueOfDefined<T>(value: T | undefined): T { expect(value).toBeDefined(); return value!; }

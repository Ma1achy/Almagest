import { expect, it } from 'vitest';
import { toneCode } from '../../../../../src/engine/render/camera/developed/code';
import { lookedAt, lookNumbers, meterNumbers } from '../../../../../src/engine/render/camera/developed/numbers';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { HUBBLE_PORTRAIT } from '../../../../../src/engine/render/camera/graph/filter-recipe';
import { observedBands } from '../../../../../src/engine/render/debug-picture/light/bands';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { instrumentByItself } from '../../../../../src/engine/render/camera/instruments';
import { pictureInstrument } from '../../../../../src/engine/render/picture/mode';
import { WholeGalaxy } from '../../../../../src/engine/render/picture/whole-galaxy';
import { filterWindows } from '../../../../../src/core/physics/light/filters/windows';
import { bandMean, lineFilterWeight } from '../../../../../src/core/physics/light/gas/recombination';
import { bandWidthHz, integrateBandWatts, narrowLineShare } from '../../../../../src/core/physics/light/spectrum/bands';
import { nuOfUm } from '../../../../../src/core/physics/light/spectrum/domain';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { able, runNative } from '../../../helpers/native';

const seen = lookedAt(undefined, 'portrait');

it('observes a whole galaxy through Hubble filters, with F658N into red and a little into blue', () => {
  const { filters } = observedBands(seen.obs), [red, green, blue] = filters!;
  expect(red!.id).toContain('hst.acs.f814w');
  expect(red!.id).toContain('hst.acs.f658n');
  expect(green!.id).toBe('hst.acs.f555w*1');
  expect(blue!.id).toContain('hst.acs.f658n');
  const line = (channel: number) => channelsOf(observedBands(seen.obs)).ok && filters![channel]!.windows.reduce((sum, { band, weight }) => sum + weight * narrowLineShare(band, nuOfUm(.65628), nuOfUm(.65628) * 4e-5), 0);
  expect(line(0)).toBeGreaterThan(5 * Number(line(2)));
  expect([...meterNumbers(seen.obs, 640, 360).slice(40, 42)]).toEqual([0, 0]);
});

it('carries every look in units a chip can hold', () => {
  for (const look of ['signature', 'portrait'] as const) {
    const channels = channelsOf(observedBands(lookedAt(undefined, look).obs));
    if (!channels.ok) expect.fail(JSON.stringify(channels.error));
    const skySr = 10 ** (.4 * (22.5 - 30)) / 2.35e-11;
    // source: compose.wgsl and resolve.wgsl take 1e-30 as no light; sky of magnitude 30 an arcsecond squared stands a million times above
    for (const unit of channels.value.wm2PerNmgy) expect(unit * skySr).toBeGreaterThan(1e-24);
  }
});

it('keeps starlight and hydrogen at the strength the curves of the filters give them', () => {
  for (const { band: id } of HUBBLE_PORTRAIT.bands) {
    const windows = filterWindows(id), unit = windows.reduce((sum, { band, weight, line }) => sum + (line ? 0 : weight * bandWidthHz(band)), 0);
    for (const kelvin of [3000, 5772, 30000]) {
      const light = (um: number) => 1 / (um ** 3 * Math.expm1(14387.769 / (um * kelvin)));
      const got = windows.reduce((sum, { band, weight }) => sum + weight * integrateBandWatts(band, nu => light(nuOfUm(1) / nu)).watts, 0) / unit;
      expect(Math.abs(got / bandMean(id, light) - 1), id).toBeLessThan(.02);
    }
    const got = windows.reduce((sum, { band, weight }) => sum + weight * narrowLineShare(band, nuOfUm(.65628), nuOfUm(.65628) * 4e-5), 0) / unit, right = lineFilterWeight(id, .65628) / nuOfUm(.65628);
    if (lineFilterWeight(id, .65628) > .01) expect(Math.abs(got / right - 1), id).toBeLessThan(.005);
  }
});

it.runIf(able)('develops each filter as the old observing recipe does', () => {
  // source: branch cloud/galaxy-real, tools/galaxy-real/develop.py colour with an even white and level 1
  const light = [[.0005, .003, .002], [.02, .012, .008], [.08, .09, .11], [.4, .2, .05], [1.4, 1.2, 1], [.01, .02, .05]];
  const right = [[.00838, .06921, .03966], [.38958, .27737, .1898], [.56844, .60642, .67103], [.87688, .74647, .48401], [.93567, .91871, .89864], [.22833, .36199, .5381]];
  const recipe = toneCode().replace(/@group[^;]*;/g, '').replace(/fn look_colour[\s\S]*$/, '');
  const got = runNative(`${recipe}
@group(0) @binding(0) var<storage, read> numbers: array<LookUniform>;
@group(0) @binding(1) var<storage, read> asked: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> told: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { told[id.x] = vec4f(recipe_colour(asked[id.x].xyz, numbers[0]), 1.0); }`,
  [lookNumbers('portrait', 600), new Float32Array(light.flatMap(row => [...row, 0])), new Float32Array(4 * light.length)], light.length);
  right.forEach((row, i) => row.forEach((x, c) => expect(got[4 * i + c]!).toBeCloseTo(x, 3)));
});

it('is the usual look of a galaxy seen as a whole, and gives way to the Signature look within it', () => {
  const frame = { ...sceneFrame(4.7), id: 'one' }, whole = new WholeGalaxy();
  const at = (distance: number) => {
    const camera = { ...defaultCamera(64, 48), mode: 'fly' as const, flyPos: [distance, 0, 0] as [number, number, number], place: undefined };
    return instrumentByItself(whole.seenFrom(camera, { scene: frame, known: [frame] } as never, 'one'));
  };
  expect([9, 4.3, 3.9, 4.3, 5].map(at)).toEqual(['hubble-portrait', 'hubble-portrait', 'signature', 'signature', 'hubble-portrait']);
  expect(pictureInstrument('interstellar/light')).toBeUndefined();
  expect(pictureInstrument('light-picture/signature')).toBe('signature');
  expect(pictureInstrument('light-picture/plain', 'eye')).toBe('plain');
});

it('sees no galaxy as a whole from beside a star, however far its own galaxy lies from the one last opened', () => {
  const one = { ...sceneFrame(4.7), id: 'one' }, system = { ...one, id: 'far off>star', kind: 'system' as const, parent: one };
  const camera = { ...defaultCamera(64, 48), mode: 'fly' as const, flyPos: [9000, 0, 0] as [number, number, number] };
  const seen = (frame: typeof one) => new WholeGalaxy().seenFrom({ ...camera, place: { at: { frame, cell: [0, 0, 0], offset: [0, 0, 0] }, flyPos: [9000, 0, 0] } } as never, { scene: one, known: [one] } as never, 'one');
  expect(seen(system as never)).toBe(false);
  expect(new WholeGalaxy().seenFrom({ ...camera, place: undefined }, { scene: one, known: [one] } as never, 'one')).toBe(true);
});

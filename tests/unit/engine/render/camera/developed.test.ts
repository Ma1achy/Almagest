import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { toneCode } from '../../../../../src/engine/render/camera/developed/code';
import { lookedAt, lookNumbers, meterNumbers } from '../../../../../src/engine/render/camera/developed/numbers';
import { discArea, subjectOf } from '../../../../../src/engine/render/camera/meter/subject';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { LOOKS } from '../../../../../src/engine/render/camera/graph/looks';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { exposeCode, exposeUniformWords, screenColourMatrix } from '../../../../../src/engine/render/picture/shader-code';
import { filterWindows } from '../../../../../src/core/physics/light/filters/windows';
import { bandMean, lineFilterWeight } from '../../../../../src/core/physics/light/gas/recombination';
import { bandWidthHz, integrateBandWatts, narrowLineShare } from '../../../../../src/core/physics/light/spectrum/bands';
import { nuOfUm } from '../../../../../src/core/physics/light/spectrum/domain';
import { FrameLight, registerObservedBands } from '../../../../../src/engine/render/debug-picture/light';
import { observedBands } from '../../../../../src/engine/render/debug-picture/light/bands';
import { valueOf } from '../../../names/value';
import before from '../../../../fixtures/looks/signature-tones.json';

const seen = lookedAt(undefined, 'signature');

it('sees by default through the eye bands of the Signature look, with its numbers', () => {
  expect(seen.look).toBe('signature');
  expect(seen.obs.bandIds).toEqual(['eye.l+ha5', 'eye.m+ha5', 'eye.s+ha5']);
  const { white, hydrogen, glare, reach, black, key, stretch } = LOOKS.signature;
  expect({ white, hydrogen, glare, reach, black, key, stretch }).toEqual({ white: 5772, hydrogen: 5, glare: .15, reach: .7, black: .9, key: .072, stretch: [2.5, 45] });
  const meter = meterNumbers(seen.obs, 640, 360);
  expect([...meter.slice(36, 39)].map(x => +x.toFixed(6))).toEqual([.02, .995, 2.2]);
  expect([...meter.slice(40, 44)].map(x => +x.toFixed(6))).toEqual([.9, +(.072 ** (1 / 1.6)).toFixed(6), 2.5, 45]);
});

it('meters the galaxy aimed at as the old program did: half the picture at least, however small it stands', () => {
  const camera = { ...defaultCamera(640, 360), orbitDistance: 40 }, [x, y, radius, weight] = subjectOf(camera, [], 1), numbers = meterNumbers(seen.obs, 640, 360, { subject: [x, y, radius, weight] });
  expect(Math.abs(x - 320)).toBeLessThan(1);
  expect(Math.abs(weight * discArea(x, y, radius, 640, 360) / (640 * 360) - .5)).toBeLessThan(.001);
  expect([...numbers.slice(12, 16)]).toEqual([...Float32Array.of(x, y, radius, weight)]);
});

it('keeps starlight and every bright line at the strength the filter curves give them', () => {
  for (const id of seen.obs.bandIds) {
    const windows = filterWindows(id), unit = windows.reduce((sum, { band, weight, line }) => sum + (line ? 0 : weight * bandWidthHz(band)), 0);
    for (const kelvin of [3000, 5772, 30000]) {
      const light = (um: number) => 1 / (um ** 3 * Math.expm1(14387.769 / (um * kelvin)));
      const got = windows.reduce((sum, { band, weight }) => sum + weight * integrateBandWatts(band, nu => light(nuOfUm(1) / nu)).watts, 0) / unit;
      expect(Math.abs(got / bandMean(id, light) - 1)).toBeLessThan(.015);
    }
    for (const um of [.48613, .50068, .65628, .65835]) {
      const right = lineFilterWeight(id, um) / nuOfUm(um), got = windows.reduce((sum, { band, weight }) => sum + weight * narrowLineShare(band, nuOfUm(um), nuOfUm(um) * 4e-5), 0) / unit;
      if (lineFilterWeight(id, um) > .01) expect(Math.abs(got / right - 1)).toBeLessThan(.005);
    }
  }
});

it('shows flat light of the eye bands as sunlit white on a screen without a look', () => {
  registerObservedBands(observedBands);
  const light = new FrameLight();
  light.observe(seen.obs);
  const channels = valueOf(channelsOf(light.bands)), sun = seen.obs.bandIds.map((id, c) => channels.wm2PerNmgy[c]! * bandMean(id, um => 1 / (um ** 3 * Math.expm1(14387.769 / (um * 5772)))));
  const rgb = screenColourMatrix(channels).map(row => row.reduce((sum, v, c) => sum + v * sun[c]!, 0));
  for (const c of rgb) expect(Math.abs(c / rgb[1]! - 1)).toBeLessThan(.03);
});

it('uses the packed screen colour matrix in exposure', () => {
  registerObservedBands(observedBands);
  const light = new FrameLight();
  light.observe(seen.obs);
  const matrix = screenColourMatrix(valueOf(channelsOf(light.bands)));
  const uniform = exposeUniformWords(1, 1, 'light', { gain: 1 }, undefined, 0, 1, matrix);
  const input = [1, .5, .25];
  const expected = matrix.map(row => row.reduce((sum, value, channel) => sum + value * input[channel]!, 0));
  const actual = new Float32Array(4);
  const code = exposeCode() + `
@group(0) @binding(4) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn check() { result[0] = vec4f(screen_rgb(vec3f(1.0, 0.5, 0.25)), 0.0); }
`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('check', [1, 1, 1], {
    0: { 0: { uniform }, 4: actual },
  });
  expected.forEach((value, channel) => expect(actual[channel]).toBeCloseTo(value, 6));
});

it('gives each colour and brightness the tone that the old program gave it', () => {
  const code = toneCode(), body = code.slice(code.indexOf('struct LookUniform'), code.indexOf('@group(0) @binding(0) var<uniform> obs')) + code.slice(code.indexOf('fn look_colour'), code.indexOf('// source: Lupton et al. (2004)'));
  const luma = code.slice(code.indexOf('const REC709_LUMA'), code.indexOf('fn linear_to_srgb_scalar'));
  const run = `${luma}${body}
@group(0) @binding(0) var<uniform> look: LookUniform;
@group(0) @binding(1) var<storage, read> given: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> told: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { told[id.x] = vec4f(look_colour(given[id.x].xyz, given[id.x].w), 0.0); }`;
  const given = Float32Array.from(before.given), told = new Float32Array(given.length);
  new WgslExec(new WgslParser().parse(run)).dispatchWorkgroups('main', [given.length / 4, 1, 1], { 0: { 0: { uniform: lookNumbers('signature', 360) }, 1: given, 2: told } });
  told.forEach((x, i) => { if (i % 4 < 3) expect(Math.abs(x - before.told[i]!)).toBeLessThan(2e-4); });
});

import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { toneCode } from '../../../../../src/engine/render/camera/developed/code';
import { lookedAt, lookNumbers, meterNumbers } from '../../../../../src/engine/render/camera/developed/numbers';
import { LOOKS } from '../../../../../src/engine/render/camera/graph/looks';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { screenRgb } from '../../../../../src/engine/render/picture/shader-code';
import { filterWindows } from '../../../../../src/core/physics/light/filters/windows';
import { bandMean, lineFilterWeight } from '../../../../../src/core/physics/light/gas/recombination';
import { bandWidthHz, integrateBandWatts, narrowLineShare } from '../../../../../src/core/physics/light/spectrum/bands';
import { nuOfUm } from '../../../../../src/core/physics/light/spectrum/domain';
import { FrameLight, registerBandTransport } from '../../../../../src/engine/render/debug-picture/light';
import { channelBands } from '../../../../../src/makers/cosmos/galaxy/spectrum/transport';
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
  registerBandTransport(channelBands);
  const light = new FrameLight();
  light.observe(seen.obs);
  const channels = valueOf(channelsOf(light.bands)), sun = seen.obs.bandIds.map((id, c) => channels.wm2PerNmgy[c]! * bandMean(id, um => 1 / (um ** 3 * Math.expm1(14387.769 / (um * 5772)))));
  const rgb = screenRgb(channels).map(row => row.reduce((sum, v, c) => sum + v * sun[c]!, 0));
  for (const c of rgb) expect(Math.abs(c / rgb[1]! - 1)).toBeLessThan(.03);
});

it('gives each colour and brightness the tone that the old program gave it', () => {
  const code = toneCode(), body = code.slice(code.indexOf('struct LookUniform'), code.indexOf('@group(0) @binding(0) var<uniform> obs')) + code.slice(code.indexOf('fn look_colour'), code.indexOf('// source: Lupton'));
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

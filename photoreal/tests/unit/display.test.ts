import { expect, it } from 'vitest';
import { decodePq, decodeSrgb, encodePq, encodeSrgb } from '../../src/photometric/gpu/display';

it('round trips SDR and PQ across both transfer functions including the knees', () => {
  let srgb = 0, pq = 0;
  for (const x of [0.0031308, 0.04045, ...Array.from({length: 65536}, (_, i) => i / 65535)]) {
    srgb = Math.max(srgb, Math.abs(x-decodeSrgb(encodeSrgb(x))), Math.abs(x-encodeSrgb(decodeSrgb(x))));
    pq = Math.max(pq, Math.abs(x-decodePq(encodePq(10000*x))/10000), Math.abs(x-encodePq(decodePq(x))));
  }
  console.log('G7.4 maximum normalised error', {srgb, pq});
  expect(srgb).toBeLessThan(1e-5);
  expect(pq).toBeLessThan(1e-5);
  expect(encodePq(100)).toBeCloseTo(0.50807842, 7);
  expect(encodeSrgb(0.18)).toBeCloseTo(0.46135613, 7);
});

import { configureOutput, wantsExtended } from '../../src/photometric/gpu/display';

it('keeps unity headroom, SDR displays and opt-outs on the SDR pipeline', () => {
  expect(wantsExtended(true, true, 1)).toBe(false);
  expect(wantsExtended(false, true, 10)).toBe(false);
  expect(wantsExtended(true, false)).toBe(false);
  expect(wantsExtended(true, true)).toBe(true);
});

it('confirms PQ and extended P3 independently and recovers from ignored HDR dictionaries', () => {
  const device = {} as GPUDevice;
  let active: GPUCanvasConfiguration;
  for (const support of ['pq', 'extended', 'ignored', 'srgb']) {
    const context = {
      configure(c: GPUCanvasConfiguration) {
        if (support !== 'pq' && String(c.colorSpace) === 'rec2100-pq') throw new TypeError();
        if (support === 'srgb' && c.colorSpace) throw new TypeError();
        active = support === 'ignored' ? {...c, toneMapping: undefined} : c;
      },
      getConfiguration: () => active,
    } as GPUCanvasContext;
    const output = configureOutput(context, device, 'bgra8unorm', 'display-p3', true);
    const hdr = support === 'pq' || support === 'extended';
    expect(output).toEqual({
      gamut: support === 'srgb' ? 'srgb' : 'display-p3',
      format: hdr ? 'rgba16float' : 'bgra8unorm',
      encoding: hdr ? support : 'sdr',
    });
  }
});

import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import display from '../../src/shaders/photometric/sky-and-lensing/display.wgsl?raw';
import { SURVEY_PRESETS } from '../../src/photometric/generated/config';

it('stretches integrated Legacy grz flux without a second pixel-area correction', () => {
  const weights = SURVEY_PRESETS.legacy_grz.displayWeightsRgb;
  const code = display.slice(display.indexOf('fn legacy_rgb_output'), display.indexOf('fn display_tonemap')) + `
    @group(0) @binding(0) var<storage,read_write> result:array<vec4f>;
    @compute @workgroup_size(1)
    fn main() {
      result[0] = legacy_rgb_output(vec3f(.02,.01,.005),vec3f(${weights.join(',')}));
    }`;
  const result = new Float32Array(4);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main',1,{0:[result]});
  const planes = [.074,.064,.06];
  const mean = planes.reduce((a,b) => a+b)/3;
  planes.forEach((p,i) => expect(result[i]).toBeCloseTo(p*Math.asinh(20*mean)/(Math.sqrt(20)*mean),6));
});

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

import aces from '../../src/shaders/photometric/sky-and-lensing/aces.wgsl?raw';

for (const cinematic of [false,true]) it('preserves the disc hierarchy and highlight headroom in '+(cinematic?'Cinematic':'Ideal'),()=>{
  const levels = [0,0.00009,0.002,0.014,0.068,0.35,1,100];
  const samples = new Float32Array([...levels.flatMap(x=>[x,x,x,1]), 30,0,0,1, 0,0,30,1]);
  const code = `
    @group(0) @binding(0) var<storage,read_write> samples:array<vec4f>;
    ${aces.slice(aces.indexOf('fn srgb_encode'),aces.indexOf('fn aces_toe'))}
    ${display.slice(display.indexOf('fn display_primaries'),display.indexOf('fn survey_output'))}
    ${display.slice(display.indexOf('fn tone_output'),display.indexOf('fn aces_tonescale'))}
    ${display.slice(display.indexOf('fn space_camera_output'))}
    @compute @workgroup_size(1)
    fn main(@builtin(global_invocation_id) id:vec3u){
      samples[id.x]=vec4f(space_camera_output(samples[id.x].xyz,${cinematic},false),1);
    }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main',samples.length/4,{0:[samples]});
  samples.forEach((x,i)=>{
    if (i%4!==3) expect(x>=0 && x<0.995).toBe(true);
  });
  const y = levels.map((_,i)=>samples[4*i]!*255);
  expect(y[0]).toBe(0);
  expect(y[1]).toBeLessThan(10);
  expect(y[2]).toBeGreaterThan(25);
  expect(y[4]!-y[2]!).toBeGreaterThan(65);
  expect(y[5]!-y[4]!).toBeGreaterThan(60);
  expect(y).toEqual([...y].sort((a,b)=>a-b));
});

it('keeps the black point bounded where band noise cancels in luminance', () => {
  const y = [-1, -1e-3, 1e-6, 1e-3, .02, .2, .5, 1, 3];
  // Red against green noise at the level of the sky, with luminance y.
  const samples = new Float32Array(y.flatMap(v => [3, (v-3*.212639)/.715169, 0, 0]));
  const code = `
    @group(0) @binding(0) var<storage,read_write> samples:array<vec4f>;
    ${display.slice(display.indexOf('fn black_point'),display.indexOf('// RMS of a blank'))}
    @compute @workgroup_size(1)
    fn main(@builtin(global_invocation_id) id:vec3u){
      samples[id.x]=vec4f(black_point(samples[id.x].xyz,1.),0);
    }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main',y.length,{0:[samples]});
  const red = y.map((_,i) => samples[4*i]!);
  expect(red).toEqual([...red].sort((a,b) => a-b));
  // Dim until the luminance reaches the sky, then the full toe.
  expect(red[6]).toBeLessThan(.2);
  expect(red[8]).toBeCloseTo(3*.5*(2+Math.sqrt(4.04))/3, 5);
});

it('draws no black pixel where a nearly grey highlight passes white', () => {
  const mapped = [.97, .98, .985, .99, .999, 1];
  const samples = new Float32Array(mapped.flatMap(m => [m, 0, 0, 0]));
  const code = `
    @group(0) @binding(0) var<storage,read_write> samples:array<vec4f>;
    ${aces.slice(aces.indexOf('fn srgb_encode'),aces.indexOf('fn aces_toe'))}
    fn display_primaries(c: vec3f, p3: bool) -> vec3f { return c; }
    ${display.slice(display.indexOf('fn tone_output'),display.indexOf('// The ACES 2 tone scale (SDR'))}
    @compute @workgroup_size(1)
    fn main(@builtin(global_invocation_id) id:vec3u){
      samples[id.x]=vec4f(tone_output(vec3f(40.,40.,39.),40.,samples[id.x].x,.98,false),1);
    }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main',mapped.length,{0:[samples]});
  samples.forEach(x => expect(x).toBeGreaterThan(.95));
});

import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import detector from '../../src/shaders/photometric/sky-and-lensing/detector.wgsl?raw';
import { evaluateDetectorElectronsAndSnr, PHYSICAL_CAMERA_PRESETS } from '../../src/photometric/camera-optics';
import { detectorUniforms, extragalactic, localForeground, skyComponents } from '../../src/photometric/observe/detector';
import { PRESETS } from '../../src/photometric/generated/config';
import { defaultCamera } from '../../src/rosse-core/camera';
import { makeDefaultObs } from '../../src/session/defaults';

it('counts photons and independent readouts before averaging the stack', () => {
  const cam = {...PHYSICAL_CAMERA_PRESETS.ideal_space, apertureDiameterM: 2, exposureTimeSec: 10,
    filterFracBandwidth: .2, readNoiseElectrons: 4, darkCurrentEPerSec: .05, skyMagArcsec2: 22.5};
  const a = evaluateDetectorElectronsAndSnr(cam, 2, 1, 9);
  const b = evaluateDetectorElectronsAndSnr({...cam, stackCount: 8}, 2, 1, 9);
  expect(a.signalElectrons).toBeCloseTo(54.7987 * Math.PI * 4);
  expect(a.skyElectronsPerPx).toBeCloseTo(a.signalElectrons / 2 * a.pixelScaleArcsec**2);
  expect(a.darkElectronsPerPx).toBe(.5);
  expect(b.readVarianceElectrons2).toBe(128);
  expect((b.noiseSigmaElectrons/8)**2).toBeCloseTo(a.noiseSigmaElectrons**2 / 8);
});

// Run the production WGSL sampler with stratified quantiles, so the test is
// deterministic even in the low-count tail and requires no live GPU.
it.each([.5, 5, 50, 5000])('samples the Poisson moments at %f electrons', mu => {
  const code = detector.slice(detector.indexOf('fn photon_count'), detector.indexOf('fn optical_at')) + `
    @group(0) @binding(0) var<storage,read> samples:array<vec2<f32>>;
    @group(0) @binding(1) var<storage,read_write> result:array<f32>;
    @compute @workgroup_size(1)
    fn main(@builtin(global_invocation_id) id:vec3<u32>){
      result[id.x] = photon_count(${mu.toFixed(1)},samples[id.x].x,samples[id.x].y);
    }`;
  const n = 1024;
  const input = new Float32Array(2*n), output = new Float32Array(n);
  for (let i=0; i<n; i++) {
    input[2*i] = (i+.5)/n;
    input[2*i+1] = Math.sqrt(-2*Math.log((Math.floor(i/32)+.5)/32))*Math.cos(2*Math.PI*(i+.5)/32);
  }
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', n, {0:[input,output]});
  const mean = output.reduce((s,x) => s+x,0)/n;
  const variance = output.reduce((s,x) => s+(x-mean)**2,0)/n;
  expect(Math.abs(mean/mu-1)).toBeLessThan(.01);
  expect(Math.abs(variance/mu-1)).toBeLessThan(.04);
});

it('separates extraterrestrial, local, atmospheric and telescope backgrounds', () => {
  expect(extragalactic(.618)).toBeCloseTo(.00997, 4);
  const pole = skyComponents('hst_acs', .55, 90, 'earth');
  expect(pole.zodiacal).toBeCloseTo(10**(-.8/2.5));
  expect(pole.airglow).toBe(0);
  expect(skyComponents('hst_acs', .55, 0, 'auto').zodiacal).toBeGreaterThan(2*pole.zodiacal);
  const ground = skyComponents('sdss_2p5m', .618, 30, 'auto');
  expect(22.5-2.5*Math.log10(ground.total)).toBeCloseTo(20.84, 3);
  const free = skyComponents('sdss_2p5m', .618, 30, 'in_situ');
  expect(free.total).toBe(free.ebl);
  expect(skyComponents('jwst_miri', 22, 0, 'in_situ').thermal).toBeGreaterThan(1);
  const foreground = (x: number) => localForeground(PRESETS.spiral,
    {...defaultCamera(), mode:'fly', flyPos:[x,0,0], nearClip:.012});
  expect(foreground(0)).toBeGreaterThan(foreground(1));
  expect(foreground(1)).toBeGreaterThan(100*foreground(8));
});

it('keeps detector addresses independent of exposure and of render resolution', () => {
  const pack = (zoom: number, frame: number, size: number) => {
    const out = new Float32Array(36);
    detectorUniforms(out, PHYSICAL_CAMERA_PRESETS.hst_acs, {...makeDefaultObs(), presentMode: 1},
      {...defaultCamera(size,size), zoom}, PRESETS.spiral, [.8,.55,.45], frame);
    return out;
  };
  const a = pack(1,0,256), b = pack(4,1,256), c = pack(1,2,1024);
  expect(b[24]).toBe(4*a[24]!);
  expect(c[24]).toBe(b[24]);
  expect(b.slice(25,32)).toEqual(a.slice(25,32));
  expect(new Uint32Array(c.buffer)[32]).toBe(2);
});

it('accounts for angular area once on signed linear readbacks', () => {
  const out = new Float32Array(36);
  const cam = PHYSICAL_CAMERA_PRESETS.sdss_2p5m;
  const obs = {...makeDefaultObs(), presentMode: 2 as const, referencePixelArcsec: .2};
  const budget = evaluateDetectorElectronsAndSnr(cam, 1, 1, 1);
  detectorUniforms(out, cam, obs, {...defaultCamera(512,512),zoom:1.06}, PRESETS.spiral, [.75,.618,.47], 1);
  expect(out[25]).toBeCloseTo(out[24]!**2);
  expect(out[17]).toBeCloseTo(budget.signalElectrons);
  expect(out[33]).toBeCloseTo(budget.darkElectronsPerPx);
});

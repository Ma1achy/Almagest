import {installIdeal} from '../../src/graph/observe';
import {installRelease} from '../../src/graph/press';
import {photonBudget} from '../../src/photometric/observe/budget';
import {exposureLimits,meterResponse,shutter} from '../../src/photometric/observe/exposure';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import detector from '../../src/shaders/photometric/sky-and-lensing/hash.wgsl?raw';
import { evaluateDetectorElectronsAndSnr, PHYSICAL_CAMERA_PRESETS } from '../../src/photometric/camera-optics';
import { exposureSeed, idealCamera, detectorUniforms, extragalactic, localForeground, skyComponents } from '../../src/photometric/observe/detector';
import { migrateCameraV1, restoreCamera } from '../../src/core/camera-state';
import { PRESETS } from '../../src/photometric/generated/config';
import { defaultCamera } from '../../src/core/camera';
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

// Stratify the low-count quantiles. Larger means draw a normal from other
// bits, so run a larger deterministic sample there.
it.each([.5, 5, 9.9, 10, 50, 5000])('samples the Poisson moments at %f electrons', mu => {
  const n = mu < 10 ? 1024 : 16384;
  // WgslExec sign-extends right shifts, even on u32. Unsigned integer
  // division has exactly the shader's logical shift semantics.
  const code = detector.replaceAll('>> 16u', '/ 65536u').replace('v >> 8u', 'v / 256u') + `
    @group(0) @binding(0) var<storage,read_write> result:array<f32>;
    @compute @workgroup_size(1)
    fn main(@builtin(global_invocation_id) id:vec3<u32>){
      let h = vec3u(pcg3d_sky(id.x,7123u,1u).xy,(2u*id.x+1u)*${2**31/n}u);
      result[id.x] = photon_count(${mu.toFixed(1)},h);
    }`;
  const output = new Float32Array(n);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', n, {0:[output]});
  const mean = output.reduce((s,x) => s+x,0)/n;
  const variance = output.reduce((s,x) => s+(x-mean)**2,0)/n;
  expect(Math.abs(mean/mu-1)).toBeLessThan(.01);
  expect(Math.abs(variance/mu-1)).toBeLessThan(.04);
});

// Three bands share one hash. Scale the mean tolerance in standard errors.
it.each([10, 64, 5000])('preserves integer ideal-counter moments at %i electrons', mu => {
  const n = 8192;
  const code = detector.replaceAll('>> 16u', '/ 65536u').replace('v >> 8u', 'v / 256u') + `
    @group(0) @binding(0) var<storage,read_write> result:array<f32>;
    @compute @workgroup_size(1)
    fn main(@builtin(global_invocation_id) id:vec3u){
      let counts = ideal_counts(vec3f(${mu}.0),vec2u(id.x%128u,id.x/128u),312u);
      for(var b=0u;b<3u;b++){ result[3u*id.x+b] = counts[b]; }
    }`;
  const output = new Float32Array(3*n);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', n, {0:[output]});
  expect(output.every(x => x >= 0 && Number.isInteger(x))).toBe(true);
  const mean = output.reduce((s,x) => s+x,0)/output.length;
  const variance = output.reduce((s,x) => s+(x-mean)**2,0)/output.length;
  expect(Math.abs(mean-mu)).toBeLessThan(4*Math.sqrt(mu/output.length));
  expect(Math.abs(variance/mu-1)).toBeLessThan(.02);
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
  expect(b.slice(26,32)).toEqual(a.slice(26,32));
  expect(new Uint32Array(c.buffer)[32]).toBe(2);
});

it('accounts for angular area once on signed linear readbacks', () => {
  const out = new Float32Array(36);
  const cam = PHYSICAL_CAMERA_PRESETS.sdss_2p5m;
  const obs = {...makeDefaultObs(), presentMode: 2 as const};
  const budget = evaluateDetectorElectronsAndSnr(cam, 1, 1, 1);
  detectorUniforms(out, cam, obs, {...defaultCamera(512,512),zoom:1.06}, PRESETS.spiral, [.75,.618,.47], 1);
  expect(out[25]).toBeCloseTo(out[24]!**2);
  expect(out[17]).toBeCloseTo(budget.signalElectrons);
  expect(out[33]).toBeCloseTo(budget.darkElectronsPerPx);
});

it('keeps ideal shot-noise power below 2 ppm of squared signal at 26 mag/arcsec²', () => {
  const obs = makeDefaultObs();
  for (const pixel of [.01, 1, 184]) {
    const cam = idealCamera(PHYSICAL_CAMERA_PRESETS.ideal_space, obs, pixel);
    const budget = evaluateDetectorElectronsAndSnr({...cam, skyMagArcsec2:27.5}, 10**(-1.4)*pixel**2, 1, 1);
    expect(budget.signalElectrons).toBeCloseTo(1198956, -3);
    expect(1/budget.snr**2).toBeLessThan(2e-6);
    expect(budget.readVarianceElectrons2).toBe(0);
    const short = idealCamera(cam, {...obs, exposureTimeSec:300}, pixel);
    expect(evaluateDetectorElectronsAndSnr(short, 1).signalElectrons * 4096)
      .toBeCloseTo(evaluateDetectorElectronsAndSnr(cam, 1).signalElectrons);
  }
});

it('keeps ideal counting on an odd reduced fly grid and honours manual stacks', () => {
  const obs = {...makeDefaultObs(), stackCount:3, cameraPreset:'ideal_space' as const};
  const camera = {...defaultCamera(173,266), mode:'fly' as const, fovYDeg:55};
  const cam = idealCamera(PHYSICAL_CAMERA_PRESETS.ideal_space,obs,184);
  const co = new Float32Array(40);
  detectorUniforms(co,cam,obs,camera,PRESETS.spiral,obs.bandWavelengthsUm,0);
  expect(co[4]).toBe(1);
  expect([co[24],co[25],co[27]]).toEqual([1,1,3]);
});

it('uses visit-calibrated DECam electrons and sky in Legacy z/r/g order', () => {
  const camera = PHYSICAL_CAMERA_PRESETS.decals_decam;
  const obs = { ...makeDefaultObs(), surveyPreset: 'legacy_grz' as const,
    bandIds: ['decam.z','decam.r','decam.g'] as [string,string,string],
    skyMagArcsec2: undefined };
  const out = new Float32Array(36);
  detectorUniforms(out, camera, obs, defaultCamera(), PRESETS.spiral, [.915488,.637044,.47699], 1);
  const pitch = .206264806247 * camera.pixelSizeUm / camera.focalLengthM;
  for (const [i, zp, sky] of [[0,26.545675,18.753208],[1,26.653597,21.125617],[2,26.572516,21.924756]] as const) {
    const rate = 10 ** (.4 * (zp - 22.5));
    expect(out[16+i]! / camera.exposureTimeSec).toBeCloseTo(rate, 4);
    const background = rate * pitch**2 * 10 ** (.4 * (22.5 - sky)) + camera.darkCurrentEPerSec;
    expect(out[20+i]! / camera.exposureTimeSec).toBeCloseTo(background, 4);
  }
});

it('limits the Ideal Auto pupil at wide angles without changing the telescope or manual aperture', () => {
  const obs = { ...makeDefaultObs(), exposureProgram: 'Auto' as const };
  const base = PHYSICAL_CAMERA_PRESETS.ideal_space;
  expect(idealCamera(base, obs, .2).apertureDiameterM).toBe(2.4);
  const wide = idealCamera(base, obs, 540);
  const resized = idealCamera(base, obs, 270);
  expect(wide.focalLengthM / wide.apertureDiameterM).toBeGreaterThan(1);
  expect(resized.apertureDiameterM).toBeCloseTo(2 * wide.apertureDiameterM, 10);
  expect(idealCamera(base, { ...obs, apertureDiameterM: .01 }, 540).apertureDiameterM).toBe(.01);
});


it('cannot get a clean 22.5 AB mag/arcsec² patch in one 0.2 s Ideal wide-angle read',()=>{
  const cam=idealCamera(PHYSICAL_CAMERA_PRESETS.ideal_space,
    {...makeDefaultObs(),exposureProgram:'M',exposureTimeSec:.2,stackCount:1},250);
  const photo=(seconds:number)=>evaluateDetectorElectronsAndSnr(
    {...cam,exposureTimeSec:seconds},250**2,1,1);
  expect(cam.apertureDiameterM).toBeCloseTo(.00644,5);
  expect(photo(.2).signalElectrons).toBeCloseTo(1.72,1);
  expect(photo(1200).signalElectrons).toBeGreaterThan(10000);
});


it('round-trips legal manual integrations for every detector and snaps only to available read times',()=>{
  for (const device of Object.values(PHYSICAL_CAMERA_PRESETS)) {
    const {min,max}=exposureLimits(device);
    expect(shutter(device,0),device.presetId).toBeCloseTo(min,6);
    expect(shutter(device,Infinity),device.presetId).toBeLessThanOrEqual(max+1e-9);
    for (const t of [min,device.exposureTimeSec,max]) {
      const selected=shutter(device,t);
      expect(shutter(device,selected),device.presetId).toBe(selected);
    }
  }
  const c=PHYSICAL_CAMERA_PRESETS;
  expect(shutter(c.human_eye,1)).toBe(.2);
  expect(shutter(c.hst_acs,1000)).toBe(1000);
  expect(shutter(c.hst_wfc3_uvis,.6)).toBe(.5);
  expect(shutter(c.jwst_nircam,23)).toBe(21.474);
  expect(shutter(c.spitzer_irac,90)).toBe(100);
});


it('keeps the spacecraft sky at the EBL through navigation changes and honours the observing site',()=>{
  const obs=makeDefaultObs();
  installIdeal(obs);
  const cam=idealCamera(PHYSICAL_CAMERA_PRESETS.ideal_space,obs,.15);
  const orbit={...defaultCamera(),orbitDistance:25};
  const fly={...orbit,mode:'fly' as const,flyPos:[0,0,-25] as [number,number,number]};
  const sky=(camera:typeof orbit)=>{
    const co=new Float32Array(36);
    photonBudget(co,cam,obs,camera,obs.bandWavelengthsUm);
    return co[21]!/co[17]!/.15**2;
  };
  const ebl=extragalactic(obs.bandWavelengthsUm[1]);
  expect(sky(fly)).toBeCloseTo(ebl,7);
  expect(sky(orbit)).toBeCloseTo(ebl,7);
  obs.observerLocation='earth';
  installIdeal(obs);
  expect(sky(fly)).toBeGreaterThan(10*ebl);
});

it('meters the planned ACS press visit even when sky alone would favour longer subs',()=>{
  const obs=makeDefaultObs();
  installRelease(obs,'hst_acs_bvi');
  const cam=PHYSICAL_CAMERA_PRESETS.hst_acs;
  const co=new Float32Array(44), ae=new Float32Array(40);
  co[41]=obs.exposureTimeSec!;
  co[23]=cam.readNoiseElectrons;
  co[26]=cam.gainEPerAdu;
  meterResponse(ae,co,cam,obs);
  expect(ae[26]).toBe(shutter(cam,600));
  expect(ae[26]!*ae[27]!).toBe(9600);
  expect(ae[27]).toBeLessThanOrEqual(ae[23]!);
});

it('uses the SDSS amplifier of the selected filter even when channels move',()=>{
  const obs=makeDefaultObs();
  obs.surveyPreset='custom_bands';
  obs.bandIds=['sdss.g','sdss.z','sdss.u'];
  const co=new Float32Array(48);
  photonBudget(co,PHYSICAL_CAMERA_PRESETS.sdss_2p5m,obs,defaultCamera(),[.48,.9,.35]);
  expect([...co.slice(44,47)]).toEqual([5,6,2]);
  photonBudget(co,PHYSICAL_CAMERA_PRESETS.hst_acs,obs,defaultCamera(),[.48,.9,.35]);
  expect([...co.slice(44,47)]).toEqual([2,2,2]);
});

it('projects the Euclid infrared detectors onto the VIS grid and leaves custom filters alone', async ()=>{
  const {SURVEY_PRESETS} = await import('../../src/photometric/generated/config');
  const {bandCamera} = await import('../../src/photometric/observe/telescope');
  const survey=SURVEY_PRESETS.euclid_ero;
  const obs={...makeDefaultObs(),surveyPreset:survey.id,bandIds:survey.bandIds};
  const vis=PHYSICAL_CAMERA_PRESETS.euclid_vis, ir=PHYSICAL_CAMERA_PRESETS.euclid_nisp_p;
  const co=new Float32Array(60);
  photonBudget(co,vis,obs,defaultCamera(),survey.wavelengthsUm);
  expect(co[44]).toBeCloseTo(ir.gainEPerAdu,5);
  expect(co[46]).toBeCloseTo(vis.gainEPerAdu,5);
  expect(co[48]).toBeCloseTo(ir.readNoiseElectrons*(vis.pixelSizeUm*ir.focalLengthM)/(ir.pixelSizeUm*vis.focalLengthM),5);
  expect(co[50]).toBeCloseTo(vis.readNoiseElectrons,5);
  expect(bandCamera(vis,'custom_bands',survey.wavelengthsUm[0])).toBe(vis);
  expect(bandCamera(PHYSICAL_CAMERA_PRESETS.hst_acs,obs.surveyPreset,survey.wavelengthsUm[0])).toBe(PHYSICAL_CAMERA_PRESETS.hst_acs);
});

it('inverts the Poisson distribution at means from ten up without a jump between draws', () => {
  const n = 801, step = .01, means = [10, 10.01, 40, 40.01];
  const code = detector.replace('v >> 8u', 'v / 256u') + `
    @group(0) @binding(0) var<storage,read_write> result:array<f32>;
    @compute @workgroup_size(1)
    fn main(@builtin(global_invocation_id) id:vec3u){
      let z = vec3f((f32(id.x)-${(n-1)/2}.)*${step});
      result[2u*id.x] = poisson_quantile(vec3f(${means[0]}.),z).x;
      result[2u*id.x+1u] = poisson_quantile(vec3f(${means[1]}),z).x;
      result[2u*(id.x+${n}u)] = poisson_quantile(vec3f(${means[2]}.),z).x;
      result[2u*(id.x+${n}u)+1u] = poisson_quantile(vec3f(${means[3]}),z).x;
    }`;
  const out = new Float32Array(4*n);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', n, {0:[out]});
  // Normal tail by its continued series, good to 1e-7 here.
  const phi = (z: number) => {
    let sum = z, term = z;
    for (let k=1; k<120; k++) { term *= z*z/(2*k+1); sum += term; }
    return .5+sum*Math.exp(-z*z/2)/Math.sqrt(2*Math.PI);
  };
  for (const [m, mu] of [means[0]!, means[2]!].entries()) {
    let wrong = 0;
    for (let i=0; i<n; i++) {
      const z = (i-(n-1)/2)*step, u = phi(z), got = out[2*(i+m*n)]!;
      let k = 0, p = Math.exp(-mu), cdf = p;
      while (cdf < u && k < 200) { p *= mu/++k; cdf += p; }
      expect(Math.abs(got-k)).toBeLessThanOrEqual(1);
      wrong += Number(got!==k)*Math.exp(-z*z/2)*step/Math.sqrt(2*Math.PI);
      expect(Math.abs(out[2*(i+m*n)+1]!-got)).toBeLessThanOrEqual(1);
    }
    expect(wrong).toBeLessThan(.02);
  }
});

it('gives a flying view the same noise when it is opened again from its picture', () => {
  const p = PRESETS.spiral, obs = makeDefaultObs(), cam = PHYSICAL_CAMERA_PRESETS.ideal_space, bands = [.62, .54, .45];
  // An eye that came from an orbit still carries that orbit's zoom.
  const eye = { ...defaultCamera(960, 600), zoom: .68, mode: 'fly' as const, flyPos: [.31, -.12, .04] as [number, number, number], flyQuat: [0, 0, 0, 1] as [number, number, number, number], flyBankRad: 0, fovYDeg: 47 };
  const again = restoreCamera(migrateCameraV1(eye, p, obs));
  expect(exposureSeed(again, cam, bands)).toBe(exposureSeed(eye, cam, bands));
  // Whichever orbit it came from.
  expect(exposureSeed({ ...eye, zoom: 3 }, cam, bands)).toBe(exposureSeed(eye, cam, bands));
  expect(exposureSeed({ ...eye, fovYDeg: 20 }, cam, bands)).not.toBe(exposureSeed(eye, cam, bands));
});

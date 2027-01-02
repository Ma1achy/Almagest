import { installIdeal } from '../../../../../../src/engine/render/camera/graph/ideal';
import {installRelease} from '../../../../../../src/engine/render/camera/graph/press';
import {photonBudget} from '../../../../../../src/engine/render/camera/observe/budget';
import {exposureLimits,meterResponse,shutter} from '../../../../../../src/engine/render/camera/meter/exposure';
import { expect, it } from 'vitest';
import { evaluateDetectorElectronsAndSnr, PHYSICAL_CAMERA_PRESETS } from '../../../../../../src/engine/render/camera/optics';
import { exposureSeed, idealCamera, detectorUniforms, extragalactic, localForeground, skyComponents } from '../../../../../../src/engine/render/camera/observe/detector';
import { migrateCameraV1, restoreCamera } from '../../../../../../src/engine/render/camera/state';
import { PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { defaultCamera } from '../../../../../../src/engine/render/camera/flight/state';
import { makeDefaultObs } from '../../../../../../src/engine/render/camera/defaults';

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
  const {SURVEY_PRESETS} = await import('../../../../../../src/makers/cosmos/galaxy/spectrum/survey-presets.gen');
  const {bandCamera} = await import('../../../../../../src/engine/render/camera/telescope/pass');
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

it('gives a flying view the same noise when it is opened again from its picture', () => {
  const p = PRESETS.spiral, obs = makeDefaultObs(), cam = PHYSICAL_CAMERA_PRESETS.ideal_space, bands = [.62, .54, .45];
  const eye = { ...defaultCamera(960, 600), zoom: .68, mode: 'fly' as const, flyPos: [.31, -.12, .04] as [number, number, number], flyQuat: [0, 0, 0, 1] as [number, number, number, number], flyBankRad: 0, fovYDeg: 47 };
  const again = restoreCamera(migrateCameraV1(eye, p, obs));
  expect(exposureSeed(again, cam, bands)).toBe(exposureSeed(eye, cam, bands));
  expect(exposureSeed({ ...eye, zoom: 3 }, cam, bands)).toBe(exposureSeed(eye, cam, bands));
  expect(exposureSeed({ ...eye, fovYDeg: 20 }, cam, bands)).not.toBe(exposureSeed(eye, cam, bands));
});

import { computeCameraPixelScaleArcsec, PHYSICAL_CAMERA_PRESETS } from '../../../../../src/engine/render/camera/optics';
import { compileLensAndSkyUniforms } from '../../../../../src/engine/render/light/lens/lensing';
import { detectorUniforms } from '../../../../../src/engine/render/camera/observe/detector';
import { bandKernel } from '../../../../../src/engine/render/camera/telescope/optics/psf';
import { findScenario } from '../../../../../src/makers/cosmos/galaxy/presets/index';
import { renderGrid } from '../../../../../src/engine/render/camera/grid';
import { cameraFocalPx, cameraRotationMatrix, cameraScalePx } from '../../../../../src/engine/render/camera/flight/state';
import { bindCamera } from '../../../../../src/engine/render/camera/state';
import { scenarioState } from '../../run/config/scenario-state';
import { expect, it } from 'vitest';

it.each([['hst_acs', .0496], ['sdss_2p5m', .396]] as const)(
  'uses the %s native pitch once per axis on the render grid', (id, expected) => {
    const {camera, params, obs} = scenarioState(512,512,'spiral');
    obs.cameraPreset = id;
    bindCamera(camera,params,obs);
    const device = PHYSICAL_CAMERA_PRESETS[id];
    const native = computeCameraPixelScaleArcsec(device);
    expect(Math.abs(native/expected-1)).toBeLessThan(.001);
    expect(camera.focalLength_mm).toBeCloseTo(device.focalLengthM*1000);
    const out = new Float32Array(40);
    for (const size of [512,1024]) {
      camera.width = camera.height = size;
      detectorUniforms(out,device,obs,camera,params,[.48,.62,.76],0);
      const grid = renderGrid(params,camera,obs);
      expect(out[24]! * grid.pixelScaleArcsec).toBeCloseTo(native,7);
      expect(out[25]! * grid.solidAngleArcsec2).toBeCloseTo(native**2,7);
    }
  });

it('projects the locked source through the same panned pinhole and conserves its radiance', () => {
  const {camera, params, obs} = scenarioState(512,512,'spiral');
  Object.assign(obs,{enableLensing:true,lensLock:true,sourceOffsetX:.05,sourceOffsetY:-.02,
    sourceScale:.14,sourceRedshiftZ:1.85});
  camera.panGal = [.15,-.09,.02];
  bindCamera(camera,params,obs);
  const f = cameraFocalPx(camera);
  const s = cameraScalePx(camera);
  const r = cameraRotationMatrix(camera);
  const compile = () => compileLensAndSkyUniforms(params,camera,obs).extraUniformF32;
  const u = compile();
  expect(u[7]! * f).toBeCloseTo(.14*s,4);
  const dot = (i:number) => r[i]! * u[8]! + r[i+1]! * u[9]! + r[i+2]! * u[10]!;
  expect(Math.abs(256-f*dot(0)/dot(6)-u[0]!-.05*s)).toBeLessThan(.25);
  expect(Math.abs(256-f*dot(3)/dot(6)-u[1]!+.02*s)).toBeLessThan(.25);
  obs.distanceMpc *= 2;
  expect(compile()[29]).toBe(u[29]);
  obs.sourceRedshiftZ = 3;
  expect(compile()[29]!/u[29]!).toBeCloseTo((2.85/4)**3,6);
});

it('keeps Mode B SDSS r seeing in arcseconds on the spiral render grid', () => {
  const {camera, obs} = scenarioState(512,512,'spiral');
  const params = findScenario('spiral').params;
  Object.assign(obs,{surveyPreset:'sdss_opt', viewSurveyMode:'sdss'});
  Object.assign(camera,{zoom:1.05,baseScale256:75.9375});
  bindCamera(camera,params,obs);
  expect(camera.deviceId).toBe('sdss_2p5m');
  const pitch = renderGrid(params,camera,obs).pixelScaleArcsec;
  const sdss = PHYSICAL_CAMERA_PRESETS.sdss_2p5m;
  const {radius,flux} = bandKernel(sdss,.618,pitch,64);
  const centre = 2*radius*(radius+1);
  const half = flux[centre]!/2;
  let i = 1;
  while (flux[centre+i]! > half) i++;
  const a = flux[centre+i-1]!;
  const fwhm = 2*(i-1+(a-half)/(a-flux[centre+i]!))*pitch;
  const native = computeCameraPixelScaleArcsec(sdss);
  if (process.env.CAMERA_GOLDEN_INPUTS) console.log({pitch,native,fwhm,nativeZoom256:2*1.05*pitch/native});
  expect(Math.abs(fwhm/1.32-1)).toBeLessThan(.05);
});

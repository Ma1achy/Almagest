import { discOctaves } from '../../../../../src/engine/render/camera/flight/disc';
import { stellarLevels } from '../../../../../src/makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { expect, it } from 'vitest';
import { scenarioState } from '../../run/config/scenario-state';
import { bindCamera } from '../../../../../src/engine/render/camera/state';
import { cameraFocalPx, projectPoint3DToScreen } from '../../../../../src/engine/render/camera/flight/state';
import { pixelFootprint } from '../../../../../src/core/math/geometry/projection';
import { setFocalLength, optics, setGlassLimit, zoomLensFactor } from '../../../../../src/engine/render/camera/optical-zoom';
import { renderGrid } from '../../../../../src/engine/render/camera/grid';
import { ARCSEC_PER_RAD } from '../../../../../src/makers/cosmos/galaxy/scene/units';
import { bandKernel } from '../../../../../src/engine/render/camera/telescope/optics/psf';
import { kernelFwhm } from '../../../../../src/engine/render/camera/telescope/optics/response';
import { rayleighArcsec } from '../../../../../src/engine/render/camera/telescope/optics/diffraction';
import { PHYSICAL_CAMERA_PRESETS, computeCameraFRatio } from '../../../../../src/engine/render/camera/optics';

function setup(id: keyof typeof PHYSICAL_CAMERA_PRESETS = 'ideal_space') {
  const {camera:c,params:p,obs:o} = scenarioState(768,512,'spiral');
  o.cameraPreset = id;
  bindCamera(c,p,o);
  return {c,p,o};
}

it('holds sensor, position and digital crop fixed through a continuous lens change',()=>{
  const {c,p,o}=setup();
  const before = {...c};
  const f = c.focalLength_mm! * 128.25;
  setFocalLength(c,o,f);
  expect(c.fovYDeg).toBeCloseTo(360/Math.PI*Math.atan(c.sensorShortMm!/(2*f)),12);
  expect(renderGrid(p,c,o).pixelScaleArcsec).toBeCloseTo(ARCSEC_PER_RAD*c.sensorShortMm!/(512*f),12);
  expect(c.orbitDistance).toBe(before.orbitDistance);
  expect(c.framingCrop).toBe(before.framingCrop);
  c.digitalZoom=100;
  expect(cameraFocalPx(c)/cameraFocalPx(before)).toBeCloseTo(128.25,10);
});

it('locks the primary independently of the relay and permits modifications',()=>{
  const {c,o}=setup('hst_acs');
  const native=cameraFocalPx(c);
  setFocalLength(c,o,576000);
  expect(optics(c,o).focal).toBeCloseTo(57600);
  expect(cameraFocalPx(c)).toBeCloseTo(native);
  o.unlockOptics=true;
  setFocalLength(c,o,576000);
  expect(cameraFocalPx(c)).toBeCloseTo(10*native);
  expect(optics(c,o).modded(576000)).toBe(true);
});

it('respects both stops of a fitted zoom',()=>{
  const {c,o}=setup('alexa65');
  o.zoomLens=true;
  for (const f of [1,70,124.56,200,1000]) {
    setFocalLength(c,o,f);
    expect(c.focalLength_mm).toBe(Math.min(200,Math.max(70,f)));
  }
});

it('resolves the diffraction core and changes f-number at constant pupil',()=>{
  const camera={...PHYSICAL_CAMERA_PRESETS.ideal_space,apertureDiameterM:1,focalLengthM:10};
  expect(rayleighArcsec(.55,1)).toBeCloseTo(1.22*.55e-6*ARCSEC_PER_RAD,10);
  const width=(d:number)=>kernelFwhm(bandKernel({...camera,apertureDiameterM:d},.55,.015,48));
  expect(width(1)/width(2)).toBeCloseTo(2,1);
  expect(computeCameraFRatio({...camera,focalLengthM:20})/computeCameraFRatio(camera)).toBe(2);
});

it('streams the same stellar levels at equal footprints, through level fifteen',()=>{
  for (const depth of [10,100,1000]) {
    expect(stellarLevels(depth*1000,depth,depth-3,.012)).toBe(6);
    expect(stellarLevels(depth*1e6,depth,depth-3,.012)).toBe(15);
  }
});

it('selects identical turbulence scales and phases at equal world footprints',()=>{
  const {c}=setup();
  c.inclDeg=0;
  c.panGal=[.7531,.2468,0];
  const at=(d:number)=>{
    c.orbitDistance=d;
    c.focalLength_mm=d*1e7;
    const out=new Float32Array(48);
    discOctaves(c,out);
    return {pitch:pixelFootprint(d,cameraFocalPx(c)),out};
  };
  expect(at(64)).toEqual(at(1024));
  expect(at(64).out[18]).not.toBe(0);
});

it.each([1e4,1e6])('preserves a quarter-pixel displacement at ×%d',z=>{
  const {c,o}=setup();
  c.panGal=[.724, -.274, .013];
  setFocalLength(c,o,c.focalLength_mm!*z);
  const [x,y]=projectPoint3DToScreen(c,...c.panGal)!;
  expect(x).toBeCloseTo(384,5);
  expect(y).toBeCloseTo(256,5);
  const dx=pixelFootprint(c.orbitDistance!,cameraFocalPx(c))*.25;
  const shifted=projectPoint3DToScreen(c,c.panGal[0]+dx,c.panGal[1],c.panGal[2])!;
  expect(Math.hypot(shifted[0]-x,shifted[1]-y)).toBeGreaterThan(.05);
});

it('retains a modified film lens through capture and resets to the hardware stop',()=>{
  const {c,o}=setup();
  o.filmDevice='portra';
  const original=optics(c,o);
  o.unlockOptics=true;
  setFocalLength(c,o,original.focal*3);
  expect(optics(c,o).focal).toBe(original.focal*3);
  o.unlockOptics=false;
  setFocalLength(c,o,optics(c,o).focal);
  expect(c.filmFocalMm).toBeUndefined();
  expect(optics(c,o).focal).toBe(original.focal);
});

it('zooms a bare fly camera without moving it and stores the glass limit',()=>{
  const {c,o}=setup();
  c.mode='fly';
  c.flyPos=[1,2,3];
  c.sensorShortMm=undefined;
  const beforeFocal=cameraFocalPx(c);
  setFocalLength(c,o,optics(c,o).focal*10);
  expect(cameraFocalPx(c)/beforeFocal).toBeCloseTo(10,9);
  expect(c.flyPos).toEqual([1,2,3]);

  const zoomed=zoomLensFactor(c,5);
  expect(zoomed.ok).toBe(true);
  expect(cameraFocalPx(c)/beforeFocal).toBeCloseTo(50,9);

  const glass=setGlassLimit(c,{preset:'space',apertureM:2.4});
  expect(glass.ok).toBe(true);
  expect(c.glass?.preset).toBe('space');
});

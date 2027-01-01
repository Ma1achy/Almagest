import { bandKernel } from '../../../../../src/engine/render/camera/telescope/optics/psf';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { cameraEye, enterFlyFromOrbit, enterOrbitFromFly, cameraRotationMatrix, cameraFocalPx, cameraScalePx, defaultCamera, projectPoint3DToScreen, resolveCameraGeometry, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { screenPointToGalaxyTarget3D, zoomOrbitAtScreenPoint } from '../../../../../src/engine/render/camera/flight/steering';
import { bindCamera, migrateCameraV1, restoreCamera, placeTarget } from '../../../../../src/engine/render/camera/state';
import { scenarioState } from '../../run/config/scenario-state';
import { defaultCosmology } from '../../../../../src/core/physics/cosmology';
import { displayAreaRatio, renderGrid } from '../../../../../src/engine/render/camera/grid';
import { galaxyScale } from '../../../../../src/makers/cosmos/galaxy/scene/units';
import { seenObs } from '../../../../../src/engine/render/camera/senses/seen';
import { findScenario } from '../../../../../src/makers/cosmos/galaxy/presets/index';
import { observedFluxScale } from '../../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import { decodeStateFromHash, encodeStateToHash, serializeGalaxyState } from '../../../../../src/engine/render/frame/export';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../../src/engine/run/config/physical-cameras.gen';
import { computeCameraFRatio, computeCameraPixelScaleArcsec } from '../../../../../src/engine/render/camera/optics';

const cosmos = defaultCosmology();

describe('physical camera', () => {
  it('agrees with astropy.cosmology.Planck18 luminosity_distance (Mpc)', () => {
    for (const [z,d] of [[.01,44.64710613],[.023,103.69175158],[.1,475.82226751],[.5,2919.62495218],
      [1,6791.2689423],[2,15924.56665166]] as const) expect(cosmos.luminosityDistanceMpc(z)).toBeCloseTo(d,4);
  });

  it('keeps a picked feature under the cursor and the optical field fixed over four decades', () => {
    const {camera:c,params:p,obs:o} = scenarioState(800,600,'spiral');
    bindCamera(c,p,o);
    const f = cameraFocalPx(c);
    const start = c.orbitDistance!;
    for (let i=0; i<14; i++) {
      const point = screenPointToGalaxyTarget3D(c,460,310);
      zoomOrbitAtScreenPoint(c,2,460,310);
      const xy = projectPoint3DToScreen(c,...point)!;
      expect(xy[0]).toBeCloseTo(460,1);
      expect(xy[1]).toBeCloseTo(310,1);
      expect(cameraFocalPx(c)/f).toBeCloseTo(1,10);
    }
    expect(start/c.orbitDistance!).toBeGreaterThan(10000);
  });

  it('G4.5 preserves the sampled ACS half-maximum width on a dolly', () => {
    const {camera:c,params:p,obs:o} = scenarioState(512,512,'spiral');
    o.cameraPreset = 'hst_acs';
    const lens = PHYSICAL_CAMERA_PRESETS.hst_acs;
    const pitch = computeCameraPixelScaleArcsec(lens);
    c.zoom = (648000/Math.PI) / (pitch * cameraScalePx(c) / c.zoom *
      (o.distanceMpc*1000/(1+o.redshiftZ)**2/galaxyScale(p)));
    bindCamera(c,p,o);
    const width = () => {
      const theta = renderGrid(p,c,o).pixelScaleArcsec;
      const {radius:r,flux} = bandKernel(lens,.814,theta,32);
      const centre = r*(2*r+2);
      const half = flux[centre]!/2;
      let j = 1;
      while (flux[centre+j]! > half) j++;
      const left = flux[centre+j-1]!;
      return 2*theta*(j-1+(left-half)/(left-flux[centre+j]!));
    };
    const before = width();
    zoomOrbitAtScreenPoint(c,2,256,256);
    const after = width();
    if (process.env.CAMERA_GOLDEN_INPUTS) console.log({pitch,before,after});
    expect(after / before).toBeCloseTo(1,8);
  });

  it('G4.5 scales angular area as 1/N² at fixed pupil, preserves it when moving', () => {
    const {camera:c,params:p,obs:o} = scenarioState(512,512,'spiral');
    o.cameraPreset = 'ideal_space';
    bindCamera(c,p,o);
    const grid = () => renderGrid(p,c,o);
    const initial = grid();
    const lens = {...PHYSICAL_CAMERA_PRESETS.ideal_space,focalLengthM:c.focalLength_mm!/1000};
    expect(computeCameraPixelScaleArcsec(lens)).toBeCloseTo(initial.pixelScaleArcsec,8);
    zoomOrbitAtScreenPoint(c,2,256,256);
    expect(grid().pixelScaleArcsec).toBeCloseTo(initial.pixelScaleArcsec,9);
    const before = computeCameraFRatio(lens);
    lens.focalLengthM *= 2;
    c.focalLength_mm = lens.focalLengthM*1000;
    expect(grid().solidAngleArcsec2 / initial.solidAngleArcsec2).toBeCloseTo((before/computeCameraFRatio(lens))**2,10);
  });

  it('keeps preview visibility independent of render resolution and focal length', () => {
    const {camera:c,params:p,obs:o} = scenarioState(512,512,'spiral');
    o.cameraPreset = 'ideal_space';
    bindCamera(c,p,o);
    const preview = () => renderGrid(p,c,o).sourceArea * displayAreaRatio(p,c,o);
    const reference = preview();
    c.focalLength_mm! *= 4.6;
    c.width *= 2;
    c.height *= 2;
    expect(preview()/reference).toBeCloseTo(1,10);
  });

  it('G4.4 preserves local surface brightness and gives Tolman dimming at fixed rest frequency', () => {
    const {camera:c,params:p,obs:o} = scenarioState(512,512,'spiral');
    bindCamera(c,p,o);
    function brightness(z: number, d: number) {
      o.redshiftZ=z;
      o.distanceMpc=d;
      placeTarget(c,p,o);
      const g = renderGrid(p,c,o);
      return observedFluxScale(d,z)*g.sourceArea/g.solidAngleArcsec2;
    }
    const local = brightness(0,100);
    expect(brightness(0,200)/local).toBeCloseTo(1,10);
    for (const z of [.023,.1,.5,1,2]) expect(brightness(z,cosmos.luminosityDistanceMpc(z))/local).toBeCloseTo((1+z)**-3,10);
  });

  it('gives light met inside the galaxy no redshift, and leaves that eye where it is', () => {
    const inside = scenarioState(512,512);
    expect(inside.camera.mode).toBe('fly');
    expect(inside.obs.redshiftZ).toBeGreaterThan(0);
    expect(seenObs(inside.params,inside.camera,inside.obs).redshiftZ).toBe(0);
    const eye = [...inside.camera.flyPos!];
    Object.assign(inside.obs,{redshiftZ:.5,distanceMpc:cosmos.luminosityDistanceMpc(.5)});
    placeTarget(inside.camera,inside.params,inside.obs);
    expect(inside.camera.flyPos).toEqual(eye);
    const outside = scenarioState(512,512,'spiral');
    bindCamera(outside.camera,outside.params,outside.obs);
    expect(seenObs(outside.params,outside.camera,outside.obs)).toBe(outside.obs);
  });

  it.each(['ideal_space','hst_acs'] as const)('reads v1 and writes a stable physical %s link', device => {
    const state = {...scenarioState(800,600,'spiral'),version:'galaxy-jepa-s0-v5' as const};
    state.obs.cameraPreset=device;
    const old = {...state,camera:{...state.camera,zoom:3,persp:0,autoPersp:true}};
    const first = decodeStateFromHash('#state='+Buffer.from(JSON.stringify(old)).toString('base64url'))!;
    const v = JSON.parse(serializeGalaxyState(first)).camera;
    expect(v.schema).toBe(2);
    expect(v).not.toHaveProperty('fovYDeg');
    expect(v.anchor.kpcPerUnit).toBe(galaxyScale(state.params));
    if (device==='hst_acs') {
      expect(v.focalLength_mm).toBe(1000*PHYSICAL_CAMERA_PRESETS.hst_acs.focalLengthM);
      expect(v.digitalCrop.factor).toBeGreaterThan(0);
    }
    first.camera.digitalZoom=3;
    const restored = decodeStateFromHash(encodeStateToHash(first))!;
    expect(restored.camera.digitalZoom).toBeCloseTo(3);
    expect(cameraScalePx(restored.camera)).toBeCloseTo(cameraScalePx(old.camera),4);
  });
});

const file = process.env.CAMERA_GOLDEN_INPUTS;
const scenes: Record<string,{preset:string;camera:Partial<CameraState> & {persp?:number}}> = file
  ? JSON.parse(readFileSync(file,'utf8')) : {spiral:{preset:'spiral',camera:{zoom:1.05}}};
for (const [id,s] of Object.entries(scenes)) {
  it('G4.8 '+id, () => {
    const old = {...defaultCamera(512,512),...s.camera};
    if (s.camera.persp) Object.assign(old,{orbitDistance:1/s.camera.persp});
    const p = findScenario(s.preset).params;
    const v = migrateCameraV1({...old,orbitDistance:undefined},p,scenarioState(512,512,'spiral').obs);
    const c = resolveCameraGeometry(restoreCamera(v),'native');
    let worst=0;
    for(let i=0;i<100;i++) {
      const xyz = old.panGal.map((x,j)=>x+Math.sin((i+1)*(j+1))*Math.min(1,200/cameraScalePx(old))) as [number,number,number];
      if (old.mode==='fly') {
        const eye=old.flyPos!;
        const r = cameraRotationMatrix(old);
        for(let j=0;j<3;j++) xyz[j]=eye[j]! - 4*r[j+6]! + xyz[j]! - old.panGal[j]!;
      }
      const a=projectPoint3DToScreen(old,...xyz)!;
      const b=projectPoint3DToScreen(c,...xyz)!;
      worst=Math.max(worst,Math.hypot(a[0]-b[0],a[1]-b[1]));
    }
    if (file) console.log(id,worst);
    if (!s.camera.persp) expect(worst).toBeLessThan(.5);
    else expect(c.orbitDistance).toBeCloseTo(1/s.camera.persp,4);
  });
}

describe('film camera v2', () => {
  it('saves the gate and crop with the dolly position, independently of the telescope', () => {
    const {camera,params,obs} = scenarioState(1500,1000,'spiral');
    const v = migrateCameraV1({...camera,orbitDistance:8},params,{...obs,filmDevice:'portra',filmCrop:2});
    expect(v.device).toBe('portra');
    expect(v.sensor).toMatchObject({width_mm:36,height_mm:24});
    expect(v.focalLength_mm).toBe(50);
    expect(v.digitalCrop?.factor).toBe(2);
    const restored = restoreCamera(v);
    expect(restored.orbitDistance).toBeCloseTo(8);
    expect(cameraFocalPx(restored)).toBeCloseTo(1000*100/24);
  });
});


it('preserves off-axis poses, lens and angular sampling across both controller switches',()=>{
  for (const d of [.15,1.6,10,1e5]) {
    const {camera:c,obs,params}=scenarioState(1100,860,'spiral');
    Object.assign(c,{panGal:[.4,-.1,.03],orbitDistance:d,
      inclDeg:d===10 ? 0 : 90.28,azDeg:22.43,paDeg:-32.2});
    bindCamera(c,params,obs);
    const rotation=cameraRotationMatrix(c), eye=cameraEye(c), grid=renderGrid(params,c,obs);
    for (const change of [enterFlyFromOrbit,enterOrbitFromFly]) {
      change(c);
      expect(cameraRotationMatrix(c)).toEqual(rotation);
      cameraEye(c).forEach((x,i)=>expect(x).toBeCloseTo(eye[i]!,10));
      expect(renderGrid(params,c,obs)).toEqual(grid);
    }
  }
});

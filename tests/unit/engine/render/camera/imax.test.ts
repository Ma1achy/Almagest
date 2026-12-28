import {expect,it} from 'vitest';
import {imaxFilms} from '../../../../../data/devices/imax';
import {filmDevice,effectiveSeconds,sample,trackedSeconds} from '../../../../../src/makers/cosmos/galaxy/spectrum/film-device';
import {filmCamera} from '../../../../../src/engine/render/film/camera';
import {filmParameters} from '../../../../../src/engine/render/film/parameters';
import {analyticalHD} from '../../../../../src/engine/render/film/reader';
import {defaultCamera,cameraFocalPx} from '../../../../../src/engine/render/camera/flight/state';
import {migrateCameraV1, instrumentFor} from '../../../../../src/engine/render/camera/state';
import {scenarioState} from '../../run/config/scenario-state';

for (const [mm,h,v] of [[30,99.128,82.512],[40,82.704,66.680],[50,70.299,55.516],[80,47.505,36.416]] as const)
  it('projects the open 15-perf gate at '+mm+' mm',()=>{
    const camera=filmCamera({...defaultCamera(7041,5263),orbitDistance:18},`imax_500t_${mm}`);
    expect(camera.fovYDeg).toBeCloseTo(v,2);
    expect(360/Math.PI*Math.atan(7041/(2*cameraFocalPx(camera)))).toBeCloseTo(h,2);
  });

it('uses the A3X active area, native sampling and a cinema shutter',()=>{
  const {camera,params,obs}=scenarioState(6560,3100,'spiral');
  obs.cameraPreset=undefined;
  obs.surveyPreset='alexa65_rgb';
  const device=instrumentFor(obs);
  expect(device).toMatchObject({detectorType:'cmos_abg',pixelSizeUm:8.25,exposureTimeSec:1/48});
  expect(Math.log2(device.fullWellElectrons/device.readNoiseElectrons)).toBeGreaterThan(14);
  const shot=migrateCameraV1(camera,params,obs);
  expect(shot.sensor.width_mm).toBeCloseTo(54.12);
  expect(shot.sensor.height_mm).toBeCloseTo(25.58);
  expect(shot.focalLength_mm).toBe(50);
});

it('packs Kodak density readings, physical pitch, meter region and support separately',()=>{
  for(const [i,{film:id}] of imaxFilms.entries()){
    const {stock}=filmDevice(id);
    const cfg=filmParameters({id,frame:0,cdPerUnit:1,skyCd:0,seconds:1/48,fNumber:2.8,
      automatic:true,program:'Auto',metering:'spot',tracking:false,crop:1},7041,5263);
    expect(cfg[2]).toBeCloseTo(10);
    expect(cfg[470*4]).toBe(2);
    expect(cfg[467*4]).toBeCloseTo(254);
    // source: Kodak integral Status M readings at log H −1.5
    // source: Double-X H-1-5222 p.3, 6.5 min curve re-traced in 2026, 0.96
    expect(sample(stock.hd,-1.5)).toBeCloseTo([.88,.796,.471,.96][i]!,2);
    expect(cfg[4*(16+112)]).toBeCloseTo(sample(analyticalHD(stock),-1.5),4);
    expect(effectiveSeconds(stock,1/48)).toBeCloseTo(1/48,8);
    expect(effectiveSeconds(stock,20)).toBeCloseTo(i<2?10:20);
    expect(trackedSeconds(id)).toBeGreaterThan(300);
    if(i<3) expect(stock.params.backingOD).toBe(1.2);
  }
  const silver=filmDevice('imax_doublex_50').stock;
  expect(sample(silver.hd,-1)-sample(silver.hd,-2)).toBeCloseTo(.66,1);
  expect(silver.params.rms[0]).toBe(14);
});

it('matches a flat incident receptor to the A3X centre spot and opens time only on a tracked stack',async()=>{
  const {incidentStop,alexaSpot}=await import('../../../../../src/engine/render/camera/meter/imax');
  const scene=new Float32Array(64*64*3);
  const session: Parameters<typeof alexaSpot>[0] = {
    obs: { ...scenarioState(64, 64).obs, stackCount: 1 },
    readback: async () => ({
      width: 64, height: 64, pixelScaleArcsec: 900, planar: scene,
      pixelScaleBasis: 'caller-declared', stage: 'scene', fluxUnit: 'nMgy/px',
    }),
  };
  const meter = () => alexaSpot(session);
  scene.fill(100*900**2/108864e-9);
  const frame=await meter();
  expect(frame.exposureTimeSec).toBe(1/48);
  expect(.05/frame.apertureDiameterM).toBeCloseTo(incidentStop(2000,800,.85,2.8,22));
  for(let c=0;c<3;c++) for(let y=30;y<34;y++) scene.fill(0,c*4096+y*64+30,c*4096+y*64+34);
  expect((await meter()).exposureTimeSec).toBe(1/48);
  session.obs.stackCount=32;
  // source: open gate at 20 fps, 358° shutter
  expect((await meter()).exposureTimeSec).toBe(358/(20*360));
});

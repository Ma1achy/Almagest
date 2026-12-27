import { FIRST_LIGHT_KEYS } from '../../src/kinds/early/settings';
import { WEB_KEYS } from '../../src/kinds/early/web-view';
import {filmCamera} from '../../src/engine/film/camera';
import {filmDevice} from '../../src/engine/film/device';
import {choices} from '../../src/ui/device-picker';
import {createSchema} from '../../src/ui/schema';
import {cameraEye,cameraFocalPx} from '../../src/core/camera';
import {bindCamera,migrateCameraV1,restoreCamera} from '../../src/engine/camera/camera-state';
import {hardware} from '../../src/engine/camera/graph/hardware';
import {expect,it} from 'vitest';
import {compile,currentGraph,graph,library,stageFor} from '../../src/engine/camera/graph/observe';
import {RendererSession,defaultSessionState} from '../../src/session/renderer-session';
import {InputSnapshot} from '../../src/core/input-snapshot';
import {parseGalaxyState,decodeStateFromHash, encodeStateToHash,snapshotViewportState} from '../../src/engine/export';

function session():RendererSession {
  return Object.assign(Object.create(RendererSession.prototype),{lastOpticalView:new InputSnapshot()},defaultSessionState(640,480,'spiral'));
}

for (const device of library) it('lowers and restores '+device.name,()=>{
  const s=session();
  const plan=compile(graph(device));
  plan.install(s);
  expect(plan.passes).toHaveLength(8);
  if ('film' in device) {
    const {body,cine}=filmDevice(device.film);
    expect(s.obs.meteringMode).toBe(cine ? 'spot' : 'centre');
    expect(s.obs.filmSeconds).toBeGreaterThanOrEqual(body.shutterS![0]!);
    expect(s.obs.filmSeconds).toBeLessThanOrEqual(body.shutterS![1]!);
  }
  if ('survey' in device && !device.ideal && !device.press) {
    const legacy=session();
    legacy.obs.viewSurveyMode='mode_a';
    legacy.applySurveyPreset(device.survey);
    expect(JSON.stringify(s.obs)).toBe(JSON.stringify(legacy.obs));
  }
  const {scene}=snapshotViewportState({version:'galaxy-jepa-s0-v4',params:s.params,camera:s.camera,obs:s.obs},null);
  const saved=decodeStateFromHash(encodeStateToHash({...scene,params:s.params,camera:s.camera,obs:scene.obs as typeof s.obs}));
  expect(currentGraph(saved!.obs)).toEqual(graph(device));
});

it('restores the active meter from older film and telescope links',()=>{
  const restore=(obs:object)=>parseGalaxyState(JSON.stringify({obs})).obs;
  const old={meteringMode:'spot_galaxy'};
  expect(restore(old).meteringMode).toBe('spot');
  expect(restore({...old,filmDevice:'portra'}).meteringMode).toBe('centre');
  const film=restore({...old,filmDevice:'portra',filmMeter:'whole'});
  expect(film.meteringMode).toBe('matrix');
  expect(film).not.toHaveProperty('filmMeter');
});

it('reuses the optical frame for metering and development, invalidating on coalesced edits',()=>{
  const s=session();
  const frames:unknown[]=[];
  Object.assign(s,{
    debug:{}, dirty:true, paramsEpoch:1,
    clock:{now:0},
    renderer:{
      isGpuQueueSaturated:()=>false,
      render:(...args:unknown[])=>{
        frames.push(args[9]);
        return {hierarchy:{spawnsThisFrame:0},starfield:{}};
      },
    },
    perfMonitor:{recordRenderedRafFrame:()=>{},notifyIdleTick:()=>{}},
  });
  const first=s.frame(0);
  expect(first).toBeTruthy();
  expect(s.wantsFrame(16)).toBe(false); // The telescope meters the current optical image once.
  s.setObs({meteringMode:'spot'});
  s.frame(20);
  s.setObs({meteringMode:'centre',detectorFrame:77});
  s.frame(40);
  s.setObs({meteringMode:'matrix'});
  s.setCamera({azDeg:s.camera.azDeg+10});
  s.frame(60);
  s.setObs({filmDevice:'instant',filmAutomatic:true,filmProgram:'Auto',filmDevelopmentMin:5});
  const instant=s.frame(80);
  s.setObs({filmDevelopmentMin:10});
  s.frame(5000);
  // Processing a settled frame must not start another adaptation loop.
  expect(s.frame(5020)).toBeNull();
  s.setObs({filmDevelopmentMin:15,filmCrop:1.2});
  s.frame(5040);
  expect(frames).toEqual([null,first,null,null,null,instant,null]);
});

it('checks inputs before committing edits and lowers the direct route',()=>{
  const g=graph(library[0]!);
  const optics=g.nodes[2]!;
  optics.source='Medium';
  expect(()=>compile(g)).toThrow(/Radiance/);
  optics.source='Scene';
  const s=session();
  s.obs.enableLensing=true;
  compile(g).route(s.obs);
  expect(s.obs.enableLensing).toBe(false);
  expect(compile(currentGraph(s.obs)).passes).toHaveLength(7);
  g.nodes[1]!.source='Propagation';
  expect(()=>compile(g)).toThrow();
});

it('keeps presentation after detection and clears it when replacing the device',()=>{
  const s=session();
  for (const d of library) {
    if (!('press' in d && d.press)) continue;
    compile(graph(d)).install(s);
    const nodes=currentGraph(s.obs).nodes;
    expect(nodes.filter(n=>n.presentation).map(n=>n.id)).toEqual(['Processing']);
    expect(nodes.find(n=>n.presentation)?.source).toBe('Medium');
    expect(nodes.find(n=>n.presentation)?.presentation).toHaveLength(4);
    expect(s.obs.stackCount).toBeGreaterThan(1);
    expect(s.obs.bandWavelengthsUm[0]).toBeGreaterThan(s.obs.bandWavelengthsUm[1]);
    expect(s.obs.bandWavelengthsUm[1]).toBeGreaterThan(s.obs.bandWavelengthsUm[2]);
    s.applySurveyPreset(d.survey);
    expect(s.obs.pressProcessing).toBeUndefined();
  }
});

it('leaves the visitor\'s own view and resets the creative look when leaving Cinematic',()=>{
  const s=session();
  Object.assign(s.camera,{mode:'fly',flyPos:[1,2,5],digitalZoom:3,panGal:[1,2,3]});
  Object.assign(s.obs,{autoExposure:true,enableDeepField:false,presentMode:2});
  const select=(name:string)=>compile(graph(library.find(d=>d.name===name)!)).install(s);
  const view=structuredClone(s.camera);
  select('Cinematic');
  expect(s.camera).toMatchObject({mode:'fly',zoom:view.zoom,digitalZoom:3,panGal:[1,2,3]});
  expect(cameraEye(s.camera)).toEqual(cameraEye(view));
  expect(s.obs).toMatchObject({cameraPreset:'ideal_space',exposureProgram:"Auto",
    stackCount:64,enableDeepField:false,presentMode:1,autoExposure:false,
    tonemapMode:'cinematic_asinh'});
  select('Ideal space camera');
  expect(s.obs).toMatchObject({exposureProgram:'Auto',autoExposure:false,meteringMode:'matrix',displayGainMult:1});
  expect(s.obs.tonemapMode).toBeUndefined();
  expect(s.obs.stackCount).toBeUndefined();
  expect(s.obs.exposureTimeSec).toBeUndefined();
  select('Hubble ACS');
  expect(s.obs).toMatchObject({autoExposure:false,meteringMode:'matrix'});
});

it('assigns the 41 inventory controls once and omits merged and retired widgets',()=>{
  const ids=graph(library[0]!).nodes.flatMap(n=>n.controls);
  const budget = ['skyBudgetBytes', 'skyBudgetMs'] as const;
  const added=[...budget,'whiteBalance','whiteKelvin','unlockOptics','zoomLens','gainEPerAdu','farSky',...FIRST_LIGHT_KEYS,...WEB_KEYS,'enableForegroundStars','iso','focalLength_mm','fullWellElectrons','readNoiseElectrons','halphaNarrowbandWeight'];
  const moved=ids.filter(id=>!added.includes(id));
  expect(moved).toHaveLength(41);
  expect(new Set(moved).size).toBe(41);
  for (const key of ['viewSurveyMode','surveyPreset','cameraPreset','enableDetectorNoise','ccdBleed','artefactMode','adaptationTimeSec'])
    expect(ids).not.toContain(key);
  for (const device of library) {
    const keys=graph(device).nodes.flatMap(n=>n.controls);
    for (const key of budget) expect(keys.filter(id => id === key)).toHaveLength(1);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.includes('filmSeconds')).toBe('film' in device);
    expect(keys.includes('exposureTimeSec')).toBe('survey' in device);
  }
});

for (const instrument of Object.keys(hardware) as (keyof typeof hardware)[]) {
  it('opens '+instrument+' with automatic exposure and registered bands',()=>{
    const s=session();
    compile(graph({name:instrument,instrument,survey:s.obs.surveyPreset})).install(s);
    expect(s.obs).toMatchObject({cameraPreset:instrument,bandIds:hardware[instrument],surveyStretch:true});
    expect(s.obs.exposureProgram).toBe('Auto');
    expect(s.obs.exposureTimeSec).toBeUndefined();
  });
}

it('leaves the eye where it is under a film, far, close and in flight, and takes the long lens only from afar',()=>{
  const s=session(), own=filmDevice('portra').lens.focalMm!;
  const plan=compile(graph({name:'AE-1',film:'portra'}));
  const seen=()=>cameraFocalPx(filmCamera(s.camera,'portra'));
  s.camera.orbitDistance=20000;
  const before=cameraFocalPx(s.camera)*(s.camera.digitalZoom ?? 1);
  plan.install(s);
  expect(s.camera.orbitDistance).toBe(20000);
  expect(s.camera.filmFocalMm).toBeGreaterThan(8*own);
  expect(seen()/before).toBeCloseTo(1,9);
  // Close by, its own lens will do.
  Object.assign(s.camera,{mode:'fly',flyPos:[2,3,4],fovYDeg:45,focalLength_mm:undefined,sensorShortMm:undefined});
  plan.install(s);
  expect(s.camera.flyPos).toEqual([2,3,4]);
  expect(s.camera.filmFocalMm).toBeUndefined();
  expect(filmCamera(s.camera,'portra').focalLength_mm).toBe(own);
});

it('replaces JWST filters by the eye\'s, and sees from the same place under the same angle',()=>{
  const s=session();
  s.applySurveyPreset('jwst_feast_rgb');
  bindCamera(s.camera,s.params,s.obs);
  const original=structuredClone(s.camera);
  compile(graph({name:'Human eye',instrument:'human_eye',survey:s.obs.surveyPreset})).install(s);
  expect(s.obs.bandWavelengthsUm.every(w=>w>.4 && w<.7)).toBe(true);
  expect(currentGraph(s.obs).device.name).toBe('Human eye');
  expect(s.customBands).toEqual(s.obs.bandIds);
  expect(s.camera.deviceId).toBe('human_eye');
  expect(cameraEye(s.camera)).toEqual(cameraEye(original));
  expect(cameraFocalPx(s.camera)).toBeCloseTo(cameraFocalPx(original),6);
  const saved=restoreCamera(migrateCameraV1(s.camera,s.params,s.obs));
  expect(saved.orbitDistance).toBeCloseTo(s.camera.orbitDistance!);
  s.customBands[0]='sdss.r';
  s.applySurveyPreset('custom_bands');
  expect(currentGraph(s.obs).device.name).toBe('Custom channels');
});

it('opens the matching hardware recipe and retains explicitly edited channels',()=>{
  const s=session();
  const pick=(id:string)=>{
    const devices=choices(s.obs.surveyPreset,currentGraph(s.obs).device);
    compile(graph(devices.find(d=>'survey' in d && d.instrument===id)!)).install(s);
  };
  pick('jwst_miri');
  expect(s.obs.surveyPreset).toBe('jwst_miri');
  pick('human_eye');
  expect(s.obs.bandIds).toEqual(hardware.human_eye);
  pick('roman_wfi');
  expect(s.obs.surveyPreset).toBe('roman_wfi');
  s.customBands[0]='sdss.r';
  s.applySurveyPreset('custom_bands');
  pick('hst_acs');
  expect(s.obs.bandIds[0]).toBe('sdss.r');
});

it('snapshots the shared age and only declared spread multipliers for history and links',()=>{
  const s=session();
  const overrides={roller:1.2,gaps:0,unknown:99};
  Object.assign(s.obs,{filmDevice:'instant',filmAgeYears:3,filmStorageC:12,filmDefects:overrides});
  const {scene}=snapshotViewportState({version:'galaxy-jepa-s0-v4',params:s.params,camera:s.camera,obs:s.obs},null);
  overrides.roller=2;
  const restored=decodeStateFromHash(encodeStateToHash({...scene,params:s.params,camera:s.camera,obs:scene.obs as typeof s.obs},true));
  expect(restored!.obs).toMatchObject({filmAgeYears:3,filmStorageC:12});
  expect(restored!.obs.filmDefects).toEqual({roller:1.2,gaps:0});
});

it('offers a visit angle only on rotator-equipped devices',()=>{
  const controls=(survey:'lsst_gri'|'hsc_gri'|'kids_gri'|'hst_acs_bvi')=>
    graph({survey,name:survey}).nodes.find(n=>n.id==='Optics')!.controls;
  expect(stageFor.get('rotatorDeg')).toBe('Optics');
  expect(controls('lsst_gri')).toContain('rotatorDeg');
  expect(controls('hsc_gri')).toContain('rotatorDeg');
  expect(controls('kids_gri')).toContain('rotatorDeg');
  expect(controls('hst_acs_bvi')).not.toContain('rotatorDeg');
});

it('has a place for every control: the page builds its panel at once and stops at one without',()=>{
  // The engine behind the panel is a stand-in that answers everything with itself.
  const anything:any=new Proxy(()=>anything,{get:(_,k)=>k===Symbol.toPrimitive?()=>0:k===Symbol.iterator?function*(){}:anything});
  const controls=createSchema(Object.assign(session(),{renderer:anything}),anything);
  const drawn=controls.find(c=>c.id==='drawn');
  expect(drawn?.section).toBe('Display');
  expect(controls.filter(c=>!c.section).map(c=>c.id)).toEqual([]);
});

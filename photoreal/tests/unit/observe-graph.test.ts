import {hardware} from '../../src/graph/hardware';
import {expect,it} from 'vitest';
import {compile,currentGraph,graph,library} from '../../src/graph/observe';
import {RendererSession,defaultSessionState} from '../../src/session/renderer-session';
import {decodeStateFromHash, encodeStateToHash,snapshotViewportState} from '../../src/photometric/export';

function session():RendererSession {
  return Object.assign(Object.create(RendererSession.prototype),defaultSessionState(640,480));
}

for (const device of library) it('lowers and restores '+device.name,()=>{
  const s=session();
  const plan=compile(graph(device));
  plan.install(s);
  expect(plan.passes).toHaveLength(8);
  if ('survey' in device && !device.ideal) {
    const legacy=session();
    legacy.obs.viewSurveyMode='mode_a';
    legacy.applySurveyPreset(device.survey);
    expect(JSON.stringify(s.obs)).toBe(JSON.stringify(legacy.obs));
  }
  const {scene}=snapshotViewportState({version:'galaxy-jepa-s0-v4',params:s.params,camera:s.camera,obs:s.obs},null);
  const saved=decodeStateFromHash(encodeStateToHash({...scene,params:s.params,camera:s.camera,obs:scene.obs as typeof s.obs}));
  expect(currentGraph(saved!.obs)).toEqual(graph(device));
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

it('frames the field and resets the creative look when leaving Cinematic',()=>{
  const s=session();
  Object.assign(s.camera,{mode:'fly',digitalZoom:3,panGal:[1,2,3]});
  Object.assign(s.obs,{autoExposure:true,enableDeepField:false,presentMode:2});
  const select=(name:string)=>compile(graph(library.find(d=>d.name===name)!)).install(s);
  select('Cinematic');
  expect(s.camera).toMatchObject({mode:'orbit',zoom:0.68,digitalZoom:1,panGal:[0,0,0]});
  expect(s.obs).toMatchObject({cameraPreset:'ideal_space',exposureProgram:"Auto",
    stackCount:64,enableDeepField:true,deepFieldDensity:0.35,presentMode:1,autoExposure:false,
    tonemapMode:'cinematic_asinh'});
  select('Ideal space camera');
  expect(s.obs.tonemapMode).toBeUndefined();
  expect(s.obs.stackCount).toBeUndefined();
  expect(s.obs.exposureTimeSec).toBeUndefined();
});

it('assigns the 36 inventory controls once and omits merged and retired widgets',()=>{
  const ids=graph(library[0]!).nodes.flatMap(n=>n.controls);
  const added=['iso','focalLength_mm','fullWellElectrons','readNoiseElectrons','halphaNarrowbandWeight'];
  const moved=ids.filter(id=>!added.includes(id));
  expect(moved).toHaveLength(36);
  expect(new Set(moved).size).toBe(36);
  for (const key of ['viewSurveyMode','surveyPreset','cameraPreset','enableDetectorNoise','ccdBleed','artefactMode'])
    expect(ids).not.toContain(key);
  for (const device of library) {
    const keys=graph(device).nodes.flatMap(n=>n.controls);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.includes('filmSeconds')).toBe('film' in device);
    expect(keys.includes('exposureTimeSec')).toBe('survey' in device);
  }
});

for (const instrument of Object.keys(hardware) as (keyof typeof hardware)[]) {
  it('opens '+instrument+' with its fixed plan and registered bands',()=>{
    const s=session();
    compile(graph({name:instrument,instrument,survey:s.obs.surveyPreset})).install(s);
    expect(s.obs).toMatchObject({cameraPreset:instrument,bandIds:hardware[instrument],surveyStretch:true});
    expect(s.obs.exposureProgram).toBeUndefined();
    expect(s.obs.exposureTimeSec).toBeUndefined();
  });
}

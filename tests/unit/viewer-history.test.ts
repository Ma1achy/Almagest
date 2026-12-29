import { expect, test } from 'vitest';
import { encodeStateToHash } from '../../src/photometric/export';
import type { PersistentGalaxyState } from '../../src/photometric/types';
import { MERGER_DEFAULT_MTIME } from '../../src/photometric/sim/merger-sim';
import { migration, readLink } from '../../src/ui/history';

test('legacy stage and bleed migrate only when their replacement is absent', () => {
  const legacy = {
    version: 'galaxy-jepa-s0-v3', params: {mStage: 2.35}, camera: {},
    obs: {enableSaturationBleed: true, spikeStrength: .8, starRings: .4, displayPsfSigmaPx: .5},
  } as unknown as PersistentGalaxyState;
  const decode = () => readLink(encodeStateToHash(legacy))!;
  expect(decode().params).toMatchObject({mStage: 2.35, mTime: MERGER_DEFAULT_MTIME});
  expect(decode().obs).toMatchObject({...legacy.obs, ccdBleed: 1});
  legacy.params.mTime = 0;
  legacy.obs.ccdBleed = 0;
  expect(decode()).toMatchObject(legacy);
  expect(migration).toMatchObject({starRings: null, spikeMode: null, spikeStrength: null, displayPsfSigmaPx: null});
  expect(readLink('#state=invalid')).toBeNull();
});

test('legacy permalink round-trips through the graph without resetting capture overrides', () => {
  const old = {
    version:'galaxy-jepa-s0-v4', params:{}, camera:{},
    controls:{instrumentPreset:'hst_acs',linearCanonical:false,lambdaReadout:1.5,
      enableSaturationBleed:true,ccdBleed:0,artefactMode:'ghost'},
    obs:{enableDetectorNoise:false,exposureTimeSec:123,freezeDetectorNoise:false,stackCount:7},
  } as unknown as PersistentGalaxyState;
  const restored=readLink(encodeStateToHash(old))!;
  expect(restored.obs).toMatchObject({cameraPreset:'hst_acs',surveyPreset:'custom_lambda',
    presentMode:1,ccdBleed:0,artefactMode:'ghost',exposureTimeSec:123,stackCount:7,freezeDetectorNoise:false});
  expect(restored.obs).not.toHaveProperty('enableDetectorNoise');
  expect(restored.obs.bandWavelengthsUm[1]).toBe(1.5);
  delete restored.controls;
  const saved=readLink(encodeStateToHash(restored,true))!;
  expect(saved.version).toBe('galaxy-jepa-s0-v5');
  expect(saved.obs).toEqual(restored.obs);
});

test('legacy survey shortcuts expand only missing bands and preserve custom assignments',()=>{
  const decode=(controls:Record<string,string>)=>readLink(encodeStateToHash({
    version:'galaxy-jepa-s0-v4',params:{},camera:{},obs:{},controls,
  } as unknown as PersistentGalaxyState))!;
  const sdss=decode({viewSurveyMode:'sdss'});
  expect(sdss.obs.surveyPreset).toBe('sdss_opt');
  const [r,g,b]=sdss.obs.bandIds;
  const custom=decode({surveyPreset:'custom_bands',bandR:b,bandG:g,bandB:r});
  expect(custom.obs.bandIds).toEqual([b,g,r]);
  expect(readLink(encodeStateToHash(custom,true))!.obs.bandWavelengthsUm)
    .toEqual([...sdss.obs.bandWavelengthsUm].reverse());
});

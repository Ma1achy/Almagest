import { expect, it } from 'vitest';
import { InputSnapshot } from '../../../src/core/input-snapshot';
import { RendererSession, defaultSessionState } from '../../../src/session/renderer-session';

function session(): RendererSession {
  return Object.assign(Object.create(RendererSession.prototype), { lastOpticalView: new InputSnapshot() }, defaultSessionState(640, 480, 'spiral'));
}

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

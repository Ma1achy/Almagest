import type { PhysicalCameraConfig } from '../../../run/config/camera';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';

// source: STScI ACS/WFC3 IHB, JWST NIRCam/MIRI, Spitzer IRAC, ARRI ALEXA 65 (s)
export function exposureLimits(c: PhysicalCameraConfig) {
  const t = c.timing ?? {};
  const eye = c.detectorType === 'retina';
  const frame = t.frameSec ?? .001;
  const min = t.minSec ?? frame;
  const max = t.maxSec ?? Math.max(frame, c.exposureTimeSec);
  const overhead = t.overheadSec ?? frame;
  return {min,max,frame,overhead,eye,programmable:!!t.programmable,maxStack:t.maxStack ?? 4096,
    allowed:t.allowedSec ?? [],forbidden:t.forbiddenSec ?? 0};
}

export function shutter(c:PhysicalCameraConfig, seconds:number) {
  const {min,max,frame,programmable,allowed,forbidden}=exposureLimits(c);
  if (programmable) return Math.min(max,Math.max(min,seconds));
  if (allowed.length) return allowed.reduce((a,b)=>Math.abs(seconds-b)<Math.abs(seconds-a)?b:a);
  const ticks=Math.min(Math.floor(max/frame+1e-8),Math.round(seconds/frame));
  if (forbidden && Math.abs(ticks*frame-forbidden)<.01) return Math.max(min,(ticks-1)*frame);
  return Math.max(min,ticks*frame);
}

export function meterResponse(ae:Float32Array, co:Float32Array, c:PhysicalCameraConfig, obs:ObsState) {
  const limits=exposureLimits(c);
  const seconds=co[41]!;
  const well=co[19] || 65535;
  for(let b=0;b<3;b++) {
    ae[16+b]=co[16+b]!*co[25]!/(seconds*well);
    ae[20+b]=co[20+b]!/(seconds*well);
  }
  const skyRate=Math.min(co[20]!,co[21]!,co[22]!)/seconds;
  const skyLimited=10*(co[23]!**2+co[26]!**2/12)/Math.max(1e-12,skyRate);
  ae[19]=limits.forbidden;
  ae.set([0,0,0,0,0,0,0,0].map((_,i)=>limits.allowed[i] ?? 0),28);
  ae[23]=limits.eye ? 1 : Math.min(256,limits.maxStack);
  ae[24]=limits.frame;
  ae[25]=limits.overhead;
  ae[26]=obs.exposureTimeSec ?? Math.max(c.exposureTimeSec,skyLimited);
  ae[27]=obs.stackCount ?? c.stackCount;
}

import type {PhysicalCameraConfig} from '../camera-optics';
import type {ObsState} from '../types';

// Full-frame sampling intervals, seconds. STScI ACS IHB §8.2, JWST
// NIRCam Detector Readout Patterns and MIRI Detector Readout Overview.
// Where the catalogue lacks electronics timing, use a tracked exposure
// model bounded by the registered visit, not a claim of flight support.
export function exposureLimits(c: PhysicalCameraConfig) {
  const id = c.presetId;
  const eye = id === 'human_eye';
  // ARRI Rental ALEXA 65, open gate 20–60 fps, 5–358 degree shutter.
  if (id==='alexa65') return {min:5/(360*60),max:358/(360*20),frame:1/(3600*60),
    overhead:0,eye:false,programmable:true,maxStack:4096};
  const programmable = id === 'ideal_space';
  // STScI Phase II instructions §10.2 (ACS), WFC3 IHB §6.7 (UVIS).
  const uvis=id==='hst_wfc3_uvis';
  const hst=id==='hst_acs' || uvis;
  const frame = hst ? .1 : id.startsWith('jwst_nircam') ? 10.737 : id === 'jwst_miri' ? 2.775 : .001;
  const min = eye ? .01 : hst ? .5 : id==='spitzer_irac' ? .4 : frame;
  const max = eye ? .2 : programmable || hst ? 3600 : id==='spitzer_irac' ? 400 : Math.max(frame,c.exposureTimeSec);
  const overhead = uvis ? 96 : hst ? 100 : frame;
  return {min,max,frame,overhead,eye,programmable,maxStack:eye ? 1 : 4096};
}

export function shutter(c:PhysicalCameraConfig, seconds:number) {
  const {min,max,frame,programmable}=exposureLimits(c);
  if (programmable) return Math.min(max,Math.max(min,seconds));
  // Spitzer Observer's Manual, IRAC full-array frame times (cold mission).
  if (c.presetId==='spitzer_irac') {
    return [.4,2,6,12,30,100,200,400].reduce((a,b)=>Math.abs(seconds-b)<Math.abs(seconds-a)?b:a);
  }
  const ticks=Math.min(Math.floor(max/frame+1e-8),Math.round(seconds/frame));
  if (c.presetId==='hst_wfc3_uvis' && ticks===6) return .5;
  return Math.max(min,ticks*frame);
}

// Convert post-PSF nMgy/render pixel to native well fractions per second.
// Sky includes dark current and the unmodelled column inside the near cut.
export function meterResponse(ae:Float32Array, co:Float32Array, c:PhysicalCameraConfig, obs:ObsState) {
  const limits=exposureLimits(c);
  const seconds=co[41]!;
  const well=co[19] || 65535; // count target only for event detectors
  for(let b=0;b<3;b++) {
    ae[16+b]=co[16+b]!*co[25]!/(seconds*well);
    ae[20+b]=co[20+b]!/(seconds*well);
  }
  // Aim for sky variance >= 10 times the variance of a read.
  const skyRate=Math.min(co[20]!,co[21]!,co[22]!)/seconds;
  const skyLimited=10*(co[23]!**2+co[26]!**2/12)/Math.max(1e-12,skyRate);
  ae[19]=c.presetId==='hst_wfc3_uvis' ? 1 : c.presetId==='spitzer_irac' ? 2 : 0;
  ae[23]=limits.eye ? 1 : Math.min(256,limits.maxStack);
  ae[24]=limits.frame;
  ae[25]=limits.overhead;
  ae[26]=Math.max(c.exposureTimeSec,skyLimited);
  ae[27]=obs.stackCount ?? c.stackCount;
}

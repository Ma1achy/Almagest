import { readFileSync } from 'node:fs';
import { compact, encode } from './artifacts.mjs';
import { help, schema } from './forms.mjs';

const version=JSON.parse(readFileSync(new URL('../../package.json',import.meta.url))).version;
export const localBuild='local '+version;
const next={doctor:['status','frame','dump','lod'],status:['doctor','why-late','frame'],dump:['gen','survey'],survey:['doctor','dump'],look:['pixel','frame'],frame:['lod','record'],watch:['stats'],record:['read','stamp'],stats:['diff'],open:['doctor','status','state'],help:['doctor','open']};
const weight={error:0,warning:1,info:2};
export function findingsOf(value) {
  const findings=Array.isArray(value?.findings)?[...value.findings]:[];
  const frame=value?.frame?.ground ? value.frame : value;
  const ground=frame?.ground ?? frame?.numbers ?? frame;
  function report(severity,text,value,next) { findings.push({severity,text,value,next}); }
  if (ground?.late>0) report('warning',ground.coarser===undefined ? ground.late+' things late.' : ground.late+' ground patches late. Worst shortfall is '+ground.coarser+' levels.',ground.late,'lod ground');
  if (ground?.faults?.refused) report('error',ground.faults.refused+' ground pages refused.',ground.faults.refused,'lod ground');
  if (ground?.faults?.taken) report('warning',ground.faults.taken+' visible ground pages displaced.',ground.faults.taken,'lod ground');
  if (frame?.queue?.failed) report('error',frame.queue.failed+' maker jobs failed.',frame.queue.failed,'why-late');
  if (frame?.errors?.length) report('error',frame.errors.length+' engine errors. First was '+frame.errors[0],frame.errors.length,'frame');
  const bad=value?.nonFinite ?? value?.numbers?.nonFinite;
  if (bad>0) report('error',bad+' non-finite values.',bad,'frame');
  if (value?.volumePending) report('warning','The volume was still building at capture.',1,'look --settled');
  return findings.sort((a,b)=>weight[a.severity]-weight[b.severity] || Math.abs(Number(b.value)||0)-Math.abs(Number(a.value)||0));
}
export function failure(argv,error,at={}) {
  const status=error?.status ?? 1, message=error?.message ?? String(error);
  return {ok:false,what:argv[0] ?? 'help',at:location(at),units:{},summary:{status},data:null,
    findings:[{severity:'error',text:message,value:status,next:'help'}],pictures:[],next:['help'],asked:argv,error:message,...error?.kind && {kind:error.kind},status};
}
export async function engineFailure(argv,error,engine) {
  let at;
  try { at=await engine?.context?.(); } catch { at={build:engine?.info?.build ?? localBuild}; }
  const result=failure(argv,error,at);
  if (engine?.on) result.at.settings={...result.at.settings,on:engine.on};
  return result;
}
function location(at={}) {
  return {address:null,frame:null,moment:null,build:localBuild,settings:{},...at};
}
export async function answerFor(ask,argv,engine,register,provided,progress) {
  const {name,flags,args}=ask;
  const special=flags.schema || name==='help';
  const value=flags.schema ? schema(name==='help' && args.length ? args[0] : name) : name==='help' ? help(args[0]) :
    provided!==undefined ? provided : await engine.run(ask,progress) ?? null;
  const at=location(await engine?.context?.());
  const on=engine?.on;
  if (on) at.settings={...at.settings,on};
  const structured=value!==null && ['hunt','shots','pixel','bench','proof','dump','survey','doctor','watch','record','diff','look','sheet','stats','compare','see','hand','faults'].includes(name) && typeof value==='object' && !Array.isArray(value) && !special;
  const findings=special ? [] : findingsOf(value);
  const numbers=Object.entries(value?.counts ?? value?.numbers ?? (typeof value==='object' && !Array.isArray(value) ? value ?? {} : {})).filter(([,n])=>typeof n==='number' && Number.isFinite(n));
  const summary=structured && value?.summary ? {...value.summary} : Array.isArray(value) ? {count:value.length} :
    typeof value==='number' && Number.isFinite(value) ? {value} : Object.fromEntries(numbers.slice(0,6));
  const units={...unitsFor(name),...structured && value?.units};
  if (name==='dump' && value?.scene) {
    at.address=args[0]+' '+value.scene;
    at.frame='site';
  }
  if (findings.length || name==='doctor') summary.findings=findings.length;
  const full=structured ? {...value} : value;
  if (structured) { delete full.findings; delete full.summary; delete full.pictures; }
  const details=structured && (flags.out && ['proof','doctor','survey','record','watch','stats','diff'].includes(name) || findings.length>12)
    ? {at,units,summary:{...summary},findings} : undefined;
  const packed=await compact(special ? {name:'schema',flags:{}} : ask,full,register,details);
  const pictures=packed.pictures ?? value?.pictures ?? (value?.out?.endsWith?.('.png') ? [{file:value.out,legend:value.colours ?? value.unit ?? name}] : []);
  const failed=structured && (value?.failed || name==='proof' && summary.fails>0);
  const result={ok:!failed || name==='doctor',what:name,at,units,summary,data:packed.data,findings:findings.slice(0,12),pictures,
    next:[...new Set([...findings.slice(0,3).map(f=>f.next),...next[name] ?? ['doctor']])],asked:argv,on};
  if (findings.length>12) result.summary.findingsOmitted=findings.length-12;
  if (failed) Object.assign(result,{status:4,error:value.error ? value.error : name==='proof' ? 'Proof failed. See the evidence in rows' : 'Condition met: '+flags['fail-if']});
  if (!structured && !flags.schema && !(name==='read' && value?.base64!==undefined)) result.result=packed.data;
  return JSON.parse(encode(result));
}

function unitsFor(name) {
  switch (name) {
    case 'state': case 'frame': case 'doctor': case 'lod': return {frameMs:'ms',cpuMs:'ms',liveBytes:'bytes',late:'pages',coarser:'levels'};
    case 'status': return {chipBytes:'bytes',writtenBytes:'bytes',allocatedRowBytes:'bytes',workerBytes:'bytes',chipLedgerBytes:'bytes',rayMs:'ms',longestMs:'ms',settledMs:'ms',referenceWm2Sr:'W/(m^2*sr)'};
    case 'where': case 'go': case 'orbit': case 'walk': return {seconds:'s',heightM:'m',latitudeDeg:'degrees',longitudeDeg:'degrees',unitPc:'pc'};
    case 'find': return {distancePc:'pc',radiusM:'m',dateS:'s',cover:'share'};
    case 'hunt': return {checked:'candidates',seedsDone:'seeds',distancePc:'pc',radiusM:'m',massKg:'kg',temperatureK:'K',hostK:'K',ringInnerM:'m',ringOuterM:'m',discScaleKpc:'kpc',tiltDeg:'deg',beforeSun:'r-band Suns',afterSun:'r-band Suns',changeSun:'r-band Suns',worstRatio:'density ratio',atMpc:'Mpc',widthMpc:'Mpc'};
    case 'pixel': return {x:'px',y:'px',distanceM:'m',depthM:'m',sent:'RGB code values',heldBack:'RGB code values',screenRgb8:'RGB8',differenceRgb8:'RGB code values'};
    case 'physics': return {seconds:'s',positionM:'m',accelerationMps2:'m/s²',heightM:'m',gravityMps2:'m/s²'};
    case 'look': return {width:'px',height:'px',seconds:'s',bandWavelengthsUm:'µm'};
    case 'near': return {distanceM:'m'};
    case 'buffer': case 'texture': return {bytes:'bytes',width:'px',height:'px'};
    default: return {};
  }
}

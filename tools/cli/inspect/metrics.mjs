import { readFileSync } from 'node:fs';
import { parse, usage } from '../../../src/ui/verbs.mjs';
import { byMaker, intervals } from '../profile/index.mjs';
import { pictures } from './compare.mjs';

function collect(value,name,out) {
  if (typeof value==='number') out[name]=value;
  else if (typeof value==='boolean') out[name]=Number(value);
  else if (value && typeof value==='object') {
    for (const [key,v] of Object.entries(value)) collect(v,name?name+'.'+key:key,out);
  }
}
export function frameNumbers(frame) {
  const {record,jobs,errors,compiling,...numbers}=frame;
  const out={errors:errors?.length ?? 0};
  collect(numbers,'',out);
  if (compiling) out.compiling=compiling.length;
  if (record) {
    const {passes,compiles,index,at,...counts}=record;
    collect(counts,'draw',out);
    for (const {name,durationMs} of intervals(passes)) if (durationMs!=null) {
      const key='pass.'+name+'.ms';
      out[key]=(out[key] ?? 0)+durationMs;
    }
  }
  if (jobs) for (const [maker,group] of Object.entries(byMaker(jobs))) {
    if (!group.timed) delete group.workerMs;
    collect(group,'maker.'+maker,out);
  }
  return out;
}
const unitOf=key=>/ms$/i.test(key) || /\.(gpuPasses|cpuStages)\./.test(key) ? 'ms'
  : key==='exposure.luminance' ? 'cd/m²' : /bytes/i.test(key) ? 'bytes' : /seconds$/i.test(key) ? 's' : /fps/i.test(key) ? 'frames/s' : 'count or ratio';

export async function recordFrames(host,flags) {
  const count=Number(flags.n ?? 1);
  const frames=[];
  if (host.sample) frames.push(...await host.sample(count));
  else {
    for (let i=0;i<count;i++) frames.push({index:i,frame:await host.run(parse(['frame']))});
  }
  const metrics=new Set(), selected=flags.fields?.split(',');
  const rows=frames.map(({index,frame})=>{
    const values=frameNumbers(frame);
    const row=Object.fromEntries(Object.entries(values).filter(([key])=>!selected || selected.includes(key)));
    Object.keys(row).forEach(key=>metrics.add(key));
    return {index,values:row};
  });
  if (selected?.some(k=>!metrics.has(k))) usage('Unknown metric. Read frame or run watch without --fields');
  return {kind:'metrics',source:host.sample?'drawn frames':'state observations without a frame tap',
    units:Object.fromEntries([...metrics].map(k=>[k,unitOf(k)])),rows,summary:{samples:rows.length,metrics:metrics.size}};
}

export function readRecordings(args) {
  return analyse(args.map(file=>JSON.parse(readFileSync(file,'utf8'))));
}
export async function analyse(inputs) {
  return pictures(({median})=>{
    const sets=inputs.map(input=>{
      const recording=input?.data ?? input;
      if (recording?.kind!=='metrics' || !recording.rows?.length || recording.omitted) usage('Use the full recording file returned by record');
      const keys=new Set(recording.rows.flatMap(r=>Object.keys(r.values)));
      return Object.fromEntries([...keys].map(key=>{
        const valid=recording.rows.filter(r=>Number.isFinite(r.values[key]));
        const values=valid.map(r=>r.values[key]), middle=median(values);
        const worst=valid.reduce((a,b)=>(/fps/i.test(key) ? a.values[key]<b.values[key] : a.values[key]>b.values[key]) ? a : b,valid[0]);
        return [key,{n:values.length,median:middle,deviation:median(values.map(v=>Math.abs(v-middle))),
          worst:worst?.values[key],frame:worst?.index,also:worst?.values,nonFinite:recording.rows.filter(r=>key in r.values && !Number.isFinite(r.values[key])).length}];
      }));
    });
    const [a,b]=sets;
    const [firstUnits,secondUnits]=inputs.map(input=>input.units ?? input.data?.units ?? {});
    const units={...firstUnits,...secondUnits};
    const findings=[];
    for (const [index,set] of sets.entries()) for (const [key,v] of Object.entries(set)) if (v.nonFinite) {
      const label=sets.length===1 ? key : key+' in the '+(index?'second':'first')+' run';
      findings.push({severity:'error',text:label+' has '+v.nonFinite+' non-finite readings.',value:v.nonFinite,next:'watch'});
    }
    if (!b) return {metrics:a,units,findings,summary:{metrics:Object.keys(a).length}};
    const rows=[...new Set([...Object.keys(a),...Object.keys(b)])].map(key=>{
      const first=a[key],second=b[key];
      if (!first || !second) return {key,changed:true,missing:first?'second':'first'};
      if (firstUnits[key]!==secondUnits[key]) usage('Match the units for '+key);
      if (!first.n || !second.n) return {key,changed:true,missing:first.n?'second':'first'};
      const delta=second.median-first.median;
      const noise=first.deviation+second.deviation;
      return {key,before:first.median,after:second.median,delta,noise,changed:Math.abs(delta)>noise};
    });
    const changed=rows.filter(r=>r.changed);
    for (const r of changed) findings.push({severity:'info',text:r.missing?r.key+' is absent in the '+r.missing+' run.':
      r.key+' moved by '+r.delta+' beyond the sum of median absolute deviations ('+r.noise+').',value:r.delta ?? 1,next:'stats'});
    return {rows,units,findings,summary:{metrics:rows.length,changed:changed.length}};
  });
}

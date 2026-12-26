import { writeFileSync } from 'node:fs';
import { setTimeout as sampleFor } from 'node:timers/promises';
import { parse, usage } from '../../src/ui/verbs.mjs';

export function functionsOf(profile) {
  const nodes = new Map(profile.nodes.map(n=>[n.id,n])), parent = new Map(), time = new Map();
  for (const n of profile.nodes) for (const id of n.children ?? []) parent.set(id,n.id);
  profile.samples?.forEach((id,i)=>time.set(id,(time.get(id) ?? 0) + profile.timeDeltas[i]/1000));
  return [...time].map(([id,selfMs])=>{
    const f = nodes.get(id).callFrame;
    return {name:f.functionName || '(anonymous)', url:f.url, line:f.lineNumber+1, selfMs, caller:nodes.get(parent.get(id))?.callFrame.functionName};
  }).sort((a,b)=>b.selfMs-a.selfMs);
}
export function profileTimes(profile) {
  const totals = Object.create(null);
  for (const {url,name,line,caller,selfMs} of functionsOf(profile)) {
    const path = url?.replace(/^http:\/\/127\.0\.0\.1:\d+/, '') ?? '';
    const key = [path,line,name,caller].join(' ');
    totals[key] = (totals[key] ?? 0)+selfMs;
  }
  return {selfMs:totals};
}
export function heapCollections(events) {
  let bytes = null;
  for (const e of events) {
    if (!['MajorGC','MinorGC'].includes(e.name)) continue;
    const {usedHeapSizeBefore,usedHeapSizeAfter} = e.args ?? {};
    if (Number.isFinite(usedHeapSizeBefore-usedHeapSizeAfter))
      bytes = (bytes ?? 0) + usedHeapSizeBefore-usedHeapSizeAfter;
  }
  return bytes;
}
export function byMaker(jobs) {
  const totals = Object.create(null);
  for (const {maker,workerMs,elapsedMs} of jobs) {
    const group = totals[maker] ??= {jobs:0,elapsedMs:0,workerMs:0,timed:0};
    group.jobs++;
    group.elapsedMs += elapsedMs;
    if (Number.isFinite(workerMs)) { group.workerMs += workerMs; group.timed++; }
  }
  return totals;
}
export function intervals(passes) {
  let end;
  return passes.map(p=>{
    if (!p.ok) { end = undefined; return {name:p.name}; }
    const gap = end === undefined ? undefined : Number(p.begin-end)/1e6;
    end = end === undefined || end < p.end ? p.end : end;
    return {name:p.name,durationMs:Number(p.end-p.begin)/1e6, gapBeforeMs:gap === undefined ? null : Math.max(0,gap)};
  });
}
export async function profile(page,{args:[mode,...args],flags},execute,ready) {
  const start = performance.now();
  if (mode === 'cpu') {
    const client = await page.context().newCDPSession(page);
    try {
      const before = await client.send('Runtime.getHeapUsage'), since = await page.evaluate(()=>performance.now());
      const events = [];
      client.on('Tracing.dataCollected', ({value})=>events.push(...value.filter(e=>e.name==='MajorGC'||e.name==='MinorGC')));
      const complete = new Promise(resolve=>client.once('Tracing.tracingComplete',resolve));
      await client.send('Tracing.start',{categories:'devtools.timeline,v8',transferMode:'ReportEvents'});
      await client.send('Profiler.enable');
      await client.send('Profiler.start');
      await sampleFor(Number(flags.seconds ?? 5)*1000);
      const {profile} = await client.send('Profiler.stop');
      await client.send('Tracing.end');
      await complete;
      const after = await client.send('Runtime.getHeapUsage'), functions = functionsOf(profile);
      const marks = await page.evaluate(since=>{
        const {longTasks,jobs} = globalThis.deviceRecord;
        return {longTasks:longTasks.filter(t=>t.startMs>=since),jobs:jobs.filter(j=>j.startMs>=since)};
      },since);
      const out = flags.out ?? 'almagest.cpuprofile';
      writeFileSync(out,JSON.stringify(profile));
      return {out, durationMs:(profile.endTime-profile.startTime)/1000, functions:functions.slice(0,30), functionsOmitted:Math.max(0,functions.length-30),
        gcMs:functions.filter(f=>f.name==='(garbage collector)').reduce((sum,f)=>sum+f.selfMs,0),
        heapBeforeBytes:before.usedSize,heapAfterBytes:after.usedSize,collectedBytes:heapCollections(events),makers:byMaker(marks.jobs),...marks};
    } finally { await client.detach(); }
  }
  if (!['frame','load'].includes(mode)) usage('Try profile cpu, frame or load PLACE');
  const since = await page.evaluate(()=>performance.now());
  if (mode === 'load' && args.length) await execute(parse(['go',...args]));
  else await page.evaluate(()=>window.__interface.digicam.engine.session.markDirty());
  await ready(flags);
  const details = await page.evaluate(async since => {
    const {account} = await import('/src/app/measure/timeline.ts');
    const {frame,jobs} = globalThis.deviceRecord;
    return {frame,jobs:jobs.filter(j=>j.startMs>=since),account:frame && account([frame]),navigation:performance.getEntriesByType('navigation').map(e=>e.toJSON())};
  },since);
  const result = {mode,passes:details.frame && intervals(details.frame.passes),makers:byMaker(details.jobs),elapsedMs:performance.now()-start,...details, state:await execute(parse(['frame']))};
  if (flags.out) writeFileSync(flags.out,JSON.stringify(result,(_,v)=>typeof v === 'bigint' ? String(v) : v));
  return result;
}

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

export async function sampleFrames(count) {
  const e=window.__interface.digicam.engine, s=e.session, rec=globalThis.deviceRecord;
  const original=s.frame, frames=[];
  let job=rec.jobs.length;
  const {frameInfo}=await import('/src/ui/inspect-frame.ts');
  const {environmentOf}=await import('/src/ui/commands.ts');
  const env=environmentOf(window.__interface.digicam);
  const paused=s.scriptedRafActive, pause=rec.pause;
  rec.pause=false;
  const records=new Map(), exposure=[];
  let exposureError;
  const start=performance.now();
  try {
    s.frame=function(...args) {
      const result=original.apply(this,args);
      const record=rec.frame;
      if (record) records.set(record.index,record);
      if (result && !result.held && !result.preparing && frames.length<count) {
        const current=rec.tapIndex;
        const frame={...frameInfo(e,env),telemetry:result,jobs:rec.jobs.slice(job),
          ownerBytes:Object.fromEntries(rec.tap.owners),compiling:[...rec.pending.keys()]};
        const row={index:current,frame:structuredClone(frame)};
        frames.push(row);
        if (s.obs.exposureProgram && s.renderer.resources.autoExpStateBuf)
          exposure.push(s.renderer.readExposurePlan().then(([seconds,fNumber,luminance,iso,count])=>{
            row.frame.exposure={seconds,fNumber,luminance,iso,count};
          }).catch(error=>{exposureError=error;}));
        job=rec.jobs.length;
      }
      return result;
    };
    s.scriptedRafActive=false;
    while (frames.length<count) {
      if (!s.renderer.ready) throw Error('Renderer stopped during recording');
      if (performance.now()-start>180000) throw Error('Recording did not finish within 180 seconds. Inspect frame');
      s.markDirty();
      await new Promise(requestAnimationFrame);
    }
    s.scriptedRafActive=true;
    await Promise.all(exposure);
    if (exposureError) throw exposureError;
    for (const r of await rec.tap.finish()) records.set(r.index,r);
    for (const row of frames) row.frame.record=records.get(row.index);
    return frames;
  } finally {
    s.frame=original;
    s.scriptedRafActive=paused;
    rec.pause=pause;
  }
}

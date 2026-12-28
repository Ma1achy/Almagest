import { readFileSync, existsSync, unlinkSync } from 'node:fs';
import { expect,it } from 'vitest';
import { analyse, frameNumbers, recordFrames } from '../../../../../tools/cli/inspect/metrics.mjs';
import { describeLook, describePixels, sheet } from '../../../../../tools/cli/inspect/evidence.mjs';
import { answerFor } from '../../../../../tools/cli/answer.mjs';
import { parse } from '../../../../../src/ui/verbs.mjs';
import { sampleGrid } from '../../../../../src/ui/field/sample-grid.dev';
import { readPng, writePng } from '../../../../../tools/studies/drawn/files';
import { linear,LUMA } from '../../../../../src/app/measure/capture/picture.dev';
import { start } from '../../../../../tools/cli/session/driver.mjs';

const file='.measurement-'+process.pid, discard=paths=>{for (const path of paths) if (existsSync(path)) unlinkSync(path);};
it('detects a planted frame spike and a shift beyond the measured noise',async()=>{
  const readings=async values=>recordFrames({sample:async()=>values.map((frameMs,index)=>({index,frame:{telemetry:{frameMs},ground:{late:index}}}))},{n:'5'});
  const a=await readings([4,5,6,15,4]), b=await readings([9,10,11,14,9]);
  const stats=await analyse([a]);
  expect(stats.metrics['telemetry.frameMs']).toMatchObject({median:5,worst:15,frame:3,also:{'ground.late':3}});
  expect((await analyse([a,b])).summary.changed).toBe(1);
  expect((await analyse([a,a])).summary.changed).toBe(0);
  const broken=await readings([NaN,NaN,NaN,NaN,NaN]);
  expect((await analyse([a,broken])).findings[0].text).toContain('5 non-finite');
  broken.units['telemetry.frameMs']='s';
  await expect(analyse([a,broken])).rejects.toThrow('Match the units');
  const frame=frameNumbers({jobs:[{maker:'tree',workerMs:2,elapsedMs:3}],record:{passes:[{name:'tree',ok:true,begin:0n,end:1000000n}]}});
  expect(frame).toMatchObject({'maker.tree.workerMs':2,'pass.tree.ms':1});
});
it('spots a black region, clipped white pixel, unexplained edge and change since the previous picture',()=>{
  const image={width:2,height:2,data:new Uint8ClampedArray(16)}, previous=structuredClone(image);
  image.data.fill(255,0,3);
  const regions={columns:1,rows:1,samples:[{thing:'moon',level:3}]};
  const result=describePixels(image,previous,regions,{linear,LUMA});
  expect(result.summary).toEqual({black:3,burnt:1,pixels:4,strongest:255});
  expect(result.cells[0]).toMatchObject({level:3,changed:1,stops:-2});
  expect(result.marks.some(m=>m.delta===255)).toBe(true);
  const scaled=describePixels(image,previous,regions,{linear,LUMA:LUMA.map(w=>w*2)});
  expect(scaled.cells[0].stops).toBe(-2);
  const invalid=structuredClone(image);
  invalid.data[1]=0;
  const mask=describePixels(invalid,null,regions,{linear,LUMA},'invalid');
  expect(mask.summary.nonFinite).toBe(1);
  expect(mask.marks).toContainEqual(expect.objectContaining({label:'Non-finite light',x:0,y:0}));
  const png=file+'.png',out=file+'.html';
  writePng(png,2,2,Uint8Array.from(image.data.filter((_,i)=>i%4!==3)));
  return describeLook({out:png,colours:'Grey',regions},{},{}).then(answer=>{
    try {
      expect(answer.pictures).toHaveLength(2);
      expect(readFileSync(answer.pictures[1].file,'utf8')).toContain('<text');
      expect(sheet([png,png],out).summary.panels).toBe(2);
      expect(readFileSync(out,'utf8')).toContain('data:image/png;base64');
    } finally {discard([png,out,answer.pictures[1].file]);}
  });
});
it('makes the picture from exactly the data exported as JSON, CSV and little endian floats',async()=>{
  const result=sampleGrid({units:{x:'m'},coordinateUnit:'m',radius:1,source:'test',read:([x])=>({x})},{region:'line',grid:'3'});
  const paths=[];
  try {
    for (const format of ['csv','json','f32','png']) {
      const out=file+'.'+format, words=['dump','world','--as',format,'--out',out];
      paths.push(out);
      const reply=await answerFor(parse(words),words,{run:()=>result});
      if (format==='png') {
        paths.push(reply.data.numbers.file);
        expect([...readPng(out).data]).toEqual([0,0,0,128,128,128,255,255,255]);
        expect(JSON.parse(readFileSync(reply.data.numbers.file)).rows).toEqual(result.rows);
      }
      if (format==='csv') expect(readFileSync(out,'utf8')).toBe('"x"\n"-1"\n"0"\n"1"\n');
      if (format==='json') expect(JSON.parse(readFileSync(out)).rows).toEqual(result.rows);
      if (format==='f32') {
        expect(readFileSync(out).readFloatLE(8)).toBe(1);
        const ask=parse(['read','--file',out,'--offset','4','--count','4']);
        const host=await start(ask);
        const part=await host.run(ask);
        expect(Buffer.from(part.base64,'base64').readFloatLE()).toBe(0);
        expect(part.next).toBe(8);
        await host.close();
      }
    }
  } finally {discard(paths);}
});
it('keeps full findings and the build in saved diagnostic reports when the reply is shortened',async()=>{
  const out=file+'-doctor.json';
  const words=['doctor','--out',out];
  try {
    const findings=Array.from({length:16},(_,i)=>({text:'invalid radius '+i,value:i,severity:'error',next:'dump bodies here'}));
    const answer=await answerFor(parse(words),words,{run:()=>({findings}),context:()=>({build:'fixture'})});
    const saved=JSON.parse(readFileSync(out));
    expect(answer.summary.findingsOmitted).toBe(4);
    expect(saved.findings).toHaveLength(16);
    expect(saved.at.build).toBe('fixture');
    expect(saved.summary.findings).toBe(16);
  } finally {discard([out]);}
});

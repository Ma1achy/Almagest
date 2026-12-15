// Run from photoreal under gpulock.sh on a timestamp-capable GPU.
// Run this same script with the original source, then with the candidate:
//   node tools/perf/film.mjs baseline DIRECTORY
//   node tools/perf/film.mjs after DIRECTORY
// Keep the binary references until comparison has completed.
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const [mode,dir]=process.argv.slice(2);
if (!dir || !['baseline','after'].includes(mode)) throw Error('Expected baseline|after DIRECTORY');
const bundle=await build({stdin:{contents:`export {FilmPass} from './src/photometric/film/pass';
  export {filmDevice} from './src/photometric/film/device';`,resolveDir:process.cwd()},bundle:true,write:false,
  loader:{'.wgsl':'text'},globalName:'filmModule'});
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-webgpu','--use-angle=metal','--ignore-gpu-blocklist']});
try {
  const page=await browser.newPage();
  page.on('console',m=>console.log(m.text()));
  await page.route('http://localhost/',r=>r.fulfill({contentType:'text/html',body:'<body/>'}));
  await page.goto('http://localhost/');
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  const stocks=Object.keys(JSON.parse(readFileSync('tests/unit/film-presets.golden.json')));
  const presets=stocks.length;
  const batches=[];
  for(let i=0;i<presets;i+=8)batches.push(stocks.slice(i,i+8));
  for(const id of ['portra','cinestill','trix','instant'])batches.push(Array(8).fill(id));
  const {rows,adapter,warmup}=await page.evaluate(async()=>{
    const adapter=await navigator.gpu.requestAdapter();
    if(!adapter?.features.has('timestamp-query'))throw Error('Hardware timestamp queries required');
    const d=await adapter.requestDevice({requiredFeatures:['timestamp-query']});
    const T=GPUTextureUsage,B=GPUBufferUsage;
    const querySet=d.createQuerySet({type:'timestamp',count:64});
    const resolve=d.createBuffer({size:768,usage:B.QUERY_RESOLVE|B.COPY_SRC});
    const staging=d.createBuffer({size:768,usage:B.COPY_DST|B.MAP_READ});
    const names=new Map();
    const create=d.createComputePipeline.bind(d);
    d.createComputePipeline=desc=>{
      const pipe=create(desc);
      names.set(pipe,desc.compute.entryPoint);
      return pipe;
    };
    const createAsync=d.createComputePipelineAsync.bind(d);
    d.createComputePipelineAsync=async desc=>{
      const pipe=await createAsync(desc);
      names.set(pipe,desc.compute.entryPoint);
      return pipe;
    };
    const compileStart=performance.now();
    await filmModule.FilmPass.warmup?.(d,'rgba8unorm');
    const warmup=performance.now()-compileStart;
    function fixture(w,h){
      const size=[w,h];
      const scene=d.createTexture({size,format:'rgba32float',usage:T.COPY_DST|T.COPY_SRC});
      const target=d.createTexture({size,format:'rgba8unorm',usage:T.RENDER_ATTACHMENT|T.COPY_SRC});
      const pixels=new Float32Array(w*h*4);
      for(let i=0;i<pixels.length;i++) pixels[i]=(i%997===0?500:1)*(i%149)/149*(i%w)/w;
      d.queue.writeTexture({texture:scene},pixels,{bytesPerRow:w*16},size);
      const film=new filmModule.FilmPass(d,w,h,target.format);
      function encode(enc,id,tracking=false,automatic=false,exposure=0,seconds=1/60){
        film.encode(enc,scene,target.createView(),{id,seconds,fNumber:filmModule.filmDevice(id).lens.fRange[0],frame:42,
          exposure,automatic,program:'Auto',tracking,crop:w===320?(tracking?12:4):1,cdPerUnit:1,skyCd:.001});
      }
      return {encode,target,change(i){
        d.queue.writeTexture({texture:scene},Float32Array.of(i,1,2,1),{},[1,1]);
      },destroy(){film.destroy();scene.destroy();target.destroy()}};
    }
    window.diff=async ids=>{
      d.pushErrorScope('validation');
      // Crops 4 and 12 exercise sensor pitches close to the larger
      // benchmark views. Include repeated inputs and single-pixel edits.
      const f=fixture(320,211);
      const size=320*211*4;
      const out=d.createBuffer({size:size*ids.length,usage:B.COPY_DST|B.MAP_READ});
      for(const [i,id] of ids.entries()){
        const enc=d.createCommandEncoder();
        const sequence=ids.every(v=>v===id);
        if(sequence && i===2) f.change(6000);
        f.encode(enc,id,sequence ? i>=5 : i%2===0,sequence && i>=6,sequence && i>=3 ? 1 : 0,sequence && i===4 ? 2 : 1/60);
        enc.copyTextureToBuffer({texture:f.target},{buffer:out,offset:i*size,bytesPerRow:1280},[320,211]);
        d.queue.submit([enc.finish()]);
      }
      await out.mapAsync(GPUMapMode.READ);
      const bytes=new Uint8Array(out.getMappedRange());
      let s='';
      for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
      out.destroy();f.destroy();
      const err=await d.popErrorScope();
      if(err)throw Error(err.message);
      return btoa(s);
    };
    const rows=[];
    for(const [w,h] of [[1280,860],[3840,2160]]){
      d.pushErrorScope('validation');
      const start=performance.now();
      const f=fixture(w,h);
      for(const id of ['portra','cinestill','trix','instant']){
        const samples=[];
        for(let i=0;i<16;i++){
          let enc=d.createCommandEncoder();
          const labels=[];
          const stamp=name=>{
            const index=2*labels.length;
            labels.push(name);
            return {querySet,beginningOfPassWriteIndex:index,endOfPassWriteIndex:index+1};
          };
          // Split dispatches for individual timestamps. Also time the original
          // unsplit command stream from first compute to final fragment.
          const timed=Object.create(enc);
          for(const method of ['copyTextureToBuffer','copyBufferToBuffer','clearBuffer'])timed[method]=enc[method].bind(enc);
          timed.beginComputePass=()=>{
            if(!split)return enc.beginComputePass({timestampWrites:stamp('compute')});
            let p;
            return {
              setPipeline(pipe){p=enc.beginComputePass({timestampWrites:stamp(names.get(pipe))});p.setPipeline(pipe)},
              setBindGroup(...args){p.setBindGroup(...args)},
              dispatchWorkgroupsIndirect(...args){p.dispatchWorkgroupsIndirect(...args);p.end()},
              dispatchWorkgroups(...args){p.dispatchWorkgroups(...args);p.end()},end(){}
            };
          };
          // Metal can start vertex processing before compute finishes.
          // Fence the split run so its scan timestamp isolates the draw.
          let draw;
          timed.beginRenderPass=desc=>{
            if(!split)return enc.beginRenderPass({...desc,timestampWrites:stamp('scan')});
            const commands=[];
            draw=()=>{
              const pass=enc.beginRenderPass({...desc,timestampWrites:stamp('scan')});
              for(const command of commands)command(pass);
              pass.end();
            };
            return {
              setPipeline:p=>commands.push(pass=>pass.setPipeline(p)),
              setBindGroup:(...a)=>commands.push(pass=>pass.setBindGroup(...a)),
              draw:(...a)=>commands.push(pass=>pass.draw(...a)),end(){}
            };
          };
          // Switch, three isolated samples, three moving frames, three
          // repeats, three Auto samples, then three fresh grain fields.
          if(i<=6 || i>=10)f.change(i);
          const split=(i>=1&&i<=3)||i>=10;
          const before=performance.now();
          f.encode(timed,id,false,i>=10&&i<13,Math.max(0,i-12));
          enc.resolveQuerySet(querySet,0,labels.length*2,resolve,0);
          if(split){
            d.queue.submit([enc.finish()]);
            await d.queue.onSubmittedWorkDone();
            enc=d.createCommandEncoder();
            draw();
            enc.resolveQuerySet(querySet,2*labels.length-2,2,resolve,512);
            enc.copyBufferToBuffer(resolve,0,staging,0,512);
            enc.copyBufferToBuffer(resolve,512,staging,16*(labels.length-1),16);
          } else {
            enc.copyBufferToBuffer(resolve,0,staging,0,512);
          }
          d.queue.submit([enc.finish()]);
          await staging.mapAsync(GPUMapMode.READ);
          const wall=performance.now()-before;
          const t=new BigInt64Array(staging.getMappedRange());
          const result=Object.fromEntries(labels.map((n,j)=>[n,Number(t[j*2+1]-t[j*2])/1e6]));
          result.total=Number(t[labels.length*2-1]-t[0])/1e6;
          result.wall=wall;
          if(!i)result.first=performance.now()-start;
          samples.push(result);
          staging.unmap();
        }
        const err=await d.popErrorScope();
        if(err)throw Error(err.message);
        d.pushErrorScope('validation');
        const median=(key,at)=>samples.slice(at,at+3).map(s=>s[key]).sort((a,b)=>a-b)[1];
        const passes=Object.keys(samples[1]).filter(k=>!['wall','total'].includes(k));
        const row={size:w+'×'+h,id,...Object.fromEntries(passes.map(k=>[k,median(k,1)])),
          grain_field:median('grain_field',13),autoMeter:median('meter',10),
          total:median('total',4),wall:median('wall',4),repeat:median('total',7),repeatWall:median('wall',7),
          switch:samples[0].wall,first:id==='portra'?samples[0].first:null};
        console.log(JSON.stringify(row));
        rows.push(row);
      }
      await d.popErrorScope();
      f.destroy();
    }
    return {rows,warmup,adapter:adapter.info.vendor+' '+adapter.info.architecture};
  });
  const keys=[...new Set(rows.flatMap(Object.keys))];
  const table=[['ms',...rows.map(r=>r.size+' '+r.id)],Array(rows.length+1).fill('---'),
    ...keys.slice(2).map(k=>[k,...rows.map(r=>r[k]?.toFixed(3)??'–')])];
  writeFileSync(join(dir,mode+'.md'),'# Film '+mode+'\n\nChrome '+browser.version()+' '+adapter+
    '. Background warmup '+warmup.toFixed(1)+' ms. Synthetic HDR, manual 1/60 wide open, untracked. Median of 3 GPU timestamps per isolated dispatch and 3 unsplit changing frames (total). Total covers compute through scan. Wall includes upload, input copy, submission and fence. Repeat is the median of three unchanged frames. Grain is measured on fresh seeds. Scan is isolated with a queue fence. autoMeter is a separate Auto run. Switch is wall time through readback on first use of each stock. First includes fixture creation and upload.\n\n'+table.map(r=>'| '+r.join(' | ')+' |').join('\n')+'\n');
  let changed=0,max=0,count=0;
  for(const [i,batch] of batches.entries()){
    const bytes=Buffer.from(await page.evaluate(ids=>window.diff(ids),batch),'base64');
    const file=join(dir,'reference-'+i+'.bin');
    if(mode==='baseline')writeFileSync(file,bytes);
    else {
      const ref=readFileSync(file);
      if(ref.length!==bytes.length)throw Error('Reference dimensions changed');
      for(let j=0;j<bytes.length;j++){
        const delta=Math.abs(ref[j]-bytes[j]);
        if(delta)changed++;
        max=Math.max(delta,max);
        count++;
      }
    }
  }
  console.log({presets,frames:batches.flat().length,count,changed,max});
  if(changed)process.exitCode=1;
} finally {await browser.close()}

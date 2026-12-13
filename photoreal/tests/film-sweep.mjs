// Start npm run dev, then node tests/film-sweep.mjs [chromium webkit metal].
// FILM_URL overrides the server. FILM_OUT retains the canvas PNGs.
import {chromium,webkit,devices} from 'playwright';
import {PNG} from 'playwright-core/lib/utilsBundle';
import {mkdir,readFile,writeFile} from 'node:fs/promises';

const data=async path=>JSON.parse(await readFile(new URL('../data/'+path,import.meta.url),'utf8'));
const imax=await data('parts/imax.json');
const expected=[
  ...(await data('devices/film.json')).map(d=>d.id),'cinestill_print',
  ...Object.keys(await data('parts/catalogue.json')).filter(id=>!id.startsWith('instax_')),
  ...['500t','250d','50d','doublex'].flatMap(stock=>
    Object.keys(imax.lenses).map(mm=>`imax_${stock}_${mm}`)),
];

function measure(bytes) {
  const {data,width,height}=PNG.sync.read(bytes);
  const n=width*height, sum=[0,0,0], squares=[0,0,0], counts=new Map();
  // Average away grain, then reject smooth sky with only lens falloff.
  // Use local curvature so the subject can be anywhere in the mobile crop.
  const block=Math.floor(Math.min(width,height)/64);
  const columns=Math.floor(width/block), rows=Math.floor(height/block);
  const cells=new Float64Array(rows*columns*3);
  let peak=0, colour=0;
  for(let i=0;i<data.length;i+=4){
    const rgb=data.readUIntBE(i,3);
    const count=(counts.get(rgb)??0)+1;
    counts.set(rgb,count);
    if(count>peak){peak=count; colour=rgb;}
    const x=Math.floor((i/4%width)/block), y=Math.floor(i/4/width/block);
    for(let c=0;c<3;c++){
      if(x<columns && y<rows)cells[3*(y*columns+x)+c]+=data[i+c];
      sum[c]+=data[i+c];
      squares[c]+=data[i+c]**2;
    }
  }
  const sigma=sum.map((v,c)=>Math.sqrt(Math.max(0,squares[c]/n-(v/n)**2)));
  let detail=0;
  for(let y=0;y<rows;y++)for(let x=1;x<columns-1;x++)for(let c=0;c<3;c++){
    const k=3*(y*columns+x)+c;
    detail=Math.max(detail,Math.abs(2*cells[k]-cells[k-3]-cells[k+3])/(block*block));
  }
  return {sigma,detail,colour:'#'+colour.toString(16).padStart(6,'0'),peak:peak/n,
    blank:Math.max(...sigma)<1 || peak/n>.98};
}

async function sweep(name){
  const phone=name==='webkit';
  const browser=await (phone?webkit:chromium).launch(phone?{}:{
    ...(name==='metal'?{channel:'chrome'}:{executablePath:process.env.CHROMIUM_PATH}),
    args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--use-angle=metal']});
  try{
    const page=await browser.newPage(phone?devices['iPhone 13']:{viewport:{width:800,height:600}});
    page.on('pageerror',e=>{console.error(e);process.exitCode=1});
    page.on('console',m=>{if(['warning','error'].includes(m.type()))console.error(m.text().slice(0,400))});
    await page.goto(process.env.FILM_URL??'http://127.0.0.1:5178');
    await page.waitForFunction(()=>window.__galaxyViewer?.getState().lastTelemetry,null,{timeout:120000});
    console.log(name,await page.evaluate(async()=>{
      const adapter=await navigator.gpu.requestAdapter();
      if(!adapter || adapter.info?.isFallbackAdapter)throw Error('Hardware WebGPU required');
      return [adapter.info?.vendor,adapter.info?.architecture,window.__galaxyViewer.getState().camera.orbitDistance];
    }));
    // Keep a live reference to the same Vite module used by the renderer.
    const diagnostics=await page.evaluateHandle(()=>import('/src/photometric/gpu/context.ts'));
    // Keep all controls mounted and preserve the actual viewport layout.
    await page.addStyleTag({content:'body *:not(#galaxy-canvas){visibility:hidden!important} #galaxy-canvas{visibility:visible!important}'});
    const click=label=>page.getByRole('button',{name:label,exact:true,includeHidden:true}).evaluate(b=>b.click());
    await click('Observe');
    await click('Browse library');
    const names=await page.locator('.og-table button').evaluateAll(rows=>rows.filter(b=>['Film','Instant'].includes(b.querySelector('small').textContent)).map(b=>b.querySelector('b').textContent));
    console.log(names.length);
    await page.locator('dialog.observe .og-header button').first().evaluate(b=>b.click());
    const initial=await page.evaluate(()=>window.__galaxyViewer.getState().camera.orbitDistance);
    for(const view of ['default','close']){
      if(view==='close'){
        await click('Navigate');
        await page.evaluate(()=>window.__galaxyViewer.setCamera({orbitDistance:18}));
        await click('Observe');
      }
      const ids=new Set();
      for(const label of names){
        if(view==='default')await page.evaluate(orbitDistance=>window.__galaxyViewer.setCamera({orbitDistance}),initial);
        await click('Browse library');
        await page.locator('.og-table button').evaluateAll((rows,label)=>rows.find(b=>b.querySelector('b').textContent===label).click(),label);
        const id=await page.evaluate(()=>window.__galaxyViewer.getState().obs.filmDevice);
        const lenses=id.startsWith('imax_');
        if(lenses)await click('Optics');
        for(const mm of lenses?await page.locator('#field-imaxLens option').evaluateAll(os=>os.map(o=>o.value)):[null]){
          if(mm)await page.locator('#field-imaxLens').evaluate((s,value)=>{s.value=value;s.dispatchEvent(new Event('change',{bubbles:true}))},mm);
          const film=mm?id.slice(0,-2)+mm:id;
          if(!film||ids.has(film))throw Error(label);
          ids.add(film);
          await page.evaluate(async film=>{
            // FilmPass resets adaptation on stock change. Fence the new
            // render after backpressure has cleared, then allow presentation.
            await window.__galaxyRenderer.waitForGpuIdle();
            for(let i=0;i<4;i++)await new Promise(requestAnimationFrame);
            await window.__galaxyRenderer.waitForGpuIdle();
            if(window.__galaxyViewer.getState().obs.filmDevice!==film)throw Error(film);
          },film);
          // Locator screenshots pad the offscreen portion of the iPhone canvas.
          const clip=await page.locator('#galaxy-canvas').boundingBox();
          const bytes=await page.screenshot({clip,scale:'css'});
          // Density is GPU-only in normal rendering, outside sanitise().
          const count=await diagnostics.evaluate(async context=>{
            const {data}=await window.__galaxyRenderer.readFilmTap();
            if(!data.every(Number.isFinite))throw Error('Non-finite film density');
            return context.nonFiniteCount;
          });
          if(count!==0)throw Error(`${name} ${view} ${film}: non-finite count ${count}`);
          const stats=measure(bytes);
          console.log(JSON.stringify({name,view,film,...stats}));
          if(stats.blank || stats.detail<10)process.exitCode=1;
          if(process.env.FILM_OUT){
            const dir=process.env.FILM_OUT+'/'+name+'/'+view;
            await mkdir(dir,{recursive:true});
            await writeFile(dir+'/'+film+'.png',bytes);
          }
        }
      }
      for(const id of expected)if(!ids.has(id))throw Error('Missing film '+id);
    }
  }finally{await browser.close()}
}
for(const device of process.argv.length>2?process.argv.slice(2):['chromium','webkit','metal'])await sweep(device);

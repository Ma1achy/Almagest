// Run under realism_loop.golden.gpu_lock. The charts feed calibrated
// radiance directly into the same FilmPass as the interactive renderer.
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { freePort } from './free-port.mjs';

const out = process.argv[2];
const server = await createServer({configFile:false,envFile:false,server:{host:'127.0.0.1',port: await freePort(), strictPort: true}});
await server.listen();
const browser = await chromium.launch({channel:'chrome',args:['--enable-unsafe-webgpu','--use-angle=metal','--ignore-gpu-blocklist']});
try {
  const page = await browser.newPage();
  page.on('console', msg => console.log(msg.text().slice(0,500)));
  await page.route('**/chart.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}));
  await page.goto(server.resolvedUrls.local[0]+'chart.html');
  await page.exposeFunction('save', (name,url) => writeFileSync(join(out,name+'.png'),Buffer.from(url.split(',')[1],'base64')));
  await page.exposeFunction('flat', (id,raw)=>writeFileSync(join(out,id+'.f32'),Buffer.from(raw,'base64')));
  const results = await page.evaluate(async ({plates,chart,imax}) => {
    const {FilmPass} = await import('/src/photometric/film/pass.ts');
    const {filmDevice,sample} = await import('/src/photometric/film/device.ts');
    const device = await (await navigator.gpu.requestAdapter()).requestDevice();
    const errors=[];
    device.onuncapturederror = e=>{errors.push(e.error.message);console.error(e.error.message)};
    const bench = (w,h) => {
      const canvas = document.createElement('canvas');
      canvas.width=w; canvas.height=h;
      const ctx=canvas.getContext('webgpu');
      ctx.configure({device,format:'rgba8unorm'});
      const pass=new FilmPass(device,w,h,'rgba8unorm');
      const scene=device.createTexture({size:[w,h],format:'rgba32float',usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.COPY_SRC});
      const data=new Float32Array(w*h*4);
      const read=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
      async function run(patch,tap,name) {
        device.queue.writeTexture({texture:scene},data,{bytesPerRow:w*16},[w,h]);
        const enc=device.createCommandEncoder();
        pass.encode(enc,scene,ctx.getCurrentTexture().createView(),{
          id:'portra',cdPerUnit:1,skyCd:0,seconds:1,fNumber:1.8,automatic:false,
          tracking:true,crop:1,frame:714,...patch,
        });
        if(tap && tap!=='scan') enc.copyBufferToBuffer(pass[tap],0,read,0,pass[tap].size);
        device.queue.submit([enc.finish()]);
        if(name) await window.save(name,canvas.toDataURL());
        if(tap==='scan') {
          const copy=document.createElement('canvas');
          copy.width=w; copy.height=h;
          const ctx=copy.getContext('2d');
          ctx.drawImage(canvas,0,0);
          return ctx.getImageData(0,0,w,h).data;
        }
        if(tap) {
          await read.mapAsync(GPUMapMode.READ);
          const result=new Float32Array(read.getMappedRange().slice(0,pass[tap].size));
          read.unmap();
          return result;
        }
      }
      return {run,data};
    };
    const w=512,h=512;
    const {run,data}=bench(w,h);
    const metrics={};
    if(imax) {
      const {measureImax}=await import('/tools/imax-metrics.mjs');
      const result=await measureImax({run,data,filmDevice,sample,w,h});
      if(errors.length) throw Error(errors[0]);
      return result;
    }
    if(chart) {
      const {layerBasis,stockOptions}=await import('/src/photometric/film/device.ts');
      const {default:sed}=await import('/src/photometric/default_sed_v2.json');
      const grid=chart.nm.map(n=>n/1000);
      const swatch=bench(384,256);
      const output={};
      for(const id of ['portra','cinestill','cinestill_print','trix','ektar','instant','portra_lab','ektar_lab','turquoise_lab','purple_lab','metropolis_lab',...Object.values(stockOptions)]) {
        const {stock,lens}=filmDevice(id);
        const response=[0,1,2].map(c=>layerBasis(stock,c,grid,0).weights);
        const integrate=(rho,spd)=>response.map(row=>row.reduce((s,w,i)=>s+w*rho[i]*spd[i],0));
        if(id==='aerochrome_1443'){
          const {star_cont,wavelength_um}=sed.scrubber;
          const star=star_cont[3].at(-1);
          metrics.ir=response.map((w,c)=>{
            const layer=layerBasis(stock,c,wavelength_um,0);
            return {nm:layer.restUm*1000,old:layer.weights.reduce((s,v,i)=>s+v*star[i],0),
              above700:w.slice(400).reduce((s,v)=>s+v,0)/w.reduce((s,v)=>s+v,0)};
          });
          metrics.landscape=[chart.leaf,chart.sky].map(rho=>integrate(rho,chart.day));
        }
        const renders=async (spd,ev=0,perm=[0,1,2],target=chart.patches)=>{
          const h=target.map(rho=>integrate(rho,spd).map(x=>x*.65*12.5/stock.params.iso/.18*2**ev));
          const fNumber=Math.max(4,lens.fRange[0]);
          const gain=4*fNumber**2/(Math.PI*lens.transmission);
          for(let y=0;y<256;y++)for(let x=0;x<384;x++){
            const i=(y>>6)*6+(x>>6);
            for(let c=0;c<3;c++) swatch.data[4*(y*384+x)+c]=gain*h[i][perm[c]];
          }
          const scan=await swatch.run({id,fNumber,crop:2,seconds:.01,cdPerUnit:100},'scan');
          const patches=h.slice(0,24).map((_,i)=>{
            const mean=[0,0,0];
            for(let y=16;y<48;y++) for(let x=16;x<48;x++)for(let c=0;c<3;c++)
              mean[c]+=scan[4*((64*Math.floor(i/6)+y)*384+64*(i%6)+x)+c]/1024;
            return mean;
          });
          return {patches,h};
        };
        output[id]=await renders(chart.day);
        if(id==='portra'){
          // Synthetic negatives share the grey intercept, spectrum,
          // base, reader and exposure. Vary only the straight-line slope.
          const original=stock.hd;
          const grey=Math.log10(8.125/stock.params.iso);
          const wedge=Array.from({length:24},(_,i)=>chart.nm.map(()=>.18*2**(i%6-2)));
          metrics.gamma={};
          try {
            for(const gamma of [.6,1.2,2.4]){
              stock.hd=Array.from({length:257},(_,i)=>{
                const x=i/32-5;
                return [x,...original[0].slice(1).map(d=>d+Math.max(0,.65+gamma*(x-grey)))];
              });
              metrics.gamma[gamma]=(await renders(chart.day,0,[0,1,2],wedge)).patches.slice(6,12);
            }
          } finally { stock.hd=original; }
        }
        if(id==='aerochrome_1443'){
          const landscape=Array.from({length:24},(_,i)=>i%6<3 ? chart.leaf : chart.sky);
          metrics.falseColour=await renders(chart.day,0,[0,1,2],landscape);
        }
        if(id==='ektar' || id==='ektar_lab'){
          output[id+'Minus']=await renders(chart.day,-2);
          output[id+'Plus']=await renders(chart.day,2);
        }
        if(id==='portra_lab'){
          output.labMinus=await renders(chart.day,-2);
          output.labPlus=await renders(chart.day,2);
          output.labTungsten=await renders(chart.tungsten);
        }
        if(id==='portra'){
          output.minus=await renders(chart.day,-2);
          output.plus=await renders(chart.day,2);
          output.tungsten=await renders(chart.tungsten);
        }
        if(id==='turquoise'){
          for(const order of ['021','102','120','201','210'])
            output[order]=await renders(chart.day,0,[...order].map(Number));
        }
      }
      metrics.charts=output;
      if(errors.length) throw Error(errors[0]);
      return metrics;
    }
    const grey=128;
    data.fill(grey);
    metrics.tv=[...await run({automatic:true,seconds:1/128},'meter')];
    metrics.auto=[...await run({id:'instant',automatic:true},'meter')];
    data.fill(.0002);
    metrics.low=[...await run({automatic:true},'meter')];
    data.fill(1);
    const flat=await run({fNumber:16},'scratch');
    metrics.cosError=0;
    for(let i=0;i<w*h;i++){
      const r2=((i%w+.5-256)**2+(Math.floor(i/w)+.5-256)**2)*(24/w)**2;
      metrics.cosError=Math.max(metrics.cosError,Math.abs(flat[i*4]*(1+r2/2500)**2-1));
    }
    for(let i=0;i<w*h;i++){
      const r2=((i%w+.5-256)**2+(Math.floor(i/w)+.5-256)**2)*(24/w)**2;
      data.fill((1+r2/2500)**(-1.5),4*i,4*i+3);
    }
    const flux=await run({fNumber:16,perPixelFlux:true},'scratch');
    metrics.gridError=flux.reduce((m,v,i)=>Math.max(m,Math.abs(v-flat[i])),0);
    const mid=4*(256*w+256);
    data.fill(0);
    data.fill(1,mid,mid+3);
    metrics.mtf=[];
    for(const fNumber of [1.8,4,8,16]){
      const signal=await run({fNumber,crop:24e3/w/4},'scratch');
      let sum=0,cos=0;
      for(let i=0;i<w*h;i++){
        sum+=signal[i*4+1];
        cos+=signal[i*4+1]*Math.cos(2*Math.PI*30*.004*(i%w-256));
      }
      metrics.mtf.push(cos/sum);
    }
    const q=Math.PI/4*.83/1.8**2;
    const speed=Math.SQRT2/800;
    const pitch=6;
    const crop=24000/w/pitch;
    // Subtract matched grain. The blue and green returns can both sit
    // below the toe in darkness, so also test colour on a uniform sky
    // exposed to a tenth of the speed point.
    async function haloProfile(background) {
      data.fill(background/q);
      const fog=await run({id:'cinestill',crop},'density');
      data.fill((background+speed*1e5)/q,mid,mid+3);
      const ring=await run({id:'cinestill',crop},'density');
      const radial=Array.from({length:80},()=>[0,0,0,0,0]);
      let sum=0;
      for(let i=0;i<w*h;i++){
        const returned=ring[i*4+3]-fog[i*4+3];
        sum+=returned;
        const row=radial[Math.round(Math.hypot(i%w-256,Math.floor(i/w)-256))];
        if(!row) continue;
        for(let c=0;c<3;c++) row[c]+=ring[i*4+c]-fog[i*4+c];
        row[3]+=returned;
        row[4]++;
      }
      // Locate the return in linear illuminance. A maximum of developed
      // density confounds grain, direct PSF, toe and the reflected light.
      // Still test the developed colour at that same physical radius.
      const profile=radial.map(([r,g,b,light,n],i)=>[i*pitch,r/n,g/n,b/n,light/n]);
      // The Fresnel return inside the lens cone can be brighter than the
      // off-axis ring. Critical radius locates the steep rising edge, while
      // the finite emulsion and pixel aperture shift the maximum outwards.
      const {base}=filmDevice('cinestill').stock;
      const cone=2000*base.mm/(2*1.8*base.index);
      const outside=profile.filter(row=>row[0]>cone);
      const peak=outside.reduce((best,row)=>row[4]>best[4]?row:best);
      const knee=outside.find(row=>row[4]>=.5*peak[4]);
      metrics[background?'ringPeakOverSky':'ringPeak']=peak;
      if(!background) {
        metrics.returnProfile=profile;
        metrics.returnFraction=sum/(speed*1e5);
        // Integrate the projected red response over this finite square.
        // A grazing ray can leave the 3.072 mm crop before returning.
        const {projectKernels}=await import('/src/photometric/film/halation.ts');
        const {out}=projectKernels(filmDevice('cinestill').stock);
        const extent=w*pitch/2;
        metrics.expectedReturn=out[0][3].reduce((s,m,i)=>{
          const fraction=2*i<=extent ? 1 : Math.max(0,1-4*Math.acos(extent/(2*i))/Math.PI);
          return s+m*fraction;
        },0);
      }
      return knee;
    }
    metrics.ring=await haloProfile(0);
    metrics.ringOverSky=await haloProfile(.1*speed);
    metrics.reciprocity=[];
    for (const [i,t] of [2,50,1200].entries()) {
      // Compare patches in the straight section with a 1/100 s reference.
      const densities=[];
      for (const [seconds,rate] of [[.01,100],[t,10**(-i)]]) {
        data.fill(.02*rate/q);
        const patch=await run({id:'trix',crop,seconds},'density');
        let total=0;
        for(let j=0;j<w*h;j++) total+=patch[j*4];
        densities.push(total/(w*h));
      }
      metrics.reciprocity.push(densities[1]-densities[0]);
    }
    metrics.grain={};
    metrics.wedge={};
    for(const id of ['trix','portra','portra_160','ektar','cinestill','gold_200','superia_xtra_400','ultramax_400','phoenix_200','phoenix_ii_200']){
      const {stock,mono}=filmDevice(id);
      const base=stock.hd[0][1];
      const logH=sample(stock.hd.map(r=>[r[1],r[0]]),base+1);
      data.fill(10**logH/q);
      const d=await run({id,crop,seconds:.01,cdPerUnit:100},'density');
      if(plates){
        const bytes=new Uint8Array(d.buffer);
        let raw='';
        for(let i=0;i<bytes.length;i+=16384) raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
        await window.flat(id,btoa(raw));
      }
      const samples=[];
      for(let y=4;y<h;y+=8)for(let x=4;x<w;x+=8){
        let v=0,n=0;
        for(let j=-4;j<4;j++)for(let i=-4;i<4;i++){
          if((j+.5)**2+(i+.5)**2>16) continue;
          v+=d[4*((y+j)*w+x+i)];
          n++;
        }
        samples.push(v/n);
      }
      const mean=samples.reduce((a,b)=>a+b)/samples.length;
      metrics.grain[id]=[mean-base,1000*Math.sqrt(samples.reduce((s,v)=>s+(v-mean)**2,0)/samples.length)];
      // A wedge with compensated off-axis illumination, sampled in the
      // middle of each step to exclude light spread at the edges.
      for(let i=0;i<w*h;i++){
        const step=Math.floor((i%w)/24);
        const r2=((i%w+.5-256)**2+(Math.floor(i/w)+.5-256)**2)*.015**2;
        const e=10**(-3.5+step*.15)/q*(1+r2/2500)**2*2**(1.8*r2/468);
        data.fill(e,4*i,4*i+3);
      }
      const wedge=await run({id,seconds:.01,cdPerUnit:100,crop:24000/w/15},'density');
      let worst=0;
      for(let step=0;step<21;step++) for(let c=0;c<(mono?1:3);c++){
        let sum=0;
        for(let y=0;y<h;y++)for(let x=8;x<16;x++) sum+=wedge[4*(y*w+step*24+x)+c];
        const expected=sample(stock.hd,-3.5+step*.15,c+1);
        worst=Math.max(worst,Math.abs(sum/(8*h)-expected));
      }
      metrics.wedge[id]=worst;
    }
    metrics.sky={};
    for (const [id,seconds] of [['portra',600],['ektar',3600],['ilford_delta_3200',300]]) {
      data.fill(0);
      const scan=await run({id,seconds,skyCd:108864*10**(-.4*21.8)},'scan');
      const mean=[0,0,0];
      for(let y=192;y<320;y++)for(let x=192;x<320;x++) {
        for(let c=0;c<3;c++) mean[c]+=scan[4*(y*w+x)+c]/16384;
      }
      metrics.sky[id]=mean;
    }
    console.log(JSON.stringify(metrics));
    if (plates) {
      // Same point illuminance on both negatives. The crop is sampled
      // directly at scan pitch so no upscaling enters the grain panels.
      const close = bench(768,512);
      const pitch = 6.35;
      const crop = 36000/768/pitch;
      const scene = close.data;
      let seed=12345;
      function random() {
        seed=(Math.imul(1664525,seed)+1013904223)>>>0;
        return seed/4294967296;
      }
      function star(data,width,x,y,pitch,mag,colour) {
        const lum=2.54e-6*10**(-.4*mag)/(pitch/50000)**2;
        const k=4*(Math.floor(y)*width+Math.floor(x));
        for(let c=0;c<3;c++) data[k+c]+=lum*colour[c];
      }
      for(let i=0;i<190;i++){
        star(scene,768,random()*768,random()*512,pitch,7+5*random(),[.84,1,1.2]);
      }
      star(scene,768,383,256,pitch,1.8,[1,1,1]);
      for(const id of ['cinestill','portra','phoenix_200','phoenix_ii_200','portra_160','iiia_f','tp4415']) {
        await close.run({id,crop,seconds:300,skyCd:.00013},null,'halo-'+id);
      }
      // Equal incident point fluence. Keep the pre-development return
      // separate from the visible scan so even backed plates can be measured.
      scene.fill(0);
      star(scene,768,383,256,pitch,-1,[1,1,1]);
      metrics.support={};
      for(const id of ['cinestill','phoenix_200','phoenix_ii_200','portra_160','iiia_f','tp4415']){
        const {stock}=filmDevice(id);
        const d=await close.run({id,crop,seconds:60,skyCd:.000013},'density','point-'+id);
        const bins=Array.from({length:380},()=>[0,0]);
        for(let i=0;i<768*512;i++){
          const j=Math.round(Math.hypot(i%768-383,Math.floor(i/768)-256));
          if(bins[j]){bins[j][0]+=d[4*i+3];bins[j][1]++;}
        }
        const {mm,index}=stock.base;
        metrics.support[id]={critical:2000*mm/Math.sqrt(index**2-1),pitch,
          profile:bins.map(([v,n])=>v/n)};
      }
      for(const id of ['portra','ektar','trix','cinestill','portra_160','gold_200','superia_xtra_400','ultramax_400','phoenix_200','phoenix_ii_200']) {
        const {stock}=filmDevice(id);
        const logH=sample(stock.hd.map(row=>[row[1],row[0]]),stock.hd[0][1]+1);
        for(let y=0;y<512;y++)for(let x=0;x<768;x++) {
          const v=(x-384)/768+(y-256)/1700;
          const l=10**(logH+v*.8-(v<-.2?.65:0))/q;
          scene.fill(l,4*(y*768+x),4*(y*768+x+1));
        }
        await close.run({id,crop,seconds:.01,cdPerUnit:100},null,'grain-'+id);
      }

      // Sample blocked frames, scan flats and matched stars at a physical
      // pitch. Keep native density floats for Wiener measurements.
      metrics.dark={};
      for(const id of ['portra','cinestill','ektachrome_e100','instant','sx70_bw','time_zero','ilford_delta_3200']) {
        data.fill(0);
        const {reflection}=filmDevice(id);
        const blocked=await run({id,crop:(reflection?79000:24000)/w/6.35,seconds:1/60},'scan','dark-'+id);
        const stats=Array.from({length:3},(_,c)=>{
          let sum=0,sq=0;
          for(let i=c;i<blocked.length;i+=4){sum+=blocked[i];sq+=blocked[i]**2}
          return [sum/(w*h),Math.sqrt(sq/(w*h)-(sum/(w*h))**2)];
        });
        metrics.dark[id]=stats;
      }
      for(const id of ['portra','cinestill']) {
        const patch={id,crop:24000/w/6.35,seconds:300,skyCd:.00013};
        for(const mag of [0,1,2,3,4,5,6,7,8,9,10,11,12]){
          data.fill(0);
          star(data,w,256,256,6.35,mag,[1,1,1]);
          await run(patch,'scan',id+'-m'+mag);
        }
        data.fill(0);
        await run(patch,'scan',id+'-base');
      }

      // A synthetic sky chart. All structure and stellar fluxes enter
      // before the optics, with no edits to the developed frames.
      const width=1920,height=1280;
      const field=bench(width,height);
      const noise=Float32Array.from({length:512*512},()=>random()-.5);
      const at=(i,j)=>noise[(i&511)+512*(j&511)];
      const smooth=t=>t*t*(3-2*t);
      function cloud(x,y){
        let a=1,v=0;
        for(let k=0;k<9;k++) {
          const i=Math.floor(x),j=Math.floor(y),u=smooth(x-i),b=smooth(y-j);
          v+=a*((1-b)*((1-u)*at(i,j)+u*at(i+1,j))+b*((1-u)*at(i,j+1)+u*at(i+1,j+1)));
          [x,y]=[1.8*x+.96*y,1.8*y-.96*x];
          a*=.72;
        }
        return v;
      }
      for (let y=0;y<height;y++)for(let x=0;x<width;x++) {
        const u=x/width, v=y/height-.83+.69*u;
        const dust=cloud(x/214,y/192);
        const bulge=Math.exp(-((u-.38)**2*17+v*v*36));
        const light=(.00045+.0013*bulge)*Math.exp(-Math.abs(v)*9+cloud(x/117,y/132)*.9);
        const tau=Math.exp(-Math.abs(v-.035+.035*dust)*18+1.55*dust)*2.25;
        const k=4*(y*width+x);
        field.data[k]=light*1.28*Math.exp(-tau*.78);
        field.data[k+1]=light*Math.exp(-tau);
        field.data[k+2]=light*.73*Math.exp(-tau*1.3);
      }
      for(let i=0;i<95000;i++){
        const x=random()*width,y=random()*height;
        const v=y/height-.83+.69*x/width;
        if(random()>.24+.76*Math.exp(-Math.abs(v)*8))continue;
        const m=12+Math.log10(random())/.47;
        const a=random()**2;
        star(field.data,width,x,y,36000/width,m,[.70+1.25*a,1,1.7-1.3*a]);
      }
      for(const [x,y,m] of [[313,360,-1.35],[1327,737,.3],[1460,258,1.2],[607,902,1.7],[1220,455,2.2]]) {
        star(field.data,width,x,y,36000/width,m,[.92,1,1.22]);
      }
      for(const id of ['cinestill','portra','phoenix_200','phoenix_ii_200','portra_160','iiia_f','tp4415']) {
        await field.run({id,seconds:600,skyCd:.00013},null,'field-'+id);
      }
      // Matched exposures at opposite ends of the field. The isolated
      // ghost of the upper-left source falls in empty lower-right sky.
      const probes=[[313,360,-1.35],[960,640,0],[1100,640,4],[820,640,8],
        [100,100,0],[250,100,4],[400,100,8]];
      metrics.probes={};
      for (const id of ['cinestill','portra_800','trix']) {
        const patch={id,seconds:600,skyCd:.00013};
        field.data.fill(0);
        const blank=await field.run(patch,'scan');
        const fog=await field.run(patch,'density');
        for (const [x,y,m] of probes) star(field.data,width,x,y,36000/width,m,[1,1,1]);
        const scan=await field.run(patch,'scan','probe-'+id);
        const density=await field.run(patch,'density');
        const colour=(a,i)=>a[i]-(id==='trix'?0:a[i+1]);
        if (id==='cinestill') {
          // Measure the isolated pupil in the scan, independently of
          // the geometric trace. Use the matched sky to remove grain.
          let mass=0,sx=0,sy=0;
          for (let y=890;y<1060;y++) for (let x=1650;x<1820;x++) {
            const i=4*(y*width+x)+2;
            const weight=Math.max(0,scan[i]-blank[i]);
            mass+=weight; sx+=weight*x; sy+=weight*y;
          }
          metrics.pupil={x:sx/mass,y:sy/mass,mass};
        }
        metrics.probes[id]=probes.map(([x,y,m])=>{
          let total=0,dx=0,dy=0,noise=0,n=0;
          const excess=[];
          for(let j=-48;j<=48;j++)for(let k=-48;k<=48;k++) {
            const i=4*((y+j)*width+x+k);
            const r=Math.hypot(j,k)*36000/width;
            if(r>860)continue;
            const flux=density[i+3]-fog[i+3];
            total+=flux; dx+=k*flux; dy+=j*flux;
            if (r>=216 && r<=305) excess.push(colour(scan,i)-colour(blank,i));
            noise+=(colour(blank,i)-colour(blank,i+4))**2/2;
            n++;
          }
          excess.sort((a,b)=>a-b);
          const median=excess[excess.length>>1];
          return {x,y,m,dx:dx/total,dy:dy/total,median,noise:Math.sqrt(noise/n)};
        });
      }
    }
    if(errors.length) throw Error(errors[0]);
    return metrics;
  },{imax:process.argv.includes('--imax'),plates:process.argv.includes('--plates'),chart:process.argv.includes('--chart') ? JSON.parse(readFileSync(join(out,'input.json'))) : null});
  writeFileSync(join(out,results.imax_500t_50?'metrics.json':results.charts?'charts.json':'measurements.json'),JSON.stringify(results,null,2));
  if (results.imax_500t_50) {
    for (const gate of ['gate70','gate35']) {
      const {blocked,sky}=results.imax_500t_50[gate];
      assert.ok(Math.max(...blocked)<3);
      assert.ok(Math.min(...sky)>10);
    }
    for (const [id,r] of Object.entries(results)) {
      if (id==='cinestill') continue;
      assert.ok(Math.abs(r.rms/r.expected-1)<.1);
      assert.ok(Math.max(...r.wedge.map(Math.abs))<.02);
      assert.ok(Math.abs(r.meter[1]-1/48)<1e-6);
      assert.ok(r.tracked[1]>100);
      assert.ok(r.halo<results.cinestill.halo/100);
    }
  } else if (results.charts) {
    const green=Object.values(results.gamma).map(row=>row[3][1]);
    assert.ok(green[0]+10<green[1] && green[1]+10<green[2]);
  } else {
    assert.ok(Math.abs(results.tv[0]**2/32-1)<.001 && results.low[3]===-1);
    assert.ok(Math.abs(results.auto[1]-.0390625)<.00001);
    assert.ok(results.cosError < .01);
    assert.ok(results.gridError < .00001);
    // Silver must remain achromatic. A common printer light leaves
    // colour crossover on the two C-41 negatives.
    for(const [id,sky] of Object.entries(results.sky)) {
      const range=Math.max(...sky)-Math.min(...sky);
      assert.ok(Math.min(...sky)>4 && Math.max(...sky)<251);
      assert.ok(id==='ilford_delta_3200' ? range<2 : range>2);
    }
    const [wide,f4,f8,f16] = results.mtf;
    assert.ok(f4>wide && f4>f8 && f8>f16);
    const [darkRadius,red,green,blue] = results.ring;
    assert.ok(Math.abs(darkRadius/(254/Math.sqrt(1.48**2-1))-1)<.1 && red>green && red>blue);
    const [radius,r,g,b] = results.ringOverSky;
    assert.ok(Math.abs(radius/(254/Math.sqrt(1.48**2-1))-1)<.1 && r>g && g>b);
    assert.ok(Math.abs(results.returnFraction-results.expectedReturn)<.0001 && results.expectedReturn>.15);
    assert.ok(results.reciprocity.every(d=>Math.abs(d)<.015));
    assert.ok(Object.values(results.wedge).every(d=>d<.03));
    assert.ok(Math.abs(results.grain.trix[1]/17-1)<.07);
    assert.ok(results.grain.ektar[1]<results.grain.portra[1]);
    if (results.probes) {
      const [,centre,,,corner]=results.probes.cinestill;
      assert.ok(Math.hypot(centre.dx,centre.dy)<.2 && corner.dx<-1 && corner.dy<-.5);
      for (const {m,median,noise} of results.probes.cinestill) {
        if (m>=4) assert.ok(Math.abs(median)<noise);
        if (m<=0) assert.ok(median>noise);
      }
      // Allow 1/3 pupil radius for asymmetric clipping of the centroid.
      assert.ok(Math.hypot(results.pupil.x-1732.4,results.pupil.y-973.6)<16);
    }
    if (results.dark) for (const channels of Object.values(results.dark)) {
      assert.ok(channels.every(([mean,sd])=>mean>0 && sd>0));
    }
  }
} finally {
  await browser.close();
  await server.close();
}

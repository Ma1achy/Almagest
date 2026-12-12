// Run under realism_loop.golden.gpu_lock. The charts feed calibrated
// radiance directly into the same FilmPass as the interactive renderer.
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = process.argv[2];
const server = await createServer({configFile:false,envFile:false,server:{host:'127.0.0.1',port:5261}});
await server.listen();
const browser = await chromium.launch({channel:'chrome',args:['--enable-unsafe-webgpu','--use-angle=metal','--ignore-gpu-blocklist']});
try {
  const page = await browser.newPage();
  page.on('console', msg => console.log(msg.text().slice(0,500)));
  await page.route('**/chart.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html>'}));
  await page.goto(server.resolvedUrls.local[0]+'chart.html');
  await page.exposeFunction('save', (name,url) => writeFileSync(join(out,name+'.png'),Buffer.from(url.split(',')[1],'base64')));
  const results = await page.evaluate(async plates => {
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
      data.fill((background+speed*1e4)/q,mid,mid+3);
      const ring=await run({id:'cinestill',crop},'density');
      const radial=Array.from({length:80},()=>[0,0,0,0]);
      for(let i=0;i<w*h;i++){
        const row=radial[Math.round(Math.hypot(i%w-256,Math.floor(i/w)-256))];
        if(!row) continue;
        for(let c=0;c<3;c++) row[c]+=ring[i*4+c]-fog[i*4+c];
        row[3]++;
      }
      const peak=radial.map(([r,g,b,n],i)=>[i*pitch,r/n,g/n,b/n]).slice(25).sort((a,b)=>b[1]-a[1])[0];
      return peak;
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
    for(const id of ['trix','portra','ektar','cinestill']){
      const {stock,mono}=filmDevice(id);
      const base=stock.hd[0][1];
      const logH=sample(stock.hd.map(r=>[r[1],r[0]]),base+1);
      data.fill(10**logH/q);
      const d=await run({id,crop,seconds:.01,cdPerUnit:100},'density');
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
    for (const [id,seconds] of [['portra',600],['ektar',3600]]) {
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
      for(const id of ['cinestill','portra']) {
        await close.run({id,crop,seconds:300,skyCd:.00013},null,'halo-'+id);
      }
      for(const id of ['portra','ektar','trix','cinestill']) {
        const {stock}=filmDevice(id);
        const logH=sample(stock.hd.map(row=>[row[1],row[0]]),stock.hd[0][1]+1);
        for(let y=0;y<512;y++)for(let x=0;x<768;x++) {
          const v=(x-384)/768+(y-256)/1700;
          const l=10**(logH+v*.8-(v<-.2?.65:0))/q;
          scene.fill(l,4*(y*768+x),4*(y*768+x+1));
        }
        await close.run({id,crop,seconds:.01,cdPerUnit:100},null,'grain-'+id);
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
      for(const id of ['cinestill','portra']) {
        await field.run({id,seconds:600,skyCd:.00013},null,'field-'+id);
      }
    }
    if(errors.length) throw Error(errors[0]);
    return metrics;
  },process.argv.includes('--plates'));
  writeFileSync(join(out,'measurements.json'),JSON.stringify(results,null,2));
  assert.ok(Math.abs(results.tv[0]**2/32-1)<.001 && results.low[3]===-1);
  assert.ok(Math.abs(results.auto[1]-.0390625)<.00001);
  assert.ok(results.cosError < .01);
  assert.ok(results.gridError < .00001);
  for(const sky of Object.values(results.sky)) {
    assert.ok(Math.min(...sky)>4 && Math.max(...sky)-Math.min(...sky)<2);
  }
  const [wide,f4,f8,f16] = results.mtf;
  assert.ok(f4>wide && f4>f8 && f8>f16);
  const [darkRadius,red,green,blue] = results.ring;
  assert.ok(Math.abs(darkRadius/(254/Math.sqrt(1.48**2-1))-1)<.1 && red>green && red>blue);
  const [radius,r,g,b] = results.ringOverSky;
  assert.ok(Math.abs(radius/(254/Math.sqrt(1.48**2-1))-1)<.1 && r>g && g>b);
  assert.ok(results.reciprocity.every(d=>Math.abs(d)<.015));
  assert.ok(Object.values(results.wedge).every(d=>d<.03));
  assert.ok(Math.abs(results.grain.trix[1]/17-1)<.07);
  assert.ok(results.grain.ektar[1]<results.grain.portra[1]);
} finally {
  await browser.close();
  await server.close();
}

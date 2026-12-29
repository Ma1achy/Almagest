// node check-wgsl.mjs: compile the march (one and three light layers), the pages' and the shells' shaders on Chrome's software WebGPU; prints errors.
// node check-wgsl.mjs <module>:<kernel>[:walk] ...: build those kernels' pipelines as well, `walk` with the fine dust walk on; 'list' names them all.
// A dense kernel takes the software compiler minutes: ask for one a run.
import {createRequire} from 'node:module'
import {readFileSync as read} from 'node:fs'
import {join} from 'node:path'
import {createServer} from 'node:http'
const root=new URL('../..',import.meta.url).pathname.replace(/%20/g,' '),rq=createRequire(join(root,'package.json'))
const {chromium}=await import(rq.resolve('playwright').replace(/index\.js$/,'index.mjs')),esbuild=rq('esbuild')
const expand=(f,seen=new Set())=>{f=join(f);if(seen.has(f))return'';seen.add(f);return read(f,'utf8').replace(/^\/\/\s*#import\s+(.+)$/gm,(_,x)=>expand(join(f,'..',x.trim()),seen))}
const wgsl=n=>expand(join(root,'src/shaders/photometric',n+'.wgsl')),one=wgsl('dust-volume-march')
const m={exports:{}};new Function('module','exports',esbuild.transformSync(read(join(root,'src/photometric/light-layers.ts'),'utf8'),{loader:'ts',format:'cjs'}).code)(m,m.exports)
const codes={one,three:m.exports.lightLayers(one,3),pages:one+'\n'+wgsl('dust-closure-march'),read:wgsl('dust-closure-read'),shells:wgsl('dust-shells')}
const kernels=c=>[...c.matchAll(/@compute[^{;]*?fn\s+(\w+)/g)].map(x=>x[1])
const all=['one','three','pages','read','shells'].flatMap(n=>kernels(codes[n]).filter(k=>n!=='pages'||!kernels(one).includes(k)).flatMap(k=>/^ks_(dense|prim)/.test(k)?[`${n}:${k}`,`${n}:${k}:walk`]:[`${n}:${k}`]))
const want=process.argv.slice(2);if(want[0]==='list'){console.log(all.join('\n'));process.exit(0)}
const srv=createServer((q,r)=>{r.setHeader('content-type','text/html');r.end('<p>')}).listen(0,'127.0.0.1');await new Promise(r=>srv.once('listening',r))
const b=await chromium.launch({channel:process.env.CHANNEL??'chrome',headless:true,args:['--enable-unsafe-webgpu','--use-webgpu-adapter=swiftshader','--disable-gpu-sandbox']})
let bad=0
try{const p=await b.newPage();await p.goto('http://127.0.0.1:'+srv.address().port)
 const run=(code,entry,walk)=>p.evaluate(async({code,entry,walk})=>{const a=await navigator.gpu.requestAdapter({forceFallbackAdapter:true});if(!a)return['no adapter']
   const d=await a.requestDevice({requiredFeatures:['float32-filterable'].filter(x=>a.features.has(x)),requiredLimits:Object.fromEntries(['maxStorageBuffersPerShaderStage','maxStorageTexturesPerShaderStage','maxComputeWorkgroupStorageSize'].map(k=>[k,a.limits[k]]))}),m=d.createShaderModule({code}),i=await m.getCompilationInfo()
   const out=i.messages.filter(x=>x.type==='error').map(x=>x.lineNum+': '+x.message+' | '+code.split('\n')[x.lineNum-1])
   if(entry&&!out.length)try{await d.createComputePipelineAsync({layout:'auto',compute:{module:m,entryPoint:entry,constants:code.includes('override KS_WALK')?{KS_WALK:walk?1:0}:{}}})}catch(x){out.push(x.message.slice(0,500))}
   d.destroy();return out},{code,entry,walk})
 for(const x of want.length?want:Object.keys(codes)){const[n,k,w]=x.split(':'),t=Date.now(),r=await run(codes[n],k,!!w);console.log(x,r.length?r:'ok',((Date.now()-t)/1000).toFixed(0)+' s');bad+=r.length>0}
}finally{await b.close();srv.close()}
process.exit(bad?1:0)

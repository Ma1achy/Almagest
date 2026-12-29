// node check-wgsl.mjs: compile the march (one and three light layers) on Chrome's software WebGPU; prints errors.
import {createRequire} from 'node:module'
import {readFileSync as read} from 'node:fs'
import {join} from 'node:path'
import {createServer} from 'node:http'
const root=new URL('../..',import.meta.url).pathname.replace(/%20/g,' '),rq=createRequire(join(root,'package.json'))
const {chromium}=await import(rq.resolve('playwright').replace(/index\.js$/,'index.mjs')),esbuild=rq('esbuild')
const expand=(f,seen=new Set())=>{f=join(f);if(seen.has(f))return'';seen.add(f);return read(f,'utf8').replace(/^\/\/\s*#import\s+(.+)$/gm,(_,x)=>expand(join(f,'..',x.trim()),seen))}
const one=expand(join(root,'src/shaders/photometric/dust-volume-march.wgsl'))
const m={exports:{}};new Function('module','exports',esbuild.transformSync(read(join(root,'src/photometric/light-layers.ts'),'utf8'),{loader:'ts',format:'cjs'}).code)(m,m.exports)
const srv=createServer((q,r)=>{r.setHeader('content-type','text/html');r.end('<p>')}).listen(0,'127.0.0.1');await new Promise(r=>srv.once('listening',r))
const b=await chromium.launch({channel:process.env.CHANNEL??'chrome',headless:true,args:['--enable-unsafe-webgpu','--use-webgpu-adapter=swiftshader','--disable-gpu-sandbox']})
let bad=0
try{const p=await b.newPage();await p.goto('http://127.0.0.1:'+srv.address().port)
 for(const[n,code]of[['one',one],['three',m.exports.lightLayers(one,3)]]){
  const r=await p.evaluate(async code=>{const a=await navigator.gpu.requestAdapter({forceFallbackAdapter:true});if(!a)return['no adapter'];const d=await a.requestDevice();const i=await d.createShaderModule({code}).getCompilationInfo();return[a.info?.description??'',...i.messages.filter(x=>x.type==='error').map(x=>x.lineNum+': '+x.message+' | '+code.split('\n')[x.lineNum-1])]},code)
  console.log(n,r);bad+=r.length>1||r[0]==='no adapter'}
}finally{await b.close();srv.close()}
process.exit(bad?1:0)

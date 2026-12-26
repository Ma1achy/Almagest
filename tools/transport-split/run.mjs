// node run.mjs <page script> '<json args>' ... ; one page load per args. Env: MM_ROOT (photoreal dir), MM_OUT, MM_DPR
import {createRequire} from 'node:module'
import {mkdtempSync,mkdirSync,readFileSync as read,rmSync,writeFileSync,appendFileSync} from 'node:fs'
import {join} from 'node:path'
import { openBrowser } from '../soft-browser.mjs';
const root=process.env.MM_ROOT,here=new URL('.',import.meta.url).pathname.replace(/%20/g,' '),OUT=process.env.MM_OUT,T=process.env.TMPDIR
process.chdir(root);const rq=createRequire(join(root,'package.json'))
const {chromium}=await import(rq.resolve('playwright').replace(/index\.js$/,'index.mjs')),{build,preview}=await import(join(root,'node_modules/vite/dist/node/index.js'))
// the comparison build's march, imports expanded as the app does
const expand=(f,seen=new Set())=>{f=join(f);if(seen.has(f))return'';seen.add(f);return read(f,'utf8').replace(/^\/\/\s*#import\s+(.+)$/gm,(_,x)=>expand(join(f,'..',x.trim()),seen))}
const march='src/engine/volume/shaders/dust-volume-march.wgsl',baseRoot=process.env.MM_BASE??join(here,'../before-tree/photoreal')
const [script,...jobs]=process.argv.slice(2),src=read(join(here,'lib.js'),'utf8')+read(join(here,script),'utf8')
mkdirSync(OUT,{recursive:true})
const dist=mkdtempSync(join(T,'mm-'))
const cfg={root,envDir:false,cacheDir:join(T,'vite-mm'),configLoader:'runner',logLevel:'error',build:{outDir:dist,sourcemap:false},plugins:[{name:'x',enforce:'pre',buildStart(){for(const[f,n]of[['tests/motion-paths.ts','motion'],['src/app/bench/scenarios.ts','scenarios']])this.emitFile({type:'chunk',id:join(root,f),fileName:'hb-'+n+'.js',preserveSignature:'strict'})},
 load(id){if(!id.endsWith('/engine/light/sky/sky-and-lensing.wgsl?raw')||process.env.MM_NOISE)return;const a=read(id.split('?')[0],'utf8'),b=a.replace(/observed = detector_image\(p_px(,filtered\.xyz)?\);/,'observed = filtered.xyz;');if(a===b)throw Error('detector hook');return 'export default '+JSON.stringify(b)}}]}
let s,b,bad=0
try{
 await build(cfg);s=await preview({...cfg,preview:{host:'127.0.0.1',port:0}})
 b=await openBrowser(chromium, { args: ['--enable-gpu-rasterization', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
 for(const j of jobs){const a=JSON.parse(j),t0=Date.now(),p=await b.newPage({viewport:{width:1512,height:945},deviceScaleFactor:2})
  p.on('pageerror',e=>console.log('pageerror',e.message));p.on('console',m=>{if(m.type()==='error'||m.text().startsWith('LOG'))console.log(m.text().slice(0,1500))})
  await p.exposeFunction('__put',(n,x,k)=>{(k?appendFileSync:writeFileSync)(join(OUT,n),Buffer.from(x,'base64'))})
  if(a.hook)await p.addInitScript({path:join(here,a.hook)})
  try{await p.goto(s.resolvedUrls.local[0]+(a.query||'?menu=0'));await p.waitForFunction(()=>window.__galaxyViewer?.getState().lastTelemetry,null,{timeout:120000})
   const res=await p.evaluate(({src,args})=>new Function('args','return (async()=>{'+src+'\n})()')(args),{args:{baseCode:expand(join(baseRoot,march)),selfCode:expand(join(root,march)),W:3024,H:1890,motionUrl:'/hb-motion.js',scenUrl:'/hb-scenarios.js',...a},src})
   console.log('done',j,((Date.now()-t0)/1000).toFixed(0)+' s',res===undefined?'':JSON.stringify(res).slice(0,3000));if(res!==undefined&&a.tag)writeFileSync(join(OUT,a.tag+'.json'),JSON.stringify(res))}
  catch(e){bad++;console.log('FAILED',j,e.message.slice(0,1500))}finally{await p.close()}}
}finally{await b?.close();await s?.close();rmSync(dist,{recursive:true,force:true})}
process.exit(bad?1:0)

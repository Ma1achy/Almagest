// node_modules/.bin/vite-node tools/film/generate-halation.ts [stock ...]
import {mkdirSync,writeFileSync} from 'node:fs';
import {library,type Medium} from '../../src/photometric/film/device';
import {bands,coating,support,transport} from '../../src/photometric/film/halation-mc';

const out='data/halation';
mkdirSync(out,{recursive:true});
// Variable-bandwidth density estimate. Preserve area, retaining 2 µm
// resolution in the core and smoothing the noisy grazing-angle tail.
function pack(a:Float64Array) {
  const mass=a.reduce((s,v)=>s+v,0);
  if (!mass) return '';
  const b=new Float64Array(a.length);
  for(let i=0;i<a.length;i++) {
    const h=Math.floor(i*.035), lo=Math.max(0,i-h), hi=Math.min(b.length-1,i+h);
    let sum=0;
    for(let j=lo;j<=hi;j++) sum+=h+1-Math.abs(j-i);
    for(let j=lo;j<=hi;j++) b[j]+=a[i]*(h+1-Math.abs(j-i))/sum;
  }
  // Adaptive linear knots, absolute interpolation error below 0.5%
  // locally. Encode index and log mass as little-endian uint16.
  const words:number[]=[];
  function add(i:number) {
    words.push(i,Math.max(0,65535+Math.round(1024*Math.log(b[i]))));
  }
  function split(i:number,j:number) {
    let k=-1, worst=0.005;
    for(let t=i+1;t<j;t++) {
      const d=Math.abs(b[i]+(b[j]-b[i])*(t-i)/(j-i)-b[t])/(b[t]+mass*1e-6);
      if(d>worst) { worst=d; k=t; }
    }
    if(k>0) { split(i,k); split(k,j); }
    else add(j);
  }
  add(0); split(0,b.length-1);
  const buf=Buffer.alloc(words.length*2);
  words.forEach((x,i)=>buf.writeUInt16LE(x,i*2));
  return buf.toString('base64');
}
const fit=process.env.MC_FIT ? JSON.parse(process.env.MC_FIT) : coating;
for (const stock of library.filter(s=>s.kind==='medium') as Medium[]) {
  if (!stock.base || (process.argv[2] && !process.argv.slice(2).includes(stock.id))) continue;
  const photons=Number(process.env.MC_SAMPLES || (stock.id==='cinestill' ? 100000 : support(stock).od<.1 ? 40000 : 10000));
  console.time(stock.id);
  const data=[1.8,11].map(f=>bands.map(nm=>{
    if (!stock.logSensitivity.some(c=>nm>=c[0][0] && nm<=c.at(-1)[0])) return Array(2*stock.logSensitivity.length).fill("");
    const {direct,returned,filter,escape,backing,residual}=transport(stock,nm,f,photons,fit);
    const total=[...direct,...returned].reduce((s,a)=>s+a.reduce((t,v)=>t+v,0),filter+escape+backing+residual);
    if (!(Math.abs(total-1)<1e-8)) throw Error(stock.id+' '+nm+' '+total);
    return [...direct,...returned].map(pack);
  }));
  writeFileSync(out+'/'+stock.id+'.json',JSON.stringify({bands,fit,photons,support:support(stock),data})+'\n');
  console.timeEnd(stock.id);
}

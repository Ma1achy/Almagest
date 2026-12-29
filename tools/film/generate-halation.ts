// node_modules/.bin/vite-node tools/film/generate-halation.ts [stock ...]
import {mkdirSync,writeFileSync} from 'node:fs';
import {library,type Medium} from '../../src/photometric/film/device';
import {bands,edgeSlope,cameraGate,tableId,legacyStocks,type Plate,type SupportEra,vision,negative800,coating,support,transport} from '../../src/photometric/film/halation-mc';

const out='data/halation';
mkdirSync(out,{recursive:true});
// Variable-bandwidth density estimate. Preserve area, retaining 2 µm
// resolution in the core and smoothing the noisy grazing-angle tail.
function pack(a:Float64Array,smooth=true) {
  const mass=a.reduce((s,v)=>s+v,0);
  if (!mass) return '';
  const b=new Float64Array(a.length);
  for(let i=0;i<a.length;i++) {
    const h=smooth ? Math.floor(i*.035) : 0, lo=Math.max(0,i-h), hi=Math.min(b.length-1,i+h);
    let sum=0;
    for(let j=lo;j<=hi;j++) sum+=h+1-Math.abs(j-i);
    for(let j=lo;j<=hi;j++) b[j]+=a[i]*(h+1-Math.abs(j-i))/sum;
  }
  // Adaptive linear knots, absolute interpolation error below 0.5%
  // locally. Store small index and log-mass deltas together.
  // High nibble 15 escapes to two absolute words for long jumps.
  const words:number[]=[];
  let last=-1, previous=0;
  function add(i:number) {
    const value=Math.max(0,65535+Math.round(1024*Math.log(b[i])));
    const gap=i-last-1, delta=value-previous;
    if (gap<15 && delta>=-2048 && delta<2048) words.push((gap<<12)+(delta+2048));
    else words.push(0xf000+i,value);
    last=i;
    previous=value;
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
// Second invocation, after Vite has read the new tables. Pre-integrate
// the continuum used on the ordinary renderer's first frame.
if (process.argv.includes('--reference')) {
  const {loadTable,projectKernels}=await import('../../src/photometric/film/halation');
  await loadTable('cinestill');
  const stock=library.find(s=>s.id==='cinestill') as Medium;
  const reference=[0,1,2].map(speed=>projectKernels(stock,undefined,undefined,speed).out.map(
    aperture=>[0,5,10,3].map(i=>pack(aperture[i]!,false))));
  writeFileSync('data/halation-reference.json',JSON.stringify(reference)+'\n');
}
const overrides=JSON.parse(process.env.MC_FIT || "{}");
for (const stock of library.filter(s=>s.kind==='medium') as Medium[]) {
  if (!stock.base) continue;
  const detail=stock.id==='cinestill';
  const variants:[Plate,SupportEra][]=[['black','current']];
  if(detail) variants.push(['chrome','current'],['anodised','current']);
  if(legacyStocks.includes(stock.id)) variants.push(['black','2016']);
  for(const [plate,era] of variants) {
    const id=tableId(stock,plate,era);
    if(process.argv[2] && !process.argv.slice(2).includes(id)) continue;
    const photons=Number(process.env.MC_SAMPLES || (detail ? 100000 : support(stock).od<.1 ? 40000 : 10000));
    console.time(id);
    const fit={...(detail ? negative800 : coating),...overrides};
    const angles=detail ? [0,edgeSlope] : [0];
    const apertures=detail ? [1.4,8] : [1.8,11];
    const data=angles.flatMap(angle=>apertures.map(f=>bands.map(nm=>{
      if (!(detail ? vision : stock.logSensitivity).some(c=>nm>=c[0][0] && nm<=c.at(-1)[0])) return Array((detail ? 6 : 2)*stock.logSensitivity.length).fill("");
      const {direct,returned,layers,filter,escape,backing,residual}=transport(stock,nm,f,photons,fit,angle,cameraGate(plate,nm),false,era);
      const total=[...direct,...returned].reduce((s,a)=>s+a.reduce((t,v)=>t+v,0),filter+escape+backing+residual);
      if (!(Math.abs(total-1)<1e-8 && residual<.001)) throw Error(stock.id+' '+nm+' '+total);
      return layers.flatMap(l=>[...l.direct,...l.returned].map(row=>pack(row)));
    })));
    writeFileSync(out+'/'+id+'.json',JSON.stringify({bands,fit,...(detail ? {plate,angles,apertures,gates:bands.map(nm=>cameraGate(plate,nm))} : {}),photons,support:support(stock,era),data})+'\n');
    console.timeEnd(id);
  }
}

import referencePSF from '../../../data/halation-reference.json';
import {layerBasis,type Medium} from './device';
import {bins,vision,tableId,type Plate,type SupportEra} from './halation-mc';

type Cache = {bands:number[];data:string[][][]};
// One table a film, 60 to 450 kB, fetched when that film is first used: together they are 4.8 MB, a quarter of the page's script.
const files=import.meta.glob<Cache>('../../../data/halation/*.json',{import:'default'});
const file=(id:string)=>'../../../data/halation/'+id+'.json';
const tables=new Map<string,Cache>();
export const tableIds=Object.keys(files).map(f=>f.slice(file('').length-5,-5));
export const hasTable=(id:string)=>tables.has(id);
const coming=new Map<string,Promise<void>>();
/** Fetches a table ahead of the import below, so that its coming can be counted. */
export const ahead:{fetch?:(name:string,quiet:boolean)=>Promise<void>}={};
export const loadTable=(id:string)=>fetchTable(id,false);
/** Nobody waits for it, so no bar shows it and nobody is asked when it fails. */
export async function loadTableQuietly(id:string) {
  if (tables.has(id)) return;
  const now=coming.get(id) ?? fetchTable(id,true).finally(()=>coming.delete(id));
  coming.set(id,now);
  return now;
}
async function fetchTable(id:string,quiet:boolean) {
  if (tables.has(id)) return;
  const get=files[file(id)];
  if (!get) throw Error('There is no scattering table of the film '+id);
  await ahead.fetch?.('halation/'+id,quiet);
  tables.set(id,await get());
}
const decoded=new Map<string,Float64Array[][][]>();

const empty=new Float64Array(bins);
function unpack(encoded:string) {
  if (!encoded) return empty;
  const a=new Float64Array(bins);
  const bytes=atob(encoded);
  const word=(i:number)=>bytes.charCodeAt(i)+256*bytes.charCodeAt(i+1);
  let last=-1, v=0;
  for(let i=0;i<bytes.length;i+=2) {
    const w=word(i), gap=w>>12;
    const j=gap===15 ? w&4095 : last+1+gap;
    v=gap===15 ? word(i+=2) : v+(w&4095)-2048;
    a[j]=v ? Math.exp((v-65535)/1024) : 0;
    for(let k=last+1;k<j;k++) a[k]=a[last]!+(a[j]!-a[last]!)*(k-last)/(j-last);
    last=j;
  }
  return a;
}

// Columns correspond to source coefficients. Rows 0..2 are the combined
// point responses, row 3 is the reflected red component for radiometry.
// The published layer response already includes the support on a flat.
// Condition each MC path distribution on absorption in that record, then
// restore the measured absolute sensitivity at 1 nm before integrating.
export interface HalationOptions {
  plate?:Plate;
  supportEra?:SupportEra;
}
export interface Spectrum {nm:number[]; fnu:number[]}
export function projectKernels(stock:Medium,sources?:Spectrum[],lineNm?:number,speed=0,options:HalationOptions={}) {
  if (sources && (sources.length>3 || sources.some(s=>s.nm.length!==s.fnu.length))) {
    throw Error('Invalid spectral basis');
  }
  const id=tableId(stock,options.plate,options.supportEra);
  const table=tables.get(id);
  if (!table) throw Error('The scattering table of the film '+id+' is not loaded');
  let data=decoded.get(id);
  if (!data) {
    // A monochromatic correction only touches the adjacent bands.
    // Leave other wavelengths and speed populations packed until used.
    data=table.data.map(byBand=>byBand.map(()=>[]));
    // Only retain expanded paths for the last few stock switches.
    if (decoded.size>=4) decoded.delete(decoded.keys().next().value!);
    decoded.set(id,data);
  }
  const count=stock.logSensitivity.length;
  const nm=Array.from({length:701},(_,i)=>300+i);
  const a=14387769/stock.params.kelvin;
  const reference={nm,fnu:nm.map(n=>(555/n)**3*Math.expm1(a/555)/Math.expm1(a/n))};
  const out=data.map(()=>Array.from({length:16},()=>new Float64Array(bins)));
  const flat=new Float32Array(12);
  for(let j=0;j<3;j++) {
    const source=sources ? sources[j] : reference;
    if (!source) continue;
    const grid=source.nm.map(n=>n/1000);
    for(let c=0;c<3;c++) {
      if (!sources && j!==c) continue;
      const record=c%count+speed*count*2;
      const medium=stock.id==='cinestill' ? {...stock,logSensitivity:vision} : stock;
      const {weights}=layerBasis(medium,c,grid,0);
      const valid=table.bands.map((_,i)=>i).filter(i=>table.data[0]![i]![record]);
      if (!valid.length) throw Error('No MC samples for '+stock.id+' layer '+c);
      const band=new Float64Array(table.bands.length);
      let total=0;
      weights.forEach((w,i)=>{
        if (!w) return;
        const e=w*source.fnu[i]!, lambda=source.nm[i]!;
        total+=e;
        let h=0;
        while(h<valid.length-1 && table.bands[valid[h]!]!<lambda) h++;
        const hi=valid[h]!, lo=valid[Math.max(0,h-1)]!;
        const t=hi===lo ? 1 : Math.min(1,(lambda-table.bands[lo]!)/(table.bands[hi]!-table.bands[lo]!));
        band[hi]!+=t*e;
        band[lo]!+=(1-t)*e;
      });
      flat[4*c+j]=sources ? total : 1;
      data.forEach((rows,f)=>{
        const column=out[f]![4*j+c]!, diagnostic=out[f]![4*j+3]!;
        band.forEach((e,i)=>{
          if (!e) return;
          const packed=table.data[f]![i]!;
          const d=rows[i]![record]??=unpack(packed[record]!);
          const r=rows[i]![record+count]??=unpack(packed[record+count]!);
          let sum=0;
          for(let k=0;k<bins;k++) sum+=d[k]!+r[k]!;
          const scale=e/(sum*(sources ? 1 : total));
          for(let k=0;k<bins;k++) {
            column[k]!+=scale*(d[k]!+r[k]!);
            if (!c) diagnostic[k]!+=scale*r[k]!;
          }
        });
      });
    }
  }
  if (lineNm && !sources) applyLine(stock,out,lineNm,speed,options);
  return {out,flat};
}

// Alpha contains the nebular share of the red record. Replace its
// continuum PSF by the line PSF without changing its integrated energy.
function applyLine(stock:Medium,out:Float64Array[][],lineNm:number,speed:number,options:HalationOptions) {
  const nm=Array.from({length:701},(_,i)=>300+i);
  const line={nm,fnu:nm.map(n=>Math.max(0,1-Math.abs(n-lineNm)))};
  const response=projectKernels(stock,[line],undefined,speed,options);
  if (response.flat[0]!>0) out.forEach((cols,f)=>{
    for(const c of [0,3]) {
      if (cols[12+c]===empty) cols[12+c]=new Float64Array(bins);
      for(let k=0;k<bins;k++) {
        cols[12+c]![k]=response.out[f]![c]![k]!/response.flat[0]!-cols[c]![k]!;
      }
    }
  });
}

// Integrate each radial mass against separable linear pixel tents on a
// dyadic grid. A continuous crossfade transfers the far field to coarser
// grids. Store one octant, sharing weights under all eight symmetries.
function quadrature(pitch:number,layered:boolean) {
  const levels=new Array<Map<number,number[]>>();
  const radius=(level:number)=>layered ? (level===0 ? 3 : level===1 ? 5 : 9) :
    level===0 ? 6 : level===1 ? 14 : 20;
  const steps=layered ? 16 : 48;
  const cs=Array.from({length:steps},(_,i)=>Math.cos((i+.5)*Math.PI/(4*steps)));
  const sn=cs.map(v=>Math.sqrt(1-v*v));
  // Accumulate azimuth weights once per radius before applying spectral columns.
  const ring=new Float64Array(1024);
  const keys:number[]=[];
  function deposit(l:number,r:number,k:number,share:number) {
    const level=levels[l]??=new Map<number,number[]>();
    for(let i=0;i<steps;i++) {
      const x=r*cs[i]!, y=r*sn[i]!, u=Math.floor(x), v=Math.floor(y);
      for(let m=u;m<=u+1;m++) for(let n=v;n<=v+1;n++) {
        const key=32*Math.max(m,n)+Math.min(m,n);
        const w=(1-Math.abs(m-x))*(1-Math.abs(n-y));
        if (!w) continue;
        if (!ring[key]) keys.push(key);
        ring[key]!+=w;
      }
    }
    for(const key of keys) {
      let tap=level.get(key);
      if (!tap) { tap=[]; level.set(key,tap); }
      const scale=share*ring[key]!/(8*steps);
      tap.push(k,scale);
      ring[key]=0;
    }
    keys.length=0;
  }
  for(let k=0;k<bins;k++) {
    let l=0,r=k*2/pitch;
    while(r>radius(l)) { l++; r/=2; }
    const t=Math.max(0,4*r/radius(l)-3);
    if (t<1) deposit(l,r,k,1-t);
    if (t>0) deposit(l+1,r/2,k,t);
  }
  return {pitch,levels,layered};
}

// King-type lens glare, independent of the film return. Integrate a
// difference of Lorentzians in area and normalise on the sampled field.
function lensGlare(share:number,inner:number,outer:number) {
  const cumulative=(r:number)=>Math.log((1+(r/inner)**2)/(1+(r/outer)**2));
  const norm=share/cumulative(2*bins-1);
  const mass=Float64Array.from({length:bins},(_,i)=>norm*(cumulative(2*i+1)-cumulative(Math.max(0,2*i-1))));
  return {share,mass};
}
const standard=lensGlare(.02,60,960);
const night=lensGlare(.05,100,1800);
export function controlOptics(stock:Medium) {
  return stock.id==='cinestill' || stock.id==='vision3_500t_remjet';
}

// Decoding a reference frame requires only four radial rows per
// aperture and field point. Restore unit DC after log quantisation.
function continuum(speed:number) {
  const flat=new Float32Array(12);
  const out=referencePSF[speed]!.map(aperture=>{
    const columns=Array<Float64Array>(16).fill(empty);
    aperture.forEach((encoded,c)=>{
      const a=unpack(encoded);
      if(c<3) {
        flat[c*5]=1;
        const gain=1/a.reduce((s,v)=>s+v,0);
        for(let k=0;k<bins;k++) a[k]!*=gain;
      }
      columns[c===3 ? 3 : 5*c]=a;
    });
    return columns;
  });
  return {out,flat};
}

// Geometry depends on the sampling pitch alone. Keep one grid for stock
// changes, and the last few projected stencils for repeated A/B switches.
let geometry:ReturnType<typeof quadrature>|undefined;
const recent=new Map<string,{flat:Float32Array<ArrayBuffer>;levels:Float32Array<ArrayBuffer>[]}>();
export function stencils(stock:Medium,pitch:number,sources?:Spectrum[],lineNm?:number,speed=0,field=false,options:HalationOptions={}) {
  const key=tableId(stock,options.plate,options.supportEra)+':'+pitch+':'+lineNm+':'+speed+':'+field;
  const cached=!sources && recent.get(key);
  if (cached) return cached;
  const layered=stock.id==='cinestill';
  const useReference=layered && !sources && (options.plate??'black')==='black';
  const {out,flat}=useReference ? continuum(speed) : projectKernels(stock,sources,lineNm,speed,options);
  if (useReference && lineNm) applyLine(stock,out,lineNm,speed,options);
  if (geometry?.pitch!==pitch || geometry.layered!==layered) geometry=quadrature(pitch,layered);
  // Split off the diffuse lens share at the measured flat response.
  // Ignore second-order scattering of this already diffuse light. Keep the
  // radiometry row independent so it measures the film alone.
  const glare=controlOptics(stock) ? night : standard;
  for(const aperture of out) for(let j=0;j<4;j++) for(let c=0;c<3;c++) {
    const row=aperture[4*j+c]!, gain=flat[4*c+j]!;
    if (row===empty) continue;
    for(let k=0;k<bins;k++) row[k]=(1-glare.share)*row[k]!+gain*glare.mass[k]!;
  }
  // Keep field endpoints in adjacent blocks with identical offsets.
  const columns=(field ? out : out.slice(0,2)).flat();
  const blocks=columns.length/32;
  const active=columns.map((_,i)=>i).filter(i=>columns[i]!.some(v=>v!==0));
  const levels=geometry.levels.map(level=>{
    const taps=new Float32Array(level.size*36*blocks);
    let p=0;
    for(const [offset,samples] of level) {
      let used=false;
      for(const i of active) {
        const column=columns[i]!;
        let value=0;
        for(let j=0;j<samples.length;j+=2) value+=samples[j+1]!*column[samples[j]!]!;
        taps[p+4+i+4*Math.floor(i/32)]=value;
        used ||= value!==0;
      }
      // Keep zero taps aligned across speeds for the fused dispatch.
      if (!used && !layered) continue;
      taps[p]=offset>>5;
      taps[p+1]=offset%32;
      p+=36*blocks;
    }
    return taps.slice(0,p);
  });
  if (!sources) {
    if (recent.size>=8) recent.delete(recent.keys().next().value!);
    recent.set(key,{flat,levels});
  }
  return {flat,levels};
}

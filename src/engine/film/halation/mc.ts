import catalogue from '../../../../data/parts/catalogue.json';
import {sample, type Medium} from '../device';

// Narrow cells at the sodium doublet and the steep green/red crossover.
// Include UV and IR tails for plates and extended-red stocks.
export const bands = [365,390,415,440,460,480,500,520,540,555,570,580,589,596,605,620,635,650,670,695,720,760,810,870];
export const bins = 1501; // 2 µm centres, last cell includes overflow
// Legacy prior for the other stocks.
// See tools/film/halation.md for the sweep and source measurements.
export const coating = {um:17, scatter:.12, g:.72};

// The reverse lobe represents reflection from tabular grain faces.
// A normal gelatin/AgX interface gives about 3.6% (estimate).
export const negative800 = {...coating, peakOD:[.25,.6,1.4], back:((2.2-1.5)/(2.2+1.5))**2};

export type SupportEra = 'current'|'2016';
export const legacyStocks = ['portra','portra_800','portra_160','ektar','gold_200'];
export function support(stock:Medium,era:SupportEra='current') {
  const base = stock.base!;
  const od = stock.params.backingOD!;
  if (!(od>=0 && Number.isFinite(od))) throw Error('Invalid backing density');
  const acetate=stock.id==='cinestill' || (era==='2016' && legacyStocks.includes(stock.id));
  return {od, n:acetate ? 1.485 : base.index, um:acetate ? 127 : 1000*base.mm, reverse:stock.halation?.order==='base-first'};
}

export function reflectance(n:number, cosine:number) {
  const t = 1-n*n*(1-cosine*cosine);
  if (t<=0) return 1;
  const c = Math.sqrt(t);
  return .5*(((n*cosine-c)/(n*cosine+c))**2+((cosine-n*c)/(cosine+n*c))**2);
}

// Rem-jet era H-1-5219, March 2022 p4. Keep the camera's original
// sensitometry for the flat field. Use the denser transcription for paths.
// At the censored red end continue the last log slope to one more
// transport band. This is an estimate, confined to the 800T transport.
const measured = catalogue.vision3_500t_remjet.logSensitivity;
export const vision = [[...measured[0]!,[695,.82]], ...measured.slice(1)];
export const gate = {plate:.05, specular:.25, gap:25, baseOD:.005, haze:.003};
export type Plate = 'black'|'anodised'|'chrome';
export function cameraGate(plate:Plate,nm:number) {
  // Marshall et al. coupons as proxies. Chrome and the IR slope are
  // estimates. Never apply a plate gain to rays trapped by TIR.
  if (plate==='chrome') return {...gate,plate:.60,specular:.9};
  if (plate==='anodised') return {...gate,plate:.05+.30*Math.min(1,Math.max(0,(nm-680)/100))};
  return gate;
}
export function tableId(stock:Medium,plate:Plate='black',era:SupportEra='current') {
  if(stock.id==='cinestill' && plate!=='black') return stock.id+'-'+plate;
  if(era==='2016' && legacyStocks.includes(stock.id)) return stock.id+'-2016';
  return stock.id;
}
export const edgeSlope = .45;

// Beer-Lambert absorption along each free flight. Importance sample the
// deposit depth from the truncated exponential, continuing with the exact
// surviving weight. Angles are relative to the normal in index-matched gel.
export function transport(stock:Medium, nm:number, f:number, photons:number, fit:typeof coating & {back?:number;peakOD?:number[]}=stock.id==='cinestill' ? negative800 : coating,
                          chief=0, camera=gate, separatePlate=false, era:SupportEra='current') {
  const {od,n,um,reverse} = support(stock,era);
  const mono = stock.logSensitivity.length===1;
  const depth = stock.id==='rollei_infrared_400' ? 7.5 : fit.um;
  const detailed=stock.id==='cinestill';
  // Negative indices denote passive layers (-2 clear interlayer, -1 yellow).
  // Within a record, the coarse, faster grains face the lens.
  const records = detailed ? [2,2,2,-1,1,1,1,-2,0,0,0] : mono ? [0] : [2,-1,1,0];
  const thickness = detailed ? [1.5,1.5,1.5,1,1.5,1.5,1.5,1,2,2,2].map(t=>t*depth/17)
    : mono ? [depth] : [5,1,5,6].map(t=>t*depth/17);
  const speed = (i:number)=>detailed ? i%4 : 0;
  const absorption = records.map((c,i)=>{
    if (c===-2) return 0;
    if (c<0) return Math.LN10*.7*Math.exp(-.5*((nm-450)/42)**2)/thickness[i]!;
    const curve = (detailed ? vision : stock.logSensitivity)[c]!;
    const sensitivity = nm<curve[0]![0]! || nm>curve.at(-1)![0]! ? 0 :
      10**(sample(curve,nm)-Math.max(...curve.map(row=>row[1]!)));
    const peak = detailed ? (fit.peakOD??negative800.peakOD)[c]!/3 : mono ? .6 : [.25,1,.8][c]!;
    return Math.LN10*sensitivity*peak/thickness[i]!;
  });
  // Effective grain radii in µm for the high speed stack. A smooth
  // Rayleigh-to-geometric cross section and forward HG moment proxy.
  const size=records.map((_,i)=>2*Math.PI*n*1000*[.55,.32,.18][speed(i)]!/nm);
  const scatter = records.map((c,i)=>fit.scatter*(c<0 ? .1 :
    detailed ? 1/(1+(3/size[i]!)**4) : 1));
  if (reverse) {
    records.reverse(); thickness.reverse(); absorption.reverse(); scatter.reverse();
  }
  const layers=Array.from({length:detailed ? 3 : 1},()=>({
    direct:stock.logSensitivity.map(()=>new Float64Array(bins)),
    front:separatePlate ? stock.logSensitivity.map(()=>new Float64Array(bins)) : [],
    repeat:separatePlate ? stock.logSensitivity.map(()=>new Float64Array(bins)) : [],
    plate:separatePlate ? stock.logSensitivity.map(()=>new Float64Array(bins)) : [],
    returned:stock.logSensitivity.map(()=>new Float64Array(bins))
  }));
  const bulk=od+(detailed ? camera.baseOD : 0);
  let seed = 0x7a41 + nm;
  const random = () => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)+.5)/4294967296;
  let overflow=0, escape=0, filter=0, backing=0, residual=0;
  for (let k=0;k<photons;k++) {
    const slope2 = (k+random())/photons/(4*f*f);
    const az=chief ? 2*Math.PI*random() : 0;
    const sx=chief+Math.sqrt(slope2)*Math.cos(az), sy=Math.sqrt(slope2)*Math.sin(az);
    const refract=1/(n*Math.sqrt(1+sx*sx+sy*sy));
    let u=sx*refract, v=sy*refract, w=Math.sqrt(1-u*u-v*v);
    let x=0, y=0, z=0, i=0, energy=1/photons, reflected=false, plate=false;
    let front=false, trips=0;
    if (reverse) {
      x=um*u/w;
      energy*=10**(-od/w);
      backing+=1/photons-energy;
    }
    for (let step=0;step<512 && energy>1e-9/photons;step++) {
      const face = ((w>0 ? thickness[i]! : 0)-z)/w;
      const path = -Math.log(random())/scatter[i]!;
      const d = Math.min(face,path);
      const a = absorption[i]!;
      const loss = -Math.expm1(-a*d);
      const c = records[i]!;
      if (c<0) filter+=energy*loss;
      else if (loss>0) {
        const s = -Math.log1p(-random()*loss)/a;
        const r = Math.sqrt((x+s*u)**2+(y+s*v)**2)/2;
        const {direct,returned}=layers[speed(i)]!;
        if (r>bins-1) overflow+=energy*loss;
        const j = Math.min(bins-2,Math.floor(r)), t=Math.min(1,r-j);
        const row = (reflected ? returned : direct)[c]!;
        row[j]!+=energy*loss*(1-t);
        row[j+1]!+=energy*loss*t;
        // Overlapping diagnostic subsets, never extra exposure.
        if (separatePlate) {
          const layer=layers[speed(i)]!;
          for (const subset of [plate ? layer.plate : null, front ? layer.front : null, trips>1 ? layer.repeat : null]) {
            if (!subset) continue;
            subset[c]![j]!+=energy*loss*(1-t);
            subset[c]![j+1]!+=energy*loss*t;
          }
        }
      }
      energy*=1-loss;
      x+=u*d; y+=v*d; z+=w*d;
      if (path<face) {
        // Inverse Henyey–Greenstein CDF, rotated into the current ray frame.
        const grain=detailed && c>=0;
        const reverseLobe=grain && fit.back && random()<fit.back;
        const g=grain ? (reverseLobe ? -1 : 1)*size[i]!/(size[i]!+1) : fit.g;
        const h=random();
        const cos=g===0 ? 2*h-1 : (1+g*g-((1-g*g)/(1-g+2*g*h))**2)/(2*g);
        const phi=2*Math.PI*random(), sin=Math.sqrt(Math.max(0,1-cos*cos));
        const b=sin*Math.cos(phi), l=sin*Math.sin(phi);
        const m=Math.sqrt(u*u+v*v), p=m ? u/m : 1, q=m ? v/m : 0;
        u=p*(m*cos+w*b)-q*l;
        v=q*(m*cos+w*b)+p*l;
        w=Math.max(-1,Math.min(1,w*cos-m*b));
        continue;
      }
      const next=i+(w>0 ? 1 : -1);
      if (next>=0 && next<records.length) {
        i=next; z=w>0 ? 0 : thickness[i]!;
        continue;
      }
      const baseSide=(w>0)!==reverse;
      if (!baseSide) {
        front=true;
        const R=reflectance(n,Math.abs(w));
        escape+=energy*(1-R);
        energy*=R;
        w=-w;
      } else {
        trips++;
        reflected=true;
        // Trace through the support, including rare volume scatter.
        // zBase increases from the emulsion towards the plate.
        let zBase=0;
        w=Math.abs(w);
        for(let bounce=0;bounce<128;bounce++) {
          const face=((w>0 ? um : 0)-zBase)/w;
          const path=detailed ? -Math.log(random())*um/camera.haze : Infinity;
          const d=Math.min(face,path);
          const pass=10**(-bulk*d/um);
          backing+=energy*(1-pass);
          energy*=pass;
          x+=d*u; y+=d*v; zBase+=d*w;
          if (path<face) {
            w=2*random()-1;
            const phi=2*Math.PI*random(), m=Math.sqrt(1-w*w);
            u=m*Math.cos(phi); v=m*Math.sin(phi);
            continue;
          }
          if (w<0) break;
          zBase=um;
          const R=reflectance(n,w);
          if (!detailed || !camera.plate || R===1) {
            escape+=energy*(1-R);
            energy*=R;
            w=-w;
            continue;
          }
          // Importance-sample the Fresnel and plate branches. Account
          // for plate absorption before choosing the surviving path.
          const keep=R+(1-R)*camera.plate;
          backing+=energy*(1-keep);
          energy*=keep;
          if (random()*keep<R) { w=-w; continue; }
          plate=true;
          let a=n*u,b=n*v;
          for(let visit=0;visit<32;visit++) {
            const dz=camera.gap/Math.sqrt(1-a*a-b*b);
            x+=dz*a; y+=dz*b;
            if(random()>camera.specular) {
              const m=Math.sqrt(random()), phi=2*Math.PI*random();
              a=m*Math.cos(phi); b=m*Math.sin(phi);
            }
            const air=Math.sqrt(1-a*a-b*b);
            x+=camera.gap*a/air; y+=camera.gap*b/air;
            if(random()>=reflectance(1/n,air)) break;
            backing+=energy*(1-camera.plate);
            energy*=camera.plate;
          }
          u=a/n; v=b/n; w=-Math.sqrt(1-u*u-v*v);
        }
        if (reverse) w=-w;
      }
      z=w>0 ? 0 : thickness[i]!;
    }
    residual+=energy;
  }
  const combine=(key:'direct'|'returned')=>stock.logSensitivity.map((_,c)=>{
    const total=new Float64Array(bins);
    for(const layer of layers) layer[key][c]!.forEach((mass,i)=>total[i]!+=mass);
    return total;
  });
  return {direct:combine('direct'),returned:combine('returned'),layers,overflow,escape,filter,backing,residual};
}

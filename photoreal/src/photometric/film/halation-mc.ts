import {sample, type Medium} from './device';

// Narrow cells at the sodium doublet and the steep green/red crossover.
// Include UV and IR tails for plates and extended-red stocks.
export const bands = [365,390,415,440,460,480,500,520,540,555,570,580,589,596,605,620,635,650,670,695,720,760,810,870];
export const bins = 1501; // 2 µm centres, last cell includes overflow
// Joint fit of the 800T coating, used as a prior for the other stocks.
// See tools/film/halation.md for the sweep and source measurements.
export const coating = {um:17, scatter:.12, g:.72};

export function support(stock:Medium) {
  const base = stock.base!;
  const od = stock.params.backingOD!;
  if (!(od>=0 && Number.isFinite(od))) throw Error('Invalid backing density');
  return {od, n:base.index, um:1000*base.mm, reverse:stock.halation?.order==='base-first'};
}

export function reflectance(n:number, cosine:number) {
  const t = 1-n*n*(1-cosine*cosine);
  if (t<=0) return 1;
  const c = Math.sqrt(t);
  return .5*(((n*cosine-c)/(n*cosine+c))**2+((cosine-n*c)/(cosine+n*c))**2);
}

// Beer-Lambert absorption along each free flight. Importance sample the
// deposit depth from the truncated exponential, continuing with the exact
// surviving weight. Angles are relative to the normal in index-matched gel.
export function transport(stock:Medium, nm:number, f:number, photons:number, fit=coating) {
  const {od,n,um,reverse} = support(stock);
  const mono = stock.logSensitivity.length===1;
  const depth = stock.id==='rollei_infrared_400' ? 7.5 : fit.um;
  const records = mono ? [0] : [2,-1,1,0];
  const thickness = mono ? [depth] : [5,1,5,6].map(t=>t*depth/17);
  // Peak AgX optical densities are assumptions, independent of the fit.
  const absorption = records.map((c,i)=>{
    if (c<0) return Math.LN10*.7*Math.exp(-.5*((nm-450)/42)**2)/thickness[i]!;
    const curve = stock.logSensitivity[c]!;
    const sensitivity = nm<curve[0]![0]! || nm>curve.at(-1)![0]! ? 0 :
      10**(sample(curve,nm)-Math.max(...curve.map(row=>row[1]!)));
    return Math.LN10*sensitivity*(mono ? .6 : [.25,1,.8][c]!)/thickness[i]!;
  });
  const scatter = records.map(c=>fit.scatter*(c<0 ? .1 : 1));
  if (reverse) {
    records.reverse(); thickness.reverse(); absorption.reverse(); scatter.reverse();
  }
  const direct = stock.logSensitivity.map(()=>new Float64Array(bins));
  const returned = direct.map(()=>new Float64Array(bins));
  let seed = 0x7a41 + nm;
  const random = () => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)+.5)/4294967296;
  let escape=0, filter=0, backing=0, residual=0;
  for (let k=0;k<photons;k++) {
    const slope2 = (k+random())/photons/(4*f*f);
    // Rotational symmetry lets us fix the initial azimuth.
    let u=Math.sqrt(slope2/(1+slope2))/n, v=0, w=Math.sqrt(1-u*u);
    let x=0, y=0, z=0, i=0, energy=1/photons, reflected=false;
    if (reverse) {
      x=um*u/w;
      energy*=10**(-od/w);
      backing+=1/photons-energy;
    }
    for (let step=0;step<256 && energy>1e-9/photons;step++) {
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
        const row = (reflected ? returned : direct)[c]!;
        const j = Math.min(bins-2,Math.floor(r)), t=Math.min(1,r-j);
        row[j]!+=energy*loss*(1-t);
        row[j+1]!+=energy*loss*t;
      }
      energy*=1-loss;
      x+=u*d; y+=v*d; z+=w*d;
      if (path<face) {
        // Inverse Henyey–Greenstein CDF, rotated into the current ray frame.
        const g=fit.g, h=random();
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
      const cosine=Math.abs(w);
      const pass=baseSide ? 10**(-od/cosine) : 1;
      const R=reflectance(n,cosine);
      backing+=energy*(1-pass)*(1+pass*R);
      escape+=energy*pass*(1-R);
      energy*=pass*pass*R;
      if (baseSide) {
        x+=2*um*u/cosine; y+=2*um*v/cosine;
        reflected=true;
      }
      w=-w;
      z=w>0 ? 0 : thickness[i]!;
    }
    residual+=energy;
  }
  return {direct,returned,escape,filter,backing,residual};
}

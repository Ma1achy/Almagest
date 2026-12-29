import { it, expect } from 'vitest';
import { PHYSICAL_CAMERA_PRESETS } from '../../src/engine/config';
import { EYE_WAVELENGTHS_UM } from '../../src/makers/galaxy/physics/cones';
import { bandKernel } from '../../src/engine/camera/observe/psf';
import { wingsOf, wingAt } from '../../src/engine/camera/observe/wings';
import { DEFAULT_LOOK, LOOKS, lookWeights } from '../../src/engine/camera/graph/looks';
import look from '../../src/engine/camera/shaders/look.wgsl?raw';
import wings from '../../src/engine/camera/shaders/telescope-wings.wgsl?raw';
import { filmDevice } from '../../src/engine/film/device';
import { loadTable, projectKernels, stencils } from '../../src/engine/film/halation';
import { plot, save } from './glow-plot';

const width = 1024, centre = width/2, pitchArcsec = 60;
const linear = (a:Float64Array, x:number) => {
  const i = Math.floor(x), u = x-i;
  return (1-u)*(a[i]??0) + u*(a[i+1]??0);
};
const axis = (n:number, f:(x:number)=>number) => Float64Array.from({length:n},(_,i)=>f(i));

function screen(peak:number) {
  const l = LOOKS[DEFAULT_LOOK], mix = lookWeights(l,width);
  const k = bandKernel(PHYSICAL_CAMERA_PRESETS.ideal_space,EYE_WAVELENGTHS_UM[1],pitchArcsec);
  expect(k.radius).toBe(1);
  const cap = /SCREEN_MOST = (\d+)\.\/(\d+)/.exec(look)!;
  const limit = Number(cap[1])/Number(cap[2]);
  const weights = /let w = array\(([^)]+)\)/.exec(look)![1]!.split(',').map(Number);
  const down = Number(/let d = (\.[0-9]+)\//.exec(look)![1]);
  const up = Number(/let d = (\.[0-9]+)\//.exec(look.slice(look.indexOf('fn up(')))![1]);
  const chains = [-1,0,1].map(dx => {
    let a = axis(width/2,x=>weights[centre+dx-2*x+1]??0);
    return mix.map((_,level)=>{
      if (level) a = axis(a.length/2,x=>(linear(a,2*x+.5-down)+linear(a,2*x+.5+down))/2);
      let b = a;
      for (let j=0;j<level;j++) b = axis(2*b.length,x=>(linear(b,x/2-.25-up)+linear(b,x/2-.25+up))/2);
      return axis(width,x=>linear(b,x/2-.25));
    });
  });
  return (x:number,y:number) => {
    let sum = 0;
    for (let i=0;i<9;i++) {
      const v = Math.min(k.flux[i]!,limit/peak);
      mix.forEach(([w],n)=>sum += v*w*chains[i%3]![n]![centre+x]!*chains[Math.floor(i/3)]![n]![centre+y]!);
    }
    return l.glare*sum;
  };
}

const ring = (r:number, at:(x:number,y:number)=>number) => {
  let total = 0, n = 0;
  for (let y=-r;y<=r;y++) for (let x=-r;x<=r;x++) if (Math.round(Math.hypot(x,y))===r) {
    total += at(x,y);
    n++;
  }
  return total/n;
};

function eye() {
  const camera = PHYSICAL_CAMERA_PRESETS.human_eye;
  const k = bandKernel(camera,EYE_WAVELENGTHS_UM[1],pitchArcsec,width-1);
  const law = wingsOf(camera,EYE_WAVELENGTHS_UM,pitchArcsec);
  const grid = Number(/const GRID = (\d+)u/.exec(wings)![1]), r = k.radius;
  const centreWeight = k.flux[2*r*(r+1)]!;
  console.log('eye support and peak',r,centreWeight,'middle cone',EYE_WAVELENGTHS_UM[1]);
  const spread = (x:number,y:number)=>{
    const distance = Math.hypot(x,y,grid/2);
    const scale = distance/Math.hypot(x,y);
    const taper = Math.max(0,Math.min(1,(Math.max(Math.abs(x),Math.abs(y))-r)/grid+.5));
    return taper*wingAt(law,x*scale,y*scale,1);
  };
  return (x:number,y:number) => {
    let value = Math.max(Math.abs(x),Math.abs(y))<=r ? k.flux[(y+r)*(2*r+1)+x+r]! : 0;
    const a = (x+.5)/grid-.5, b = (y+.5)/grid-.5;
    for (const i of [Math.floor(a),Math.ceil(a)]) for (const j of [Math.floor(b),Math.ceil(b)])
      value += (1-Math.abs(a-i))*(1-Math.abs(b-j))*spread((i+.5)*grid-.5,(j+.5)*grid-.5);
    return value;
  };
}

async function filmProfile() {
  await loadTable('portra');
  const stock = filmDevice('portra').stock, pitchUm = 12;
  const {out,flat} = projectKernels(stock), mass = out[0]![5]!;
  // source: standard lensGlare in halation.ts, sampled in the same 2 μm bins as the scattering table.
  const cumulative = (r:number) => Math.log((1+(r/60)**2)/(1+(r/960)**2));
  const reference = mass.map((v,i)=>.98*v + flat[5]!*.02*(cumulative(2*i+1)-cumulative(Math.max(0,2*i-1)))/cumulative(2*mass.length-1));
  const edges = [48,96,192,384,768,1536];
  const rings = (r:number) => edges.findIndex((v,i)=>r>=v && r<edges[i+1]!);
  const got = edges.slice(1).map(()=>0), want = [...got];
  reference.forEach((v,i)=>{const j = rings(2*i); if(j>=0) want[j]!+=v;});
  const {levels} = stencils(stock,pitchUm);
  levels.forEach((taps,level)=>{
    const d = 2**level;
    for(let k=0;k<taps.length;k+=36) {
      const x = taps[k]!, y = taps[k+1]!, value = 8*taps[k+9]!/(d*d);
      if (!value) continue;
      for (let i=-d+1;i<d;i++) for (let j=-d+1;j<d;j++) {
        const n = rings(Math.hypot(d*x+i,d*y+j)*pitchUm);
        if (n>=0) got[n]! += value*(1-Math.abs(i/d))*(1-Math.abs(j/d));
      }
    }
  });
  return got.map((v,i)=>v/want[i]!);
}

it('measures radial gain against circular diffraction, ocular glare and the film transport table', async () => {
  const radii = [4,8,16,32,64,128,256], angles = [1,2,3,4,5,6,7];
  const gain = (peak:number) => {
    const sample = screen(peak);
    // source: ring-averaged Airy wings, bandKernel in psf.ts.
    const theta = .206264806247*EYE_WAVELENGTHS_UM[1]/(4*pitchArcsec);
    return radii.map(r=>ring(r,sample)/ring(r,(x,y)=>theta/(Math.PI*Math.hypot(x,y))**3));
  };
  const white = gain(1), sun = gain(1e5), human = eye();
  // source: CIE 146:2002 age-adjusted Stiles-Holladay, age 35, angle in degrees.
  const ocular = angles.map(deg=>ring(deg*60,human)/(10*(1+(35/70)**4)/deg**2*(Math.PI/10800)**2));
  const film = await filmProfile();
  console.log('ratios', {white,sun,ocular,film});
  for (const v of [...white,...sun,...ocular,...film]) expect(Number.isFinite(v) && v>0).toBe(true);
  expect(Math.max(...film.map(v=>Math.abs(v-1)))).toBeLessThan(.25);
  const labels = (values:number[]):[number,string][]=>values.map((x,i)=>[i,String(x)]);
  plot('glow-profiles','How much light reaches each radius?','Linear green light before tone mapping. The reference is 1×. These radial laws are unchanged by the range fixes.',[
    {title:'Ideal camera with Gallery',note:'log₁₀ of light / Airy wing, by radius (px) at 60 arcsec per pixel',range:[-2,5],ticks:[-2,0,2,4],labels:labels(radii),
      lines:[['At white',white.map(Math.log10)],['100,000 × white',sun.map(Math.log10)]]},
    {title:'Human eye',note:'Light / CIE 146 age-adjusted glare, age 35, by angle (degrees)',range:[0,1],ticks:[0,.5,1],labels:labels(angles),
      lines:[['CIE',angles.map(()=>1)],['Eye',ocular]]},
    {title:'Portra, f/1.8',note:'Energy / tabulated return plus lens scatter, by octave starting at radius (µm). 12 µm sampling.',range:[.75,1.25],ticks:[.75,1,1.25],
      labels:labels([48,96,192,384,768]),lines:[['Reference',film.map(()=>1)],['Stencil',film]]}
  ]);
  save('glow-profiles.csv',['profile,radius,before_ratio,after_ratio',...[white,sun,ocular,film].flatMap((values,i)=>values.map((v,j)=>
    [['gallery_white_px','gallery_sun_px','eye_deg','portra_um'][i],i<2?radii[j]:i===2?angles[j]:48*2**j,v,v].join(',')))].join('\n'));
},30000);

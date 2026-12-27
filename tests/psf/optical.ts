import { PHYSICAL_CAMERA_PRESETS as cameras } from '../../src/engine/config/physical-cameras.gen';
import { REGISTERED_BANDS } from '../../src/makers/galaxy/bands.gen';
import { computePolychromaticBandPsf } from '../../src/engine/camera/camera-optics';
import reference from './reference.json' with { type: 'json' };
import { crossing } from './measure';

// Reconstruct the optical diagnostic upstream of detector integration. STPSF
// widths are radial half-height diameters and use 2 arcsec aperture photometry.
export function compareOptical(id:keyof typeof reference) {
  const b = REGISTERED_BANDS.find(b=>b.id===id)!;
  const um = b.effectiveWavelengthUm;
  const camera = id.startsWith('roman') ? cameras.roman_wfi : id.startsWith('jwst.miri') ?
    cameras.jwst_miri : um<2.4 ? cameras.jwst_nircam : cameras.jwst_nircam_lw;
  const pitch = .206264806247*um/camera.apertureDiameterM/3;
  const n = 1024;
  const p = computePolychromaticBandPsf({...camera,seeingFwhmArcsec:0},um,n,pitch,17,[],2,b.psfWavelengthsUm);
  function cubic(a:number,b:number,c:number,d:number,t:number) {
    return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)));
  }
  function value(x:number,y:number) {
    const i=Math.floor(x), j=Math.floor(y);
    const k=(j+n/2)*n+i+n/2;
    const row=(l:number)=>cubic(p[l-1]!,p[l]!,p[l+1]!,p[l+2]!,x-i);
    return Math.max(0,cubic(row(k-n),row(k),row(k+n),row(k+2*n),y-j));
  }
  const radial=new Float64Array(2001);
  const angular=new Float64Array(360);
  for (let i=0;i<720;i++) {
    const x=Math.cos(i*Math.PI/360), y=Math.sin(i*Math.PI/360);
    for (let j=0;j<=2000;j++) {
      const r=j/(1000*pitch);
      radial[j]!+=value(x*r,y*r);
    }
    const end=camera.stpsf==='MIRI' ? 39 : Math.min(39,2/pitch);
    for (let r=21;r<=end;r+=.1) angular[i%360]!+=r*value(x*r,y*r);
  }
  const fwhm=2*crossing(Array.from(radial),radial[0]!/2)!;
  const ee=[0];
  for (let i=1;i<=2000;i++) ee.push(ee[i-1]!+radial[i]!*i+radial[i-1]!*(i-1));
  const smooth=angular.map((_,i)=>{
    let s=0;
    for(let k=-8;k<=8;k++) s+=angular[(360+i+k)%360]!*Math.exp(-k*k/8);
    return s;
  });
  const max=Math.max(...smooth);
  const contrast=max*360/smooth.reduce((s,v)=>s+v,0);
  const windows=camera.stpsf==='WFI' ? [12,48,71,109,132,168] :
    camera.stpsf==='MIRI' ? [175,25,85,145] : [0,30,90,150];
  const axes=windows.map(deg=>{
    let idx=2*deg;
    for(let k=-12;k<=12;k++) {
      const i=(360+2*deg+k)%360;
      if(smooth[i]!>smooth[idx]!) idx=i;
    }
    return idx/2;
  });
  const brightness=axes.map(x=>smooth[2*x]!/max);
  const values=[fwhm,...[100,200,500].map(i=>ee[i]!/ee[2000]!),contrast];
  return {id,values,axes,brightness,ref:reference[id]};
}

import {readFileSync} from 'node:fs';
import miri from './miri.json' with {type:'json'};
import axes from './axes.json' with { type: 'json' };
import type { compareOptical } from './optical';
import native from './native.json' with { type: 'json' };
import type { Metrics } from './measure';

// Regression limits refer to the arithmetic and sampling of the calculation,
// not the astronomical accuracy of the fitted model. See README.md.
export function compareNative(id:string,row:Metrics) {
  if (!Object.hasOwn(native,id)) return;
  const entry=native[id as keyof typeof native];
  const aperture=row.ee[entry.radius]!;
  const values=[row.fwhm,row.ee[1]!/aperture,row.ee[3]!/aperture];
  const residual=values.map((v,i)=>v-entry.ref[i]!);
  const drift=values.map((v,i)=>v-entry.fit[i]!);
  const z='sigma' in entry ? (row.peak/row.flux/aperture-entry.peak)/entry.sigma : undefined;
  return {values,residual,drift,z};
}

export type Exposure = Metrics & {camera:string;id:string;field:string;um:number;pitch:number;disc:number};


// Store independent observables rather than pixels. Include the chromatic
// and detector-position samples so a collapsed passband or field cannot
// hide behind a good effective-wavelength result.
export function signature(row:Exposure) {
  return [row.fwhm,row.x,row.y,row.ee[1]!,row.ee[3]!,row.ee[10]!,
    row.mtf.radial[64]!,row.mtf.tangential[64]!,row.mtf.mean[32]!,
    row.mtf.mtf50 ?? -1,row.mtf.cutoff ?? -1,
    ...row.rings.map(ring=>Math.max(...ring.profile))];
}

export function drift(row:Exposure, expected:readonly number[]) {
  const values=signature(row);
  if (values.length!==expected.length) throw Error('Missing regression statistic');
  // Equal-area FWHM changes discretely by contour subcells. A tiny FFT
  // residual at large radius has a greater lever arm on first moments.
  const bounds=[.002,.001,.001,2e-5,2e-5,2e-5,2e-5,2e-5,2e-5,2e-5,1e-4];
  const failures:string[]=[];
  for (const [i,v] of values.entries()) {
    const tolerance=bounds[i] ?? 2e-6;
    if (!(Math.abs(v-expected[i]!)<=tolerance))
      failures.push(row.id+' '+row.field+' '+row.um+' column '+i+' '+v+' vs '+expected[i]);
  }
  return failures;
}

// Key by the optical setup, never by Playwright shard or enumeration order.
// Some survey channels deliberately use identical wavelengths.
const baseline = new Map<string,number[]>();
for (const line of readFileSync(new URL('./regression.csv',import.meta.url),'utf8').trim().split('\n').slice(1)) {
  const [key,...values]=line.split(',');
  baseline.set(key!,values.map(Number));
}
export function missingResponses(rows:readonly Exposure[]) {
  const observed=new Set(rows.map(r=>[r.camera,r.id,r.field,r.um].join('/')));
  return Array.from(baseline.keys()).filter(key=>!observed.has(key));
}

type Vanes = readonly {angleDeg:number}[];

// Angle in the detector frame, increasing towards increasing row. Use the
// outer annulus, where both the PS1 and Rubin shadows are resolved.
function rotation(row:Exposure, vanes:Vanes) {
  const visit=Number(row.field.slice('rotation'.length));
  const ring=row.rings.at(-1)!;
  const axes=[...new Set(vanes.map(v=>Math.round((v.angleDeg+270-visit)%180*100)/100))];
  return axes.map(axis=>{
    const error=(a:number)=>Math.abs((a-axis+270)%180-90);
    const match=[...ring.spikes].sort((a,b)=>error(a.degrees)-error(b.degrees))[0];
    return {axis,actual:match?.degrees,delta:match ? error(match.degrees) : Infinity};
  });
}

export function check(row:Exposure, vanes:Vanes=[]) {
  const key=[row.camera,row.id,row.field,row.um].join('/');
  const prior=baseline.get(key);
  const failures=prior ? drift(row,prior) : ['No optical baseline for '+key];
  function limit(label:string,delta:number,bound:number) {
    if (!(Math.abs(delta)<bound)) failures.push(key+' '+label+' residual '+delta+' exceeds '+bound);
  }
  if (!(row.fwhm>0)) failures.push(key+' invalid width');
  limit('EE total',row.ee.at(-1)!-1,5e-8);
  if (row.field.startsWith('radius')) {
    const radius=Number(row.field.slice(6));
    // Even the edge stamp spans only 1% of the field radius.
    limit('SDSS transmission',row.flux-(1-radius**2*(.318-.286)/(1-.286)),.0001);
  }
  if (row.field==='airy') {
    limit('FWHM',row.fwhm/row.disc-1.028,.012);
    limit('EE ratio',row.ee[8]!/row.ee[32]!-.82643/.95131,.006);
    limit('MTF50',(row.mtf.mtf50??0)*row.disc-.404,.009);
    limit('cutoff',(row.mtf.cutoff??0)*row.disc-1,.05);
  }
  if (row.field.startsWith('rotation')) {
    const expected=rotation(row,vanes);
    if (!expected.length || row.rings.at(-1)!.spikes.length!==expected.length)
      failures.push(key+' incorrect vane count');
    for (const match of expected) if (match.delta>.5)
      failures.push(key+' missed axis '+match.axis+' by '+match.delta);
  }
  for (const ring of row.rings) {
    const id=[row.camera,row.id,row.field,ring.radius].join('/');
    if (!Object.hasOwn(axes,id)) continue;
    for (const [angle,width,intensity,halo] of axes[id as keyof typeof axes]) {
      const spike=ring.spikes.find(s=>Math.abs((s.degrees-angle!+270)%180-90)<=.5);
      const name=id+' at '+angle+'°';
      if (!spike) { failures.push(name+' missing'); continue; }
      if (Math.abs(spike.width-width!)>1) failures.push(name+' changed width');
      limit(name+' intensity',spike.relative-intensity!,2e-6);
      limit(name+' halo',ring.halo-halo!,2e-6);
    }
  }
  const native=row.field==='native' && compareNative(row.id,row);
  if (native) {
    for (const i of [1,2]) limit('EE '+i,native.residual[i]!,.003);
    if (native.z!==undefined) limit('peak z',native.z,1);
    limit('fitted width',native.drift[0]!,.002);
  }
  return failures;
}

// Preserve the error envelope of the independently sampled STPSF fit.
// See README.md for the numerical difference between cubic interpolators.
export function opticalFailures(row:ReturnType<typeof compareOptical>) {
  const failures=[];
  const distance=(a:number,b:number)=>Math.abs((a-b+270)%180-90);
  for (const [i,angle] of row.ref.axes.entries()) {
    const prior=distance(angle,row.ref.modelAxes[i]!);
    if (!(distance(angle,row.axes[i]!)<=prior+.5)) failures.push('axis '+i);
    const peak=row.ref.brightness[i]!;
    if (!(Math.abs(peak-row.brightness[i]!)<Math.abs(peak-row.ref.modelBrightness[i]!)+.006))
      failures.push('peak '+i);
  }
  for (const [i,budget] of [1,.0035,.0035,.0035,.02].entries()) {
    const source=row.ref.stpsf[i]!;
    const prior=Math.abs(row.ref.baseline[i]!-source);
    if (!(Math.abs(row.values[i]!-source)<prior+budget)) failures.push('statistic '+i);
  }
  return failures;
}

// JDox is a fit target. Compare signed residuals at identical apertures
// with the calibration run using the same f32 EE budget as other radii.
export function miriDrift(id:string, index:number, energy:number, reference:number) {
  return Math.abs((energy-reference)-miri[id as keyof typeof miri][index]!);
}

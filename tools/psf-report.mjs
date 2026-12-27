// node --experimental-strip-types tools/psf-report.mjs RESULTS OUTPUT
import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {join} from 'node:path';
import { REGISTERED_BANDS } from '../src/makers/galaxy/bands.gen.ts';
import { PHYSICAL_CAMERA_PRESETS as cameras } from '../src/engine/config/physical-cameras.gen.ts';
import { SURVEY_PRESETS } from '../src/makers/galaxy/survey-presets.gen.ts';
import {check,compareNative,miriDrift,missingResponses,opticalFailures} from '../tests/psf/compare.ts';

const [, , input, out] = process.argv;
const read = name=>JSON.parse(readFileSync(join(input,name),'utf8'));
const save = (name,data)=>writeFileSync(join(out,name),data);
mkdirSync(join(out,'plots'),{recursive:true});
const files=readdirSync(input).filter(f=>/^(\d+|[\w]+-0(\.45|\.85)?)\.json$/.test(f)).sort();
const throughput=[],groups=new Map(), flux=[], spikes=[], summary=[], profiles=[], native=[];
for (const file of files) {
  const {rows,errors}=read(file);
  const {camera,id,field}=rows[0];
  if (!groups.has(camera)) groups.set(camera,[]);
  const max=Math.max(...Object.values(errors).flat().map(Math.abs));
  for (const [scene,values] of Object.entries(errors)) flux.push([camera,id,field,scene,...values]);
  for (const r of rows) {
    const {um,pitch,disc,fwhm,ee,mtf,rings,x,y}=r;
    const target=field==='native' ? REGISTERED_BANDS.find(b=>b.id===id)?.psfFwhmArcsec : undefined;
    const key=[camera,id,field,um];
    if(field.startsWith('radius')) throughput.push([...key,r.flux,fwhm,x,y]);
    const result=field==='native' && compareNative(id,r);
    if (result) native.push([id,...result.values,...result.residual,result.z]);
    const factor=field.startsWith('lens') ? 1000/pitch : 1/pitch;
    summary.push([...key,pitch,fwhm,fwhm*pitch,target,target ? fwhm*pitch/target-1 : null,
      x,y,ee[1],ee[3],ee[10],ee[30],...[mtf.radial50,mtf.tangential50,mtf.mtf50,mtf.cutoff].map(f=>f==null?null:f*factor),
      factor/disc,mtf.cutoff==null?null:mtf.cutoff*disc,max]);
    for (const a of rings) {
      if (a.spikes.length===0) spikes.push([...key,a.radius,a.halo,0,null,null,null,null]);
      for (const s of a.spikes) spikes.push([...key,a.radius,a.halo,a.spikes.length,s.degrees,s.width,s.relative,s.contrast]);
    }
    for (const [curve,values] of [['EE',ee.slice(0,129)],['MTFx',mtf.radial],['MTFy',mtf.tangential],['MTF',mtf.mean],
      ...rings.map(a=>['I'+a.radius,a.profile])])
      profiles.push([...key,curve,...values.map(v=>Number(v.toPrecision(6)))].join(',')+','.repeat(360-values.length));
    groups.get(camera).push({...r,max});
  }
}
const csv=(name,header,rows)=>save(name+'.csv',[header,...rows.map(r=>r.join(','))].join('\n')+'\n');
const key='camera,id,field,um';
csv('throughput',key+',relative_transmission,width_px,x_px,y_px',throughput);
csv('measurements',key+',pitch,width_px,width_physical,target_arcsec,fractional_difference,x_px,y_px,EE1,EE3,EE10,EE30,MTF50x,MTF50y,MTF50mean,MTF01,D_over_lambda,MTF01_over_ideal,max_flux_error',summary);
csv('flux','camera,id,field,scene,R_relative_error,G_relative_error,B_relative_error',flux);
csv('spikes',key+',radius_px,median_over_peak,axes,angle_deg,FWHM_deg,intensity_over_peak,contrast',spikes);
csv('native','band,width_px,EE1,EE3,delta_width_px,delta_EE1,delta_EE3,peak_field_sigma',native);
save('curves.csv',key+',profile,'+Array.from({length:360},(_,i)=>i).join(',')+'\n'+profiles.join('\n')+'\n');
const allRows=Array.from(groups.values()).flat();
const missing=missingResponses(allRows);
if (missing.length) throw Error('Missing optical responses '+missing.join(', '));
const planeHeader=key+','+Array.from({length:1024},(_,i)=>'x'+(i%32-16)+'_y'+(Math.floor(i/32)-16)).join(',');
const planes=allRows.map(r=>[r.camera,r.id,r.field,r.um,...r.map.map(v=>Number(v.toPrecision(6)))].join(','));
save('mtf2d.csv.gz',gzipSync([planeHeader,...planes].join('\n')+'\n'));
const rays=read('rays.json');
csv('rays','band,inner_px,outer_px,degrees,reference_contrast,reference_over_peak,model_over_peak,relative_error',
  rays.map(r=>[r.id,r.lo,r.hi,r.angle,r.contrast,r.ref,r.model,r.model/r.ref-1]));
const optical=read('optical.json');
csv('optical','band,model_mas,EE01,EE02,EE05,contrast,STPSF_mas,refEE01,refEE02,refEE05,refContrast,axes,refAxes,brightness,refBrightness',
  optical.map(r=>[r.id,...r.values,...r.ref.stpsf,...[r.axes,r.ref.axes,r.brightness,r.ref.brightness].map(a=>a.join(' '))]));
const miri=read('miri.json');
csv('miri','band,radius_px,reference_EE,measured_EE,residual',miri.map(r=>[r.id,r.radius,r.ref,r.energy,r.energy-r.ref]));
const pulse=summary.filter(r=>r[2].startsWith('Q')).map(([name,id,field,,,,width])=>{
  const response=cameras[name].pulseResponse[id];
  const q=Number(field.slice(1));
  const target=response.widths[q-response.first];
  return [id,q,target,width,width-target];
});
csv('galex','band,Q,reference_arcsec,measured_arcsec,residual_arcsec',pulse);
const viewer=read('viewer.json');
csv('viewer','survey,R_in,G_in,B_in,R_out,G_out,B_out,R_error,G_error,B_error',viewer.map(x=>[x.id,...x.before,...x.after,...x.error]));
const fmt=v=>v==null?'—':String(Number(v.toPrecision(4)));
const palette=['#116685','#ce5419','#5c4198','#139372','#bf5781'];
const pairs=(values,step=1)=>values.map((v,i)=>[i*step,v]);
const log=x=>Math.log10(Math.max(1e-8,x));
const label=(x,y,s,style='')=>`<text x="${x}" y="${y}" ${style}>${s}</text>`;
function panel(i,title,series,legend,zero=true) {
  const x=60+i%3*420,y=120+Math.floor(i/3)*280;
  const points=series.flat(), xs=points.map(p=>p[0]), ys=points.map(p=>p[1]);
  const l=Math.min(...xs),h=Math.max(...xs),a=Math.min(...ys,zero?0:Infinity),b=Math.max(...ys);
  const dx=(h-l)||1,dy=(b-a)||1;
  let svg=label(x,y-16,title,'font-size="16" font-weight="600"');
  for (const t of [0,.5,1]) {
    svg+=`<path d="M${x} ${y+168*t}h336" stroke="#d0dfe4"/>`;
    svg+=label(x-6,y+168*t+4,fmt(b-t*(b-a)),'text-anchor="end"');
    svg+=label(x+336*t,y+187,fmt(l+t*(h-l)),'text-anchor="middle"');
  }
  for(const [k,line] of series.entries()) {
    const coords=line.map(([u,v])=>[(x+336*(u-l)/dx).toFixed(2),(y+168*(b-v)/dy).toFixed(2)]);
    const color=palette[k%palette.length];
    svg+=`<path fill="none" stroke="${color}" stroke-width="1.7" d="M${coords.join(' L')}"/>`;
    if(line.length<30) for (const [u,v] of coords) svg+=`<circle cx="${u}" cy="${v}" r="3" fill="${color}"/>`;
  }
  for(const [k,name] of legend.entries()) svg+=label(x+k*336/legend.length,y+209,name,`fill="${palette[k%palette.length]}"`);
  return svg;
}
function chart(name,rows,film) {
  const bands=rows.filter(r=>r.field===(film?'lens0':'native')).sort((a,b)=>a.um-b.um);
  const mid=bands[Math.floor(bands.length/2)];
  const spectrum=rows.filter(r=>r.id===mid.id && r.field===(film?'lens0':'spectrum')).sort((a,b)=>a.um-b.um);
  const fields=rows.filter(r=>r.id===mid.id && /^(SCA|module|lens|radius|Q)/.test(r.field));
  const physical=film?'µm':'arcsec';
  const waves=spectrum.map(r=>fmt(r.um)+' µm');
  const series=film?spectrum:[mid,...spectrum];
  const labels=film?waves:['band',...waves];
  let svg='<svg xmlns="http://www.w3.org/2000/svg" width="1260" height="925" viewBox="0 0 1260 925" font-family="system-ui" font-size="12" fill="#113246"><rect width="100%" height="100%" fill="#fafcfd"/>';
  svg+=label(38,38,name+'  /  '+mid.id,'font-size="24" font-weight="700"');
  svg+=label(38,63,'Detector samples  ·  '+fmt(mid.pitch)+' '+physical+'/px  ·  numeric curves for every response are in curves.csv');
  svg+=panel(0,'EE  /  radius (px)',series.map(r=>pairs(r.ee.slice(0,41))),labels);
  svg+=panel(1,'FWHM ('+physical+')  /  λ (µm)',[spectrum.map(r=>[r.um,r.fwhm*r.pitch])],['sampled wavelengths'],false);
  if(fields.length) {
    const fieldId=r=>r.field==='moduleA'?1:r.field==='moduleB'?2:Number(r.field.replace(/^[a-z]+/i,''));
    const lines=spectrum.map(r=>fields.filter(f=>f.um===r.um).map(f=>[fieldId(f),f.fwhm*f.pitch]).sort((a,b)=>a[0]-b[0])).filter(a=>a.length);
    svg+=panel(2,'FWHM  /  '+(film?'image height':mid.id.startsWith('roman')?'SCA':mid.id.startsWith('galex')?'pulse bin':mid.id.startsWith('sdss')?'field radius':'module A, B'),lines.length?lines:[fields.map(f=>[fieldId(f),f.fwhm*f.pitch]).sort((a,b)=>a[0]-b[0])],lines.length?waves:['band'],false);
  } else svg+=label(905,165,'Stationary PSF. No field map.');
  svg+=panel(3,'log10 I / peak  /  angle (°)',mid.rings.map(a=>pairs(a.profile.map(log),.5)),mid.rings.map(a=>a.radius+' px'));
  svg+=panel(4,'MTF  /  cycles per pixel',[mid.mtf.radial,mid.mtf.tangential,mid.mtf.mean].map(v=>pairs(v,1/256)),['radial (x)','tangential (y)','azimuth mean']);
  svg+=label(900,384,'2D MTF  /  ± Nyquist','font-size="16" font-weight="600"');
  mid.map.forEach((v,i)=>{
    const t=Math.sqrt(Math.min(1,v));
    svg+=`<rect x="${955+i%32*6}" y="${396+Math.floor(i/32)*6}" width="6" height="6" fill="rgb(${Math.round(245*t)},${Math.round(40+193*t)},${Math.round(70+92*t)})"/>`;
  });
  svg+=label(920,610,'DC centred, square-root stretch');
  svg+=panel(6,'Centroid (px)  /  λ (µm)',['x','y'].map(axis=>spectrum.map(r=>[r.um,r[axis]])),['x','y']);
  svg+=panel(7,'log10 annular flux  /  radius (px)',series.map(r=>pairs(r.ee.slice(0,65).map((v,i)=>log(v-(r.ee[i-1]??0))))),labels);
  const rotated=rows.filter(r=>r.field.startsWith('rotation')).sort((a,b)=>a.field.localeCompare(b.field));
  svg+=panel(8,'log10 I / peak  /  angle (°)',(rotated.length?rotated:series).map(r=>pairs(r.rings[rotated.length?4:1].profile.map(log),.5)),rotated.length?['0° visit','27° visit']:labels);
  save('plots/'+name+'.svg',svg+'</svg>');
  return mid;
}

const sorted=[...groups].sort(([a],[b])=>a.localeCompare(b));
const peak=values=>Math.max(...values.map(Math.abs));
const scripts=Object.keys(SURVEY_PRESETS);
const maxScene=peak(viewer.flatMap(r=>r.error));
const published=summary.filter(r=>r[7]);
const largest=[...published].sort((a,b)=>Math.abs(b[8])-Math.abs(a[8])).slice(0,7).map(r=>{
  const before=optical.find(x=>x.id===r[1]);
  return `| ${r[1]} | ${fmt(r[4])} | ${fmt(r[7])} | ${fmt(r[6])} | ${fmt(100*r[8])} | ${before?fmt(before.values[0]/1000):'—'} |`;
});
const calibrated=Object.keys(cameras).length;
const lenses=sorted.filter(([,rows])=>rows[0].field.startsWith('lens'));
const maxLens=peak(lenses.flatMap(([,rows])=>rows.map(r=>r.max)));
const telescope=sorted.filter(([name])=>Object.hasOwn(cameras,name));
const maxScope=peak(telescope.flatMap(([,rows])=>rows.map(r=>r.max)));
const exposureCount=summary.length;
const filmMtf=[],chromaticRows=[];
for (const [name,rows] of sorted) {
  const series=new Map();
  for (const row of rows) {
    if (!/^(lens|spectrum|SCA|module)/.test(row.field)) continue;
    const key=row.id+'/'+row.field;
    if (!series.has(key)) series.set(key,[]);
    series.get(key).push(row);
    if (row.field.startsWith('lens')) {
      const at=(cut,f)=>{
        const bin=f*row.pitch*256/1000;
        if (bin>128) return null;
        const i=Math.floor(bin);
        return cut[i]+(bin-i)*(cut[Math.ceil(bin)]-cut[i]);
      };
      filmMtf.push([name,row.field,row.um,...[10,20,40].flatMap(f=>[at(row.mtf.radial,f),at(row.mtf.tangential,f)])]);
    }
  }
  for (const line of series.values()) {
    line.sort((a,b)=>a.um-b.um);
    const blue=line[0],red=line.at(-1),mid=line[Math.floor(line.length/2)];
    const band=mid.field==='spectrum' && rows.find(r=>r.id===mid.id && r.field==='native');
    const spike=r=>Math.max(...r.rings[1].profile);
    const ring=r=>r.ee[10]-r.ee[3];
    const dx=red.x-blue.x,dy=red.y-blue.y;
    chromaticRows.push([name,mid.id,mid.field,blue.um,mid.um,red.um,blue.fwhm,mid.fwhm,red.fwhm,
      dx,dy,Math.hypot(dx,dy)*mid.pitch,band?band.fwhm-mid.fwhm:null,band?spike(band)-spike(mid):null,band?ring(band)-ring(mid):null]);
  }
}
csv('film-mtf','lens,field,um,R10,T10,R20,T20,R40,T40',filmMtf);
csv('chromatic','camera,id,field,short_um,mid_um,long_um,short_px,mid_px,long_px,dx_px,dy_px,shift_physical,band_minus_mid_width_px,delta_max_I14,delta_EE3to10',chromaticRows);
const cameraTable=[];
const visits=[];
for (const [name,rows] of telescope) {
  const pair=rows.filter(r=>r.field.startsWith('rotation')).sort((a,b)=>a.field.localeCompare(b.field));
  if (!pair.length) continue;
  const axes=pair.map(r=>r.rings.at(-1).spikes.map(s=>s.degrees+'° × '+s.width+'°').join(', '));
  visits.push('| '+name+' | '+axes.join(' | ')+' |');
}
const [mono,band]=groups.get('ideal_space').filter(r=>r.id==='resolved').sort((a,b)=>a.field.localeCompare(b.field));
const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];
const peakRay=median(rays.filter(r=>r.contrast>1.1).map(r=>Math.abs(r.model/r.ref-1)));
const chromatic=(row)=>row.ee.slice(1,45).map((v,i)=>log((v-row.ee[i])/(2*Math.PI*(i+1))));
const k=Array.from({length:33},(_,i)=>i/32);
const transfer=k.map(u=>[u,2*(Math.acos(u)-u*Math.sqrt(1-u*u))/Math.PI]);
let overview='<svg xmlns="http://www.w3.org/2000/svg" width="1260" height="370" viewBox="0 0 1260 370" font-family="system-ui" font-size="12" fill="#113246"><rect width="100%" height="100%" fill="#fafcfd"/>';
overview+=label(38,38,'Ideal space  /  550 nm  /  eight pixels per λ/D','font-size="23" font-weight="700"');
overview+=label(38,62,'Measured GPU response, before noise  ·  The reference MTF is the continuous circular pupil without a pixel box.');
overview+=panel(0,'EE  /  radius (λ/D)',[mono,band].map(r=>pairs(r.ee.slice(0,45),1/8)),['mono','band']);
overview+=panel(1,'log10 ring mean  /  radius (λ/D)',[mono,band].map(r=>chromatic(r).map((v,i)=>[(i+1)/8,v])),['mono','band']);
overview+=panel(2,'MTF  /  frequency (D/λ)',[transfer,...[mono,band].map(r=>pairs(r.mtf.mean.slice(0,33),1/32))],['analytic','mono','band']);
save('plots/ideal.svg',overview+'</svg>');
for(const [name,rows] of [...telescope,...lenses]) {
  const film=rows[0].field.startsWith('lens');
  const mid=chart(name,rows,film);
  const error=peak(rows.map(r=>r.max));
  const refs=rows.filter(r=>r.field==='native' && compareNative(r.id,r));
  const failures=rows.flatMap(r=>check(r,cameras[name]?.spiderVanes));
  const ids=new Set(rows.map(r=>r.id));
  for (const r of optical) if (ids.has(r.id)) failures.push(...opticalFailures(r));
  for (const r of rays) if (ids.has(r.id) && !(Math.abs(r.model-r.fit)<1e-11)) failures.push(r.id+' axis '+r.angle);
  if (failures.length) console.error(name,failures.slice(0,5));
  const failed=failures.length || miri.some((r,i)=>ids.has(r.id) && !(r.energy>0 && r.energy<=1 && miriDrift(r.id,i%3,r.energy,r.ref)<2e-5)) || viewer.some(v=>SURVEY_PRESETS[v.id].camera===name && peak(v.error)>=2e-5);
  const support=film?'model':refs.length?refs.length+' empirical':cameras[name].stpsf?'STPSF':
    name==='ideal_space'?'Airy':rows.some(r=>published.some(x=>x[1]===r.id))?'width input':'model';
  const status=failed || error>=2e-5 || !rows.every(r=>r.fwhm>0 && Number.isFinite(r.x+r.y))?'FAIL':'PASS';
  cameraTable.push(`| [${name}](plots/${name}.svg) | ${status} | ${support} | ${rows.length} | ${fmt(error*1e6)} | ${mid.id} | ${fmt(mid.fwhm)} | ${fmt(mid.ee[3])} | ${fmt(mid.mtf.mtf50)} |`);
}
const named=summary.filter(r=>r[2]==='native');
const surveyRows=summary.filter(r=>r[2]==='survey');
const counts=[named.length,surveyRows.length,native.length,viewer.length,optical.length];
if (miri.length!==27 || rays.length!==72 || telescope.length!==calibrated || lenses.length!==31 || counts.join()!==[202,3*scripts.length,11,scripts.length,75].join())
  throw Error('Incomplete coverage '+counts);
const table=scripts.map(id=>{
  const bands=surveyRows.filter(row=>row[1]===id);
  const observation=viewer.find(v=>v.id===id);
  const err=peak(observation.error);
  const valid=Math.max(...observation.before)>0 && err<2e-5;
  return `| ${id} | ${bands.map(r=>fmt(r[5])).join(' / ')} | ${fmt(err*1e6)} | ${valid?'PASS':'FAIL'} |`;
});
const calibration=native.sort().map(([id,f,e1,e3,df,d1,d3,z])=>
  `| ${id} | ${fmt(f)} | ${fmt(100*df/(f-df))} | ${fmt(e1)} | ${fmt(100*d1)} | ${fmt(e3)} | ${fmt(100*d3)} | ${fmt(z)} |`);
const lines=`# Optical validation

Local WebGPU measurements on arch/optics-cal. **${exposureCount} PSFs** through ${calibrated} camera presets including the eye, ${scripts.length} survey recipes and ${lenses.length} film lenses. Click a camera for its plots.

**Worst absolute integrated-flux discrepancy** was ${fmt(1e6*maxScope)} ppm for the telescope bench, ${fmt(1e6*maxScene)} ppm through the viewer and ${fmt(1e6*maxLens)} ppm on the film bench. The numerical ceiling is 20 ppm. This allows for f32 FFT roundoff and clamping tiny negative sidelobes. The independent CPU basis test uses 12 decimal places.

[All measurements](measurements.csv) · [EE, angular and MTF curves](curves.csv) · [2D MTF grids](mtf2d.csv.gz) · [Resolved spike axes](spikes.csv) · [Flux by scene](flux.csv) · [Viewer](viewer.csv) · [STPSF comparison](optical.csv) · [Native calibration](native.csv)

## Resolved pupil

![Ideal pupil test](plots/ideal.svg)

At 550 nm the resolved Ideal probe gives FWHM ${fmt(mono.fwhm/8)} λ/D, MTF50 ${fmt(mono.mtf.mtf50*8)} D/λ and 1% transfer at ${fmt(mono.mtf.cutoff*8)} D/λ. The unit tests also compare clear and 35% obstructed Fourier pupils with independent Bessel integrals and check the near-zero cutoff against D/λ. Ideal now integrates the Airy pattern to 24 λ/D or 256 px, whichever is smaller. At ≤0.25 px per λ/D it retains the direct subpixel approximation, and the extreme zoom fallback above 32 px still approximates the core.

## Camera results

PASS refers to numerical tests and available regression checks. An empirical fit is an in-sample comparison. Model-only rows have no external calibration claim. Width, EE and MTF50 refer to the representative plotted band or green film channel. The last column is cycles per pixel. A dash means the transfer stays above 50% up to Nyquist. Flux is the worst across all scenes, positions, bands and associated recipes. The CSV files include the full 1D curves. The 2D transfer grids use 32² samples with both frequency indices in units of 1/32 cycle per pixel. The panels show the square root of the amplitude. For per-filter series use id, field and um as the key. Survey entries preserve RGB order.

| System | Test | Evidence | PSFs | ppm | Example | FWHM px | EE(3) | MTF50 |
|---|---|---|---:|---:|---|---:|---:|---:|
${cameraTable.join('\n')}

## Corrections established by the tests

* A clamped boundary reused the same incident flux for multiple film taps. The largest initial excess was 1,524% at a Pentax corner. The new kernel normalises the contribution from each input, reflects the symmetric veil and distributes displaced coma linearly.
* GALEX NUV at 274.6 nm entered the unresolved shortcut next to two 279×279 kernels. The original summed-area stride produced an empty channel. Sharing a centred, zero-padded support restores the impulse. The physical width of this wing remains uncertain.
* A sweep through Roman F146 previously selected different stops by nearest central wavelength. The selected passband is now held fixed when propagating the comparison lines. The default broadband model is unchanged.
* A Gaussian approximation in resolved Ideal preserved the nominal core width but suppressed Airy rings. The replacement integrates a radial diffraction table over square pixels and the model passband.

## Calibration and limitations

The native aperture radius is 7 px for HST, 16 for Euclid and 90 for Spitzer. EE errors are percentage points. Peak z uses the HST field-to-field standard deviation of the centred phase. The regression limit of one measured spatial standard deviation checks that the mean response still represents a typical field. It is not a confidence interval on the fitted mean. Other source products lack comparable uncertainty estimates. The original 0.003 absolute EE cap remains in force. Width drift against the previous fitted image is bounded at 0.002 px, allowing about four contour subcells for a one-pixel core. No observational uncertainty is inferred from either software limit.

| Filter | Width px | Δ % | EE(1) | Δ pp | EE(3) | Δ pp | Peak z |
|---|---:|---:|---:|---:|---:|---:|---:|
${calibration.join('\n')}

The upstream optical test uses STPSF 2.3.0 data, 17 photon samples and no detector effects. Its radial half-height widths use 1 mas steps. EE is integrated to 0.1, 0.2 and 0.5 arcsec relative to 2 arcsec. Across ${optical.length} responses, including 29 legacy curves, the maximum width difference is ${fmt(peak(optical.map(r=>r.values[0]-r.ref.stpsf[0])))} mas and the largest EE discrepancy is ${fmt(100*peak(optical.flatMap(r=>r.values.slice(1,4).map((v,i)=>v-r.ref.stpsf[i+1]))))} pp. Angular windows can match different lobes. The CSV includes measured and reference brightness, axes and contrast. STPSF is a simulated reference. Its field-average reduction and the reference detector centre differ.

${published.length} native widths have registry targets. See target_arcsec and fractional_difference. These include fitted inputs and different width conventions. Native detector integration can dominate an undersampled width. No new empirical thresholds are assigned to these columns. The median absolute discrepancy from the input widths is ${fmt(100*median(published.map(r=>Math.abs(r[8]))))}%. The three BASS/MzLS filters have no matching physical preset.

### Largest differences from registry widths

Widths and pixel pitch are in arcseconds. For Roman F062 the registry width spans about half a pixel. Even a single illuminated pixel has a finite half-maximum diameter under bilinear interpolation. The optical column uses a finely sampled radial statistic, before the detector. IRAC and VIS should also be checked against the matched native images above before interpreting registry differences as focus errors.

| Filter | Pitch | Registry | Native | Δ % | Optical |
|---|---:|---:|---:|---:|---:|
${largest.join('\n')}

The [MIRI comparison](miri.csv) integrates fractional pixels at all 27 radii from [JDox Table 2](https://jwst-docs.stsci.edu/jwst-mid-infrared-instrument/miri-performance/miri-zero-magnitude-flux-densities-aperture-corrections-and-color-corrections). The largest absolute residual is ${fmt(100*peak(miri.map(r=>r.energy-r.ref)))} pp (${[...miri].sort((a,b)=>Math.abs(b.energy-b.ref)-Math.abs(a.energy-a.ref))[0].id}). The [GALEX comparison](galex.csv) spans ${pulse.length} pulse bins from [Morrissey et al. Fig. 11](https://arxiv.org/pdf/0706.0755#page=11), with maximum width difference ${fmt(peak(pulse.map(r=>r[4])))} arcsec. These inputs helped set model parameters. Neither local table specifies independent measurement uncertainties.

## Diffraction axes

[Euclid and IRAC](rays.csv) include ${rays.length} folded control and signal measurements at the empirical axes. Among reference contrasts above 1.1, the median absolute relative intensity difference is ${fmt(100*peakRay)}%. These are kernel measurements before f32 convolution. The independent GPU profiles use fixed radii.

Each entry below is an angle × angular FWHM at 88 px. The test expects one axis per distinct vane direction, normal to the vane, with maximum error one half-degree bin. A +27° visit subtracts 27° in row coordinates. The regression also tracks the angle, width, intensity and annular median of strong native peaks at each radius.

| System | 0° visit | 27° visit |
|---|---|---|
${visits.join('\n')}

## Colour and field dependence

[Chromatic response](chromatic.csv) gives red minus blue centroid shifts, their magnitude in arcsec or film-plane µm, and the broadband change from the middle sample in width, strongest normalised intensity at 14 px and energy between 3 and 10 px. These are signed differences. A negative intensity change indicates a weaker angular peak relative to the image core. Film and per-detector line probes have no paired broadband here. [Film transfer](film-mtf.csv) gives radial and tangential contrast at 10, 20 and 40 lp/mm, linearly interpolated within Nyquist.

## Sampling and interpretation

* Centred impulses use a 256² stamp. The telescope pass also deposits quarter and half phases, a side, a corner and an extended 32×16 patch against two edges. The detector probe uses the production pixel integration and exposure shader through mean source charge, then converts back with the source gain and flat. It excludes sky, dark current, noise, nonlinear charge displacement and clipping. The separate viewer test compares the scene and optics taps for a star at native pitch.
* Every supported registered response has its broadband kernel plus photon samples 1, 9 and 17 from its 17-point throughput quadrature. Four unregistered cameras use a 550 nm control and their model bandwidth. Roman spans SCAs 1–18 and NIRCam modules A and B. GALEX uses the local pulse bins. Stationary surveys have no spatial aberration map. The [SDSS field sweep](throughput.csv) uses mean source charge at the centre, half radius and 1.51° edge. The field factor changes transmission. It supplies no width law. Physically calibrated broadbands do not establish monochromatic performance. A line uses the production custom wavelength path with a fixed WFI filter stop. The blur law may change at the boundary of a registered width lookup. In particular the 274.6 nm GALEX sample falls outside its broadband fit. An independent wavelength-dependent MCP response is missing.
* EE counts pixel centres. Width is the equal-area half-peak diameter on a 40× bilinear grid. Centroid offsets use the whole stamp relative to the input pixel, including asymmetric wings. Rings use 0.5° bins, nine radii within ±12.5% and opposite rays folded modulo 180°. Axes are local maxima at least twice the median and above 10⁻⁷ of peak, with 4° separation. Width is full angular width at half the excess over the median. Lobes can split and weak spikes can go undetected. The 27° visit tests suppress seeing and halo to isolate mechanical rotation. The rightmost lower panel compares 88 px for rotating cameras and 14 px otherwise.
* Transfer is the magnitude of the 2D Fourier transform divided by DC. X is radial for positive-X fields, with Y tangential. The on-axis pair is a detector convention. The reported cutoff proxy is the first 1% crossing. D/λ is the ideal incoherent limit. Physical frequencies are cycles/arcsec or lp/mm. Unresolved crossings are blank. Curve columns are indexed by pixel radius, frequency bin (1/256 cycle/px) or half degree. Angular curves are peak-normalised. Faint displayed profiles stop at 10⁻⁸.
* Film uses the wide-open lens and photographic veil without film-stock scatter or chemistry. A translated local stamp samples 0, 45 and 85% of a nominal 22 mm semi-diagonal at three pixels per green core sigma. These are normalized field probes, independent of body choice. The shader defines only 460, 550 and 640 nm records. No continuous spectral prescription or chart samples for the adapted IMAX lenses were supplied. The cited ZEISS charts describe stock Hasselblad gates. No manufacturer agreement can be inferred. The film flux denominator includes the expected cos⁴ projection, solid-angle conversion and mechanical clipping of each input. It excludes chemistry and additional stock-specific scattering.
* Chromatic comparisons include broadband versus monochromatic spike profiles and annular flux. HST, Spitzer and Euclid have finite-support empirical broadband replacements, so the change also includes detector fitting. No empirical uncertainty was supplied for lateral colour or individual spike widths. The model reuses a scaled pupil intensity for broadband quadrature and does not repropagate wavelength-dependent OPD at every node.

### Sources and reproducibility

The [calibration reductions](../optics-cal/REPORT.md), [optical pupil comparison](../psfcal/REPORT.md) and [instrument audit](../optics/REPORT.md) document reference provenance. The [test guide](../../rosse-worktrees/optics-cal/tests/psf/README.md) gives rerun commands and numerical error budgets. The [instrument notes](../../rosse-worktrees/optics-cal/data/instruments/README.md) include the eye model and passband citations. The [lens notes](../../rosse-worktrees/optics-cal/data/parts/OPTICS.md) identify the original manufacturer charts.

## Survey recipes

Primary-channel widths on the shared camera pitch. Additional filter contributions are listed as supplement in measurements.csv. Viewer errors compare three linear planes before presentation mixing.

| Recipe | R / G / B widths px | Viewer ppm | Flux |
|---|---|---:|---|
${table.join('\n')}
`;
save('REPORT.md',lines);
if ([...cameraTable,...table].some(line=>line.includes('| FAIL |'))) process.exitCode=1;

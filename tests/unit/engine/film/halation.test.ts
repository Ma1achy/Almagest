import {it,expect} from 'vitest';
import {filmDevice,library,type FilmId,type Medium} from '../../../../src/engine/film/device';
import {bands,gate,cameraGate,edgeSlope,coating,reflectance,support,transport} from '../../../../src/engine/film/halation/mc';
import {hasTable,loadTable,projectKernels,stencils,tableIds} from '../../../../src/engine/film/halation';

it('fetches no table before its film is used, and says so when one is missing',async()=>{
  expect(tableIds.length).toBeGreaterThan(70);
  expect(tableIds.filter(hasTable)).toEqual([]);
  expect(()=>projectKernels(filmDevice('portra').stock)).toThrow('not loaded');
  await loadTable('portra');
  expect(tableIds.filter(hasTable)).toEqual(['portra']);
  projectKernels(filmDevice('portra').stock);
  await expect(loadTable('nothing')).rejects.toThrow('no scattering table');
  await Promise.all(tableIds.map(loadTable));
});

const stock=filmDevice('cinestill').stock;
const sum=(a:Float64Array)=>a.reduce((s,x)=>s+x,0);

it('accounts for incident energy, including filter, backing and Fresnel escape',()=>{
  for(const id of ['cinestill','harman_red','hie','portra','vision3_500t_remjet'] as FilmId[]) {
    for(const nm of bands) {
      const {direct,returned,escape,backing,filter,residual}=transport(filmDevice(id).stock,nm,2,512);
      const deposited=[...direct,...returned].reduce((s,a)=>s+sum(a),0);
      expect(deposited+escape+backing+filter+residual).toBeCloseTo(1,9);
      expect(residual).toBeLessThan(.0001);
    }
  }
});

it('samples reproducible paths with an aperture-dependent angular distribution',()=>{
  const run=(f:number)=>transport(stock,635,f,1000).returned[0];
  expect(run(2)).toEqual(run(2));
  expect(run(2)).not.toEqual(run(11));
  expect(reflectance(1.48,1)).toBeCloseTo(.03746,4);
  expect(reflectance(1.48,.7)).toBe(1);
});

it('finds the critical knee from photon paths independently of the geometric prediction',()=>{
  const start=performance.now();
  const {out}=projectKernels(stock);
  const red=out[0]![3]!;
  const irradiance=red.map((v,i)=>i>80 ? v/i : 0);
  const peak=2*irradiance.indexOf(Math.max(...irradiance));
  // Find the rising edge of the off-axis maximum. The plate now
  // contributes a second, subcritical profile above half height.
  const half=2*irradiance.findIndex((v,i)=>i>100 && v>.5*Math.max(...irradiance));
  expect(red.slice(40,90).every(v=>v>0)).toBe(true);
  console.log({peak,half,returned:sum(red),compileMs:performance.now()-start});
  // Geometry predicts a critical ray, not the maximum of this distribution.
  const {um,n}=support(stock);
  // The finite coating and subcritical shelf displace the half-height.
  // Check the interface at the exact Snell angle independently.
  const critical=2*um/Math.sqrt(n*n-1);
  expect(half).toBeCloseTo(critical,-1);
  expect(peak).toBeGreaterThan(critical);
  const cosine=(r:number)=>2*um/Math.hypot(2*um,r);
  expect(reflectance(n,cosine(critical-.01))).toBeLessThan(1);
  expect(reflectance(n,cosine(critical+.01))).toBe(1);
  expect(peak).toBeGreaterThanOrEqual(half);
  expect(sum(red.slice(151))).toBeGreaterThan(0);
});

it('projects distinct line spectra before they collapse into the same record',()=>{
  const line=(nm:number)=>({nm:[350,nm-.1,nm,nm+.1,950],fnu:[0,0,1,0,0]});
  const {out,flat}=projectKernels(stock,[line(620),line(650),line(589)]);
  expect(flat[4]).toBe(0);
  expect(flat[5]).toBe(0);
  expect(flat[6]).toBeGreaterThan(0);
  const a=sum(out[0]![3]!)/flat[0]!, b=sum(out[0]![7]!)/flat[1]!;
  // The line contrast changes with the fresh peak OD. Compare the
  // compressed projections to independent paths at both wavelengths.
  for (const [nm,projected] of [[620,a],[650,b]] as const) {
    const fast=transport(stock,nm,1.4,30000).layers[0]!;
    const reflected=sum(fast.returned[0]!);
    const fraction=reflected/(reflected+sum(fast.direct[0]!));
    expect(Math.abs(projected-fraction)).toBeLessThan(.01);
  }
  expect(a).toBeGreaterThan(b);
});

it('carries a fractional-wavelength H-alpha component with zero net change on flats',()=>{
  const {out}=projectKernels(stock,undefined,656.28);
  const nm=Array.from({length:701},(_,i)=>300+i);
  const line=projectKernels(stock,[{nm,fnu:nm.map(n=>Math.max(0,1-Math.abs(656.28-n)))}]);
  for(const [i,row] of out.entries()) {
    expect(sum(row[12]!)).toBeCloseTo(0,6);
    expect(sum(row[3]!)+sum(row[15]!)).toBeCloseTo(sum(line.out[i]![3]!)/line.flat[0]!,6);
    expect(row[15]!.some(v=>v!==0)).toBe(true);
  }
});

it('preserves flat fields across every scale and aperture',()=>{
  for(const pitch of [6,12,47]) {
    const start=performance.now();
    const {levels,flat}=stencils(stock,pitch);
    console.log({pitch,ms:performance.now()-start,taps:levels.map(a=>a.length/36)});
    for(let f=0;f<2;f++) for(let j=0;j<3;j++) for(let c=0;c<3;c++) {
      let mass=0;
      for(const level of levels) for(let i=4+16*f+4*j+c;i<level.length;i+=36) mass+=8*level[i]!;
      expect(mass).toBeCloseTo(flat[4*c+j]!,6);
    }
  }
});

it('covers each support, suppressing backed film and bypassing instant stocks',()=>{
  for(const s of library.filter(p=>p.kind==='medium') as Medium[]) {
    if (!s.base) { expect(s.params.halo).toEqual([0,0,0]); continue; }
    const {out}=projectKernels(s);
    for(const records of out) {
      for(let c=0;c<3;c++) expect(sum(records[5*c]!)).toBeCloseTo(1,6);
      const returned=sum(records[3]!);
      if (support(s).od>=1) expect(returned).toBeLessThan(.01);
    }
  }
});

it('reverses exposure order and traces the plate and pupil separately',()=>{
  const trace=(slope:number,plate:number)=>transport(stock,635,2,10000,coating,slope,{...gate,plate});
  const centre=trace(0,gate.plate);
  const [fast,,slow]=centre.layers;
  expect(sum(fast!.direct[0]!)).toBeGreaterThan(sum(slow!.direct[0]!));
  expect(sum(fast!.returned[0]!)).toBeLessThan(sum(slow!.returned[0]!));
  expect(sum(centre.returned[0]!)).toBeGreaterThan(sum(trace(0,0).returned[0]!));
  expect(sum(centre.returned[0]!.slice(0,30))).toBeGreaterThan(
    sum(trace(edgeSlope,gate.plate).returned[0]!.slice(0,30)));
});
it('preserves reference dose at each speed and field endpoint',()=>{
  for (let speed=0;speed<3;speed++) {
    const {out}=projectKernels(stock,undefined,undefined,speed);
    expect(out.length).toBe(4);
    for(const rows of out) for(const c of [0,5,10]) expect(sum(rows[c]!)).toBeCloseTo(1,6);
  }
});

it('keeps the cached continuum neutral when adding a red line at every depth',()=>{
  for(let speed=0;speed<3;speed++) {
    const {levels}=stencils(stock,24,undefined,656.28,speed,true);
    for(let f=0;f<4;f++) {
      let flux=0,change=0;
      for(const level of levels) for(let i=4+36*(f>>1)+16*(f%2);i<level.length;i+=72) {
        flux+=8*level[i+12]!;
        change+=Math.abs(level[i+12]!);
      }
      expect(flux).toBeCloseTo(0,6);
      expect(change).toBeGreaterThan(0);
    }
  }
});

it('tags plate paths without changing the random walk or rebalancing the exposure',()=>{
  const traced=transport(stock,540,2,4000,undefined,0,gate,true);
  const ordinary=transport(stock,540,2,4000);
  expect(traced.returned).toEqual(ordinary.returned);
  expect(traced.overflow).toBeLessThan(.001);
  for(const layer of traced.layers) {
    expect(sum(layer.plate[1]!)).toBeGreaterThan(0);
    for(const [c,row] of layer.plate.entries()) {
      expect(row.every((m,k)=>m<=layer.returned[c]![k]!)).toBe(true);
    }
  }
});

it('enhances the weak red overlap on return without converting green photons',()=>{
  // 501 nm is outside the sampled cyan-forming curve. 525 nm is
  // inside it and overlaps the green and blue records.
  expect(sum(transport(stock,501,2,1024).returned[0]!)).toBe(0);
  const {direct,returned}=transport(stock,525,2,8192);
  const ratios=returned.map((row,i)=>sum(row)/sum(direct[i]!));
  expect(sum(direct[0]!)).toBeLessThan(.05*sum(direct[1]!));
  expect(ratios[0]!).toBeGreaterThan(ratios[1]!);
  expect(ratios[1]!).toBeGreaterThan(ratios[2]!);
});


it('separates front hits, multiple support trips and plate returns without adding dose',()=>{
  const path=transport(stock,695,2,5000,undefined,0,gate,true);
  for(const l of path.layers) {
    expect(sum(l.front[0]!)).toBeGreaterThan(0);
    expect(sum(l.repeat[0]!)).toBeGreaterThan(0);
    expect(l.repeat[0]!.every((m,i)=>m<=l.returned[0]![i]!)).toBe(true);
  }
});

it('uses camera-specific plate spectra and keeps every projected flat neutral',()=>{
  expect(cameraGate('anodised',650).plate).toBe(gate.plate);
  expect(cameraGate('anodised',695).plate).toBeGreaterThan(gate.plate);
  const mass=(plate:'black'|'anodised'|'chrome')=>{
    const {out}=projectKernels(stock,undefined,undefined,0,{plate});
    expect(sum(out[0]![0]!)).toBeCloseTo(1,6);
    return sum(out[0]![3]!.slice(0,75));
  };
  expect(mass('chrome')).toBeGreaterThan(mass('black'));
  expect(mass('anodised')).not.toBe(mass('black'));
});

it('switches the support independently of camera and spectral gain',()=>{
  const portra=filmDevice('portra_800').stock;
  expect(support(portra,'2016')).toMatchObject({um:127,n:1.485});
  expect(support(portra).um).toBe(100);
  const legacy=projectKernels(portra,undefined,undefined,0,{supportEra:'2016'});
  expect(legacy.flat).toEqual(projectKernels(portra).flat);
  expect(sum(legacy.out[0]![3]!)).not.toBe(sum(projectKernels(portra).out[0]![3]!));
});

it('resolves the unscattered pupil disc at the two tabulated apertures',()=>{
  const {um,n}=support(stock);
  const radius=(f:number)=>2*um/Math.sqrt(n*n*(1+4*f*f)-1);
  expect(radius(1.4)).toBeCloseTo(59,0);
  expect(radius(8)).toBeCloseTo(11,0);
});

it('keeps the backed-stock and IMAX red-return limits with integrated transport',()=>{
  const unbacked = sum(projectKernels(stock).out[0]![3]!);
  for (const id of ['portra','ektar','portra_800','vision3_500t_remjet','gold_200',
                    'vision3_250d_remjet','vision3_200t_remjet','vision3_50d_remjet'] as FilmId[]) {
    const limit = id.startsWith('vision3_') ? 1000 : 50;
    const {out} = projectKernels(filmDevice(id).stock);
    for (const records of out) expect(sum(records[3]!),id).toBeLessThan(unbacked/limit);
  }
});

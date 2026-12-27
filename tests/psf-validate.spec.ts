import { test, expect, type Page } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { radii } from '../tools/instrument-audit/miri-apertures';
import reference from './psf/reference.json' with { type: 'json' };
import { compareOptical } from './psf/optical';
import { check, miriDrift, opticalFailures } from './psf/compare';
import { SURVEY_PRESETS } from '../src/makers/galaxy/survey-presets.gen';
import { PHYSICAL_CAMERA_PRESETS } from '../src/engine/config/physical-cameras.gen';
import { computeCameraPixelScaleArcsec } from '../src/engine/camera/camera-optics';
import { referenceRays } from './psf/rays';

type Module = typeof import('./psf/bench');
declare global {
  interface Window { probe: ReturnType<Module['bench']> }
}
async function start(page:Page) {
  page.on("pageerror",error=>console.error(error.message));
  page.on("console",message=>{if(message.type()==="error") console.error(message.text().slice(0,500));});
  await page.setViewportSize({width:320,height:320});
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(()=>{
    if (document.body.textContent?.includes('Graphics unavailable.'))
      throw Error(document.body.innerText.slice(-700));
    return window.__galaxyViewer?.getState().lastTelemetry;
  },null,{timeout:120000});
  return page.evaluate(async()=>{
    window.__galaxyViewer!.setContinuousRender(false);
    const path = '/psf-bench.js';
    const module: typeof import('./psf/bench') = await import(path);
    window.probe = module.bench();
    return module.inventory();
  });
}

const dir = process.env.PSF_RESULTS;
for (const shard of [0,1,2,3,4,5,'WFI','Airy','field']) test('PSF matrix '+shard,async({page},info)=>{
  test.setTimeout(720000);
  const matrix = await start(page);
  expect(new Set(matrix.filter(j=>j.field==='native').map(j=>j.camera)).size).toBe(Object.keys(PHYSICAL_CAMERA_PRESETS).length);
  const out = dir ?? info.outputPath('psf');
  mkdirSync(out,{recursive:true});
  for (const [i,job] of matrix.entries()) {
    if (shard!==(job.field.startsWith('radius') ? 'field' : job.camera==='roman_wfi' ? 'WFI' : job.camera==='ideal_space' ? 'Airy' : i%6)) continue;
    const file = join(out,i+'.json');
    const label = JSON.stringify(matrix[i]);
    console.log(i,matrix.length,label);
    const result = await page.evaluate(i=>window.probe(i),i);
    writeFileSync(file,JSON.stringify(result));
    for (const [name,errors] of Object.entries(result.errors))
      expect.soft(Math.max(...errors.map(Math.abs)),label+' '+name).toBeLessThan(2e-5);
    expect(result.rows.length,label).toBeGreaterThan(0);
    for (const row of result.rows)
      expect.soft(check(row,PHYSICAL_CAMERA_PRESETS[job.camera].spiderVanes),label).toEqual([]);
  }
});

declare global {
  interface Window { lensProbe: ReturnType<Module['filmBench']> }
}
test('film PSF matrix',async({page},info)=>{
  test.setTimeout(300000);
  await start(page);
  const ids = await page.evaluate(async()=>{
    const path = '/psf-bench.js';
    const module:typeof import('./psf/bench') = await import(path);
    window.lensProbe = module.filmBench();
    return window.lensProbe.ids;
  });
  const out = dir ?? info.outputPath('psf');
  mkdirSync(out,{recursive:true});
  for (const [i,id] of ids.entries()) for (const field of [0,.45,.85]) {
    const result=await page.evaluate(({i,field})=>window.lensProbe.run(i,field),{i,field});
    writeFileSync(join(out,id+'-'+field+'.json'),JSON.stringify(result));
    expect(result.rows).toHaveLength(3);
    for (const row of result.rows) expect.soft(check(row),id).toEqual([]);
    const error = Math.max(...Object.values(result.errors).flat().map(Math.abs));
    expect.soft(error,id+' '+field).toBeLessThan(2e-5);
  }
});


// The interpreter behind the unit tests has no workgroup barriers, so the pyramid
// and the bright-star gather are only ever executed here.
for (const survey of ['jwst_nircam','euclid_ero','sdss_opt'] as const) test('wide PSF of '+survey+' on both star paths',async({page})=>{
  test.setTimeout(300000);
  await start(page);
  const {active,rows} = await page.evaluate(async survey=>{
    const path = '/psf-bench.js';
    const module:typeof import('./psf/bench') = await import(path);
    return module.wide(survey);
  },survey);
  expect(active).toBe(true);
  for (const {at,raster,gather} of rows) for (const k of [0,1,2]) {
    const label = survey+' '+at+' band '+k;
    // Within a few pixels of the frame edge both paths renormalise the cut
    // kernel approximately: per footprint in the gather, per cell in the pyramid.
    const edge = at.some(x=>x<3 || x>300);
    // The gather is the kernel itself, cut where it is invisible.
    if (!edge) expect.soft(gather[k]!.max,label).toBeLessThan(5e-5);
    if (!edge) expect.soft(raster[k]!.max,label).toBeLessThan(5e-4);
    expect.soft(Math.abs(raster[k]!.flux),label+' raster').toBeLessThan(edge ? .015 : 5e-5);
    expect.soft(Math.abs(gather[k]!.flux),label+' gather').toBeLessThan(edge ? .015 : 5e-5);
    // A star crossing the threshold must not jump.
    expect.soft(Math.abs(raster[k]!.peak-gather[k]!.peak),label).toBeLessThan(edge ? .07 : .02);
  }
});

// Live frames split the kernel over cells (telescope-split.wgsl) and pack the planes.
for (const [survey,scale,virtual] of [['sdss_opt',.0442,true],['sdss_opt',.0884,false],['galex_uv',.28,false]] as const)
test('live PSF of '+(virtual ? 'the ideal camera' : survey),async({page},info)=>{
  test.setTimeout(400000);
  await start(page);
  const rows = await page.evaluate(async([survey,scale,virtual])=>{
    const path = '/psf-bench.js';
    const module:typeof import('./psf/bench') = await import(path);
    return module.live(survey,scale,virtual);
  },[survey,scale,virtual] as const);
  const out = dir ?? info.outputPath('psf');
  mkdirSync(out,{recursive:true});
  writeFileSync(join(out,'live-'+survey+'-'+scale+'.json'),JSON.stringify(rows));
  for (const {defer,at,packed,pending,bands} of rows) {
    if (!defer) continue;
    expect(pending).toBe(false);
    expect(packed).toBe(true);
    for (const b of bands) {
      // Measured: .2% to 1.8% for SDSS and the ideal camera, 2.2% for GALEX,
      // of which 1% is the live plan's rounded scale. The pyramid the cells
      // replace is off by up to 1.6% and 2.2% on the same stars.
      expect.soft(b.worst,survey+' '+at).toBeLessThan(.025);
      expect.soft(Math.abs(b.flux),survey+' '+at).toBeLessThan(.01);
    }
  }
});

// 30 arcsec pixels take the direct 3x3 kernel, the others the transform.
for (const scale of [30,1,.4]) test('metering last pass at '+scale+' arcsec',async({page})=>{
  test.setTimeout(300000);
  await start(page);
  const result = await page.evaluate(async scale=>{
    const path = '/psf-bench.js';
    const module:typeof import('./psf/bench') = await import(path);
    return module.meter('hst_acs_bvi',scale);
  },scale);
  expect(result.fused).toEqual([false,true]);
  expect(result.error).toBeLessThan(2e-6);
  expect(result.blocks).toBe(4*75*51);
  // Rounding may move a block or two to the next bin.
  result.moved.forEach((v,i)=>expect(v,String(i)).toBeLessThanOrEqual(1e-3*result.total[i]!));
});

test('Euclid and IRAC folded intensities at measured axes',async({},info)=>{
  test.setTimeout(120000);
  const out = dir ?? info.outputPath('psf');
  mkdirSync(out,{recursive:true});
  const rays=referenceRays();
  writeFileSync(join(out,'rays.json'),JSON.stringify(rays));
  for (const {id,angle,model,ref,fit} of rays) {
    expect.soft(Math.abs(model-ref),id).toBeLessThan(Math.abs(fit-ref)+1e-11);
    // Twelve-place tabulation. Bound change in the signed residual.
    expect.soft(Math.abs((model-ref)-(fit-ref)),id+' at '+angle).toBeLessThan(1e-11);
  }
});

test('STPSF optical reference before the detector',async({},info)=>{
  test.setTimeout(300000);
  const out = dir ?? info.outputPath('psf');
  mkdirSync(out,{recursive:true});
  const results=[];
  for (const id of Object.keys(reference) as (keyof typeof reference)[]) {
    const row=compareOptical(id);
    results.push(row);
    expect.soft(opticalFailures(row),id).toEqual([]);
  }
  writeFileSync(join(out,'optical.json'),JSON.stringify(results));
});


test('viewer scene to optics flux for each survey',async({page},info)=>{
  test.setTimeout(600000);
  await start(page);
  await page.evaluate(()=>{
    const viewer=window.__galaxyViewer!;
    viewer.setParams({subjectMode:'star',starSubjectBright:.75,nDustEmit:0});
  });
  const out = dir ?? info.outputPath('psf');
  mkdirSync(out,{recursive:true});
  const results=[];
  for (const s of Object.values(SURVEY_PRESETS)) {
    const pitch=computeCameraPixelScaleArcsec(PHYSICAL_CAMERA_PRESETS[s.camera]);
    const result = await page.evaluate(async({id,pitch})=>{
      const v=window.__galaxyViewer!;
      v.setSurveyPreset(id);
      v.setObs({freezeDetectorNoise:true,detectorFrame:7,enableDust:false});
      const size=128;
      const read=async(stage:'scene'|'optics')=>{
        const a=await v.renderSceneLinear({width:size,height:size,stage,pixelScaleArcsec:pitch});
        return [0,1,2].map(k=>a.slice(k*size**2,(k+1)*size**2).reduce((s,x)=>s+x,0));
      };
      await read('scene');
      const before=await read('scene'), after=await read('optics');
      return {id,before,after,error:before.map((v,i)=>(after[i]!-v)/Math.max(v,1e-30))};
    },{id:s.id,pitch});
    console.log(result.id,result.error);
    expect.soft(Math.max(...result.before),s.id).toBeGreaterThan(0);
    expect.soft(Math.max(...result.error.map(Math.abs)),s.id).toBeLessThan(2e-5);
    results.push(result);
  }
  writeFileSync(join(out,'viewer.json'),JSON.stringify(results));
});

test('MIRI published aperture energies on the native grid',async({page},info)=>{
  test.setTimeout(180000);
  const matrix=await start(page);
  const out=dir ?? info.outputPath('psf');
  mkdirSync(out,{recursive:true});
  const results=[];
  for (const [filter,apertures] of Object.entries(radii)) {
    const id='jwst.miri.'+filter;
    const index=matrix.findIndex(j=>j.id===id && j.field==='native');
    expect(index,id).toBeGreaterThanOrEqual(0);
    const result=await page.evaluate(({index,apertures})=>window.probe(index,apertures),{index,apertures});
    const row=result.rows[0]!;
    expect.soft(check(row),id).toEqual([]);
    const measured=row.apertureEE!;
    expect(measured).toHaveLength(3);
    for (const [i,ref] of [.70,.80,.85].entries()) {
      const energy=measured[i]!;
      expect.soft(energy,id).toBeGreaterThan(measured[i-1]??0);
      expect.soft(energy,id).toBeLessThanOrEqual(1);
      expect.soft(miriDrift(id,i,energy,ref),id).toBeLessThan(2e-5);
      results.push({id,radius:apertures[i],ref,energy});
    }
  }
  writeFileSync(join(out,'miri.json'),JSON.stringify(results));
});

import { enclosed } from '../../tools/instrument-audit/miri-apertures';
import { detectorTap } from './detector';
import { TelescopePass } from '../../src/engine/gpu/telescope';
import { computeCameraPixelScaleArcsec, atRotator, type PhysicalCameraConfig } from '../../src/engine/camera/camera-optics';
import { PHYSICAL_CAMERA_PRESETS as cameras } from '../../src/engine/config/physical-cameras.gen';
import { REGISTERED_BANDS } from '../../src/makers/galaxy/bands.gen';
import { SURVEY_PRESETS } from '../../src/makers/galaxy/survey-presets.gen';
import type { OpticalGrid } from '../../src/engine/camera/observe/psf';
import { measure } from './measure';

import { read, side } from './read';
const c = side/2;
const scenes = {
  centre:[[c,c]], quarter:[[c+.25,c-.25]], half:[[c+.5,c+.5]],
  edge:[[0,c+.25]], corner:[[side-1,side-1]],
  extended:Array.from({length:512},(_,i)=>[i%32,Math.floor(i/32)+.5]),
};

type Triple = [number,number,number];
function custom(camera: PhysicalCameraConfig, wavelengthsUm: Triple, monochromatic = false): OpticalGrid {
  return {camera, monochromatic, survey:{bandIds:['R','G','B'],wavelengthsUm}};
}

function* jobs() {
  for (const camera of Object.values(cameras)) {
    const bands = REGISTERED_BANDS.filter(b=>b.instrument===camera.instrument &&
      (camera.stpsf!=='NIRCam' || (b.effectiveWavelengthUm<2.4)===(camera.presetId==='jwst_nircam')));
    for (const b of bands.length ? bands : [undefined]) {
      const id = b?.id ?? camera.presetId;
      const um = b?.effectiveWavelengthUm ?? .55;
      const q = b?.psfWavelengthsUm;
      const span = camera.filterFracBandwidth/2;
      const samples: Triple = q ? [q[0]!,q[8]!,q[16]!] : [um*(1-span),um,um*(1+span)];
      yield {id, grid:custom(camera,[um,um,um]),field:'native'};
      const fixed = camera.stpsf==='WFI' ? {...camera,wfiFilterUm:um} : camera;
      yield {id, grid:custom(fixed,samples,true),field:'spectrum'};
      if (camera.presetId==='roman_wfi') for (let wfiSca=1; wfiSca<=18; wfiSca++)
        yield {id, grid:custom({...fixed,wfiSca},samples,true),field:'SCA'+wfiSca};
      if (camera.presetId==='jwst_nircam' || camera.presetId==='jwst_nircam_lw')
        for (const nircamModule of ['A','B'] as const)
          yield {id,grid:custom({...camera,nircamModule},samples,true),field:'module'+nircamModule};
      const pulse = camera.pulseResponse?.[id];
      if (pulse) for (let i=0; i<pulse.widths.length; i++)
        yield {id,grid:custom({...camera,[pulse.control]:i+pulse.first},[um,um,um]),field:'Q'+(pulse.first+i)};
    }
    if (camera.rotatingSpider) for (const angle of [0,27]) {
      const grid = custom({...atRotator(camera,angle),seeingFwhmArcsec:0,instrument:null,aureoleEnergyFrac:0},[.55,.55,.55],true);
      grid.pixelScaleArcsec = .206264806247*.55/camera.apertureDiameterM/2;
      yield {id:camera.presetId,grid,field:'rotation'+angle};
    }
  }
  for (const survey of Object.values(SURVEY_PRESETS)) {
    const camera = cameras[survey.camera];
    yield {id:survey.id,grid:{camera,survey},field:'survey'};
    const extra = [...(survey.channelMix?.flatMap(row=>row.slice(1).map(t=>t.bandId)) ?? [])];
    if (survey.halphaBandId) extra.push(survey.halphaBandId);
    for (const id of new Set(extra)) {
      const um = REGISTERED_BANDS.find(b=>b.id===id)!.effectiveWavelengthUm;
      const grid = custom(camera,[um,um,um],id===survey.halphaBandId);
      grid.survey.id = survey.id;
      yield {id:survey.id+'/'+id,grid,field:'supplement'};
    }
  }
  for (const mono of [true,false]) {
    const camera=cameras.ideal_space;
    const grid=custom(camera,[.55,.55,.55],mono);
    grid.pixelScaleArcsec=.206264806247*.55/camera.apertureDiameterM/8;
    yield {id:'resolved',grid,field:mono?'airy':'airyBand'};
  }
  for (const camera of Object.values(cameras)) if (camera.vignetting) {
    for (const band of REGISTERED_BANDS.filter(b=>b.instrument===camera.instrument)) {
      const w=band.effectiveWavelengthUm;
      for (const radius of [0,.5,1]) yield {id:band.id,grid:custom(camera,[w,w,w]),field:'radius'+radius};
    }
  }
}

export function inventory() {
  return Array.from(jobs(),({id,field,grid})=>({id,field,camera:grid.camera.presetId}));
}
export function bench() {
  const device = window.__galaxyRenderer!.device!;
  const pass = new TelescopePass(device,side,side);
  const records = device.createBuffer({size:32*512,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
  const matrix = [...jobs()];
  const detector = detectorTap(device,pass.result,side);
  return async (index:number, apertures?:number[]) => {
    const {id,grid,field} = matrix[index]!;
    const camera = grid.camera.presetId, pitch = grid.pixelScaleArcsec ?? computeCameraPixelScaleArcsec(grid.camera);
    const errors:Record<string,number[]> = {};
    const rows = [];
    const wavelengths = grid.survey.wavelengthsUm;
    for (const [name,stars] of Object.entries(scenes)) {
      if (name!=='centre' && field!=='native' && field!=='survey') continue;
      const data = Float32Array.from(stars.flatMap(([x,y])=>[x!+.5,y!+.5,0,0,1,1,1,0]));
      device.queue.writeBuffer(records,0,data);
      pass.prepare(grid,{records,count:stars.length,pixelScaleArcsec:pitch,bandIds:grid.survey.bandIds});
      const enc = device.createCommandEncoder();
      // WebGPU zero-initialises the scene texture. Only the production point list contributes.
      pass.encode(enc);
      const planes = await read(device,enc,pass.result);
      errors[name] = planes.map(a=>a.reduce((s,v)=>s+v,0)/stars.length-1);
      const vignette=field.startsWith('radius');
      if (field==='native' || field==='survey' || vignette) {
        const charge=device.createCommandEncoder();
        const {output,total,conversion}=detector(charge,grid,vignette?Number(field.slice(6)):0);
        const pixels=await read(device,charge,output);
        if (vignette) planes[0]=pixels[0]!.map(v=>v/conversion);
        errors['detector-'+name]=pixels.map((a,k)=>total(a,k)/stars.length-1);
      }
      if (name==='centre') for (const [k,um] of wavelengths.entries()) {
        if (wavelengths.indexOf(um)!==k && field!=='survey') continue;
        rows.push({camera,id,field,um,pitch,disc:.206264806247*um/grid.camera.apertureDiameterM/pitch,
          apertureEE:apertures?.map(a=>enclosed({radius:c,flux:planes[k]!},a)),
          ...measure(planes[k]!)});
      }
    }
    return {rows,errors};
  };
}
export { filmBench } from './film';
export { wide } from './wide';
export { meter } from './meter';
export { live } from './live';

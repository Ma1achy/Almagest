import { drawCollisions } from './inspect-collisions';
import { cameraPlace } from '../core/camera';
import { convert } from '../core/frames';
import { heldSoil } from '../kinds/planet/land/held';
import { SUBSTANCES } from '../kinds/planet/land/spectra';
import { viewAxes } from '../engine/body/frame';
import { distancesKm } from '../engine/gpu/layer-distance';
import { lightPixels, readMarch } from '../engine/view-pixels';
import { findView, overlayOf } from '../engine/views';
import { showChosen } from './level-view';
import { illumination, materialOf, residentLevel, surfaceNormal } from './surface-reading';
import { add, unit, type V3 } from './travel';
import type { Engine } from './engine';

export { residentLevel };
const palette = [[255,0,0],[255,255,0],[0,255,0],[0,255,255],[0,0,255],[255,0,255]];
const substances = [...Object.keys(SUBSTANCES),'water','painted'];
export function materialColour(key: string) {
  const index = substances.indexOf(key);
  if (index < 0) return [255,255,255];
  const hue = index * palette.length / substances.length;
  const first = Math.floor(hue), mix = hue-first;
  return palette[first]!.map((c,i)=>Math.round(c*(1-mix)+palette[(first+1)%palette.length]![i]!*mix));
}
const metres = (km: number) => km*1000;
async function surface(e: Engine, name: string) {
  const s = e.session, {device} = s.renderer, body = s.renderer['resources']?.['body'];
  if (!e.system || !device || !body?.dist) throw Error('Choose a surface scene for ' + name);
  const {width,height} = body.dist, frames = s.flightFrames(), c = e.view(), frame = body.frame;
  if (!frame) throw Error('Wait for a body frame before reading the surface');
  const focal = frame.focal;
  const lands = (frames.solid ?? []).flatMap(({ground,radius}) => {
    const id = ground.id.split('/').at(-2)!, row = frame.order.findIndex(b => b.id === id);
    if (row < 0) return [];
    const ball = body.land.row(id), land = frame.order[row]!.land;
    const eye = convert(cameraPlace(s.camera,frames),ground).offset as V3;
    return [{ball,eye,radius,row,land,rows:viewAxes(c,frames,ground)}];
  });
  const depth = await distancesKm(device,body.dist), data = new Uint8ClampedArray(4*width*height);
  const at = (i: number) => {
    const x = i%width+.5-width/2, y = Math.floor(i/width)+.5-height/2;
    const k = metres(depth[i]!)/Math.hypot(x,y,focal);
    return [x*k,y*k,-focal*k] as V3;
  };
  let nearM = Infinity, farM = 0;
  for (const km of depth) if (km > 0) { nearM = Math.min(nearM,metres(km)); farM = Math.max(farM,metres(km)); }
  const byLevel: Record<number,number> = {}, materials: Record<string,{pixels:number;rgb:number[]}> = {};
  const hidden = [0,0,0];
  let litPixels = 0;
  const flux = name === 'light' ? new Float32Array(depth.length*3) : null;
  let peak = 0;
  for (let i=0; i<depth.length; i++) {
    data[4*i+3] = 255;
    if (!(depth[i]! > 0)) continue;
    if (name === 'depth') {
      const shade = nearM === farM ? 255 : 255*Math.log(farM/metres(depth[i]!))/Math.log(farM/nearM);
      data.fill(shade,4*i,4*i+3);
    } else if (name === 'normals') {
      if (i%width === width-1 || !depth[i+width] || !depth[i+1]) continue;
      const n = surfaceNormal(at,i,width);
      data.set(n.map(x=>127.5*(1+x)),4*i);
    } else {
      const p = at(i);
      let best = Infinity, hit: typeof lands[number] | undefined, point: V3 = [0,0,0];
      for (const site of lands) {
        const trial = p.reduce((v,x,k) => add(v,site.rows[k]! as V3,x),site.eye);
        const gap = Math.abs(Math.hypot(...trial)-site.radius);
        if (gap < best) { best = gap; hit = site; point = trial; }
      }
      if (!hit) continue;
      const {row,land,radius,ball} = hit;
      if (name === 'patches') {
        const level = ball === undefined ? -1 : residentLevel(body.land.table,ball,point);
        byLevel[level] = (byLevel[level] ?? 0)+1;
        data.set(palette[level%palette.length] ?? [255,255,255],4*i);
      } else if (name === 'material') {
        const key = materialOf(land ? heldSoil(land,radius,point) : null);
        const material = materials[key] ??= {pixels:0,rgb:materialColour(key)};
        material.pixels++;
        data.set(material.rgb,4*i);
      } else {
        const origin = frame.eyeKm[row]!.map(metres) as V3;
        const light = illumination(frame,row,unit(add(p,origin,-1)));
        if (flux) {
          flux.set(light.irradiance,3*i);
          peak = Math.max(peak,...light.irradiance);
        } else if (light.sources.length) {
          litPixels++;
          light.sources[0]!.share.forEach((share,k)=>{
            hidden[k] = hidden[k]! + 1-share;
            data[4*i+k] = 255*(1-share);
          });
        }
      }
    }
  }
  if (flux && peak > 0) for (let i=0;i<depth.length;i++) for (let k=0;k<3;k++) data[4*i+k] = 255*flux[3*i+k]!/peak;
  return {width,height,data,numbers:{nearM,farM,byLevel,materials,peak, fraction:litPixels ? hidden.map(x=>x/litPixels) : undefined, ...body.land.made}};
}
async function picture(e: Engine, name: string) {
  const s = e.session;
  if (name === 'steps' || name === 'kernels') {
    const volume = s.renderer['resources']?.['dustVolume'];
    if (!s.renderer.device || !volume?.depth || !volume.enabled) throw Error('Choose a scene with an active volume march');
    return readMarch(s.renderer.device,volume.depth,name === 'kernels');
  }
  if (['invalid','stops','exposure'].includes(name)) {
    const {width,height,planar,fluxUnit} = await s.readback({stage:name === 'exposure' ? 'calibrated' : 'scene'});
    const {data,numbers} = lightPixels(planar,name === 'invalid');
    const [seconds,fNumber,,iso,count] = await s.renderer.readExposurePlan();
    // source: photographic exposure, proportional to t / N².
    const stops = Math.log2(seconds / fNumber ** 2);
    return {width,height,data,numbers:{...numbers,fluxUnit,seconds,fNumber,iso,count,stops}};
  }
  return surface(e,name);
}

const measured = new WeakMap<Engine,{key:string; numbers:unknown}>();
const pending = new WeakMap<Engine,Promise<unknown>>();
export function paintView(e: Engine, canvas: HTMLCanvasElement): Promise<unknown> | undefined {
  const s = e.session, name = overlayOf(s);
  if (!name) return;
  if (name === 'collisions') return Promise.resolve(drawCollisions(e,canvas));
  const reading = ['invalid','stops','exposure'].includes(name);
  const key = JSON.stringify([name,s.camera,s.obs,s.paramsEpoch,String(s.clock.now),s.renderer.bodies?.frame.id]);
  const last = measured.get(e);
  if (reading && last?.key === key) return Promise.resolve(last.numbers);
  const underway = pending.get(e);
  if (underway) return underway;
  const { levels } = findView(name)!;
  if (levels) {
    const shown = showChosen(s,levels,canvas).finally(()=>pending.delete(e));
    pending.set(e,shown);
    return shown;
  }
  const work = picture(e,name).then(({width,height,data,numbers})=>{
    if (overlayOf(s) !== name) return;
    canvas.width = width; canvas.height = height;
    canvas.getContext('2d')!.putImageData(new ImageData(data,width,height),0,0);
    measured.set(e,{key,numbers});
    return numbers;
  }).finally(()=>pending.delete(e));
  pending.set(e,work);
  return work;
}

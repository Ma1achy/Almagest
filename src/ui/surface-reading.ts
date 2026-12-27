import { convertVector } from '../core/frames';
import type { FlightFrames } from '../core/camera';
import { lightAtPoint } from '../engine/body/light-at-point';
import type { BodyFrame } from '../engine/body/body-frame';
import { drawnOf, type Sphere } from '../engine/body/scene';
import { heldSoil } from '../kinds/planet/land/held';
import { faceOf } from '../core/cube';
import type { PageTable } from '../kinds/planet/land/table';
import { add, cross, dot, unit, type V3 } from './travel';

export function residentLevel(table: PageTable, ball: number, direction: V3) {
  const {face,u,v} = faceOf(direction);
  let level = 0;
  for (; level < table.byLevel.length; level++) {
    const n = 2 ** level, at = (x: number) => Math.min(n-1,Math.floor((x+1)*n/2));
    if (table.find({ball,face,level,i:at(u),j:at(v)}) < 0) break;
  }
  return level - 1;
}

export function groundReading(frames: FlightFrames, sphere: Sphere, normal: V3, stage: Parameters<typeof convertVector>[1]) {
  const site = frames.solid?.find(item=>item.frame.id.endsWith('/'+sphere.id));
  if (!site || !sphere.land) return null;
  const direction = unit(convertVector(normal,stage,site.ground) as V3);
  return {direction, ground:drawnOf(sphere.land,sphere.radiusM,direction), soil:heldSoil(sphere.land,sphere.radiusM,direction)};
}

export function illumination(f: BodyFrame, row: number, normal: V3) {
  const sum: V3 = [0,0,0];
  const sources = f.sourceRow.flatMap((j,k)=>{
    if (j === row) return [];
    const light = lightAtPoint(f,row,normal,k);
    // source: cosine law, using the unattenuated surface normal of the sphere in trace.wgsl.
    const cosine = Math.max(0,dot(normal,light.dir));
    for (let i=0;i<3;i++) sum[i] = sum[i]! + cosine*light.light[i]!;
    return [{id:f.order[j]!.id,cosine,...light}];
  });
  return {sources,irradiance:sum};
}
export function materialOf(soil: ReturnType<typeof heldSoil>) {
  if (!soil) return 'missing';
  if (soil.water > .5) return 'water';
  if (soil.sent) return 'painted';
  return soil.of?.reduce((best,x)=>x[1]>best[1]?x:best, ['missing',0] as readonly [string,number])[0] ?? 'missing';
}
export function surfaceNormal(at: (i:number)=>V3, i:number, width:number) {
  const p = at(i), right = add(at(i+1),p,-1), down = add(at(i+width),p,-1);
  const n = unit(cross(right,down));
  return dot(n,p) > 0 ? n.map(x=>-x) as V3 : n;
}

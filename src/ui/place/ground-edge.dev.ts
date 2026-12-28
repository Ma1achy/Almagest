import { CELLS } from '../../core/math/geometry/cube';
import { sheet, type World } from '../../makers/land/planet-sites/land/ground/relief';

export function edgeDifference(first:ArrayLike<number>,second:ArrayLike<number>,stride=1) {
  let mismatches=0,nonFinite=0,worstM=0,at:number|null=null;
  for (let i=0;i<second.length;i++) {
    const a=first[i*stride]!, b=second[i]!;
    if (!Number.isFinite(a) || !Number.isFinite(b)) { nonFinite++; continue; }
    if (Math.fround(a)!==Math.fround(b)) mismatches++;
    const gapM=Math.abs(a-b);
    if (gapM>worstM) { worstM=gapM; at=i*stride; }
  }
  return {samples:second.length,mismatches,nonFinite,worstM,at};
}

export function groundEdge(world:World,level:number) {
  // source: core/cube.onFace. The +x face at u=1 and +y face at v=1 share the same z nodes.
  const edge=CELLS*2**level;
  const start=level ? edge/2 : 0;
  const first=sheet(world,0,level,edge-1,start,2,CELLS+1).h.filter((_,i)=>i%2===1);
  const second=sheet(world,2,level,start,edge-1,CELLS+1,2).h.slice(CELLS+1);
  const parent=level ? sheet(world,0,level-1,edge/2,start/2,1,CELLS/2+1).h : undefined;
  return {level,start,faces:['+x','+y'],neighbour:edgeDifference(first,second),
    parent:parent && edgeDifference(first,parent,2)};
}

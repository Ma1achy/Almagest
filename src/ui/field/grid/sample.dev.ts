import { rowSpectrum } from '../../drawing/rows/spectrum.dev';
import { failed, succeeded, type Result } from '../../../core/result';
import { direction } from '../../../core/math/geometry/cube';
import type { Vec3 as Vector3 } from '../../../universe/interface';
import type { Finding } from '../../inspect/body-faults.dev';
import { usage } from '../../verbs.mjs';

export interface FieldSource {
  units: Record<string,string>;
  coordinateUnit: string;
  radius: number;
  ceiling?:Record<string,number>;
  read(point: Vector3): Record<string,number | undefined>;
  source: string;
  edge?: ReturnType<typeof import('../../place/ground-edge.dev').groundEdge>;
}

export function measureColumn(values: number[], width: number) {
  let least = -1, most = -1, count = 0, empty = 0, mean = 0, squares = 0;
  let jump = 0, jumpAt = -1, repeats = 0, mirrored = 0, pairs = 0;
  for (const [i,x] of values.entries()) {
    if (!Number.isFinite(x)) continue;
    if (least<0 || x<values[least]!) least=i;
    if (most<0 || x>values[most]!) most=i;
    if (x===0) empty++;
    // source: Welford's online variance, population denominator.
    const delta = x-mean;
    mean += delta / ++count;
    squares += delta*(x-mean);
    const column = i%width;
    if (column && x===values[i-1]) repeats++;
    if (column && Number.isFinite(values[i-1]) && Math.abs(x-values[i-1]!)>jump) { jump=Math.abs(x-values[i-1]!); jumpAt=i; }
    if (column<Math.floor(width/2)) {
      const other = values[i+width-1-2*column];
      if (Number.isFinite(other)) { pairs++; if (x===other) mirrored++; }
    }
  }
  // source: second-order structure function, mean squared increments at octave spacings.
  const byScale = [];
  for (let lag=1; lag<width; lag*=2) {
    let total=0, n=0;
    for (let i=lag;i<values.length;i++) {
      if (i%width<lag) continue;
      const d = values[i]!-values[i-lag]!;
      if (Number.isFinite(d)) { n++; total+=d*d; }
    }
    if (n) byScale.push({lag,meanSquare:total/n});
  }
  return {count,empty,nonFinite:values.length-count,least:values[least] ?? null,most:values[most] ?? null,
    leastAt:least,mostAt:most,mean:count ? mean : null,spread:count ? Math.sqrt(squares/count) : null,
    jump,jumpAt,repeats,mirrored,pairs,byScale};
}

export function sampleGrid(source: FieldSource, flags: Record<string,string>) {
  const grid = gridResult(source, flags);
  return grid.ok ? grid.value : usage(grid.error.say);
}

export function gridResult(source: FieldSource, flags: Record<string,string>): Result<ReturnType<typeof summarize>, { kind: 'usage'; say: string }> {
  const [region,place] = (flags.region ?? 'plane').split(':');
  const [x,y,z,r] = (place ? place.split(',').map(Number) : [0,0,0,source.radius]) as [number,number,number,number];
  const grid=Number(flags.grid ?? 64), width=grid, height=region==='line' ? 1 : grid, depth=region==='box' ? grid : 1;
  const fields=flags.fields?.split(',') ?? Object.keys(source.units);
  for (const key of fields) if (!Object.hasOwn(source.units,key)) return failed({ kind: 'usage', say: key+' not in yet. Choose '+Object.keys(source.units).join(', ') });
  const units=Object.fromEntries(fields.map(k=>[k,source.units[k]]));
  const rows: number[][] = [], points: Vector3[] = [];
  const axis = (i:number,n:number) => n===1 ? 0 : 2*i/(n-1)-1;
  for (let k=0;k<depth;k++) for (let j=0;j<height;j++) for (let i=0;i<width;i++) {
    const east=axis(i,width), north=-axis(j,height);
    const longitude=east*Math.PI, latitude=north*Math.PI/2;
    const p: Vector3 = region==='sphere'
      ? [x+r*Math.cos(longitude)*Math.cos(latitude),y+r*Math.sin(longitude)*Math.cos(latitude),z+r*Math.sin(latitude)]
      : [x+r*east,y+r*north,z+r*axis(k,depth)];
    if (source.coordinateUnit==='unit direction' && region!=='sphere') {
      p.splice(0,3,...direction(0,y+r*east,z+r*north));
    }
    const values=source.read(p);
    for (const key of fields) if (values[key] === undefined) return failed({ kind: 'usage', say: key+' not in yet at '+p.join(', ')+' '+source.coordinateUnit });
    rows.push(fields.map(key=>values[key]!));
    points.push(p);
  }
  return succeeded(summarize(source, fields, units, rows, points, region!, [x,y,z], r, width, height, depth));
}

function summarize(source: FieldSource, fields: string[], units: Record<string,string | undefined>, rows: number[][], points: Vector3[],
  region: string, centre: Vector3, r: number, width: number, height: number, depth: number) {
  const findings: Finding[]=[];
  const measures=Object.fromEntries(fields.map((field,c)=>{
    const values=rows.map(row=>row[c]!);
    const a=measureColumn(values,width);
    const spectrum=rowSpectrum(values,width,region==='sphere');
    const note=(text:string,value:number,severity:Finding['severity']='warning')=>findings.push({severity,text:field+' has '+value+' '+text+'.',value,next:'dump'});
    if (a.nonFinite) note('non-finite samples',a.nonFinite);
    if (a.count>1 && a.least===a.most) note('identical finite samples',a.count,'info');
    else if (a.pairs && a.mirrored===a.pairs) note('exactly mirrored pairs',a.pairs,'info');
    const ceiling=source.ceiling?.[field];
    const clipped=ceiling===undefined ? undefined : rows.reduce((n,row)=>n+Number(row[c]!>=ceiling),0);
    if (clipped) note('samples at the model limit of '+ceiling,clipped,'info');
    let seam=0;
    if (region==='sphere') for (let j=0;j<height;j++) {
      const left=rows[j*width]![c]!, right=rows[(j+1)*width-1]![c]!;
      if (Math.fround(left)!==Math.fround(right) && (Number.isFinite(left)||Number.isFinite(right))) seam++;
    }
    if (seam) note('disagreements across the longitude seam',seam);
    return [field,{...a,spectrum,ceiling,clipped,leastPoint:points[a.leastAt],mostPoint:points[a.mostAt],jumpPoint:points[a.jumpAt],seam}];
  }));
  const edge=source.edge;
  if (edge) {
    const {mismatches,worstM,nonFinite}=edge.neighbour;
    const next='dump world here --fields height --level '+edge.level;
    if (mismatches) findings.push({severity:'warning',value:mismatches,next,
      text:'Ground heights disagree at '+mismatches+' shared nodes on +x and +y. Largest gap is '+worstM+' m.'});
    if (nonFinite) findings.push({severity:'error',value:nonFinite,next,text:nonFinite+' shared ground nodes have non-finite height.'});
  }
  const order=region==='sphere'?'Latitude 90 to -90 degrees, longitude -180 to 180 degrees, field. Inclusive ends.'
    :source.coordinateUnit==='unit direction'?'Normalised (1, y + east, z + north), north r to -r, east -r to r. A line uses north 0.'
    :'z, y (north first), x (west first), field. Inclusive ends.';
  return {source:source.source,region,centre,radius:r,coordinateUnit:source.coordinateUnit,edge,order,
    units,fields,shape:[depth,height,width,fields.length],rows,measures,findings,summary:{samples:rows.length,fields:fields.length,
      nonFinite:Object.values(measures).reduce((sum,m)=>sum+m.nonFinite,0)}};
}

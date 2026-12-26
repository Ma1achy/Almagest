import { KINDS } from '../../src/kinds/index';
import { SCENES } from '../../src/kinds/scenes';
import { JOINT_WORDS } from '../../src/engine/joints';
import { usage, type Request } from '../../src/ui/verbs.mjs';
import type { Finding } from '../../src/ui/diagnosis';

export function topology(index: Uint32Array) {
  const edges=new Map<number,Map<number,number>>();
  let degenerate=0, boundary=0, shared=0, crowded=0;
  for (let i=0;i+2<index.length;i+=3) {
    if (index[i]===index[i+1] || index[i+1]===index[i+2] || index[i]===index[i+2]) degenerate++;
    for (let j=0;j<3;j++) {
      const a=index[i+j]!, b=index[i+(j+1)%3]!;
      const lo=Math.min(a,b),hi=Math.max(a,b);
      let row=edges.get(lo);
      if (!row) edges.set(lo,row=new Map());
      row.set(hi,(row.get(hi) ?? 0)+1);
    }
  }
  for (const row of edges.values()) for (const n of row.values()) {
    if (n===1) boundary++;
    else if (n===2) shared++;
    else crowded++;
  }
  return {boundary,shared,crowded,degenerate,incomplete:index.length%3};
}

export function makerDump({args:[id,address],flags}:Request, moment:bigint) {
  const kind=KINDS.find(k=>k.id===id);
  if (!kind || !Object.hasOwn(SCENES,kind.id)) usage(id+' not in yet. Choose '+KINDS.map(k=>k.id).join(', '));
  const scenes=SCENES[kind.id]!;
  if (flags.region || flags.grid) usage('Use --level and --fields for a maker');
  if (!address || address==='list') return {kind:id,rows:scenes.map(({name},index)=>({index,name})),fields:['index','name'],summary:{scenes:scenes.length}};
  const scene=/^\d+$/.test(address)?scenes[+address]:scenes.find(s=>s.name===address);
  if (!scene) usage('Choose a scene from dump '+id+' list');
  const level=Number(flags.level ?? 0), detail=kind.levels[level];
  if (!detail) usage('Choose --level 0 to '+(kind.levels.length-1));
  const available=['n','place','data','pieces','groups','reachM','level','meshes','joints','jointWords','buffers'];
  const fields=flags.fields?.split(',') ?? available.filter(x=>x!=='buffers');
  if (fields.some(k=>!available.includes(k))) usage('Choose --fields from '+available.join(', '));
  const findings:Finding[]=[];
  let triangles=0,parts=0,joints=0;
  const rows=scene.items.map(item=>{
    const {data}=item, reachM=kind.reachM(item), buffers:object[]=[];
    const count=kind.joints?.count(data) ?? 0, jointWords=new Float32Array(count*JOINT_WORDS);
    kind.joints?.at(data,moment,jointWords);
    joints+=count;
    parts+=item.pieces?.length ?? 1;
    const report=(text:string,value:number,severity:Finding['severity']='error')=>findings.push({severity,text:id+' item '+item.n+' has '+value+' '+text+'.',value,next:'dump '+id+' '+JSON.stringify(address)+' --level '+level});
    if (!(Number.isFinite(reachM) && reachM>0)) report('invalid bound in metres',reachM);
    const invalid=jointWords.filter(v=>!Number.isFinite(v)).length;
    if (invalid) report('non-finite joint values',invalid);
    const meshes=[detail,...detail.more ?? []].map((m,i)=>{
      const name=m.needs?.job,job=name && kind.jobs?.[name];
      const made=job ? job.run(job.of?.(data) ?? data) : undefined;
      const corners=m.corners ?? (made?.index.length || made?.corners || 0);
      const shape=made?.index.length ? topology(made.index) : null;
      if (shape?.boundary) report('open index edges, including any intentional seams',shape.boundary,'info');
      if (shape?.crowded) report('edges shared by more than two triangles',shape.crowded,'warning');
      if (shape?.degenerate) report('triangles with repeated indices',shape.degenerate,'warning');
      if (corners%3) report('trailing corners',corners%3);
      if (fields.includes('buffers') && made) buffers.push({mesh:i,index:made.index,words:made.words});
      triangles+=Math.floor(corners/3);
      return {job:name,corners,words:made?.words.length,triangles:Math.floor(corners/3),shape};
    });
    const row={...item,level,meshes,joints:count,jointWords,buffers,reachM};
    return Object.fromEntries(fields.map(key=>[key,row[key as keyof typeof row] ?? null]));
  });
  return {kind:id,scene:scene.name,fields,shape:[rows.length,fields.length],rows,findings,
    units:{reachM:'m',jointWords:'quaternion, translation in m, scale',triangles:'per mesh, before instancing',buffers:'u32'},
    summary:{records:rows.length,parts,triangles,joints}};
}

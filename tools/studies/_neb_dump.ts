// The brightest region of each complex: where it is, and a camera side that depends only on the complex. argv: out.json
import { writeFileSync } from 'node:fs';
import { findScenario } from '../../src/makers/galaxy/presets'; import { generateProceduralSplats } from '../../src/makers/galaxy/procedural'; import { mat3ToQuat } from '../../src/core/camera'; import * as Fr from '../../src/makers/galaxy/physics/nebular/front';
const look=(d:number[])=>{const f=d.map(x=>-x),up=[0,0,1],a=f[2]!,u=up.map((x,i)=>x-a*f[i]!),m=Math.hypot(...u);for(let i=0;i<3;i++)u[i]!/=m;const r=[u[1]!*f[2]!-u[2]!*f[1]!,u[2]!*f[0]!-u[0]!*f[2]!,u[0]!*f[1]!-u[1]!*f[0]!];return [...mat3ToQuat(new Float32Array([...r,...u.map(x=>-x),...f.map(x=>-x)]))];};
const c=generateProceduralSplats({...findScenario('milky_way')!.params}).structureCtx,pc=1000*c.gas!.kpcPerUnit,out:any={};
for(const x of c.hii!.clusters as any[]){const slot=x.id.replace(/\.\d+$/,''),was=out[slot];if(was&&was.q>=x.q)continue;
 const t=slot.split('.').reduce((a:number,b:string)=>a*31+ +b,7)*31%628/100,el=.35,d=[Math.cos(t)*Math.cos(el),Math.sin(t)*Math.cos(el),Math.sin(el)];
 out[slot]={id:x.id,at:[...x.centre],age:x.ageMyr,q:x.q,R:Fr.spitzer(x.q,100,x.ageMyr),d,quat:look(d),pc};}
writeFileSync(process.argv[2]!,JSON.stringify(out));console.log(Object.keys(out).length);

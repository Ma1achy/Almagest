import { convert } from '../core/frames';
import { bodyOf } from '../engine/solid/visitor';
import { along, aside, cross, sub, unit, type V3 } from '../engine/solid/vec';
import type { Feet } from '../engine/solid/feet';
import type { Touch } from '../engine/solid/space';
import type { Engine } from './engine';
import { usage } from './verbs.mjs';

const sweeps = new WeakMap<Feet,{fromM:V3; wayM:V3; touch:Touch|undefined}>();

function standing(e: Engine) {
  const feet = e['feet'], who = feet?.['who'];
  if (!feet || !who || !e.walking) usage('Walk on a solid world before inspecting collisions');
  return {feet,who,space:feet['space']};
}
export function collisions(e: Engine, wayM?: V3) {
  const {feet,who,space} = standing(e);
  const {p,body} = bodyOf(who);
  if (wayM) {
    if (!wayM.every(Number.isFinite)) usage('Give a displacement on the ground axes in metres');
    const touch = space.sweep(p,wayM,body);
    sweeps.set(feet,{fromM:p,wayM,touch});
  }
  return {frame:feet.name,eyeM:who.eye,velocityMps:who.v,contact:who.stands,
    visitor:{baseM:p,radiusM:body.r,tallM:body.tall,up:body.up},sweep:sweeps.get(feet),
    shapes:space.puts.map(({name,what,at,r,bodies,part})=>({
      name,what,centreM:at,boundM:r,triangles:(bodies.parts![part+1]!-bodies.parts![part]!)/3,cones:(bodies.cones?.length ?? 0)/8,
    }))};
}
export function drawCollisions(e: Engine, canvas: HTMLCanvasElement) {
  const {feet,space} = standing(e);
  const frame = e.session.flightFrames().solid?.find(x=>x.ground.id===feet.name)?.ground;
  if (!frame) usage('Stay on the current ground while reading its collision shapes');
  canvas.width = e.view().width;
  canvas.height = e.view().height;
  const ctx = canvas.getContext('2d')!;
  const project = (offset: V3) => e.project(convert({frame,cell:[0,0,0],offset},e.stage).offset);
  const line = (a:V3,b:V3) => {
    const p = project(a), q = project(b);
    if (!p || !q) return;
    ctx.moveTo(p[0],p[1]); ctx.lineTo(q[0],q[1]);
  };
  ctx.strokeStyle = 'cyan';
  ctx.beginPath();
  for (const g of space.puts) space['put'](g,g.at,Infinity,(t,i)=>{
    const at = (k:number):V3 => [t[i+k]!,t[i+k+1]!,t[i+k+2]!];
    const a = at(0), b = at(3), c = at(6);
    line(a,b); line(b,c); line(c,a);
  },({a,b,ra,rb})=>{
    const axis = unit(sub(b,a)), side = aside(axis);
    for (const d of [side,cross(side,axis)]) for (const sign of [-1,1])
      line(along(a,d,sign*ra),along(b,d,sign*rb));
  });
  ctx.stroke();
  const sweep = sweeps.get(feet);
  if (sweep) {
    ctx.beginPath();
    ctx.strokeStyle = sweep.touch ? 'red' : 'lime';
    line(sweep.fromM,along(sweep.fromM,sweep.wayM,sweep.touch?.t ?? 1));
    ctx.stroke();
  }
  return collisions(e);
}

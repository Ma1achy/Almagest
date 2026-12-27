import { bodyOf } from '../engine/solid/visitor';
import { along, aside, cross, sub, unit, type V3 } from '../engine/solid/vec';
import type { Feet } from '../engine/solid/feet';
import type { Touch } from '../engine/solid/space';
import type { PageEngine as Engine } from './page-engine';
import type { Fill } from './flat-canvas';
import { ink } from './screen';
import { usage } from './verbs.mjs';

const sweeps = new WeakMap<Feet,{fromM:V3; wayM:V3; touch:Touch|undefined}>();

function standing(e: Engine) {
  const feet = e.footing, who = feet?.['who'];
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
const SHAPE = ink('#00ffff'), TOUCHED = ink('#ff0000'), FREE = ink('#00ff00');
/** The solid shapes about the walker and the last sweep among them, on the ground they stand on. */
export function collisionLines(e: Engine): Fill {
  const {feet,space} = standing(e), sweep = sweeps.get(feet);
  const frame = e.session.flightFrames().solid?.find(x=>x.ground.id===feet.name)?.ground;
  if (!frame) usage('Stay on the current ground while reading its collision shapes');
  return out => {
    const ground = out.space(frame);
    for (const g of space.puts) space['put'](g,g.at,Infinity,(t,i)=>{
      const at = (k:number):V3 => [t[i+k]!,t[i+k+1]!,t[i+k+2]!];
      const a = at(0), b = at(3), c = at(6);
      out.line(ground,a,b,SHAPE); out.line(ground,b,c,SHAPE); out.line(ground,c,a,SHAPE);
    },({a,b,ra,rb})=>{
      const axis = unit(sub(b,a)), side = aside(axis);
      for (const d of [side,cross(side,axis)]) for (const sign of [-1,1])
        out.line(ground,along(a,d,sign*ra),along(b,d,sign*rb),SHAPE);
    });
    if (sweep) out.line(ground,sweep.fromM,along(sweep.fromM,sweep.wayM,sweep.touch?.t ?? 1),sweep.touch ? TOUCHED : FREE);
  };
}

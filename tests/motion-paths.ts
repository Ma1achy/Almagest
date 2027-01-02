import {sunPose} from '../src/makers/cosmos/galaxy/catalogue/milky-way';
import {armPose} from '../src/ui/flight/arm-pose';
import type { CameraState } from '../src/engine/render/camera/flight/state';
import { stepFlyCamera } from '../src/engine/render/camera/flight/steering';
import {evaluateMergerCores} from '../src/makers/cosmos/galaxy/sim/merger/sim';
import type {ProceduralGalaxyParams} from '../src/makers/cosmos/galaxy/types';

type Pose = Partial<CameraState>;
const orbit = (inclDeg:number,azDeg:number,zoom:number):Pose =>
  ({mode:'orbit',inclDeg,azDeg,zoom,paDeg:0,panGal:[0,0,0],orbitDistance:undefined});
const sun = sunPose(0,0,40);
const poses:Record<string,Pose> = {sun,arm:armPose(),disc:sun,wasd:sun,
  close:orbit(82,145,2.5),edge:orbit(90.9,145,1),i60:orbit(60,90,2.5),face:orbit(0,90,.8)};
export const placements = [-1,0,1].map(x=>({
  centre:[x,0,0] as [number,number,number],angleDeg:x*90,scale:.4,
}));
export const paths = [
  ...Object.keys(poses).map(name=>({name,preset:''})),
  ...['antennae_merger','merger_minor','merger_dry','merger_spiral_elliptical']
    .flatMap(preset=>['','-A','-B'].map(tag=>({name:preset+tag,preset}))),
  {name:'triple',preset:'spiral'},{name:'triple-flight',preset:'spiral'},
];
export function origin(name:string,p:ProceduralGalaxyParams):Pose {
  if (poses[name]) return poses[name];
  if (name==='triple') return orbit(32,90,.85);
  if (name==='triple-flight') return {...sun,flyPos:[1.18,0,0]};
  if (!/-[AB]$/.test(name)) return orbit(60,145,1);
  const cores = evaluateMergerCores(p);
  const [x,y,z] = name.endsWith('-A') ? cores.core0 : cores.core1;
  return {...sun,flyPos:[x+.18,y,z]};
}

export function trajectory(name:string, initial:CameraState, fast=false) {
  const n = name==='sun'?600:180;
  const flight = structuredClone(initial);
  const moves = Array.from({length:n},(_,i)=>{
    const t = i/60*(fast?4:1);
    const x = Math.sin(.01+2*t);
    const u = 1-Math.abs(1-2*((t*60/(n-1))%1));
    const c = structuredClone(initial);
    if (name==='wasd') {
      const [forward,right] = [[1,0],[0,-1],[-1,0],[0,1]][Math.floor(4*t*60/n)%4]!;
      stepFlyCamera(flight,{forward:forward!,right:right!,up:0,roll:0,yawDeltaRad:.003,pitchDeltaRad:0},(fast?4:1)/60,[]);
      return structuredClone(flight);
    }
    if (name==='disc') {
      c.flyPos![0] *= 1-.98*u;
      c.flyPos![2] += .02*Math.sin(2*Math.PI*t*60/(n-1));
    } else if (name==='triple-flight') c.flyPos![0] -= 2.36*u;
    else if (/-[AB]$/.test(name)) c.flyPos![0] -= .36*u;
    else if (c.mode==='fly') c.flyPos![1] += .02*x;
    else { c.azDeg+=5*x; c.zoom*=1+.08*x; if(c.focalLength_mm)c.focalLength_mm*=1+.08*x; }
    return c;
  });
  const reverse = moves.slice(0,30).reverse();
  return [...moves,...Array<CameraState>(120).fill(moves[n-1]!),...moves.slice(0,30),...reverse]
    .map((pose,id)=>({id,ms:id*1000/60,pose,hold:id>=n&&id<n+120}));
}

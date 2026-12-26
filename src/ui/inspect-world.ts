import { trace, DENSE } from '../engine/light/lens/path';
import { pathMasses } from '../engine/light/lens/path-masses';
import { collisions } from './inspect-collisions';
import { illumination } from './surface-reading';
import { systemFrames } from '../engine/body/scene';
import { bodyFrame } from '../engine/body/frame';
import { bandRedshift, channelBands } from '../makers/galaxy/spectra';
import { flat } from '../kinds/planet/maps/flat';
import { moment, seconds, steps } from '../universe/clock';
import { G, ownSeed, worldSeed, type StarSystem } from '../universe/systems/record';
import { places, turnOf } from '../universe/systems/orbit';
import { seedSystem } from '../session/star-system';
import { edited } from '../universe/systems/edit';
import { withLife } from '../universe/common';
import { gotoTarget } from './commands-engine';
import type { Engine } from './engine';
import { add, unit, type V3 } from './travel';
import { nearest, usage, type Request } from './verbs.mjs';

function orbits(system: StarSystem, clock: bigint) {
  const t = moment(clock), positions = places(system,t);
  return { seconds:seconds(t), bodies:system.bodies.map(b=>{
    const positionM = positions.get(b.id)!;
    const accelerationMps2 = system.bodies.reduce((sum,other)=>{
      if (other === b) return sum;
      const delta = add(positions.get(other.id)!,positionM,-1);
      // source: Newton's law of gravitation. G in universe/systems/record.ts.
      return add(sum,delta,G*other.mass/Math.hypot(...delta)**3);
    },[0,0,0] as V3);
    return {id:b.id,positionM,accelerationMps2,axes:turnOf(system,b,t),orbit:b.orbit};
  }) };
}
export function physics(e: Engine, {args,flags}: Request) {
  const s = e.session, frames = s.flightFrames(), b = e.nearest();
  if (args[0] === 'shapes' || args[0] === 'sweep') return collisions(e,args.length > 1 ? args.slice(1).map(Number) as V3 : undefined);
  if (args[0] === 'motion') usage('Open the bare engine for physics motion: open --bare');
  if (args[0] === 'ground') {
    if (!b) usage('Visit a world first');
    const {lat,lon,height} = e.over(b);
    return { body:b.id, latitudeDeg:lat,longitudeDeg:lon,heightM:height, groundM:e.groundAt(lat,lon),
      gravityMps2:b.gravity,walking:e.walking,contact:e['feet']?.stands,speedMps:e['feet']?.speed };
  }
  if (args[0] === 'frames') {
    const now = {seconds:seconds(s.clock.now),stage:e.stage,frames:frames.known};
    if (!flags.at) return now;
    if (!s.starSystem.system) usage('Use a generated system such as --scene system:42 for frame predictions');
    const time = moment(steps(+flags.at));
    return {...now,at:{seconds:seconds(time),frames:systemFrames(s.starSystem.sceneAt(time)).known}};
  }
  if (args[0] === 'light' || args[0] === 'ray') {
    if (!e.system || !b) usage('Visit a world first');
    const f = bodyFrame(e.system,e.view(),frames,{channels:channelBands(s.obs),z:bandRedshift(s.obs)});
    const [x,y] = args.length > 1 ? [+args[1]!+.5,+args[2]!+.5] : [f.width/2,f.height/2];
    if (!(x >= 0 && y >= 0 && x < f.width && y < f.height)) usage('Choose a pixel inside the camera');
    if (args[0] === 'ray') {
      const bent = e.system.bent;
      if (bent?.kind !== 'path') usage('Choose a scene using a path lens');
      const masses = pathMasses(bent,f);
      if (!masses) usage('Bring the holes into the scene');
      const direction = unit([x-f.width/2,f.height/2-y,-f.focal]);
      return {unitKm:masses.radiusKm,holes:masses.holes,direction,...trace([0,0,0],direction,bent.off ? [] : masses.holes,DENSE)};
    }
    const pointM = args.length > 1 && e.pick(x,y);
    const ball = pointM && e.ballAt(pointM);
    const row = f.order.findIndex(s=>s.id === (args.length === 1 ? b.id : ball && ball.id));
    if (row < 0) usage('Choose a pixel on a visible world');
    const sphere = f.order[row]!;
    const normal = pointM ? unit(f.view(add(pointM,sphere.position,-1))) : unit(f.eyeKm[row]!.map(x=>-x) as V3);
    return { body:sphere.id,normal,pointM:pointM || undefined,...illumination(f,row,normal) };
  }
  if (args[0] && args[0] !== 'orbits') usage('Choose orbits, frames, light or ground');
  if (!e.record) {
    if (flags.at) usage('Use a generated system such as --scene system:42 for orbital predictions');
    return {seconds:seconds(s.clock.now), bodies:e.system?.spheres.map(v=>({id:v.id,positionM:v.position,radiusM:v.radiusM})) ?? []};
  }
  return {now:orbits(e.record,s.clock.now), ...(flags.at && {at:orbits(e.record,steps(+flags.at))})};
}
function explain(system: StarSystem) {
  return {input:system.spec,bodies:system.bodies.map(b=>({seed:ownSeed(system,b),worldSeed:worldSeed(system,b),result:b})),
    pairs:system.pairs,belts:system.belts};
}
export function generate(e: Engine, {args:[action,...args],flags}: Request) {
  if (action === 'explain') {
    if (args.length) {
      const move = gotoTarget(e,args.join(' '));
      if (!move.ok) usage(move.text);
    }
    const host = e.session.starSystem;
    return {universe:e.universe,causes:e.common,galaxy:{seed:e.session.params.seed,scene:e.session.activeScenario.id},
      star:host.star, saved:host.saved, surfaces:e.system?.spheres.filter(s=>s.land).map(s=>({id:s.id,land:s.land,radiusM:s.radiusM})),
      system:e.record && explain(e.record), place:e.name(), bodies:e.ids()};
  }
  if (action === 'diff') {
    if (args.length !== 2 || args.some(x=>!Number.isSafeInteger(+x) || +x<0)) usage('Use gen diff SEED SEED');
    return args.map(seed=>{
      // source: Engine.loadScene, system:SEED.
      const saved = e.session.starSystem.saved ?? {mass:1,age:4.6,metals:0,at:[0,0,0] as V3};
      const how = e.session.starSystem['common'];
      const made = seedSystem({...saved,seed:+seed},how);
      return explain(withLife(edited(made,e.session.starSystem.saved?.edits ?? {}),how));
    });
  }
  if (action === 'map') {
    const maps = e.worldMaps();
    if (!maps) return {pending:true};
    if (!args.length) return maps.map(({id,name,group,unit})=>({id,name,group,unit}));
    const key = args.join(' ').toLowerCase(), m = maps.find(m=>m.id === key || m.name.toLowerCase() === key);
    if (!m) usage(maps.length ? 'Try gen map '+nearest(key,maps.map(m=>m.id)) : 'Visit a mapped world first');
    const [width,height] = (flags.size ?? '512x256').split('x').map(Number) as [number,number];
    return {width,height,name:m.name,unit:m.unit,rgba:Array.from(flat(m,width,height,e.seaOf()))};
  }
  if (['things', 'steps', 'again', 'part', 'twice', 'why'].includes(action!)) return import('./making').then((m): unknown => m.making([action!, ...args], flags));
  if (action === 'trace') return {ground:e.session.renderer['resources']?.['body']?.land.made ?? null};
  usage('Choose explain, trace, diff, map, things, steps, again, part or twice');
}

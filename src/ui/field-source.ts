import { sceneDust, sceneField } from '../makers/galaxy/physics/gas/birthplace';
import { groundEdge } from './ground-edge';
import { DEEPEST } from '../core/cube';
import { wet } from '../kinds/planet/living/record';
import { waterDepth } from './world-water';
import { openCatalogue } from '../universe/catalogue';
import { minimumWebVolumeRatio } from '../universe/squeeze';
import { buildGalaxyStructureContext } from '../makers/galaxy/subsystems/galaxy-field';
import { dispersionHI } from '../makers/galaxy/physics/gas/vertical';
import { canMap, groundOf } from '../kinds/planet/maps/ground';
import { mapsOf } from '../kinds/planet/maps/record';
import { groundHeight } from '../kinds/planet/land/relief';
import { worldFor } from '../engine/fields/near';
import type { FieldSource } from './sample-grid';
import type { PageEngine as Engine } from './page-engine';
import { usage } from './verbs.mjs';

export function fieldSource(e: Engine, kind: string, flags: Record<string,string>): FieldSource {
  if (kind!=='world' && flags.level) usage('Use --level for ground height or a mesh');
  if (kind==='web') {
    const sky=openCatalogue({seed:e.universe});
    return {source:'Cosmic web at present growth, relative to mean density',coordinateUnit:'Mpc',radius:1,
      units:{density:'ratio'},ceiling:{density:1/minimumWebVolumeRatio},read:p=>({density:sky.densityAt(p)})};
  }
  if (kind==='galaxy') {
    const ctx=buildGalaxyStructureContext(e.session.params);
    const gas=ctx.gas;
    if (!gas) usage('This galaxy has no analytic gas disc. Try spiral');
    const radius=gas.tables.profiles.r25;
    const field=(!flags.fields || flags.fields.split(',').includes('turbulence')) ? sceneField(sceneDust(ctx)) : undefined;
    return {source:'Disc gas and dust, radial stellar surface density, HI velocity dispersion and turbulent dust contrast at a point',coordinateUnit:'kpc',radius,
      units:{dust:'solar masses/pc³',HI:'solar masses/pc³',H2:'solar masses/pc³',gas:'solar masses/pc³',stars:'solar masses/kpc²',dispersionHI:'km/s',turbulence:'ratio'},
      read([x,y,z]) {
        const scene = (kpc:number)=>kpc/gas.kpcPerUnit;
        const p:[number,number,number]=[scene(x),scene(y),scene(z)];
        const rKpc=Math.hypot(x,y);
        const HI=gas.rho('HI',...p), H2=gas.rho('H2',...p);
        return {dust:gas.dustRho(...p),HI,H2,gas:HI+H2,stars:gas.model.stars.surfaceDensity(rKpc),dispersionHI:dispersionHI(rKpc/radius),
          ...field && {turbulence:field(p,0)}};
      }};
  }
  const b=e.nearest();
  if (!b) usage('Visit a world first');
  if (flags.region && !['sphere','line','plane'].includes(flags.region)) usage('Choose sphere, line or plane on a world');
  const land=b.land;
  const water=land?.planet && wet(land.planet) && flags.fields?.split(',').includes('water');
  const level=Number(flags.level ?? 1);
  if (level>DEEPEST) usage('Choose a ground level up to '+DEEPEST);
  const depth=water ? waterDepth(land!,b.radiusM,b.id,level) : undefined;
  if (flags.level) {
    if (!land || !canMap(land)) usage('Ground height not in yet for this world');
    const world=worldFor(land,b.radiusM);
    const height=groundHeight(world,level);
    const edge=(!flags.fields || flags.fields.split(',').includes('height')) ? groundEdge(world,level) : undefined;
    return {edge,source:b.id+' ground at level '+flags.level,units:{height:'m',...depth && {water:'m'}},radius:1,coordinateUnit:'unit direction',
      read:p=>({height:height(p),...depth && {water:depth(p)}})};
  }
  const known=e.mapBall();
  const maps=land && canMap(land) && known
    ? mapsOf({...e.mapKnown(known),...groundOf(land,b.radiusM)}) : e.worldMaps();
  if (!maps?.length) usage('World maps not in yet here. Try a world with ground');
  const fields=maps.filter(m=>!m.on && (!flags.fields || flags.fields.split(',').includes(m.id)));
  if (!fields.length && !depth) usage('Field not in yet. Choose '+maps.map(m=>m.id).join(', '));
  return {source:b.id+' surface maps',units:{...Object.fromEntries(fields.map(m=>[m.id,m.unit || 'index'])),...depth && {water:'m'}},
    coordinateUnit:'unit direction',radius:1,read:p=>({...Object.fromEntries(fields.map(m=>[m.id,m.read(p,m.along?.first)])),...depth && {water:depth(p)}})};
}

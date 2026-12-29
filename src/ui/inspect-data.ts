import { doctor } from './diagnosis';
import { sampleGrid } from './sample-grid';
import { fieldSource } from './field-source';
import { surveySystems } from './survey-systems';
import { generate, physics } from './inspect-world';
import { gotoTarget } from './commands-engine';
import { usage, type Request } from './verbs.mjs';
import type { CommandEnv } from './commands';
import type { Engine } from './engine';

const bodyUnits={mass:'kg',radius:'m',day:'s',temperature:'K',warmth:'K',air:'Pa',tide:'W/m²',tilt:'rad',lean:'rad',turn:'rad',
  'orbit.a':'m','orbit.e':'ratio','orbit.inc':'rad','orbit.node':'rad','orbit.peri':'rad','orbit.phase':'turn',positionM:'m',accelerationMps2:'m/s²'};

export function inspectData(e: Engine, env: CommandEnv, ask: Request) {
  const {name,args,flags}=ask;
  if (name==='survey') return surveySystems(ask);
  const kind=args[0]!, address=args[name==='doctor'?0:1];
  if (address && address!=='here') {
    const move=gotoTarget(e,address);
    if (!move.ok) usage(move.text);
  }
  if (name==='doctor') return doctor(e,env);
  if (['galaxy','world','web'].includes(kind)) {
    const options={...flags,region:flags.region ?? (kind==='world'?'sphere':'plane')};
    return {kind,...sampleGrid(fieldSource(e,kind,options),options)};
  }
  if (flags.grid || flags.region || flags.level) usage('Choose a grid for galaxy, world or web, and a level for height or meshes');
  const records=():object[]=>{
    if (kind==='items') {
      const index=e.session.renderer.things?.index;
      if (!index) usage('Resident items not in yet on this device. Try --on soft');
      return [...index.all()].map(({key,cell,kind,item,reachM})=>({key,cell,kind:kind.id,reachM,...item}));
    }
    if (kind==='orbits') {
      const result=physics(e,{...ask,args:['orbits']});
      if ('now' in result && result.now && 'bodies' in result.now) return result.now.bodies;
      if ('bodies' in result && result.bodies) return result.bodies;
    }
    if (kind==='chain') return [generate(e,{...ask,args:['explain']})];
    if (kind==='system' && e.record) return [e.record];
    if (kind==='bodies') return e.record?.bodies ?? e.system?.spheres.map(({id,radiusM,position,temperatureK,land})=>({id,radiusM,positionM:position,temperatureK,land})) ?? [];
    usage(kind+' not in yet here. Try dump system system:42');
  };
  const all=records();
  if (!all.length) usage('No '+kind+' here. Visit a system first');
  const keys=Array.from(new Set(all.flatMap(row=>Object.keys(row))));
  const fields=flags.fields?.split(',') ?? keys;
  if (fields.some(key=>!keys.includes(key))) usage('Choose --fields from '+keys.join(', '));
  const rows=all.map(row=>Object.fromEntries(fields.map(key=>[key,Object.hasOwn(row,key) ? row[key as keyof typeof row] : null])));
  return {kind,rows,fields,shape:[rows.length,fields.length],units:{...bodyUnits,reachM:'m',radiusM:'m',temperatureK:'K','spec.mass':'solar masses','spec.age':'Gyr'},
    summary:{records:rows.length,fields:fields.length}};
}

import { checkField } from './check-field';
import type { Body } from '../universe/systems/record';
import type { Engine } from './engine';
import type { CommandEnv } from './commands';
import { frameInfo } from './inspect-frame';

export type Finding = { severity: 'error' | 'warning' | 'info'; text: string; value: number | string; next: string };
export function bodyFaults(bodies: readonly Body[]) {
  const findings: Finding[] = [], seen = new Set<string>();
  for (const b of bodies) {
    const report = (what: string, value: number) => findings.push({ severity:'error', text:b.id+' has '+what+' ('+value+').',
      value:Number.isFinite(value) ? value : String(value), next:'dump bodies here --fields id,mass,radius,orbit,warmth' });
    if (seen.has(b.id)) report('a repeated body id', 2);
    seen.add(b.id);
    if (!(b.mass>0 && Number.isFinite(b.mass))) report('invalid mass in kg',b.mass);
    if (!(b.radius>0 && Number.isFinite(b.radius))) report('invalid radius in metres',b.radius);
    if (b.orbit) {
      if (!(b.orbit.a>0 && Number.isFinite(b.orbit.a))) report('invalid orbital size in metres',b.orbit.a);
      if (!(b.orbit.e>=0 && b.orbit.e<1)) report('eccentricity outside a bound orbit',b.orbit.e);
    }
    if (!(b.warmth>=0 && Number.isFinite(b.warmth))) report('invalid temperature in K',b.warmth);
  }
  return findings;
}

export function doctor(e: Engine, env: CommandEnv) {
  const frame = frameInfo(e,env), camera = e.session.camera;
  const bodies = e.record?.bodies ?? [];
  const findings = bodyFaults(bodies);
  for (const key of ['width','height','fovYDeg'] as const) {
    const value = camera[key];
    if (value===undefined && key==='fovYDeg') continue;
    if (!(typeof value==='number' && Number.isFinite(value) && value>0 && (key!=='fovYDeg' || value<180)))
      findings.push({severity:'error',text:'Camera '+key+' is invalid ('+value+').',value:String(value),next:'read camera.'+key});
  }
  if (!e.record) for (const b of e.system?.spheres ?? []) {
    if (!(Number.isFinite(b.radiusM) && b.radiusM>0))
      findings.push({severity:'error',text:b.id+' has an invalid radius in metres.',value:String(b.radiusM),next:'physics orbits'});
  }
  const field=checkField(e,findings);
  return {frame,field, findings, summary:{...field?.samples && {samples:field.samples},bodies:frame.counts.bodies, checkedRecords:bodies.length,
    widthPx:camera.width,heightPx:camera.height}, units:{widthPx:'px',heightPx:'px'}};
}

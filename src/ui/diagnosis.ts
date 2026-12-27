import { checkField } from './check-field';
import { bodyFaults } from './body-faults';
import type { PageEngine as Engine } from './page-engine';
import type { CommandEnv } from './commands';
import { frameInfo } from './inspect-frame';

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

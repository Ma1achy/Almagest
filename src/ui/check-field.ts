import { canMap } from '../kinds/planet/maps/ground';
import type { PageEngine as Engine } from './page-engine';
import type { Finding } from './body-faults';
import { fieldSource } from './field-source';
import { sampleGrid } from './sample-grid';

export function checkField(e:Engine,findings:Finding[]) {
  const kind=e.system?'world':'galaxy';
  const options:Record<string,string>={grid:'3',region:'plane'};
  if (e.system) {
    const land=e.nearest()?.land;
    if (!land || !canMap(land)) return;
    options.fields='height';
    options.level='1';
  }
  const next='dump '+kind+' here '+Object.entries(options).map(([k,v])=>'--'+k+' '+v).join(' ');
  try {
    const grid=sampleGrid(fieldSource(e,kind,options),options);
    for (const f of grid.findings) if (f.severity!=='info') findings.push({...f,next});
    return {kind,options,source:grid.source,units:grid.units,samples:grid.summary.samples,
      nonFinite:grid.summary.nonFinite,edge:grid.edge,next};
  } catch (error) {
    if ((error as {status?:number}).status!==2) throw error;
    return {kind,options,unavailable:(error as Error).message,next};
  }
}

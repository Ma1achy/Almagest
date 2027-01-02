import { lawCode } from '../../../../../src/engine/render/ground/law';
import { materialFrame } from '../../../../../src/kinds/land/planet/land/page/material';
import { LIGHT_PARTS, type LightPart } from '../../../../../src/engine/render/matter/surface/light-parts';
import { groundReadingsCode } from '../../../../../src/engine/render/views/ground/readings.gpu';
import { shadedByCode } from '../../../../../src/engine/render/views/ground/shade-told';
import { groundSkyCode, surfaceGeometryCode, surfaceHitCode, surfacePlainCode } from '../../../../../src/engine/render/matter/surface/shader';
import { solidStages } from '../../../../../src/engine/render/ground/stages';
import { FAMILIES } from '../../../../../src/engine/simulate/matter/families';

const EYE = { channels: [[[.567, 1]], [[.5415, 1]], [[.449, 1]]] as [number, number][][], z: 0 };
const laws = import.meta.glob<string>('../../../../../src/makers/land/terrain/patterns/chip/*.gen.wgsl', { query: '?raw', import: 'default', eager: true });

export function groundPrograms() {
  const ground = materialFrame();
  const stages: Record<string, string> = {};
  for (const target of ['soil', 'triangles'] as const) stages['ground-far-' + target] = surfaceHitCode(ground, undefined, target);
  stages['ground-plain'] = surfacePlainCode(ground);
  stages['ground-light'] = groundSkyCode();
  stages['ground-readings'] = groundReadingsCode;
  stages['ground-shaded-by'] = shadedByCode();
  for (const part of Object.keys(LIGHT_PARTS) as LightPart[]) stages['ground-part-' + part.replace(' ', '-')] = surfaceHitCode(ground, undefined, 'soil', undefined, part);
  for (const [path, text] of Object.entries(laws)) stages['ground-law-' + path.slice(path.lastIndexOf('/') + 1, -'.gen.wgsl'.length)] = surfaceHitCode(ground, undefined, 'soil', lawCode(text, { id: path, radiusM: 6371e3 }, EYE), undefined, false);
  stages['ground-distant'] = surfaceGeometryCode(ground, 'distant');
  stages['ground-flat'] = surfaceGeometryCode(ground, 'flat');
  for (const stage of solidStages) stages['ground-' + stage] = surfaceGeometryCode(ground, stage);
  for (const { id } of FAMILIES) {
    for (const stage of ['relief', 'stones'] as const) stages['ground-' + stage + '-' + id] = surfaceGeometryCode(ground, stage, id);
    for (const target of ['soil', 'triangles'] as const) stages['ground-' + target + '-' + id] = surfaceHitCode(ground, id, target, undefined, undefined, target === 'triangles');
    stages['ground-soil-' + id + '-airless'] = surfaceHitCode(ground, id, 'soil', undefined, undefined, 'alone');
  }
  return stages;
}

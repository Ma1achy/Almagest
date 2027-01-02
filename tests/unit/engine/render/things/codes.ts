import { mistLookCode } from '../../../../../src/engine/render/things/mist/pass.gpu';
import { thingHitsCode, thingLooksCode } from '../../../../../src/engine/render/things/hits/pass.gpu';
import { drawnCode } from '../../../../../src/kinds/shared/registry/drawn';
import { surfaceCode } from '../../../../../src/engine/render/matter/surface/shader';
import { lightPrograms } from '../light-programs';
import join from '../../../../../src/engine/render/things/hits/compose.wgsl?raw';
import srgb from '../../../../../src/engine/render/shaders/srgb.wgsl?raw';
import { materialFrame } from '../../../../../src/kinds/land/planet/land/page/material';
import { sourceOfKind, WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';

export async function shaders(): Promise<Record<string, string>> {
  const out: Record<string, string> = { 'thing-hits': thingHitsCode, 'thing-looks': thingLooksCode, 'mist-look': mistLookCode, 'thing-ground': surfaceCode(materialFrame()), 'thing-join': srgb + join, ...await lightPrograms() };
  for (const { id } of WORLD_KINDS) {
    const code = await drawnCode({ id, source: sourceOfKind(id)! });
    if (!code.ok) throw Error('No drawing for ' + id);
    out['thing-' + id] = code.value;
  }
  return out;
}

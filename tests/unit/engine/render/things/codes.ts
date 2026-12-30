import { drawnKind } from '../../../../../src/kinds/shared/registry/drawn';
import { WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';
import { programCode } from '../../../../../src/engine/render/things/code';
export async function shaders(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const kind of WORLD_KINDS) { const drawn = await drawnKind(kind); if (drawn) out['thing-' + kind.id] = programCode(drawn); }
  return out;
}

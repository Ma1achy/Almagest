import { drawnCode } from '../../../../../src/kinds/shared/registry/drawn';
import { sourceOfKind, WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';

export async function shaders(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const { id } of WORLD_KINDS) {
    const code = await drawnCode({ id, source: sourceOfKind(id)! });
    if (!code.ok) throw Error('No drawing for ' + id);
    out['thing-' + id] = code.value;
  }
  return out;
}

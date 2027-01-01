import lattice from '../../../core/random/lattice.wgsl?raw';
import { failed, succeeded, type Result } from '../../../core/result';
import noise from '../../../makers/land/terrain/rock-look/solid/noise.wgsl?raw';
import { resolveWgslModule } from '../gpu/wgsl-modules';
import { reachableShader } from '../matter/surface/reachable';
import { linesOfLaw } from './sheet';
import ways from './ways.wgsl?raw';
import sheet from './sheet.wgsl?raw';

const written = import.meta.glob<string>('../../../makers/land/terrain/patterns/chip/*.gen.wgsl', { query: '?raw', import: 'default' });
export async function sheetText(law: string): Promise<Result<string, { kind: 'no-law'; law: string }>> {
  const open = Object.entries(written).find(([path]) => path.endsWith(`/${law}.gen.wgsl`))?.[1], own = linesOfLaw(law);
  if (!open || !own) return failed({ kind: 'no-law', law });
  const lines = (await open()).split('\n');
  for (const [n, line] of Object.entries(own)) lines[Number(n)] = line;
  return succeeded(lines.join('\n'));
}
const NOISE = 'makers/land/terrain/rock-look/solid/noise.wgsl', LATTICE = 'core/random/lattice.wgsl';
export const sheetCode = (law: string) => reachableShader([resolveWgslModule(NOISE, { [NOISE]: noise, [LATTICE]: lattice }), ways, sheet, law].join('\n'), ['sheet']);

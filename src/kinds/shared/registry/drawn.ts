import { failed, succeeded, type Result } from '../../../core/result';
import { programCode } from '../../../engine/render/things/code';
import type { AnyDrawnKind } from '../../../engine/run/things/kind';

const drawings = import.meta.glob<Readonly<Record<string, unknown>>>(['../../*/*/index.ts', '../template/index.ts']);
const isDrawn = (value: unknown, id: string): value is AnyDrawnKind => typeof value === 'object' && value !== null && 'gpu' in value && 'id' in value && value.id === id;

export type DrawingFault = { readonly kind: 'no-drawing'; readonly id: string; readonly source: string };
export async function drawnCode({ id, source }: { readonly id: string; readonly source: string }): Promise<Result<string, DrawingFault>> {
  const load = drawings[source.replace('src/kinds/shared/', '../').replace('src/kinds/', '../../').replace(/world\.ts$/, 'index.ts')];
  const kind = load && Object.values(await load()).find(value => isDrawn(value, id));
  return kind ? succeeded(programCode(kind)) : failed({ kind: 'no-drawing', id, source });
}

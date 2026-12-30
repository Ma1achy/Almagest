import type { AnyDrawnKind, AnyKind } from '../../../engine/run/things/kind';
import { sourceOfKind } from './world';

const drawings = import.meta.glob<Readonly<Record<string, unknown>>>(['../../*/*/index.ts', '../template/index.ts']);
const isDrawn = (value: unknown, id: string): value is AnyDrawnKind => typeof value === 'object' && value !== null && 'gpu' in value && 'id' in value && value.id === id;

export async function drawnKind({ id }: AnyKind): Promise<AnyDrawnKind | undefined> {
  const source = sourceOfKind(id), path = source?.replace('src/kinds/shared/', '../').replace('src/kinds/', '../../').replace(/world\.ts$/, 'index.ts');
  const load = path && drawings[path];
  return load ? Object.values(await load()).find(value => isDrawn(value, id)) : undefined;
}

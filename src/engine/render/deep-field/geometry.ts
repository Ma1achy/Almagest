import { FlatScene } from '../debug-picture/scene';
import type { FieldModel } from '../../../makers/cosmos/magnetism/records';
import { drawDeepFieldDebug } from './draw';

export function cutGeometry(field: FieldModel, includeVertices: boolean) {
  const scene = new FlatScene();
  const drawing = drawDeepFieldDebug(scene, 0, 'all', { profile: field.profile, field });
  if (!includeVertices) return { drawing };
  const vertices = ({ floats, words, stride, count }: Pick<typeof scene.lines, 'floats' | 'words' | 'stride' | 'count'>) =>
    Array.from({ length: count }, (_, i) => {
      const offset = i * stride;
      return [
        floats[offset]! + floats[offset + 4]!, floats[offset + 1]! + floats[offset + 5]!,
        floats[offset + 2]! + floats[offset + 6]!, words[offset + 3]!,
      ];
    });
  return { drawing, geometry: { vertex: ['xM', 'yM', 'zM', 'abgr'], triangles: vertices(scene.patches), lines: vertices(scene.lines) } };
}

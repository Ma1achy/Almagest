import { broken } from '../../../../core/result';
import { BODY_CORNERS } from '../../../../makers/built/craft/pieces';
import { CORNER_WORDS } from '../../../../makers/built/craft/solid';
import type { Made } from '../../../../makers/shared/records/things';
import { meshLevels } from './mesh';

export function craftLevels<R extends object>(name: string, parts: readonly string[], cutsM: readonly number[], make: (r: R, part: string, cutM: number) => Made) {
  const names = cutsM.slice(1).map(() => null);
  return meshLevels<R, R>({
    version: name + '-1', of: r => r, start: [{ corners: [BODY_CORNERS] }], whole: 1,
    featureM: (_, l) => cutsM[l]!, bytes: (_, l) => [0, 2e5, 1.2e6, 4.5e6, 9e6][l]!,
    meshes: [
      { names, estimateMs: 0, make: () => broken('The plain body has no mesh job') },
      ...parts.map(part => ({
        names: names.map((_, i) => part + (i + 1)), estimateMs: 100, rows: { stride: CORNER_WORDS, keep: [4] },
        make: (record: R, l: number) => make(record, part, cutsM[l]!),
      })),
    ],
  });
}

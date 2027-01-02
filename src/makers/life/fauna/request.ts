import { failed, succeeded, type Result } from '../../../core/result';
import { airKind, type AirFault } from './aloft';
import { sizeOfAloft } from './aloft/sizes';
import { sizeOf, sizeOfBred, type SizeFault } from './cast';
import { design } from './plans/bodies';
import { filmOf, type Being } from './plans/words';

export type AnimalFault = AirFault | SizeFault | { kind: 'design'; id: string }
  | { kind: 'pose'; id: string; pose: string } | { kind: 'movement'; id: string };

export function checkAnimal(b: Being): Result<void, AnimalFault> {
  if (b.cast || b.bred) {
    const size = b.cast ? sizeOf(b.cast) : sizeOfBred(b.bred!);
    if (!size.ok) return size;
  } else if (b.aloft) {
    const kind = airKind(b.aloft);
    if (!kind.ok) return kind;
    const size = sizeOfAloft(b.aloft);
    if (!size.ok) return size;
  } else if (!b.grown && !b.beast && !b.swims && !b.sea && !b.cousin) {
    const id = b.design, record = design(id);
    if (!record.ok) return record;
    if (b.pose === 'clip') {
      if (!filmOf(id)) return failed({ kind: 'movement', id });
    } else if (!Object.hasOwn(record.value.poses, b.pose)) return failed({ kind: 'pose', id, pose: b.pose });
  }
  return succeeded(undefined);
}

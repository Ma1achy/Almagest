import { block, type Draft } from './design';
import { heightOf } from './buildings/house/index';

export interface MeasuredRange {
  readonly atM: [number, number];
  readonly widthM: number;
  readonly depthM: number;
  readonly storeys: number;
  readonly onRoof: boolean;
  readonly bell: boolean;
}

export function addRanges(draft: Draft, ranges: readonly MeasuredRange[]): void {
  const front = draft.wings[0];
  for (const { atM, widthM, depthM, storeys, onRoof, bell } of ranges) {
    const joins = front && !onRoof && atM[1] > 0 && atM[1] <= (draft.need.d ?? front.d);
    const base = onRoof && front ? front.base + heightOf(front) : undefined;
    if (onRoof && front) front.roof = { ...front.roof, form: 'flat', shape: undefined, eaves: 0 };
    block(draft, {
      at: atM, w: widthM, d: depthM, n: storeys, base, name: bell ? 'bell tower' : 'wing',
      blind: joins ? [0] : [], door: !joins && !onRoof, frontKind: false, foot: onRoof ? 0 : undefined,
      roof: bell ? { form: 'hip', shape: undefined } : undefined,
    });
  }
}

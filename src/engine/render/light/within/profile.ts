import { Table } from '../../../../core/memory/table';
import { measureSection, type BandExit, type SectionAsk } from '../../../../core/physics/light/within/profile';
import type { WalkFault } from '../../../../core/physics/light/within/walk';
import { failed, succeeded, type Result } from '../../../../core/result';

const rgb = ['red', 'green', 'blue'] as const;
export const exitTable = new Table('WITHIN', {
  ballistic: rgb, single: rgb, multiple: rgb, radialMomentM: rgb,
} as const);

export interface Profile {
  readonly thicknessM: number;
  readonly reflected: BandExit;
  readonly transmitted: BandExit;
}

export function prepareProfile(entering: SectionAsk, opposite?: SectionAsk): Result<Profile, WalkFault> {
  const thicknessM = entering.layers.reduce((total, layer) => total + layer.thicknessM, 0);
  if (entering.slope && !opposite) {
    return failed({ kind: 'invalid-walk', says: 'Give the opposite incidence and geometry for a wedge.' });
  }
  const face = measureSection(entering);
  if (!face.ok) return face;
  if (!opposite && entering.layers.length === 1) {
    return succeeded({ thicknessM, reflected: face.value.front, transmitted: face.value.rear });
  }
  const back = measureSection(opposite ?? { ...entering, layers: [...entering.layers].reverse() });
  if (!back.ok) return back;
  return succeeded({ thicknessM, reflected: face.value.front, transmitted: back.value.rear });
}

export function exitWords(exit: BandExit): Float32Array<ArrayBuffer> {
  const channels = ([red, green, blue]: readonly number[]) => ({ red: red!, green: green!, blue: blue! });
  return exitTable.write({
    ballistic: channels(exit.ballistic), single: channels(exit.single),
    multiple: channels(exit.multiple), radialMomentM: channels(exit.radialMomentM),
  });
}

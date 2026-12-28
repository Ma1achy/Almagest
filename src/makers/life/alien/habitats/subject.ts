import { tape } from '../../../../core/tape/record';
import type { Affine, Vector3 } from '../living-ground/kit';

interface Candidate {
  positionM: Vector3;
  heightM: number;
  distanceM: number;
}

export interface PlantFrame {
  search?: SubjectSearch;
  focus?: { kind: string; distanceM: number };
}

export class SubjectSearch {
  readonly positionsOnly = !tape;
  private readonly candidates: Candidate[] = [];
  private tallestM = -Infinity;

  constructor(readonly kind: string, private readonly eyeM: Vector3) {}

  consider(sizeM: number, transform: Affine): void {
    const positionM: Vector3 = [transform[3]!, transform[7]!, transform[11]!];
    const heightM = sizeM * Math.hypot(transform[0]!, transform[4]!, transform[8]!);
    const distanceM = Math.hypot(positionM[0] - this.eyeM[0], positionM[1] - this.eyeM[1]);
    this.tallestM = Math.max(this.tallestM, heightM);
    this.candidates.push({ positionM, heightM, distanceM });
  }

  pick(skip: number): Candidate | undefined {
    this.candidates.sort((p, q) => p.distanceM / p.heightM - q.distanceM / q.heightM);
    let rank = 0;
    for (const plant of this.candidates) {
      if (plant.heightM > 0.6 * this.tallestM && rank++ === skip) return plant;
    }
    return this.candidates[0];
  }
}

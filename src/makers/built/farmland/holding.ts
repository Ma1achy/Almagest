import type { FieldPattern } from './parcels';

export interface Tenure {
  readonly enclosed: number;
  readonly inheritanceSplit: number;
  readonly surveying: number;
}

export function arablePattern(slope: number, ordinaryPloughGrade: number, tenure: Tenure): FieldPattern {
  if (slope > ordinaryPloughGrade) return 'contour strips';
  if (tenure.surveying > tenure.inheritanceSplit && tenure.surveying > tenure.enclosed) return 'survey plots';
  return tenure.enclosed > tenure.inheritanceSplit ? 'enclosed plots' : 'open strips';
}

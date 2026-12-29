import { takenShare, transmittedAtWavelength } from './cell/light';
import { ASTROPHAGE_CELL } from './constants';

export interface StarLifeCheck { readonly of: string; readonly state: 'healthy' | 'fails'; readonly says: string; readonly next: string }

export function checkStarLife(): StarLifeCheck {
  const lineUm = ASTROPHAGE_CELL.driveLineWavelengthM * 1e6;
  const sound = takenShare(lineUm) === 0 && takenShare(.55) === 1 && transmittedAtWavelength(1, .55, .25) === .75 && transmittedAtWavelength(1, lineUm, .25) === 1;
  return { of: 'Star life', state: sound ? 'healthy' : 'fails', says: sound ? 'A cell takes in all light but its own line.' : 'The law of light of a cell is broken.', next: 'star-life light' };
}

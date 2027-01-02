import { takenShare, transmittedAtWavelength } from './cell/light';
import { ASTROPHAGE_CELL } from './constants';
import { PETROVA_FILTER } from './growth/filter';

export interface StarLifeCheck { readonly of: string; readonly state: 'healthy' | 'fails'; readonly says: string; readonly next: string }

export function checkStarLife(): StarLifeCheck {
  const lineUm = ASTROPHAGE_CELL.driveLineWavelengthM * 1e6;
  const absorptionSound =
    takenShare(lineUm) === 0 &&
    takenShare(0.55) === 1 &&
    transmittedAtWavelength(1, 0.55, 0.25) === 0.75 &&
    transmittedAtWavelength(1, lineUm, 0.25) === 1;
  const pinkSound =
    Math.abs(PETROVA_FILTER.at - ASTROPHAGE_CELL.driveLineWavelengthM) < 1e-12 &&
    PETROVA_FILTER.hue.thin[1] > PETROVA_FILTER.hue.thin[0] &&
    PETROVA_FILTER.hue.thin[0] > 0 &&
    PETROVA_FILTER.hue.thick[1] > PETROVA_FILTER.hue.thick[0] &&
    PETROVA_FILTER.hue.thick[0] > 0;
  const sound = absorptionSound && pinkSound;
  return {
    of: 'Star life',
    state: sound ? 'healthy' : 'fails',
    says: sound
      ? 'A cell takes in all light but its 25.984 um drive line, and the Petrova filter holds its pink-red hue.'
      : 'The law of light or the Petrova filter hue of star life is broken.',
    next: 'star-life petrova',
  };
}

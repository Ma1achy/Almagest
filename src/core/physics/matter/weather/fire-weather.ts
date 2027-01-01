import { smoothstep01 } from '../../../math/smooth';

// source: PRIOR, neither bare desert nor wet wood burns, nor anything under 12 % of oxygen (Belcher & McElwain 2008: 15 %)
export const fireRiskOf = (oxygenShare: number, wetness: number, warmestMonthC: number): number =>
  oxygenShare < 0.12 ? 0 : Math.min(1, Math.max(0, smoothstep01(0.08, 0.22, wetness) * smoothstep01(0.62, 0.34, wetness) * smoothstep01(4, 24, warmestMonthC)));

// source: OURS, the most that an hour of a year gives on an Earth, over 300 places
export const MOST_FLASHES_PER_KM2_H = 0.15;

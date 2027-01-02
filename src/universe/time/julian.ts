import { ZERO_UNIX_MS, YEAR_S, seconds, type Moment } from './clock';

// source: IAU J2000.0 is 2000 January 1 at 12:00 TT; IERS TT−UTC at the engine epoch is 69.184 s.
export const TT_MINUS_UTC_AT_ZERO_S = 69.184;
export const J2000_TO_ZERO_TT_S = (ZERO_UNIX_MS - Date.UTC(2000, 0, 1, 12)) / 1000 + TT_MINUS_UTC_AT_ZERO_S;
export const JULIAN_CENTURY_S = 100 * YEAR_S;
export const centuriesSinceJ2000 = (moment: Moment): number => (J2000_TO_ZERO_TT_S + seconds(moment)) / JULIAN_CENTURY_S;

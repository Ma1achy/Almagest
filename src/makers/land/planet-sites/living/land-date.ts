import { YEAR_STEPS, type Moment } from '../../../../universe/time/clock';

// source: ESTIMATE, plates of the Earth move 0.1 m a year at most (DeMets et al. 2010), so land stands within 100 m for this long
const LAND_LASTS: Moment = 1000n * YEAR_STEPS;
export const landDate = (moment: Moment): Moment => moment - moment % LAND_LASTS;

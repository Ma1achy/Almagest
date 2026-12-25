import { params as now } from '../../physics/data/params';
/** The constants of the accepted generator: those of today but for the lifted layer, which was thinner and lower. */
export const params = Object.freeze({ ...now, epFraction: .03, epHeight: 1.44, msLimit: 1.7 });

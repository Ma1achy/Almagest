import { params as now } from '../../physics/data/params';
/** The constants of the accepted generator: those of today but for the lifted layer, which was thinner and lower. */
export const params = Object.freeze({ ...now, epFraction: .03, epHeight: 1.44, msLimit: 1.7 });

/** Scale height of the diffuse ionised gas, kpc (Reynolds), before it was found that its lines need less, and the vertical speed of the Milky Way's molecular gas, km/s. */
export const DIG_HEIGHT_KPC = 1, MOLECULAR_KMS = 5.5;

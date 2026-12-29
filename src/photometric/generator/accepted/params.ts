import { params as now } from '../../physics/data/params';
/** The constants of the accepted generator: those of today but for the lifted layer, which was thinner and lower. */
export const params = Object.freeze({ ...now, epFraction: .03, epHeight: 1.44, msLimit: 1.7 });

/** Scale height of the diffuse ionised gas, kpc (Reynolds), before it was found that its lines need less, and the vertical speed of the Milky Way's molecular gas, km/s. */
export const DIG_HEIGHT_KPC = 1, MOLECULAR_KMS = 5.5;

/**
 * Share of the starlight scattered by dust that is shown. The accepted pictures scattered light once, from eight dimmed groups of
 * stars; all of it, as computed since (volume/starlight.ts), fills the dark threads to half their depth. Chosen by eye and by the
 * threads' contrast face-on (at 8 pixels: .102 then, .108 with none of it, .056 with all); it is a look, not a measurement.
 */
export const SCATTERED = .15;

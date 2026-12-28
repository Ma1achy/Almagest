import * as det from '../../core/math/det';
import { atomicMassU, fromMetalsPerH, inventory, type Atom } from '../elements';

/** Asplund, Amarsi & Grevesse 2021 (A&A 653, A141) photosphere, 12 + log(X/H), H to Zn. */
export const SOLAR = [12, 10.914, 0.96, 1.38, 2.70, 8.46, 7.83, 8.69, 4.40, 8.06, 6.22, 7.55, 6.43, 7.51, 5.41, 7.12, 5.31,
  6.38, 5.07, 6.30, 3.14, 4.97, 3.90, 5.62, 5.42, 7.46, 4.94, 6.20, 4.18, 4.56] as const;

// source: atomic numbers, Li in primitive meteorites (Asplund et al. 2021, from memory)
const number: Record<Atom, number> = {
  H: 1, He: 2, Li: 3, C: 6, N: 7, O: 8, Ne: 10, Na: 11, Mg: 12, Al: 13, Si: 14, S: 16, Cl: 17, Ar: 18, Ca: 20, Fe: 26, Ni: 28,
};
export const solarPerH = (e: Atom) => det.pow10((e === 'Li' ? 3.26 : SOLAR[number[e] - 1]!) - 12);

// source: remaining Asplund et al. H to Zn entries by atomic number, rounded atomic weights
const otherMassU = [0, 0, 0, 9, 10.81, 0, 0, 0, 19, 0, 0, 0, 0, 0, 31, 0, 0, 0, 39.10, 0, 45, 47.87, 50.94, 52, 54.94, 0, 58.93, 0, 63.55, 65.38];
const rest = SOLAR.reduce((sum, log, i) => sum + otherMassU[i]! * det.pow10(log - 12), 0);
export const solar = fromMetalsPerH(inventory(e => e === 'H' || e === 'He' ? 0 :
  (e === 'rest' ? rest : atomicMassU[e] * solarPerH(e)) / atomicMassU.H));

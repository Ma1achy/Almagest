import { failed, succeeded } from '../../../core/result';
import type { Answer } from '../../../universe/address/faces';
import { radioBands } from './ageing';

export interface LobeRadio {
  readonly headPc: number;
  readonly magneticMicroG: number;
  readonly breakGHz: number;
  readonly bands: ReturnType<typeof radioBands>;
}

export function lobeRadio(headPc: number, magneticMicroG: number, ageMyr: number, redshiftZ: number): Answer<LobeRadio> {
  if (!(magneticMicroG > 0 && ageMyr > 0 && redshiftZ > -1 && Number.isFinite(magneticMicroG + ageMyr + redshiftZ))) {
    return failed({ kind: 'outside-law', law: 'radio ageing', says: 'Use a positive field and age and a redshift above −1.' });
  }
  // source: compact/agn.py spectral_break, synchrotron and inverse Compton losses at the energy-weighted age.
  const stretch = 1 + redshiftZ;
  const cmbMicroG = 3.25 * stretch ** 2;
  const breakGHz = (1590 * Math.sqrt(magneticMicroG / stretch) / ((magneticMicroG ** 2 + cmbMicroG ** 2) * ageMyr)) ** 2;
  return succeeded({ headPc, magneticMicroG, breakGHz, bands: radioBands(breakGHz) });
}

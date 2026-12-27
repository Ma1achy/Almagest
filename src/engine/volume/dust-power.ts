import { DUST_MASS_PER_H } from '../../makers/galaxy/physics/nebular/fields';

// source: Absorbed (= emitted) power per H at U = 1 of DL07 MW3.1 dust, mean over q_PAH (4.43-4.56e-24 erg/s/H; phys/nebular-lines a40d892e makers/galaxy/physics/data/dust-ir.json).
export const DUST_IR_P1_PER_H = 4.47e-24;
// source: Extinction cross-section at V per gram of dust: tau_V / N_H = 4.88e-22 cm^2 (A_V / N_H = 5.3e-22) over 1.398e-26 g/H.
export const DUST_K_V_CM2_PER_G = 4.88e-22 / DUST_MASS_PER_H;
// source: q_PAH until x_ion is filled (S3): the DL07 Milky Way value.
export const DUST_Q_PAH_DEFAULT = 0.025;
const LSUN_ERG = 3.828e33;
const KPC_CM = 3.0857e21;
// source: Light-group flux to absorbed power per gram: c_F = K_V 1e6 L_sun / (cm per world unit)^2 (band row 3.y).
export function dustIrFluxScale(kpcPerUnit: number): number {
  const cm = kpcPerUnit * KPC_CM;
  return DUST_K_V_CM2_PER_G * 1e6 * LSUN_ERG / (cm * cm);
}

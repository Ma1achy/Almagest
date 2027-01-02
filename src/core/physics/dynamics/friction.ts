import * as det from '../../math/det';
import { erf } from '../../math/integration/erf';

// source: Chandrasekhar 1943 dynamical friction, fraction below speed x√2σ in a Maxwellian.
export const slowerFraction = (x: number): number => erf(x) - 2 / Math.sqrt(Math.PI) * x * det.exp(-x * x);

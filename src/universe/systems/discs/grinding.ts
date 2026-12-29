import { pow } from '../../../core/math/det';
import { clamp } from '../chance';

// source: Wyatt 2008, ARA&A 46, 339 and Sibthorpe et al. 2018, arXiv:1803.00072, collisional grinding M(t) = M_0 / (1 + dt / t_c).
export const beltGrindingTimescaleMyr = (radiusAu: number) => clamp(12 * pow(Math.max(radiusAu / 10, 0.2), 1.8), 2.5, 450);

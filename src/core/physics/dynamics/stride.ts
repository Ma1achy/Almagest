import type { UnitInterval } from '../../units';

// source: PRIOR: a grown person of 1.75 m
export const WALKER_KG = 72;

// source: Anderson, Franck and Madigan 2014 (PMC4487864), the friction that walking needs, 0.193 on the mean of steps about 0.68 m long
export const STRIDE_GRIP = 0.193;
// source: Cooper, Bertram and Butcher (SICB abstract on step length and required friction), the need goes linearly with the step, looked at from 35 to 100 cm; ESTIMATE, that line runs through nought, and no step is shorter than half the usual one
export const LEAST_STEP: UnitInterval = 0.5;

// source: OURS, a slope takes its tangent off the grip, and the rest must bear the step
export const stepShare = (grip: number, slopeTan = 0, needs = STRIDE_GRIP): number => Math.min(1, (grip - slopeTan) / needs);

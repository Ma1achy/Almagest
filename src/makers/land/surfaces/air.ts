import { pick, type AirKind } from '../../../core/physics/light/ball/air';

// source: ESTIMATE, 1/m at ground, 0.55 um
export const AIR: Record<string, AirKind> = {
  earth: { top: 80e3, ray: 1.16e-5, hr: 8000, mie: 6e-6, hm: 1300, mieSlope: 1.0, ssa: () => 0.94, g: 0.78, ozone: 1.9e-6, ground: 0.12 },
  ocean: { top: 70e3, ray: 1.7e-5, hr: 6300, mie: 7e-6, hm: 1200, mieSlope: 0.6, ssa: () => 0.985, g: 0.78, ozone: 1.7e-6, ground: 0.07 },
  mars: { top: 75e3, ray: 1.8e-7, hr: 11000, mie: 1.1e-5, hm: 10500, mieSlope: 0, ssa: um => pick([[0.4, 0.58], [0.48, 0.70], [0.55, 0.82], [0.6, 0.91], [0.7, 0.965], [1, 0.97]], um), g: 0.7, ozone: 0, ground: 0.2 },
};

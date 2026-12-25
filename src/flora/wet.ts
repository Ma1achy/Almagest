/** How wet a place is for what grows there, 0 dry to 1 standing water: from the year's rain against its warmth, and nearer water from how little the ground lies above it, `overM`. */
import { sat } from './kit';

export const wetness = (kelvin: number, rainMm: number, overM: number): number => { const C = kelvin - 273.15, w = C > -9 ? sat(rainMm * 365 / (C + 10) / 60) : 0; return overM < 0 ? 1 : w + (1 - w) * Math.exp(-overM / 0.6); };

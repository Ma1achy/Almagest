import * as det from '../../../core/math/det';
import { sat } from './kit';

export const wetness = (kelvin: number, rainMm: number, overM: number): number => { const C = kelvin - 273.15, w = C > -9 ? sat(rainMm * 365 / (C + 10) / 60) : 0; return overM < 0 ? 1 : w + (1 - w) * det.exp(-overM / 0.6); };

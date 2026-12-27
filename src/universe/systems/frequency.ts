import type { Spec } from './record';

export const variableSystem = (s: Spec) => s.dead || s.crowd !== undefined || s.planets !== undefined ||
  s.wet !== undefined || s.giants !== undefined || s.multiples !== undefined;

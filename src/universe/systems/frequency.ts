import type { Spec } from './record';

/** Whether a system is made from other numbers than a kept record goes by. */
export const variableSystem = (s: Spec) => s.dead || s.crowd !== undefined || s.planets !== undefined ||
  s.wet !== undefined || s.giants !== undefined || s.multiples !== undefined;

import { USUAL_UNIVERSE } from '../../core/random/universe';

export const SHALLOW = 11, DEEPEST = 24;

declare const __ALMAGEST_SKY_MEANS__: string;

export function skyMean(seed: number, magnitude: number, table = typeof __ALMAGEST_SKY_MEANS__ === 'string' ? __ALMAGEST_SKY_MEANS__ : '') {
  if (seed !== USUAL_UNIVERSE || !table || !Number.isInteger(magnitude) || magnitude < SHALLOW || magnitude > DEEPEST) return;
  const rows = table.split('.');
  const bytes = Uint8Array.from(atob(rows[magnitude - SHALLOW]!), c => c.charCodeAt(0));
  return new Float32Array(bytes.buffer);
}

import { BOUNDED_RAYS_AT, ENERGY_BINS_AT, TAIL_WORDS } from './work-bounds';

// source: radiance.wgsl pic_left_energy, IEEE binary32 exponents and six fraction bits. Up to 127 units per pixel fit in a word at 8K.
export function missedLight(tail: Uint32Array) {
  let lightLeftAtMostWm2 = 0;
  for (let i = ENERGY_BINS_AT; i < TAIL_WORDS; i++) {
    const units = tail[i]!;
    if (units) lightLeftAtMostWm2 += units * 2 ** (Math.max(1, i - ENERGY_BINS_AT) - 127 - 6);
  }
  return { lightBoundedRays: tail[BOUNDED_RAYS_AT]!, lightLeftAtMostWm2 };
}

export function lightLeft(numbers: Readonly<Record<string, number>>) {
  return {
    rays: numbers.lightBoundedRays,
    atMostWm2: numbers.lightLeftAtMostWm2,
    units: 'Upper bound in W m^-2 summed over bands and pixel solid angles for the last ray of each traced pixel.',
  };
}

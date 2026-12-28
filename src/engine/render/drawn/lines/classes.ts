export const Cls = { old: 0, disc: 1, young: 2, knot: 3, star: 4, rstar: 5, none: 255 } as const;

export const CLASS_COUNT = 6;

export const SampleFlag = {
  sersic2d: 1 << 8,
  tau: 1 << 9,
  lane: 1 << 10,
  carve: 1 << 11,
  bright: 1 << 12,
  tint: 15 << 13,
  dimDisc: 1 << 17,
  dimBulge: 1 << 18,
} as const;

export const TINT_SHIFT = 13;

export const KNOT_POOL = 24;
export const INSTANCE_WORDS = 8;
export const STAR_ASTERISK = 0x80000000;

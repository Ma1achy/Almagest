/** Kinds of marks of the first engine (model/classes.ts), and sizes its kernels share (model/galaxy.ts). */
/** Sample classes (the low byte of `cls`). Old, disc and young are the dot populations. */
export const Cls = { old: 0, disc: 1, young: 2, knot: 3, star: 4, rstar: 5, none: 255 } as const;
/** Knots of a picture's hand: the first places of its pool; the dots follow. */
export const KNOT_POOL = 24;
/** Numbers a sprite. */
export const INSTANCE_WORDS = 8;
/** Marks an asterisk among the star drawings. */
export const STAR_ASTERISK = 0x80000000;

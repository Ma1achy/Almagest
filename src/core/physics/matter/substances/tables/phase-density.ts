export const PHASE_DENSITIES_KG_M3 = {
  // source: NIST WebBook and whole-weather state.rs, the methane and ammonia frost records.
  methaneIce: 515,
  ammoniaIce: 817,
  // source: NIST, liquid water near 350 K.
  waterAt350K: 974,
} as const;

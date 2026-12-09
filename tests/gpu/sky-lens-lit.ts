import { SKY_LENS_LIT_CASES, runSkyParity } from './sky-cases';

// the lensed deep field with lensAuto and skyLit (the cases and what is compared: sky-cases.ts)
runSkyParity(
  'deep field and foreground stars through a lens, lensAuto and skyLit (GPU = CPU, L1)',
  SKY_LENS_LIT_CASES,
);

import { SKY_LENS_AUTO_CASES, runSkyParity } from './sky-cases';

// the lensed deep field with lensAuto (the cases and what is compared: sky-cases.ts)
runSkyParity(
  'deep field and foreground stars through a lens, lensAuto (GPU = CPU, L1)',
  SKY_LENS_AUTO_CASES,
);

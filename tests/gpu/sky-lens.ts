import { SKY_LENS_CASES, runSkyParity } from './sky-cases';

// the deep field through a lens (the cases and what is compared: sky-cases.ts)
runSkyParity('deep field and foreground stars through a lens (GPU = CPU, L1)', SKY_LENS_CASES);

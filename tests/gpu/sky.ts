import { SKY_FIELD_CASES, runSkyParity } from './sky-cases';

// the deep field and the foreground stars, unlensed (the cases and what is compared: sky-cases.ts)
runSkyParity('deep field and foreground stars (GPU = CPU, L1)', SKY_FIELD_CASES);

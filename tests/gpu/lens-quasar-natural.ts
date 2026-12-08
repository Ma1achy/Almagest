import { runLensParity } from './lens-cases';

// `lensAuto` (ADR 0115): the quasar's brightness by |mu| and its milder flare, GPU = CPU
runLensParity(
  'lens kernels (GPU = CPU, L1): Einstein cross (quasar), lensAuto',
  'Lens: Einstein cross (quasar)',
  [7],
  { lensAuto: 1 },
);

import { pageOverrides } from '../../src/core/page-overrides';
import { runLensParity } from './lens-cases';

// the preset as the page draws it: every realism flag and the ring overrides (host at 0.3 of its
// size, 900 stars, a small source), so the two engines are compared on what the page shows
runLensParity(
  'lens kernels (GPU = CPU, L1): Lens: Einstein ring, as the page draws it',
  'Lens: Einstein ring',
  [7],
  pageOverrides('Lens: Einstein ring'),
);

import { morelMolecularPhasePerSr, PETZOLD_TABLE_SIZE, petzoldCumulativeShare, petzoldPhasePerSr } from './spectral-water';

// source: Petzold (1972), table starts at 0.1 degree. Preserve measured forward cone and normalise over solid angle.
function makeBins() {
  const bins = new Float32Array(4 * PETZOLD_TABLE_SIZE);
  const edgeDeg = (i: number) => 180 * (i / PETZOLD_TABLE_SIZE) ** 2;
  const cosine = (angleDeg: number) => Math.cos(angleDeg * Math.PI / 180);
  const forward = petzoldCumulativeShare(0.1);
  const first = Math.round(PETZOLD_TABLE_SIZE * Math.sqrt(0.1 / 180));
  const core = forward / (2 * Math.PI * (1 - cosine(edgeDeg(first))));
  let integral = 0;
  for (let i = 0; i < PETZOLD_TABLE_SIZE; i++) {
    const angle = edgeDeg(i + 0.5);
    const perSr = i < first ? core : petzoldPhasePerSr(angle);
    bins[4 * i] = morelMolecularPhasePerSr(cosine(angle));
    bins[4 * i + 1] = perSr;
    if (i >= first) integral += perSr * 2 * Math.PI * (cosine(edgeDeg(i)) - cosine(edgeDeg(i + 1)));
  }
  for (let i = first; i < PETZOLD_TABLE_SIZE; i++) bins[4 * i + 1] = bins[4 * i + 1]! * (1 - forward) / integral;
  return bins;
}

export const liquidPhaseBins = makeBins();

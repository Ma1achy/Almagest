import { drum } from '../architecture/buildings/house/great';
import { roof } from '../architecture/buildings/house/roof';
import type { Hands } from '../architecture/buildings/solid';
import { rope } from './boat/rig';

// source: ESTIMATE, hand-dug shaft 1–2 m across, 0.2–0.4 m lining, waist-high curb and 2–3 m windlass shelter.
export function well(hands: Hands, depthM: number, occupied: boolean): void {
  drum(hands, { c: [0, 0], r: 1, t: 0.28, h: depthM + 0.85, z0: -depthM, name: 'fieldstone',
    open: [], cap: 'none', lean: 0, spread: 0 });
  if (!occupied) return;
  for (const x of [-0.9, 0.9]) hands.beam([x, 0, 0.85], [x, 0, 2.65], 0.15, 0.15, 'oak');
  hands.beam([-1.15, 0, 1.35], [1.15, 0, 1.35], 0.19, 0.19, 'oak', { round: true });
  hands.beam([1.15, 0, 1.35], [1.15, 0, 1.68], 0.05, 0.05, 'iron');
  hands.beam([1.15, 0, 1.68], [1.38, 0, 1.68], 0.05, 0.05, 'oak', { round: true });
  rope(hands, [0, 0.09, 1.35], [0, 0.09, -depthM]);
  roof(hands, { o: [-1.1, -0.85, 0], x: [1, 0, 0], y: [0, 1, 0] },
    { form: 'gable', tan: 0.6, cover: 'shingle', eaves: 0.18, verge: 0.08, timber: 'oak' }, 2.2, 1.7, 2.14);
}

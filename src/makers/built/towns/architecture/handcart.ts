// source: cloud/architecture 3d05d7467 architecture/street.ts, oak cart and spoked wheels in metres.
import { add, type Hands, TAU, type Vector3 } from './buildings/solid';

export function handcart(hands: Hands, at: Vector3): void {
  for (const x of [-0.55, 0.55]) wheel(hands, add(at, [x, 0, 0.5]), 0.5, 10, 'oak');
  hands.block(add(at, [0, 0, 0.62]), [0.45, 0.8, 0.04], 'oak', {});
  for (const x of [-0.42, 0.42]) {
    hands.beam(add(at, [x, -0.8, 0.62]), add(at, [x, 1.9, 0.18]), 0.06, 0.07, 'oak');
    hands.block(add(at, [x, 0, 0.82]), [0.02, 0.78, 0.16], 'oak', {});
  }
}

function wheel(H: Hands, c: Vector3, R: number, spokes: number, nm: string): void { const n = 24; for (let i = 0; i < n; i++) { const a = TAU * i / n, b = TAU * (i + 1) / n; H.beam(add(c, [0, R * Math.cos(a), R * Math.sin(a)]), add(c, [0, R * Math.cos(b), R * Math.sin(b)]), 0.06, 0.07, nm, { up: [1, 0, 0], cap: false }); } for (let i = 0; i < spokes; i++) { const a = TAU * i / spokes; H.beam(c, add(c, [0, R * Math.cos(a), R * Math.sin(a)]), 0.035, 0.035, nm, { cap: false }); } H.beam(add(c, [-0.12, 0, 0]), add(c, [0.12, 0, 0]), 0.13, 0.13, nm, { round: true }); }

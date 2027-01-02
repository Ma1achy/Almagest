import type { Quay } from '../../settlements/town/quay';
import { steps, screenWall } from '../architecture/buildings/house/front';
import { yard } from '../architecture/buildings/kinds';
import { type Hands, wall, type Vector3 } from '../architecture/buildings/solid';
import { ring } from './boat/boats';
import { rope } from './boat/rig';
import { localPoint } from './footprint';
import type { PlotFrame } from './gives';
import { bollard, coping, tiePoint } from './bollard';

export function quayside(hands: Hands, quay: Quay, frame: PlotFrame, occupied: boolean): void {
  const bottomM = quay.bedM - quay.elevationM;
  const waterM = Math.max(bottomM, quay.lowWaterM - quay.elevationM);
  const { lengthM, widthM, topM, bottomM: jointM } = coping;
  const spanM = quay.lengthM;
  const backM = Math.max(...quay.yardM.map(p => localPoint(frame, p)[1]));
  const face = wall([0, 0], [spanM, 0], bottomM, jointM);
  hands.lay(face, 'granite', {});
  hands.block([spanM / 2, (backM + widthM) / 2, bottomM / 2], [spanM / 2, (backM - widthM) / 2, -bottomM / 2], 'granite');
  for (const x of [0, spanM]) hands.lay(wall([x, x ? 0 : backM], [x, x ? backM : 0], bottomM, 0), 'granite', {});
  for (let x = 0; x < spanM; x += lengthM) {
    const halfM = Math.min(lengthM, spanM - x) / 2;
    hands.block([x + halfM, widthM / 2, (topM + jointM) / 2], [halfM, widthM / 2, (topM - jointM) / 2], 'ashlar',
      { bevel: 0.012 });
  }
  // source: ESTIMATE, a 1–2 m landing and 3–5 m wide haul-out on opposite ends, grade 1 in 6 to 1 in 10.
  steps(hands, face, 1, waterM, topM, 1.5, 'granite');
  const slope = 1 / 8, dropM = Math.max(0, topM - waterM);
  const runM = dropM / slope;
  if (runM > 0) hands.beam([spanM - 2, 0, topM - 0.15], [spanM - 2, -runM, waterM - 0.15], 3, 0.3, 'granite');
  const arm = quay.breakwater ?? [];
  for (let i = 1; i < arm.length; i++) {
    const a = arm[i - 1]!, b = arm[i]!;
    // source: cloud/settlements coast.ts Coast.arm, 5 m wide.
    screenWall(hands, localPoint(frame, a.pointM), localPoint(frame, b.pointM),
      Math.min(a.bedM, b.bedM) - quay.elevationM, a.crestM - quay.elevationM, 5, 'rubble', [], { cope: 'granite' });
  }
  for (const berth of quay.berths) {
    const [x] = localPoint(frame, berth.atM);
    // source: ESTIMATE, 0.2–0.4 m cast iron bollards and 0.1–0.2 m rings.
    for (const side of [-1, 1]) {
      const [at, centreM] = tiePoint(x, berth.maxHullM, side);
      hands.turned([at, centreM, topM], bollard.profile, 'iron');
      hands.beam([at, 0, -0.45], [at, -0.09, -0.45], 0.04, 0.04, 'iron');
      ring(hands, [at, -0.08, -0.59], 0.14, 0.019, [0, 1, 0], 'iron');
    }
    if (occupied) gear(hands, x);
  }
}

function gear(hands: Hands, x: number): void {
  // source: architecture/buildings/kinds.ts yard, 0.9 m coopered barrel and crate dimensions in metres.
  yard(hands, { barrel: [[x, 3, 0], [x + 0.74, 3, 0], [x + 0.37, 3.67, 0]],
    crate: [[x - 1.2, 3, 0], [x - 2.2, 3, 0]] });
  // source: ESTIMATE, 2–4 m drying rack, net pitch 0.08–0.16 m, cord diameter 4–10 mm.
  const point = (u: number, v: number): Vector3 => [x - 1.5 + 3 * u, 1.5, 1.8 - 0.2 * 4 * u * (1 - u) - v];
  for (const u of [0, 1]) hands.beam(point(u, 1.8), point(u, 0), 0.07, 0.07, 'oak', { round: true });
  for (let j = 0; j <= 10; j++) rope(hands, point(0, j / 10), point(1, j / 10), 0.008, 0.2);
  for (let i = 0; i <= 30; i++) rope(hands, point(i / 30, 0), point(i / 30, 1), 0.008);
}

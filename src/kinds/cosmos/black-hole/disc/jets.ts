import { kiloparsecM } from '../../../../core/physics/constants';
import type { FlatScene } from '../../../../engine/render/debug-picture/scene';
import { jetBendRg, jetRadiusRg } from '../../../../makers/cosmos/holes/lobes';

export function drawJets(out: FlatScene, space: number, lengthKpc: number, gravityRadiusM: number, unitM: number, distanceM: number, focalPx: number) {
  if (!lengthKpc) return;
  const lengthRg = lengthKpc * kiloparsecM / gravityRadiusM;
  const scale = gravityRadiusM / unitM;
  const bend = Math.min(lengthRg, jetBendRg);
  // source: even the extremal Kerr horizon encloses one gravitational radius.
  const eyeRg = Math.max(1, distanceM / gravityRadiusM);
  function segment(start: number, end: number, from: number, to: number) {
    const mid = (start + end) / 2;
    const width = jetRadiusRg(mid);
    // source: project the sagitta of the jet wall at the distance of the resolved section.
    const sagitta = width - (from + to) / 2;
    if (start < jetBendRg && sagitta * focalPx > Math.max(eyeRg, mid, width)) {
      segment(start, mid, from, width);
      segment(mid, end, width, to);
      return;
    }
    for (const along of [scale, -scale]) for (const across of [scale, -scale]) {
      out.line(space, [from * across, 0, start * along], [to * across, 0, end * along], 0xffffffff);
      out.line(space, [0, from * across, start * along], [0, to * across, end * along], 0xffffffff);
    }
  }
  segment(0, bend, 0, jetRadiusRg(bend));
  if (lengthRg > bend) segment(bend, lengthRg, jetRadiusRg(bend), jetRadiusRg(lengthRg));
}

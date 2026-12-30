// source: cloud/architecture 3d05d7467 architecture/build.ts shed, dimensions in metres.
import { post } from './buildings/house/front.ts';
import { type Frame3, roof } from './buildings/house/roof.ts';
import { mix, type Vector3 } from './buildings/solid.ts';
import { type Draft, roofOf } from './design.ts';

export const flagMarginM = 0.4;
export const flagDepthM = 0.2;

export interface ShedBase {
  readonly atM: Vector3;
  readonly widthM: number;
  readonly depthM: number;
  readonly bottomM: number;
}

export function shed(draft: Draft, x: number, y: number, widthM: number, depthM: number, heightM: number,
  bayM: number, groundM = 0, bottomM = -flagDepthM): void {
  const { way, pal } = draft;
  const cover = roofOf(way, pal);
  const column = way.front.post;
  const support = { ...column, name: pal.at(column.name), ...(column.dress ? { dress: pal.at(column.dress) } : {}) };
  if (cover.form === 'flat') {
    cover.eaves = 0.5;
    if (cover.cover === 'earth') cover.timber = 'pine-dark';
  }
  draft.extra.push(hands => {
    const columns = Math.max(1, Math.round(widthM / bayM));
    const gable = way.plan.gableFront && cover.form !== 'flat';
    const rows = Math.max(1, Math.round(depthM / Math.max(3.5, bayM)));
    const floorM = groundM + way.plan.raise;
    const eavesM = groundM + heightM;
    const along = (i: number) => x + mix(0.3, widthM - 0.3, i / columns);
    for (let i = 0; i <= columns; i++) for (let j = 0; j <= rows; j++) {
      const across = y + mix(0.3, depthM - 0.3, j / rows);
      post(hands, [along(i), across, floorM], heightM - way.plan.raise - 0.2, support);
    }
    for (const offset of [0.3, depthM - 0.3]) {
      hands.beam([x, y + offset, eavesM - 0.12], [x + widthM, y + offset, eavesM - 0.12],
        0.2, 0.26, pal.at(way.front.beam));
    }
    for (let i = 0; i <= columns; i++) {
      hands.beam([along(i), y, eavesM - 0.15], [along(i), y + depthM, eavesM - 0.15], 0.18, 0.24, pal.at(way.front.beam));
    }
    hands.block([x + widthM / 2, y + depthM / 2, (floorM + bottomM) / 2],
      [widthM / 2 + flagMarginM, depthM / 2 + flagMarginM, (floorM - bottomM) / 2], 'flags', {});
    const frame: Frame3 = gable
      ? { o: [x + widthM, y, 0], x: [0, 1, 0], y: [-1, 0, 0] }
      : { o: [x, y, 0], x: [1, 0, 0], y: [0, 1, 0] };
    roof(hands, frame, cover, gable ? depthM : widthM, gable ? widthM : depthM, eavesM, 0.3);
  });
}

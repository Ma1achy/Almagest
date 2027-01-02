import { atan2, cos, sin } from '../../../core/math/det';
import { add, scale, TAU, type Vector3 } from '../../../core/math/vec';
import type { EnclosureGround } from '../enclosures/gives';
import type { Interior } from './deck';
import { deckPitchM } from './design';
import { runM } from './survey';

export interface Section {
  readonly block: number;
  readonly district: string;
  readonly room: string;
  readonly street: string;
  readonly lock: EnclosureGround;
  readonly junction: EnclosureGround;
  readonly threshold: EnclosureGround;
  readonly centreM: Vector3;
}

export function sectionAt(interior: Interior, ground: EnclosureGround, copy: number): Section {
  const { deck, bayM, wallM, arrangement } = interior;
  const { widthM, radiusM, heightM, copies } = deck;
  const [x, y, z] = ground.pointM;
  const lengthM = runM(deck);
  const columns = Math.ceil(lengthM / bayM), rows = Math.ceil(widthM / bayM);
  const alongM = radiusM === undefined ? x + lengthM / 2 : radiusM * (atan2(x, -z) + TAU / 2) % lengthM;
  const acrossM = y + widthM / 2;
  const pitchM = lengthM / columns, rowM = widthM / rows;
  const column = Math.min(columns - 1, Math.floor(alongM / pitchM));
  const row = Math.min(rows - 1, Math.floor(acrossM / rowM));
  // source: square service districts with a feed at each block corner.
  const block = Math.ceil(Math.sqrt(columns));
  const first = Math.floor(column / block) * block, side = Math.floor(row / block) * block;
  const centreM: Vector3 = [0, (copy - (copies - 1) / 2) * deckPitchM(deck, wallM), 0];
  const at = (along: number, across: number, riseM = 0): EnclosureGround => {
    const width = across * rowM - widthM / 2;
    if (radiusM === undefined) return { up: [0, 0, 1], pointM: add(centreM, [along * pitchM - lengthM / 2, width, riseM - heightM / 2]) };
    const angle = TAU * (along / columns - 0.5);
    const up: Vector3 = [-sin(angle), 0, cos(angle)];
    return { up, pointM: add(add(centreM, [0, width, 0]), up, riseM - radiusM) };
  };
  const vertical = arrangement === 'shaft';
  const storeys = vertical ? Math.ceil(heightM / bayM) : 1;
  const storey = row % storeys;
  const riseM = storey * heightM / storeys;
  const lock = at(first, side);
  const junction = at(column, side, riseM);
  const threshold = at(column, row + 0.5, riseM);
  return { block, centreM, lock, junction, threshold, district: first + '/' + side,
    street: column + '/' + side + '/' + storey, room: column + '/' + row };
}

export function accelerationMS2(interior: Pick<Interior, 'deck' | 'omegaRadS'>, pointM: Vector3, gravityMS2: number): Vector3 {
  const [x, , z] = pointM;
  // source: centrifugal acceleration in the deck frame, ω² times displacement from the rotation axis.
  return interior.deck.radiusM === undefined ? [0, 0, -gravityMS2] : scale([x, 0, z], interior.omegaRadS ** 2);
}

import type { Eye } from '../level/world';
import { type Frame, type Vec3, convert } from '../../../core/physics/frames/coordinates';
import { SETTLEMENT_COLOURS } from './draw';

export function eyeInBodyFrame(eye: Eye, bodyFrame: Frame): Vec3 {
  const local = convert(eye.at, bodyFrame);
  return local.offset;
}

export function distanceToPointM(eyePos: Vec3, target: readonly [number, number, number]): number {
  return Math.max(1, Math.hypot(eyePos[0] - target[0], eyePos[1] - target[1], eyePos[2] - target[2]));
}

export function routeColour(kind: string): number {
  if (kind === 'rail') return SETTLEMENT_COLOURS.railLine;
  if (kind === 'canal') return SETTLEMENT_COLOURS.canalLine;
  if (kind === 'wire') return SETTLEMENT_COLOURS.wireLine;
  if (kind === 'ship-lane') return SETTLEMENT_COLOURS.shipLaneLine;
  if (kind === 'lane') return SETTLEMENT_COLOURS.laneLine;
  return SETTLEMENT_COLOURS.roadLine;
}

export function plotColour(use: string): number {
  if (use === 'sacred' || use === 'rule-hall') return SETTLEMENT_COLOURS.sacredBox;
  if (use.startsWith('work')) return SETTLEMENT_COLOURS.workBox;
  return SETTLEMENT_COLOURS.homeBox;
}

import type { WorkPartKind } from '../../../makers/built/space-works';

export const SPACE_WORK_COLOURS = {
  systemInfraredMark: 0xff4478ff,
  swarmRing: 0xff38a8f8,
  swarmCollector: 0xff60d8ff,
  liftTether: 0xffe8e068,
  greatRing: 0xff98f0b0,
  groundSlot: 0xff48d090,
  stationMark: 0xfff2e852,
  stationBox: 0xffa8b8c8,
  jointLine: 0xff8894a0,
} as const;

export const PART_COLOURS: Readonly<Record<WorkPartKind, number>> = {
  hull: 0xffc8d2dc,
  'spin-ring': 0xffb0d8f0,
  truss: 0xff7c8692,
  collector: 0xffb86828,
  radiator: 0xff6078e8,
  tank: 0xffd8dce0,
  engine: 0xff4860a0,
  mirror: 0xfff4f4e8,
  dock: 0xff58d8d8,
  farm: 0xff58b868,
  shield: 0xff646870,
  yard: 0xff90a0b0,
  tether: 0xffe0d860,
};

import { readFileSync } from 'node:fs';
import { broken } from '../../../src/core/result';
import { MILKY_WAY } from '../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import nearby from '../../../src/makers/cosmos/galaxy/physics/data/gas/near-clouds.json';
import beyond from '../../../src/makers/cosmos/galaxy/physics/data/gas/far-clouds.json';
import { declaration } from '../twin.mjs';

export const gasProfile = {
  prefix: 'GAS_PROFILE',
  wgsl() {
    const source = readFileSync('src/makers/cosmos/galaxy/physics/dust/gas/grid/maps.wgsl', 'utf8');
    return ['TURN', 'wrap', 'gaussian', 'phiAt', 'barWeight'].map(name =>
      declaration(source, name) ?? broken(`Declare ${name} in the gas map shader`)).join('\n');
  },
};

const kpcFromPc = (pc: number) => pc / 1000;
const [start, end] = beyond.sectorDeg as [number, number];
const edgeDeg = 10;
export const measuredClouds = {
  NEAR_WARM: nearby.warmKept, SUN_RADIUS_KPC: MILKY_WAY.r0Kpc,
  SECTOR_START_DEG: start, SECTOR_IN_DEG: start + edgeDeg,
  SECTOR_OUT_DEG: end - edgeDeg, SECTOR_END_DEG: end,
  NEAR_FULL_KPC: kpcFromPc(nearby.fadePc[0]!), NEAR_EDGE_KPC: kpcFromPc(nearby.fadePc[1]!),
  FAR_FULL_KPC: kpcFromPc(beyond.fadePc[0]!), FAR_EDGE_KPC: kpcFromPc(beyond.fadePc[1]!),
};

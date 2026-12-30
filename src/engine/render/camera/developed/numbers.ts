import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import type { BandObservation } from '../../../../makers/cosmos/galaxy/spectrum/observation-key';
import { makeDefaultObs } from '../defaults';
import { installLook } from '../graph/ideal';
import { LOOKS, lookUniform, type LookId } from '../graph/looks';
import type { Subject } from '../meter/subject';
import { displayLevels, lookLevel, meterWeights } from '../observe/tone';

export const METER_WORDS = 256;
export const METER_STATE_WORDS = 152;
const METER_BLOCK_PX = 4;
const METER_FLOATS = 72;
const VIEW_FLOATS = 80;
const NO_SUBJECT: Subject = [0, 0, 0, 1];

export const meterCells = (px: number) => Math.ceil((px - 1) / METER_BLOCK_PX);

// source: e0d9805e3 src/engine/renderer.ts, followed at once
export function meterNumbers(obs: ObsState, width: number, height: number, subject: Subject = NO_SUBJECT): Float32Array<ArrayBuffer> {
  const out = new Float32Array(METER_FLOATS);
  out.set([1, 0, .48, .985, 1, 0, 0, .012, .94, 1.06, 1, 1, ...subject]);
  out.set(displayLevels(obs), 36);
  out[39] = METER_BLOCK_PX * meterCells(width) * meterCells(height);
  out.set(lookLevel(obs), 40);
  out.set(meterWeights(obs), 44);
  return out;
}

export function viewNumbers(width: number, height: number, pixelArcsec2: number, firstRow = 0): Float32Array<ArrayBuffer> {
  const out = new Float32Array(VIEW_FLOATS);
  out.set([width, height, 1 / width, 1 / height], 24);
  out[28] = pixelArcsec2;
  out[32] = firstRow;
  out.set([1, 1, 1, 0], 44);
  return out;
}

export interface LookAsked { readonly look: LookId; readonly obs: ObsState; subject?: Subject }

export function lookedAt(obs: BandObservation | undefined, wanted: LookId): LookAsked {
  const look = obs?.look ?? wanted, seen: ObsState = { ...makeDefaultObs(), ...obs };
  installLook(seen, look);
  return { look, obs: { ...seen, displayGainMult: obs?.displayGainMult ?? seen.displayGainMult } };
}

export const lookNumbers = (look: LookId, height: number) => lookUniform(LOOKS[look], height, 1);

import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import type { BandObservation } from '../../../../makers/cosmos/galaxy/spectrum/observation-key';
import { makeDefaultObs } from '../defaults';
import { installLook } from '../graph/ideal';
import { CARD_OVER_UNIT, filmOf } from '../graph/look';
import { lookFor, LOOKS, lookUniform, type LookId } from '../graph/looks';
import type { Subject } from '../meter/subject';
import type { WorldSeen } from '../meter/world-seen';
import { displayLevels, lookLevel, meterWeights } from '../observe/tone';

// source: ../meter/bins.wgsl METER_ALL
export const METER_WORDS = 640;
export const METER_STATE_WORDS = 156;
const METER_BLOCK_PX = 4;
const METER_FLOATS = 80;
const VIEW_FLOATS = 80;
const NO_SUBJECT: Subject = [0, 0, 0, 1];

export const meterCells = (px: number) => Math.ceil((px - 1) / METER_BLOCK_PX);

export interface Awaited { readonly white: number; readonly ground: number }
export interface MeterAsked { readonly subject?: Subject; readonly seen?: WorldSeen; readonly share?: number; readonly awaited?: Awaited }

// source: e0d9805e3 src/engine/renderer.ts
export function meterNumbers(obs: ObsState, width: number, height: number, { subject = NO_SUBJECT, seen, share = 1, awaited }: MeterAsked = {}): Float32Array<ArrayBuffer> {
  const out = new Float32Array(METER_FLOATS);
  out.set([1, 0, .48, .985, share, 0, 0, .012, .94, 1.06, 1, 1, ...subject]);
  const own = lookFor(obs), film = own && filmOf(own);
  if (film?.curve && 'latitude' in film.curve) out.set([film.curve.latitude, film.curve.grey * CARD_OVER_UNIT * (obs.displayGainMult ?? 1)], 5);
  out.set(displayLevels(obs), 36);
  out[39] = METER_BLOCK_PX * meterCells(width) * meterCells(height);
  out.set(lookLevel(obs), 40);
  out.set(meterWeights(obs), 44);
  if (seen) {
    out[47] = Number(seen.system);
    out.set(seen.meter, 52);
    out[56] = seen.share;
    out[57] = seen.ground;
    if (seen.daylight) out.set(seen.daylight, 72);
  }
  if (awaited) out.set([awaited.white, awaited.ground], 58);
  return out;
}

export function viewNumbers(width: number, height: number, pixelArcsec2: number, firstRow = 0, before = 0): Float32Array<ArrayBuffer> {
  const out = new Float32Array(VIEW_FLOATS);
  out.set([width, height, 1 / width, 1 / height], 24);
  out[28] = pixelArcsec2;
  out[32] = firstRow;
  out[33] = before;
  out.set([1, 1, 1, 0], 44);
  return out;
}

export interface LookAsked { readonly look: LookId; readonly obs: ObsState; subject?: Subject; seen?: WorldSeen }

export function lookedAt(obs: BandObservation | undefined, wanted: LookId): LookAsked {
  const look = obs?.look ?? wanted, seen: ObsState = { ...makeDefaultObs(), ...obs };
  installLook(seen, look);
  return { look, obs: { ...seen, displayGainMult: obs?.displayGainMult ?? seen.displayGainMult } };
}

export const lookNumbers = (look: LookId, height: number, seen?: WorldSeen) => lookUniform(seen?.own ?? LOOKS[look], height, 1, undefined, seen?.beside);

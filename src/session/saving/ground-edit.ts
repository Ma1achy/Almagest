import { CELLS, DEEPEST, STORE, direction, faceOf, nodeAt } from '../../core/math/geometry/cube';
import { two } from '../../core/math/det';
import { len, unit, type Vector3 } from '../../core/math/vec';
import { failed, succeeded, type Result } from '../../core/result';
import { cloneAddress, soundAddress, soundGround, type ChangeAddress, type GroundTileId } from '../../names/change/address';
import type { UniverseChanges } from '../../names/change/updates';
import { DEFAULT_TILE_SCALE_M, cloneGroundTile, isZeroTile, makeGroundTile, type GroundTileDiff } from '../../names/place/ground-tile';
import type { Answer, AnswerFault, Take } from '../../universe/address/faces';
import type { Moment } from '../../universe/time/clock';

export interface GroundSampleEdit {
  readonly x: number;
  readonly y: number;
  readonly deltaM: number;
}

export interface GroundTileStats {
  readonly editedPoints: number;
  readonly minDeltaM: number;
  readonly maxDeltaM: number;
  readonly scaleM: number;
}

export interface GroundEditOptions {
  readonly side?: number;
  readonly scaleM?: number;
  readonly replace?: boolean;
}

type TileAddress = GroundTileDiff['address'];
type BodyAddress = ChangeAddress & { readonly star: NonNullable<ChangeAddress['star']>; readonly body: string };

export function groundTileStats(tile: GroundTileDiff): GroundTileStats {
  let editedPoints = 0;
  let minSteps = 0;
  let maxSteps = 0;
  for (let i = 0; i < tile.deltas.length; i++) {
    const step = tile.deltas[i]!;
    if (step === 0) continue;
    if (editedPoints === 0) { minSteps = step; maxSteps = step; }
    else {
      if (step < minSteps) minSteps = step;
      if (step > maxSteps) maxSteps = step;
    }
    editedPoints++;
  }
  return {
    editedPoints,
    minDeltaM: minSteps * tile.scaleM,
    maxDeltaM: maxSteps * tile.scaleM,
    scaleM: tile.scaleM,
  };
}

export function groundSampleDirection(tile: GroundTileId, x: number, y: number, side = STORE): Vector3 {
  const padding = side === STORE ? 1 : 0;
  const step = side === STORE ? 1 : CELLS / (side - 1);
  return direction(
    tile.face,
    nodeAt(tile.level, tile.i * CELLS + (x - padding) * step),
    nodeAt(tile.level, tile.j * CELLS + (y - padding) * step),
  );
}

export function groundSampleAtDirection(unitDir: Vector3, level: number, side = STORE): Result<{ readonly ground: GroundTileId; readonly x: number; readonly y: number }, AnswerFault> {
  const length = len(unitDir);
  if (!(length > 0 && Number.isFinite(length))) {
    return failed({ kind: 'outside-law', law: 'ground.tile', says: 'Give a finite non-zero direction' });
  }
  if (!Number.isInteger(level) || level < 0 || level > DEEPEST) {
    return failed({ kind: 'outside-law', law: 'ground.tile', says: `Give a ground level from 0 to ${DEEPEST}` });
  }
  if (!Number.isInteger(side) || side < 2 || side > 128) {
    return failed({ kind: 'outside-law', law: 'ground.tile', says: 'Give a tile side from 2 to 128' });
  }
  const normalized = unit(unitDir, length);
  const { face, u, v } = faceOf(normalized);
  const count = two(level);
  const gx = (u + 1) * count / 2;
  const gy = (v + 1) * count / 2;
  const i = Math.min(count - 1, Math.max(0, Math.floor(gx)));
  const j = Math.min(count - 1, Math.max(0, Math.floor(gy)));
  const padding = side === STORE ? 1 : 0;
  const width = side === STORE ? CELLS : side - 1;
  const x = Math.min(side - 1, Math.max(0, Math.round(padding + width * (gx - i))));
  const y = Math.min(side - 1, Math.max(0, Math.round(padding + width * (gy - j))));
  return succeeded({ ground: { face, level, i, j }, x, y });
}

export function applyGroundEdit(
  store: UniverseChanges,
  address: TileAddress,
  edits: readonly GroundSampleEdit[],
  options: GroundEditOptions = {},
): Result<GroundTileDiff | undefined, AnswerFault> {
  if (!soundAddress(address) || !soundGround(address.ground)) {
    return failed({ kind: 'outside-law', law: 'ground.tile', says: 'Give a valid body and ground tile address' });
  }
  if (!edits.length) {
    return failed({ kind: 'outside-law', law: 'ground.tile', says: 'Give at least one ground sample edit in metres' });
  }
  const existing = store.groundTile(
    address.galaxy, address.star, address.body,
    address.ground.face, address.ground.level, address.ground.i, address.ground.j,
  );
  const side = options.side ?? existing?.side ?? STORE;
  const requestedScaleM = options.scaleM ?? existing?.scaleM ?? DEFAULT_TILE_SCALE_M;
  if (!Number.isInteger(side) || side < 2 || side > 128) {
    return failed({ kind: 'outside-law', law: 'ground.tile', says: 'Give a tile side from 2 to 128' });
  }
  if (!(requestedScaleM > 0 && Number.isFinite(requestedScaleM))) {
    return failed({ kind: 'outside-law', law: 'ground.tile', says: 'Give a positive metre scale' });
  }
  for (const edit of edits) {
    if (!Number.isInteger(edit.x) || edit.x < 0 || edit.x >= side || !Number.isInteger(edit.y) || edit.y < 0 || edit.y >= side) {
      return failed({ kind: 'outside-law', law: 'ground.tile', says: `Give tile sample coordinates from 0 to ${side - 1}` });
    }
    if (!Number.isFinite(edit.deltaM)) {
      return failed({ kind: 'outside-law', law: 'ground.tile', says: 'Give a finite elevation change in metres' });
    }
  }
  const maxStep = 2_147_483_647;
  const scaleM = existing && !options.replace && existing.side === side
    ? Math.min(existing.scaleM, requestedScaleM)
    : requestedScaleM;
  let next: GroundTileDiff;
  if (existing && !options.replace && existing.side === side) {
    next = cloneGroundTile(existing);
    if (next.scaleM !== scaleM) {
      const ratio = next.scaleM / scaleM;
      for (let k = 0; k < next.deltas.length; k++) {
        const scaled = Math.round(next.deltas[k]! * ratio);
        if (!Number.isSafeInteger(scaled) || Math.abs(scaled) > maxStep) {
          return failed({ kind: 'outside-law', law: 'ground.tile', says: 'Ground elevation exceeds tile integer range for this metre scale' });
        }
        next.deltas[k] = scaled;
      }
      next.scaleM = scaleM;
    }
  } else {
    next = makeGroundTile(address, [], side, scaleM);
  }
  for (const { x, y, deltaM } of edits) {
    const idx = y * side + x;
    const sum = next.deltas[idx]! + Math.round(deltaM / scaleM);
    if (!Number.isSafeInteger(sum) || Math.abs(sum) > maxStep) {
      return failed({ kind: 'outside-law', law: 'ground.tile', says: 'Ground elevation exceeds tile integer range for this metre scale' });
    }
    next.deltas[idx] = sum;
  }
  store.setGroundTile(next);
  if (isZeroTile(next.deltas)) return succeeded(undefined);
  const stored = store.groundTile(
    address.galaxy, address.star, address.body,
    address.ground.face, address.ground.level, address.ground.i, address.ground.j,
  );
  return succeeded(stored ? cloneGroundTile(stored) : undefined);
}

export function groundEditAtDirection(
  store: UniverseChanges,
  bodyAddress: BodyAddress,
  unitDir: Vector3,
  deltaM: number,
  level: number,
  options: GroundEditOptions = {},
): Result<{ readonly tile: GroundTileDiff | undefined; readonly ground: GroundTileId; readonly x: number; readonly y: number; readonly direction: Vector3 }, AnswerFault> {
  const sample = groundSampleAtDirection(unitDir, level, options.side ?? STORE);
  if (!sample.ok) return sample;
  const address: TileAddress = { ...cloneAddress(bodyAddress), star: cloneAddress(bodyAddress).star!, body: bodyAddress.body, ground: sample.value.ground };
  const applied = applyGroundEdit(store, address, [{ x: sample.value.x, y: sample.value.y, deltaM }], options);
  if (!applied.ok) return applied;
  return succeeded({
    tile: applied.value,
    ground: sample.value.ground,
    x: sample.value.x,
    y: sample.value.y,
    direction: groundSampleDirection(sample.value.ground, sample.value.x, sample.value.y, options.side ?? STORE),
  });
}

export async function groundHeightAt(
  take: Take,
  address: string,
  moment: Moment,
  unitDir: Vector3,
  cellM: number,
): Promise<Answer<number>> {
  const groundFace = await take('ground');
  if (!groundFace.ok) return groundFace;
  const opened = await groundFace.value.of({ address, moment });
  if (!opened.ok) return opened;
  const sampled = opened.value.at({ direction: unitDir, cellM });
  return sampled.ok ? succeeded(sampled.value.reliefM) : sampled;
}

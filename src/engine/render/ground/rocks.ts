import type { SolidStage } from './stages';
import { unit } from '../../../core/math/vec';
import { attemptAsync } from '../../../core/result';
import { rest } from '../../../core/memory/rested';
import { profileMs } from '../../../core/tape/profile';
import { heard } from '../../../core/workers/spawn';
import { packRockSolidRecord } from '../../../makers/land/terrain/rock-look/solid';
import type { RockFaceRecord } from '../../../makers/land/terrain/rock-look/records';
import type { Answer, AnswerFault } from '../../../universe/address/faces';
import type { PictureOf } from '../matter/gives';
import type { FlatRows } from '../debug-picture/rows';
import { GROUND_CELL_M, GROUND_SIDE, HEADER, ROCK_AT, ROCK_WORDS, screeWords, SOIL_WORDS } from '../matter/surface/soil';
import type { SoilBatch } from '../frame/soil';

interface Request { used: boolean; readonly stamp: string; result?: Answer<RockFaceRecord>; failedMs?: number }

function solidStage({ columns, crag }: RockFaceRecord): SolidStage {
  return columns.enabled ? 'columns' : crag.share >= .99 ? 'crags' : 'blocks';
}

export function packRock(record: RockFaceRecord) {
  const { scree, strata, columns, crag, joints } = record;
  const stage = solidStage(record);
  const sizeM = stage === 'columns' ? columns.widthM * (1 + columns.pieceRatio) : stage === 'crags' ? crag.bigBlockM
    : strata.bedThicknessM * Math.hypot(joints.wideRatio, joints.longRatio, 1);
  const reachM = sizeM + strata.backM + strata.raggedM;
  return new Float32Array([...packRockSolidRecord(record), ...screeWords(scree, reachM)]);
}

// source: ESTIMATE, a refused cell is asked for again after so long
const AGAIN_MS = 30_000;
// source: ESTIMATE, the cells of a few sights that the eye has turned from
const MOST_RESTED = 4096;
export type RockCells = Map<string, Request>;

// source: OURS, `cells` outlives the reading of its ground: a cell shows its rock until that of the new `stamp` is there
export function rockPages(read: NonNullable<PictureOf['rockAt']>, cells: RockCells = new Map(), stamp = '') {
  const empty = new Float32Array(ROCK_WORDS);
  return (soil: FlatRows, batch: SoilBatch, wake: () => void, tell: (error: AnswerFault) => void, solids?: Map<number, SolidStage>) => {
    let waiting = false;
    const packed = new Map<Request, Float32Array>();
    for (let slot = batch.firstPage; slot < batch.firstPage + batch.pages; slot++) {
      const start = slot * SOIL_WORDS;
      const facet = start + HEADER;
      const spanM = soil.floats[facet + 11]!;
      let words: Float32Array = empty;
      if (spanM > 0 && spanM * GROUND_SIDE <= GROUND_CELL_M) {
        const cell = new Int32Array(soil.words.buffer, 4 * (facet + 4), 3);
        const key = cell.join('/');
        let request = cells.get(key);
        if (!request || request.stamp !== stamp || request.failedMs !== undefined && profileMs() - request.failedMs >= AGAIN_MS) {
          const direction = unit([cell[0]! + .5, cell[1]! + .5, cell[2]! + .5]);
          const current: Request = { used: true, stamp, result: request?.result };
          cells.set(key, current);
          request = current;
          heard(attemptAsync(() => read({ direction, cellM: GROUND_CELL_M / GROUND_SIDE }),
            cause => ({ kind: 'not-loaded', face: 'ground', why: String(cause) } as const)).then(answer => {
            if (cells.get(key) !== current) return;
            const made = answer.ok ? answer.value : answer;
            if (made.ok || !current.result?.ok) current.result = made;
            if (!made.ok) current.failedMs = profileMs();
            wake();
          }), 'Opening solid ground at ' + batch.address);
        }
        request.used = true;
        if (!request.result) waiting = true;
        else if (!request.result.ok) tell(request.result.error);
        else {
          solids?.set(slot, solidStage(request.result.value));
          words = packed.get(request) ?? packRock(request.result.value);
          packed.set(request, words);
        }
      }
      const at = start + ROCK_AT;
      if (words.some((value, i) => value !== soil.floats[at + i])) {
        soil.floats.set(words, at);
        soil.dirty(at, at + ROCK_WORDS);
      }
    }
    rest(cells, { most: MOST_RESTED });
    return waiting;
  };
}

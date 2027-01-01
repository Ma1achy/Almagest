import type { SolidStage } from './stages';
import { unit } from '../../../core/math/vec';
import { attemptAsync } from '../../../core/result';
import { heard } from '../../../core/workers/spawn';
import { packRockSolidRecord } from '../../../makers/land/terrain/rock-look/solid';
import type { RockFaceRecord } from '../../../makers/land/terrain/rock-look/records';
import type { Answer, AnswerFault } from '../../../universe/address/faces';
import type { PictureOf } from '../matter/gives';
import type { FlatRows } from '../debug-picture/rows';
import { GROUND_CELL_M, GROUND_SIDE, HEADER, ROCK_AT, ROCK_WORDS, screeWords, SOIL_WORDS } from '../matter/surface/soil';
import type { SoilBatch } from '../frame/soil';

interface Request { result?: Answer<RockFaceRecord> }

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

export function rockPages(read: NonNullable<PictureOf['rockAt']>) {
  const palettes = new Map<string, Map<string, Request>>();
  const empty = new Float32Array(ROCK_WORDS);
  return (soil: FlatRows, batch: SoilBatch, wake: () => void, tell: (error: AnswerFault) => void, solids?: Map<number, SolidStage>) => {
    const palette = batch.names.join('/');
    let cells = palettes.get(palette);
    if (!cells) palettes.set(palette, cells = new Map<string, Request>());
    let waiting = false;
    const wanted = new Set<string>();
    const packed = new Map<Request, Float32Array>();
    for (let slot = batch.firstPage; slot < batch.firstPage + batch.pages; slot++) {
      const start = slot * SOIL_WORDS;
      const facet = start + HEADER;
      const spanM = soil.floats[facet + 11]!;
      let words: Float32Array = empty;
      if (spanM > 0 && spanM * GROUND_SIDE <= GROUND_CELL_M) {
        const cell = new Int32Array(soil.words.buffer, 4 * (facet + 4), 3);
        const key = cell.join('/');
        wanted.add(key);
        let request = cells.get(key);
        if (!request) {
          const direction = unit([cell[0]! + .5, cell[1]! + .5, cell[2]! + .5]);
          const current: Request = {};
          cells.set(key, current);
          request = current;
          heard(attemptAsync(() => read({ direction, cellM: GROUND_CELL_M / GROUND_SIDE }),
            cause => ({ kind: 'not-loaded', face: 'ground', why: String(cause) } as const)).then(answer => {
            if (cells.get(key) !== current) return;
            current.result = answer.ok ? answer.value : answer;
            wake();
          }), 'Opening solid ground at ' + batch.address);
        }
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
    for (const key of cells.keys()) if (!wanted.has(key)) cells.delete(key);
    return waiting;
  };
}

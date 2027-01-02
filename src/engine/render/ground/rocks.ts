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
import { passes } from '../../run/level/passing';
import type { Waves } from '../../run/level/waves';
import { GROUND_CELL_M, GROUND_SIDE, HEADER, ROCK_AT, ROCK_LACKS_AT, ROCK_WORDS, SCREE_AT, screeWords, SOIL_WORDS } from '../matter/surface/soil';
import type { SoilBatch } from '../frame/soil';

interface Shown { readonly answer: Answer<RockFaceRecord>; readonly words?: Float32Array; readonly stage?: SolidStage }
interface Request { used: boolean; asked: boolean; readonly stamp: string; shown?: Shown; next?: Shown; share: number; atS?: number; going?: boolean; failedMs?: number }
const COVER_AT = SCREE_AT - ROCK_AT + 6;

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

const shownOf = (answer: Answer<RockFaceRecord>): Shown => answer.ok ? { answer, words: packRock(answer.value), stage: solidStage(answer.value) } : { answer };
const same = (a: Shown, b: Shown) => a.words === b.words || !!a.words && !!b.words && a.words.every((value, i) => value === b.words![i]);

// source: OURS, rock comes and goes by the fade of everything that arrives; another rock in its place comes when the one before it has gone
function goesOn(cell: Request, waves: Waves): void {
  const { passing } = waves, nowS = passing?.nowS, beforeS = cell.atS;
  cell.atS = nowS;
  if (!cell.next && !(cell.shown?.words && cell.share < 1)) return;
  cell.going ||= waves.takes();
  if (!cell.going) return;
  if (cell.next) {
    cell.share = passes(passing, cell.share, 0, beforeS);
    if (cell.share > 0) return;
    cell.shown = cell.next;
    cell.next = undefined;
    if (cell.shown.words) cell.share = passes(passing, 0, 1, nowS);
  } else {
    cell.share = passes(passing, cell.share, 1, beforeS);
    cell.going = cell.share < 1;
  }
}

// source: ESTIMATE, a refused cell is asked for again after so long
const AGAIN_MS = 30_000;
// source: ESTIMATE, the cells of a few sights that the eye has turned from
const MOST_RESTED = 4096;
export type RockCells = Map<string, Request>;

// source: OURS, `cells` outlives the reading of its ground: a cell shows its rock until that of the new `stamp` is there
export function rockPages(read: NonNullable<PictureOf['rockAt']>, waves: Waves, cells: RockCells = new Map(), stamp = '') {
  const empty = new Float32Array(ROCK_WORDS);
  return (soil: FlatRows, batch: SoilBatch, wake: () => void, tell: (error: AnswerFault) => void, solids?: Map<number, SolidStage>) => {
    let waiting = false;
    const packed = new Map<Request, Float32Array>();
    for (let slot = batch.firstPage; slot < batch.firstPage + batch.pages; slot++) {
      const start = slot * SOIL_WORDS;
      const facet = start + HEADER;
      const spanM = soil.floats[facet + 11]!;
      let words: Float32Array = empty, lacks = 0;
      if (spanM > 0 && spanM * GROUND_SIDE <= GROUND_CELL_M) {
        const cell = new Int32Array(soil.words.buffer, 4 * (facet + 4), 3);
        const key = cell.join('/');
        let request = cells.get(key);
        if (!request || request.stamp !== stamp || request.failedMs !== undefined && profileMs() - request.failedMs >= AGAIN_MS) {
          const direction = unit([cell[0]! + .5, cell[1]! + .5, cell[2]! + .5]);
          const current: Request = { used: true, asked: true, stamp, shown: request?.shown, share: request?.share ?? 0, atS: request?.atS ?? waves.passing?.nowS, going: request?.going };
          cells.set(key, current);
          request = current;
          heard(attemptAsync(() => read({ direction, cellM: GROUND_CELL_M / GROUND_SIDE }),
            cause => ({ kind: 'not-loaded', face: 'ground', why: String(cause) } as const)).then(answer => {
            current.asked = false;
            if (cells.get(key) !== current) return;
            const made = answer.ok ? answer.value : answer;
            if (!made.ok) current.failedMs = profileMs();
            const come = shownOf(made);
            if (!current.shown || same(current.shown, come)) current.shown = come;
            else if (made.ok || !current.shown.answer.ok) current.next = come;
            wake();
          }), 'Opening solid ground at ' + batch.address);
        }
        request.used = true;
        let shares = packed.get(request);
        if (!shares) {
          goesOn(request, waves);
          shares = request.shown?.words && request.share > 0 ? request.shown.words.slice() : empty;
          if (shares !== empty) shares[COVER_AT]! *= request.share;
          packed.set(request, shares);
        }
        const { asked, shown, next, share } = request;
        if (asked || next || shown?.words && share < 1) waiting = true;
        if (shown && !shown.answer.ok) tell(shown.answer.error);
        if (shares !== empty) {
          solids?.set(slot, shown!.stage!);
          words = shares;
          lacks = 1 - share;
        }
      }
      if (soil.floats[start + ROCK_LACKS_AT] !== lacks) {
        soil.floats[start + ROCK_LACKS_AT] = lacks;
        soil.dirty(start + ROCK_LACKS_AT, start + ROCK_LACKS_AT + 1);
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

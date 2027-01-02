import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault } from '../../../universe/address/faces';
import { lightLeft } from './missed-light';
import { PASS_WORK_BOUNDS, type ToldBatch } from './work-bounds';

export type LightPictureFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export interface LightPictureAsk {
  readonly args: readonly string[];
  readonly live?: { passes?(): boolean; numbers(): Readonly<Record<string, number>>; failure?(): string; lacks?(): readonly { readonly part: string; readonly says: string }[]; layings?(host: string): readonly object[]; tables?(): readonly { readonly key: string; readonly megabytes: number }[]; batches?(): readonly ToldBatch[]; holds?(): readonly string[]; watchHolds?(starts: boolean): object | undefined; watchFirsts?(starts: boolean): object | undefined; refused?(): { readonly count: number; readonly said: readonly string[] } };
}

// source: OURS, a standing eye is judged after so long, and its chip must be at rays for at least this share of the time in which pixels lack their first ray
const JUDGED_MS = 5000, LEAST_BUSY = .5;
const tenth = (x: number) => Math.round(10 * x) / 10;
const seconds = (ms: number) => (ms / 1000).toFixed(1) + ' s';
const ofRays = (n: Readonly<Record<string, number>>, ms = 0) => `${seconds(ms)} of rays on the chip${n.lightByWall ? ', by the wall' : ''}`;

export function chipWaits(n: Readonly<Record<string, number>>): Result<unknown, AnswerFault | { readonly kind: 'chip-idle'; readonly say: string }> {
  const whole = (n.lightEveryPixelMs ?? 0) > 0, ms = (whole ? n.lightEveryPixelMs : n.lightStoodMs) ?? 0, rayMs = (whole ? n.lightEveryPixelRayMs : n.lightStoodRayMs) ?? 0;
  if ((n.lightRaysSent ?? 0) > 0 && !(n.lightRayMs! > 0)) return failed({ kind: 'part-not-in-yet', what: 'the clocks of the chip, without which its work cannot be told' });
  const says = `${ofRays(n, rayMs)} in ${seconds(ms)}, ${whole ? 'until every pixel had its first ray' : 'and pixels still wait for their first ray'}`;
  const own = `Our own part: ${seconds(n.lightStoodRayMs ?? 0)} of rays${n.lightByWall ? ', by the wall,' : ''} in ${n.lightStoodFrames ?? 0} frames, which take ${seconds(n.lightStoodFreeMs ?? 0)} at one a turn of the display`;
  if (ms >= JUDGED_MS && rayMs < LEAST_BUSY * ms) return failed({ kind: 'chip-idle', say: `The chip stood idle most of the time: ${says}. ${own}. Look at batchRays and framesWaited in light-picture status.` });
  return succeeded({ judged: ms >= JUDGED_MS, says, own });
}

export function lightPictureStatus(ask: LightPictureAsk): Result<unknown, LightPictureFault> {
  const [action = '', also] = ask.args;
  if (!['status', 'waits', 'holds'].includes(action)) return failed({ kind: 'usage', say: 'Use light-picture status, light-picture waits or light-picture holds.' });
  const n = ask.live?.numbers();
  if (!n) return failed({ kind: 'part-not-in-yet', what: 'live light picture statistics' });
  if (action === 'holds' && (also === 'arrive' || also === 'arrived')) {
    const told = ask.live?.watchFirsts?.(also === 'arrive');
    return succeeded(told ? { ...told, units: { ms: 'ms since the start', chipMs: 'ms of the chip since the start, stamped, all passes' } } : 'nothing is watched');
  }
  if (action === 'holds' && also) {
    if (also !== 'watch' && also !== 'watched') return failed({ kind: 'usage', say: 'Use light-picture holds, holds watch to begin to count the frames that lack something, holds watched to read the count, holds arrive before a jump, or holds arrived to read when each thing was first held and first shown.' });
    return succeeded(ask.live?.watchHolds?.(also === 'watch') ?? 'nothing is watched');
  }
  if (action === 'holds') return succeeded({ frame: n.frame ?? 0, holds: ask.live?.holds?.() ?? [], lacks: ask.live?.lacks?.() ?? [], failure: ask.live?.failure?.() ?? '', passes: ask.live?.passes?.() ?? false });
  if (action === 'waits') {
    const waited = chipWaits(n);
    if (waited.ok) return waited;
    return failed(waited.error.kind === 'chip-idle' ? { kind: 'usage', say: waited.error.say } : waited.error);
  }
  return succeeded({
    refused: ask.live?.refused?.() ?? 'not known here',
    pixels: n.lightPixels ?? 0,
    tiles: n.lightTiles ?? 0,
    passes: n.lightPasses ?? 0,
    binDispatches: n.lightBinDispatches ?? 0,
    composeDispatches: n.lightComposeDispatches ?? 0,
    maxPtSlots: n.lightMaxPtSlots ?? 0,
    stride: n.lightStride ?? 1,
    exact: (n.lightExact ?? 0) !== 0,
    keptSky: { shown: (n.lightSkyShown ?? 0) !== 0, tiles: n.lightSkyTiles ?? 0, seen: n.lightSkySeen ?? 0, missing: n.lightSkyMissing ?? 0, raysMade: n.lightSkyRays ?? 0, coveredMs: n.lightSkyCoveredMs ?? 0, finestMs: n.lightSkyFinestMs ?? 0, longestPauseMs: n.lightSkyLongestMs ?? 0, chipBytes: n.lightSkyChipBytes ?? 0, pageBytes: n.lightSkyPageBytes ?? 0 },
    settled: (n.lightSettled ?? 0) !== 0,
    rounds: n.lightRounds ?? 0,
    restarts: n.lightRestarts ?? 0,
    restartsBy: { eye: n.lightRestartsByEye, program: n.lightRestartsByProgram, matter: n.lightRestartsByMatter, ground: n.lightRestartsByGround, choice: n.lightRestartsByChoice, rest: n.lightRestartsByRest }, restartsOfTornPictures: n.lightRestartsTorn,
    stood: { ms: n.lightStoodMs ?? 0, frames: n.lightStoodFrames ?? 0, chipRayMs: n.lightStoodRayMs ?? 0, says: `${ofRays(n, n.lightStoodRayMs)} in ${seconds(n.lightStoodMs ?? 0)}${n.lightEveryPixelMs ? '' : ', and pixels still wait for their first ray'}. ${n.lightStoodFrames ?? 0} frames, which take ${seconds(n.lightStoodFreeMs ?? 0)} where each comes at a turn of the display; the rest of the time went by outside of the rays' own rule`, restarts: n.lightRestartsStood ?? 0, step: n.lightEyeStep ?? 0 },
    renewals: n.lightRenewals ?? 0,
    waterTriangles: { chosen: n.waterTriangles ?? 0, laid: n.lightWaterTriangles ?? 0, layings: ask.live?.layings?.('water').slice(-8) },
    raysThrown: Math.round(n.lightRaysThrown ?? 0),
    thrownMs: n.lightThrownMs ?? 0,
    looks: n.lightLooks ?? 0,
    lacks: ask.live?.lacks?.() ?? [],
    tables: ask.live?.tables?.(),
    batches: ask.live?.batches?.().map(one => ({ ...one, ms: tenth(one.ms), waitMs: tenth(one.waitMs), rayUs: tenth(one.rayUs) })),
    sweepsSent: n.lightSweepsSent ?? 0,
    raysSent: n.lightRaysSent ?? 0,
    rayMs: n.lightRayMs ?? 0,
    rayMsBy: n.lightByWall ? 'the wall' : 'the clocks of the chip',
    framesWaited: n.lightFramesWaited ?? 0,
    matterOwedMs: n.lightOwedMs ?? 0,
    batchRays: n.lightBatchRays ?? 0,
    batchWaitMs: n.lightBatchWaitMs ?? 0,
    batchHeldMs: n.lightBatchHeldMs ?? 0,
    longestMs: n.lightLongestMs ?? 0,
    longestCoverMs: n.lightCoverMs ?? 0,
    shownMixed: n.lightShownMixed ?? 0,
    groundUnshaded: { pixels: n.groundUnshaded ?? 0, last: [n.groundUnshadedX ?? 0, n.groundUnshadedY ?? 0], ofEarlierHits: (n.groundUnshadedBehind ?? 0) !== 0 },
    lightLeft: lightLeft(n),
    galaxySteps: {
      openRays: n.lightOpenRays ?? 0, ofOpenRays: n.lightOpenSteps ?? 0, solidRays: n.lightSolidRays ?? 0, ofSolidRays: n.lightSolidSteps ?? 0, behindBodies: n.lightStepsBehind ?? 0,
    },
    everyPixelMs: n.lightEveryPixelMs || null,
    everyPixelRayMs: n.lightEveryPixelRayMs ?? 0,
    settledMs: n.lightSettledMs || null,
    samples: n.raySamples ?? 0,
    entries: n.lightEntries ?? 0,
    entriesLost: n.lightEntriesLost ?? 0,
    pointsLost: n.lightPointsLost ?? 0,
    raysCut: n.lightRaysCut ?? 0,
    raysByMean: n.lightRaysByMean ?? 0,
    raysFull: n.lightRaysFull ?? 0,
    raysUnsound: n.lightRaysUnsound ?? 0,
    primitives: n.lightPrimitiveCount ?? 0,
    maxSamplesPerRay: n.maxRaySamples ?? 0,
    referenceWm2Sr: n.referenceWm2Sr ?? 0,
    pageLightMs: n.lightPageMs ?? 0,
    gatherMs: n.lightGatherMs ?? 0,
    packMs: n.lightPackMs ?? 0,
    uploadMs: n.lightUploadMs ?? 0,
    matterUploadedBytes: n.lightMatterUploadedBytes ?? 0,
    primitiveCount: n.lightPrimitiveCount ?? 0,
    ground: {
      pages: n.groundPages ?? 0, pagesUnbounded: n.groundPagesUnbounded ?? 0, pieces: n.groundPieces ?? 0, passes: n.groundPasses ?? 0,
      pagesOverPieces: n.groundStripPages ?? 0, pagesOverStripsUncut: n.groundStripPagesUncut ?? 0,
    },
    passBounds: PASS_WORK_BOUNDS,
    units: {
      batches: 'the last twenty batches whose times have come: the kind of matter, its rays, ms of the chip, the wait and the cost of a ray (us) as known after it, why it was of that size, and whether its time counted',
      tables: 'the largest tables of the light on the chip, in MB, and what the two buffers hold in all',
      lacks: 'parts of the scene that the solids shown were laid without, and why; they are laid again until none is left out',
      stood: 'ms from when the eye came to stand here to the last frame, ms of the chip for rays in that time, how many frames came, how often the rays of the whole frame began again since then, and the largest change of a number of the view when it last moved, as a share of it',
      raysThrown: 'at most so many rays of a standing eye asked for again since matter came where they were, by the area of the place; those that end on a body before it are kept',
      thrownMs: 'ms of the chip for raysThrown, each at the mean cost of a ray',
      groundUnshaded: 'pixels whose hits name a page of the ground that gave them no light',
      raysUnsound: 'pixels whose light is infinite or no number',
      rayMs: 'ms of the chip since the page opened',
      rayMsBy: 'a device without clocks is timed by the wall, from the end of the work before to the end of a batch, which is never told shorter than it may have been',
      matterOwedMs: 'ms that newer matter has stood at the door of the picture; it is let in after 4 seconds whatever the picture still waits for',
      batchWaitMs: 'ms of a batch that are the wait for its longest ray, as learnt from batches of different sizes',
      batchHeldMs: 'ms of the latest batches where they let no larger one go out: one tile alone takes so long, or the wait is as long as the limit; 0 where the law is free',
      longestMs: 'ms of the chip, the longest frame of rays since the page opened',
      everyPixelMs: 'ms from when the eye came to stand here until the last ray of the first visit to each pixel was sent, nothing while pixels wait',
      everyPixelRayMs: 'ms of the chip for rays within everyPixelMs',
      settledMs: 'ms from when the eye came to stand here until the last ray was sent, nothing while rays go on',
      ground: 'of the last frame that laid the ground: pages drawn, summed over its pieces, against every page of a program in every strip; a page unbounded is drawn everywhere',
      pageLightMs: 'ms',
      gatherMs: 'ms',
      packMs: 'ms',
      uploadMs: 'ms',
      matterUploadedBytes: 'bytes',
      referenceWm2Sr: 'W m^-2 sr^-1',
    },
  });
}

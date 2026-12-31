import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault } from '../../../universe/address/faces';
import { PASS_WORK_BOUNDS } from './work-bounds';

export type LightPictureFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export interface LightPictureAsk {
  readonly args: readonly string[];
  readonly live?: { numbers(): Readonly<Record<string, number>> };
}

export function lightPictureStatus(ask: LightPictureAsk): Result<unknown, LightPictureFault> {
  if (ask.args[0] !== 'status') return failed({ kind: 'usage', say: 'Use light-picture status.' });
  const n = ask.live?.numbers();
  if (!n) return failed({ kind: 'part-not-in-yet', what: 'live light picture statistics' });
  return succeeded({
    pixels: n.lightPixels ?? 0,
    tiles: n.lightTiles ?? 0,
    passes: n.lightPasses ?? 0,
    binDispatches: n.lightBinDispatches ?? 0,
    composeDispatches: n.lightComposeDispatches ?? 0,
    maxPtSlots: n.lightMaxPtSlots ?? 0,
    stride: n.lightStride ?? 1,
    exact: (n.lightExact ?? 0) !== 0,
    settled: (n.lightSettled ?? 0) !== 0,
    rounds: n.lightRounds ?? 0,
    restarts: n.lightRestarts ?? 0,
    restartsBy: { eye: n.lightRestartsByEye, program: n.lightRestartsByProgram, matter: n.lightRestartsByMatter, ground: n.lightRestartsByGround, choice: n.lightRestartsByChoice, rest: n.lightRestartsByRest },
    renewals: n.lightRenewals ?? 0,
    waterTriangles: { chosen: n.waterTriangles ?? 0, laid: n.lightWaterTriangles ?? 0 },
    raysThrown: Math.round(n.lightRaysThrown ?? 0),
    thrownMs: n.lightThrownMs ?? 0,
    looks: n.lightLooks ?? 0,
    sweepsSent: n.lightSweepsSent ?? 0,
    raysSent: n.lightRaysSent ?? 0,
    rayMs: n.lightRayMs ?? 0,
    framesWaited: n.lightFramesWaited ?? 0,
    batchRays: n.lightBatchRays ?? 0,
    longestMs: n.lightLongestMs ?? 0,
    everyPixelMs: n.lightEveryPixelMs || null,
    everyPixelRayMs: n.lightEveryPixelRayMs ?? 0,
    settledMs: n.lightSettledMs || null,
    samples: n.raySamples ?? 0,
    entries: n.lightEntries ?? 0,
    entriesLost: n.lightEntriesLost ?? 0,
    pointsLost: n.lightPointsLost ?? 0,
    raysCut: n.lightRaysCut ?? 0,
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
    passBounds: PASS_WORK_BOUNDS,
    units: {
      raysThrown: 'at most so many rays of a standing eye asked for again since matter came where they were, by the area of the place; those that end on a body before it are kept',
      thrownMs: 'ms of the chip for raysThrown, each at the mean cost of a ray',
      raysUnsound: 'pixels whose light is infinite or no number',
      rayMs: 'ms of the chip since the page opened',
      longestMs: 'ms of the chip, the longest frame of rays since the page opened',
      everyPixelMs: 'ms from when the eye came to stand here until the last ray of the first visit to each pixel was sent, nothing while pixels wait',
      everyPixelRayMs: 'ms of the chip for rays within everyPixelMs',
      settledMs: 'ms from when the eye came to stand here until the last ray was sent, nothing while rays go on',
      pageLightMs: 'ms',
      gatherMs: 'ms',
      packMs: 'ms',
      uploadMs: 'ms',
      matterUploadedBytes: 'bytes',
      referenceWm2Sr: 'W m^-2 sr^-1',
    },
  });
}

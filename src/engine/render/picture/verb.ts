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
    samples: n.raySamples ?? 0,
    entries: n.lightEntries ?? 0,
    entriesLost: n.lightEntriesLost ?? 0,
    pointsLost: n.lightPointsLost ?? 0,
    cloudRaysLost: n.lightCloudRaysLost ?? 0,
    raysCut: n.lightRaysCut ?? 0,
    raysFull: n.lightRaysFull ?? 0,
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
      pageLightMs: 'ms',
      gatherMs: 'ms',
      packMs: 'ms',
      uploadMs: 'ms',
      matterUploadedBytes: 'bytes',
      referenceWm2Sr: 'W m^-2 sr^-1',
    },
  });
}

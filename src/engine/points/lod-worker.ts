/**
 * Background Web Worker for zero-hitch SpaceEngine-style velocity-ahead octree streaming.
 * Generates upcoming L1..L15 deterministic star/dust/nebula octree cells off the main thread
 * along the camera's 3D velocity vector and transfers raw Float32Array buffers zero-copy (`Transferable`).
 */

import { StellarField, type StellarCones, type StellarPackets, type StellarRefill } from '../../makers/galaxy/scene/stellar-footprint';
import type { CameraState } from '../../core/camera';
import type { GalaxyStructureContext } from '../../makers/galaxy/subsystems/galaxy-field';
import { CameraStarfieldRefiner, HELD_CELLS, type PrefetchedStarfieldCell } from '../../makers/galaxy/subsystems/camera-starfield';

export type LodWorkerRequest =
  | {
      // Sent once per catalogue: cloning every macro splat per pointing
      // cost the main thread milliseconds on each moving frame.
      type: 'stellarData';
      modelKey: string;
      data: StellarPackets;
    }
  | {
      type: 'stellarCones';
      modelKey: string;
      camera: CameraState;
      reserved: number;
    }
  | {
      type: 'stellarRefill';
      modelKey: string;
      wants: StellarRefill[];
      reserved: number;
    }
  | {
      type: 'setContext';
      modelKey: string;
      ctx: GalaxyStructureContext;
      trackYoungAnchors?: boolean;
    }
  | {
      type: 'prefetch';
      modelKey: string;
      poses: CameraState[];
      maxNewCells?: number;
      /** This worker's share of the lattice: cells whose index sum is `shard` modulo `shards`. */
      shard?: number;
      shards?: number;
    };

export interface LodWorkerResponse {
  type: 'prefetchedCells';
  modelKey: string;
  entries: PrefetchedStarfieldCell[];
  field?: StellarCones;
}

let trackYoungAnchors = false;
let workerRefiner = new CameraStarfieldRefiner();
const field = new StellarField();
// Cells the renderer should still hold, oldest first. Forget them before
// it can, or it would have to make them itself.
const sent = new Set<number>();
let stellar: { modelKey: string; data: StellarPackets } | undefined;

self.onmessage = (ev: MessageEvent<LodWorkerRequest>): void => {
  const msg = ev.data;
  if (!msg) return;

  if (msg.type === 'stellarData') {
    stellar = { modelKey: msg.modelKey, data: msg.data };
    return;
  }

  if (msg.type === 'stellarCones' || msg.type === 'stellarRefill') {
    if (stellar?.modelKey !== msg.modelKey) {
      // Acknowledge so the scheduler can issue another request.
      self.postMessage({ type: 'prefetchedCells', modelKey: msg.modelKey, entries: [] } satisfies LodWorkerResponse);
      return;
    }
    const lists = msg.type === 'stellarCones' ? field.prefetch(stellar.data, msg.camera, msg.reserved)
      : field.refill(stellar.data, msg.wants, msg.reserved);
    const response: LodWorkerResponse = { type: 'prefetchedCells', modelKey: msg.modelKey, entries: [], field: lists };
    self.postMessage(response, { transfer: lists.cones.flatMap(c => c.blocks ? [c.records.buffer, c.blocks.buffer] : [c.records.buffer]) });
    return;
  }

  if (msg.type === 'setContext') {
    const requested = msg.trackYoungAnchors === true;
    if (requested !== trackYoungAnchors) {
      trackYoungAnchors = requested;
      workerRefiner = new CameraStarfieldRefiner(trackYoungAnchors);
    }
    sent.clear();
    workerRefiner.setWorkerContext(msg.modelKey, msg.ctx);
    return;
  }

  if (msg.type === 'prefetch') {
    if (msg.modelKey !== workerRefiner.getModelKey()) {
      // Acknowledge so the scheduler does not wait out its watchdog.
      self.postMessage({ type: 'prefetchedCells', modelKey: msg.modelKey, entries: [] } satisfies LodWorkerResponse);
      return;
    }
    const entries = workerRefiner.generatePrefetchCellsForPoses(
      msg.poses,
      sent,
      msg.maxNewCells ?? 36,
      msg.shard, msg.shards,
    );
    for (const key of sent) {
      if (sent.size <= .8 * HELD_CELLS / (msg.shards ?? 1)) break;
      sent.delete(key);
    }
    // Empty batches also acknowledge completion so the scheduler can issue another request.
    const resp: LodWorkerResponse = {
      type: 'prefetchedCells',
      modelKey: msg.modelKey,
      entries,
    };
    // One transfer for the batch: receiving hundreds of small buffers
    // cost the renderer more than drawing with them.
    const batch = new Uint8Array(entries.reduce((n, e) => n + e.buffer.byteLength, 0));
    let offset = 0;
    for (const e of entries) {
      const bytes = e.buffer.byteLength;
      batch.set(new Uint8Array(e.buffer), offset);
      Object.assign(e, { buffer: batch.buffer, offset, bytes });
      offset += bytes;
    }
    self.postMessage(resp, { transfer: [batch.buffer, ...entries.flatMap(e => e.sourceAnchors ? [e.sourceAnchors] : [])] });
  }
};

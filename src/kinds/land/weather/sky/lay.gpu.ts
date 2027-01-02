import { attemptAsync, failed, succeeded, unhandled, type Result } from '../../../../core/result';
import { COPY_BYTES, SKY_BUFFER_BYTES } from '../../../../engine/render/memory/room';
import { ScratchBuffers } from '../../../../engine/render/memory/scratch.gpu';
import { Lease } from '../../../../engine/render/gpu/lease.gpu';
import { CLOUD_CELL_WORDS } from '../../../../engine/render/volume/clouds/block';
import { placeVolumeOffsets } from '../../../../engine/render/volume/march/layout';
import type { SkyTurn, SkyWorkspace } from '../../../../engine/render/picture/sky-work.gpu';
import type { ChipFault } from '../../../../engine/run/jobs/chip';
import { MapMaker, type PageFault } from '../columns/maps.gpu';
import { sheetsByNeed, type SkyView } from '../columns/order';
import { TowardMaker } from '../march/toward.gpu';
import { fromHand } from './fields';
import type { SkyInputs } from './inputs';

export interface SkyWorkRequest { readonly input: SkyInputs; readonly view: SkyView; readonly beside?: readonly number[] }
const fault = (why: unknown): ChipFault => ({ kind: 'chip', why: String(why) });

function describe(error: PageFault): string {
  switch (error.kind) {
    case 'changed': return 'Sky changed';
    case 'budget': return 'No room for columns in a batch of ' + error.columns;
    case 'pass': return error.step + ' failed: ' + String(error.cause);
    case 'capacity': return 'Missing room for page and bounds in bytes ' + [error.bytes, error.bounds].join('/');
    case 'weather': return 'Weather failed: ' + String(error.cause);
    case 'incomplete': return 'Incomplete ' + error.field;
    default: return unhandled(error);
  }
}

export function skyWriter(device: GPUDevice) {
  const maps = MapMaker.make(device);
  let star: ReturnType<typeof TowardMaker.make> | undefined;
  return async (ask: object, turn: SkyTurn, page?: (store: GPUBuffer, index: number) => void, workspace?: SkyWorkspace): Promise<Result<GPUBuffer, ChipFault>> => {
    const { input, view, beside } = ask as SkyWorkRequest;
    const { words, record, header, parts, sheets, layout } = input;
    const config = record.extras![0] as Float32Array;
    const readerWords = config.length + CLOUD_CELL_WORDS;
    const size = (words + readerWords) * 4;
    if (size > Math.min(SKY_BUFFER_BYTES, device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize)) return failed(fault('Sky needs room for ' + size + ' bytes'));
    const maker = await maps;
    if (!maker.ok) return failed(fault(maker.error.message));
    const source = fromHand(input), scratch = workspace?.scratch ?? new ScratchBuffers(device);
    let failure: ChipFault | undefined, store: GPUBuffer | undefined, kept = false;
    const lease = new Lease(device, 0, cause => { failure = fault(cause); });
    const lay = async (): Promise<Result<GPUBuffer, ChipFault>> => {
      const start = await turn('prepare');
      if (!start.ok) return failed(fault('Sky changed'));
      const largestWords = Math.max(layout.firstDepth, header - layout.firstDepth, ...parts.map(part => part.data.length));
      const prepared = lease.scope('sky tables', () => workspace ? workspace.reserve(words, readerWords, largestWords) : {
        firstWord: 0, buffer: device.createBuffer({
          label: 'sky tables', size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
        }),
      });
      await lease.settled();
      if (!prepared.ok) return failed(fault(prepared.error.kind));
      const { buffer, firstWord: base } = prepared.value;
      const together = beside && 'store' in prepared.value && prepared.value.store.includes(beside);
      store = buffer;
      if (failure) return failed(failure);
      const head = config.slice();
      placeVolumeOffsets(record, base, head);
      for (const { firstWord, data } of [...parts, { data: head, firstWord: header }]) {
        for (let at = 0; at < data.byteLength; at += COPY_BYTES) {
          const batch = await turn('fields');
          if (!batch.ok) return failed(fault('Sky changed'));
          const write = lease.scope('sky fields', () => device.queue.writeBuffer(buffer, 4 * (base + firstWord) + at,
            data.buffer, data.byteOffset + at, Math.min(COPY_BYTES, data.byteLength - at)));
          await lease.settled();
          if (!write.ok) return failed(fault(write.error.kind));
          if (failure) return failed(failure);
          await device.queue.onSubmittedWorkDone();
        }
      }
      for (const { sheet, index } of sheetsByNeed(sheets, input.radiusKm, view)) {
        const { firstWord, firstSpan } = layout.pages[index]!;
        const result = await maker.value.lay(source, sheet, { store: buffer, firstWord: base + firstWord, firstSpan: base + firstSpan }, view, turn, scratch);
        if (!result.ok) return failed(fault('Page ' + (index + 1) + ' ' + describe(result.error)));
        if (page && together && sheets.length > 1 && !kept) {
          const current = await turn('publish');
          if (!current.ok) return failed(fault('Sky changed'));
          page(buffer, index);
          kept = true;
        }
      }
      if (input.vols.length) {
        scratch.clear();
        const depths = await (star ??= TowardMaker.make(device));
        if (!depths.ok) return failed(fault(depths.error.message));
        const lit = await depths.value.fill(input, buffer, turn, base);
        if (!lit.ok) return failed(fault(lit.error.kind === 'changed' ? 'Sky changed' : 'Star depth level ' + lit.error.level + ' ' + String(lit.error.cause)));
      }
      const publish = await turn('publish');
      if (!publish.ok) return failed(fault('Sky changed'));
      kept = true;
      return succeeded(buffer);
    };
    try {
      const result = await attemptAsync(lay, fault);
      return result.ok ? result.value : result;
    } finally {
      if (!workspace || !kept) scratch.clear();
      if (!kept && !workspace) store?.destroy();
    }
  };
}

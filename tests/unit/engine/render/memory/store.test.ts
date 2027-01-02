import { describe, expect, it, vi } from 'vitest';
import { ChipStore } from '../../../../../src/engine/render/memory/arena.gpu';
import { answerChipMemory, attachMemoryReader, checkChipMemory, chipMemoryField } from '../../../../../src/engine/render/memory/inspect';
import { defaultStoreBudget, MemoryLedger } from '../../../../../src/engine/render/memory/ledger';
import memoryPlug from '../../../../../src/engine/render/memory/plug';
import type { StoreBudget } from '../../../../../src/engine/render/memory/types';

function tinyBudget(overrides: Partial<StoreBudget> = {}): StoreBudget {
  return {
    totalBytes: 4096,
    coarseReserveShare: 0.25,
    maxUploadBytesPerFrame: 256,
    evictionHalfLifeFrames: 10,
    stalePinFrames: 20,
    leakWindowFrames: 5,
    meshVertexBytes: 1024,
    meshIndexBytes: 512,
    instanceBytes: 1024,
    brickSlots: 4,
    brickSlotBytes: 256,
    pageSlots: 4,
    pageSlotBytes: 256,
    textureSlots: 4,
    textureSlotBytes: 256,
    ...overrides,
  };
}

function fakeGpuDevice(limit = 64 << 20) {
  const writes: { target: string; offset: number; size: number }[] = [];
  const texWrites: { origin: readonly [number, number, number]; originZ: number; bytes: number }[] = [];
  const texSizes: number[][] = [];
  const destroyed: string[] = [];
  vi.stubGlobal('GPUBufferUsage', {
    VERTEX: 32, INDEX: 16, STORAGE: 128, COPY_DST: 8, COPY_SRC: 4, INDIRECT: 256, UNIFORM: 64, MAP_READ: 1,
  });
  vi.stubGlobal('GPUTextureUsage', { TEXTURE_BINDING: 4, COPY_DST: 2, RENDER_ATTACHMENT: 16 });
  const device = {
    limits: {
      maxBufferSize: limit,
      maxStorageBufferBindingSize: limit,
      maxTextureDimension2D: 2048,
      maxTextureArrayLayers: 256,
    },
    createBuffer: ({ label, size }: GPUBufferDescriptor) => ({
      label,
      size,
      destroy: () => { destroyed.push(label ?? ''); },
    }),
    createTexture: ({ label, size }: GPUTextureDescriptor) => {
      texSizes.push(Array.isArray(size) ? [...size] : [0, 0, 0]);
      return {
        label,
        size,
        destroy: () => { destroyed.push(label ?? ''); },
      };
    },
    queue: {
      writeBuffer: (target: { label?: string }, offset: number, _data: ArrayBufferLike, _srcOff?: number, size?: number) => {
        writes.push({ target: target.label ?? '', offset, size: size ?? 0 });
      },
      writeTexture: (dest: { origin?: number[] }, _data: ArrayBufferLike, layout: { bytesPerRow?: number; rowsPerImage?: number }) => {
        const o = dest.origin ?? [0, 0, 0];
        texWrites.push({
          origin: [o[0] ?? 0, o[1] ?? 0, o[2] ?? 0],
          originZ: o[2] ?? 0,
          bytes: (layout.bytesPerRow ?? 0) * (layout.rowsPerImage ?? 1),
        });
      },
    },
  } as unknown as GPUDevice;
  return { device, writes, texWrites, texSizes, destroyed };
}

describe('unified chip memory ledger and GPU store', () => {
  it('stores all five resource kinds under one budget and deduplicates shared keys without double storage', () => {
    const ledger = new MemoryLedger(tinyBudget());
    const meshA = ledger.claim({ kind: 'mesh', key: 'lod0/a', owner: 'owner-a', bytes: 256, secondaryBytes: 128, frame: 1 });
    const meshDup = ledger.claim({ kind: 'mesh', key: 'lod0/a', owner: 'owner-b', bytes: 256, secondaryBytes: 128, frame: 2 });
    const inst = ledger.claim({ kind: 'instance', key: 'cell/0', owner: 'owner-a', bytes: 512, frame: 2 });
    const brick = ledger.claim({ kind: 'brick', key: 'b/0', owner: 'owner-c', bytes: 256, frame: 2 });
    const page = ledger.claim({ kind: 'page', key: 'p/0', owner: 'owner-c', bytes: 256, frame: 2 });
    const tex = ledger.claim({ kind: 'texture', key: 't/0', owner: 'owner-d', bytes: 256, frame: 2 });

    expect(meshA.ok && meshDup.ok && inst.ok && brick.ok && page.ok && tex.ok).toBe(true);
    if (!meshA.ok || !meshDup.ok) return;
    expect(meshDup.value.id).toBe(meshA.value.id);
    expect(meshDup.value.offset).toBe(meshA.value.offset);
    expect(meshDup.value.refCount).toBe(2);

    const snap = ledger.snapshot(2);
    expect(snap.totalBytes).toBe(384 + 512 + 256 + 256 + 256);
    expect(snap.dedupHits).toBe(1);
    expect(snap.byKind.map(k => [k.kind, k.entries])).toEqual([
      ['mesh', 1], ['instance', 1], ['brick', 1], ['page', 1], ['texture', 1],
    ]);
  });

  it('evicts lowest value-per-byte entries across kinds while protecting pinned entries, parents of live children, and coarse reserve', () => {
    const evicted: string[] = [];
    const ledger = new MemoryLedger(tinyBudget({ totalBytes: 1024, coarseReserveShare: 0.25 }), h => evicted.push(h.key));

    const parent = ledger.claim({ kind: 'instance', key: 'parent', owner: 'a', bytes: 256, coarse: true, frame: 0 });
    const child = ledger.claim({ kind: 'instance', key: 'child', owner: 'a', bytes: 256, parentKey: 'parent', pinned: true, frame: 0 });
    const cheapOld = ledger.claim({ kind: 'page', key: 'old-page', owner: 'b', bytes: 256, remakeMs: 0.5, frame: 0 });
    const priceyFresh = ledger.claim({ kind: 'brick', key: 'hot-brick', owner: 'c', bytes: 256, remakeMs: 50, frame: 10 });
    expect(parent.ok && child.ok && cheapOld.ok && priceyFresh.ok).toBe(true);

    const incoming = ledger.claim({ kind: 'texture', key: 'new-tex', owner: 'd', bytes: 256, pinned: true, frame: 12 });
    expect(incoming.ok).toBe(true);
    expect(evicted).toEqual(['old-page']);
    expect(ledger.has('instance', 'parent')).toBe(true);
    expect(ledger.has('instance', 'child')).toBe(true);
    expect(ledger.has('brick', 'hot-brick')).toBe(true);

    const next = ledger.claim({ kind: 'texture', key: 'new-tex-2', owner: 'd', bytes: 256, pinned: true, frame: 13 });
    expect(next.ok).toBe(true);
    expect(evicted).toEqual(['old-page', 'hot-brick']);
    expect(ledger.has('instance', 'parent')).toBe(true);

    const blocked = ledger.claim({ kind: 'texture', key: 'too-much', owner: 'd', bytes: 256, pinned: true, frame: 14 });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error.kind).toBe('budget-exceeded');
  });

  it('flags stale pins, orphan references, and owners whose memory grows without releasing (#244)', () => {
    const ledger = new MemoryLedger(tinyBudget({ totalBytes: 8192, instanceBytes: 8192, stalePinFrames: 10, leakWindowFrames: 4 }));
    expect(ledger.claim({ kind: 'instance', key: 'stuck-pin', owner: 'leaker-a', bytes: 256, pinned: true, frame: 0 }).ok).toBe(true);
    expect(ledger.claim({ kind: 'page', key: 'orphan', owner: 'leaker-b', bytes: 256, pinned: false, frame: 0 }).ok).toBe(true);

    for (let f = 1; f <= 5; f++) {
      expect(ledger.claim({ kind: 'instance', key: 'grow-' + f, owner: 'grower', bytes: 128, frame: f }).ok).toBe(true);
      ledger.advanceFrame(f);
    }

    const snap = ledger.snapshot(15);
    expect(snap.owners.map(o => o.owner)).toEqual(['grower', 'leaker-a', 'leaker-b']);
    expect(snap.stuck.some(s => s.owner === 'leaker-a' && s.reason === 'stale-pin')).toBe(true);
    expect(snap.stuck.some(s => s.owner === 'leaker-b' && s.reason === 'orphan-ref')).toBe(true);
    expect(snap.stuck.some(s => s.owner === 'grower' && s.reason === 'unreleased-growth')).toBe(true);

    attachMemoryReader(ledger);
    expect(checkChipMemory().state).toBe('fails');
    expect(chipMemoryField.sample()).toBeGreaterThan(0);
    const leaksAnswer = answerChipMemory({ args: ['leaks'] });
    expect(leaksAnswer.ok).toBe(true);
    attachMemoryReader(undefined);
  });

  it('stages uploads in small parts under the per-frame byte budget and marks handles ready only when complete', () => {
    const { device, writes, texWrites, destroyed } = fakeGpuDevice();
    const opened = ChipStore.open(device, tinyBudget({ maxUploadBytesPerFrame: 128 }));
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const store = opened.value;

    const meshVerts = new Uint8Array(256);
    const meshIdx = new Uint8Array(64);
    const claimed = store.claimAndStage(
      { kind: 'mesh', key: 'm0', owner: 'o', bytes: 256, secondaryBytes: 64, frame: 1 },
      { kind: 'mesh', key: 'm0', priority: 0, primaryData: meshVerts, secondaryData: meshIdx },
    );
    expect(claimed.ok).toBe(true);
    expect(store.ledger.isReady('mesh', 'm0')).toBe(false);

    const tex = new Uint8Array(256);
    expect(store.claimAndStage(
      { kind: 'texture', key: 't0', owner: 'o', bytes: 256, frame: 1 },
      { kind: 'texture', key: 't0', priority: 1, primaryData: tex, textureExtent: [8, 8, 1], bytesPerRow: 32, rowsPerImage: 8 },
    ).ok).toBe(true);

    const f1 = store.flushUploads(1, 128);
    expect(f1.ok).toBe(true);
    if (!f1.ok) return;
    expect(f1.value.uploadedBytes).toBe(128);
    expect(f1.value.uploadedItems).toBe(0);
    expect(store.ledger.isReady('mesh', 'm0')).toBe(false);

    const f2 = store.flushUploads(2, 128);
    expect(f2.ok && f2.value.uploadedBytes === 128 && !store.ledger.isReady('mesh', 'm0')).toBe(true);

    const f3 = store.flushUploads(3, 128);
    expect(f3.ok && f3.value.uploadedBytes === 64 && f3.value.uploadedItems === 1).toBe(true);
    expect(store.ledger.isReady('mesh', 'm0')).toBe(true);

    const f4 = store.flushUploads(4, 256);
    expect(f4.ok && f4.value.uploadedItems === 1 && f4.value.remainingItems === 0).toBe(true);
    expect(store.ledger.isReady('texture', 't0')).toBe(true);
    expect(writes.length).toBe(3);
    expect(texWrites.length).toBe(1);

    store.destroy();
    expect(destroyed.length).toBe(6);
    expect(store.ledger.size).toBe(0);
  });

  it('refuses allocations that exceed device storage limits and answers through the plug verb', async () => {
    const { device } = fakeGpuDevice(512);
    const failedOpen = ChipStore.open(device, tinyBudget());
    expect(failedOpen.ok).toBe(false);
    if (!failedOpen.ok) expect(failedOpen.error.kind).toBe('device-limit');

    expect(defaultStoreBudget().totalBytes).toBeGreaterThan(0);
    const budgetReply = await memoryPlug.verbs[0]!.answer({
      args: ['budget'], flags: {}, seed: 1, how: {} as never, moment: 0n, address: null, take: (() => { throw Error('unused'); }) as never,
    });
    expect(budgetReply.ok).toBe(true);
    const doctor = await memoryPlug.doctor!();
    expect(doctor?.of).toBe('chip-memory');
    expect(doctor?.state).toBe('healthy');
  });

  it('reclaims mesh index ranges on clear, preserves shared entries across dropOwner, packs >256 textures inside array layer limits, and skips stale generation uploads', () => {
    const ledger = new MemoryLedger(tinyBudget({ meshVertexBytes: 512, meshIndexBytes: 256 }));
    const m1 = ledger.claim({ kind: 'mesh', key: 'shared', owner: 'owner-a', bytes: 256, secondaryBytes: 256, frame: 1 });
    const m2 = ledger.claim({ kind: 'mesh', key: 'shared', owner: 'owner-b', bytes: 256, secondaryBytes: 256, frame: 2 });
    expect(m1.ok && m2.ok).toBe(true);
    expect(ledger.dropOwner('owner-a', 3)).toBe(0);
    expect(ledger.has('mesh', 'shared')).toBe(true);
    expect(ledger.get('mesh', 'shared')?.owner).toBe('owner-b');
    expect(ledger.get('mesh', 'shared')?.refCount).toBe(1);
    expect(ledger.dropOwner('owner-b', 4)).toBe(512);
    expect(ledger.has('mesh', 'shared')).toBe(false);

    expect(ledger.claim({ kind: 'mesh', key: 'full-idx', owner: 'o', bytes: 256, secondaryBytes: 256, frame: 5 }).ok).toBe(true);
    ledger.clear();
    const afterClear = ledger.claim({ kind: 'mesh', key: 'full-idx-2', owner: 'o', bytes: 256, secondaryBytes: 256, frame: 6 });
    expect(afterClear.ok).toBe(true);
    if (afterClear.ok) expect(afterClear.value.secondaryOffset).toBe(0);

    const { device, writes, texWrites, texSizes } = fakeGpuDevice(256 << 20);
    const largeBudget = defaultStoreBudget(256 << 20);
    expect(largeBudget.textureSlots).toBeGreaterThan(256);
    const opened = ChipStore.open(device, largeBudget);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const store = opened.value;
    const atlasLayers = texSizes[0]![2]!;
    expect(atlasLayers).toBeLessThanOrEqual(256);
    const slot300 = store.textureSlotOrigin(300);
    expect(slot300[2]).toBeLessThan(atlasLayers);

    const dataOld = new Uint8Array(64);
    const dataNew = new Uint8Array(64);
    expect(store.claimAndStage(
      { kind: 'instance', key: 'reuse', owner: 'o', bytes: 64, frame: 1 },
      { kind: 'instance', key: 'reuse', priority: 0, primaryData: dataOld },
    ).ok).toBe(true);
    expect(store.ledger.drop('instance', 'reuse', 2).ok).toBe(true);
    expect(store.claimAndStage(
      { kind: 'instance', key: 'reuse', owner: 'o', bytes: 64, frame: 3 },
      { kind: 'instance', key: 'reuse', priority: 0, primaryData: dataNew },
    ).ok).toBe(true);
    const flushed = store.flushUploads(3, 256);
    expect(flushed.ok).toBe(true);
    if (flushed.ok) expect(flushed.value.uploadedItems).toBe(1);
    expect(writes.length).toBe(1);
    expect(texWrites.length).toBe(0);
    store.destroy();
  });

  it('aligns buffer ranges to 4 bytes, guards coarse reserve from non-coarse eviction, ignores foreign releases, and prunes evicted staged uploads', () => {
    const ledger = new MemoryLedger(tinyBudget({ totalBytes: 1024, coarseReserveShare: 0.25, pageSlots: 4, pageSlotBytes: 256 }));
    const unalignedA = ledger.claim({ kind: 'mesh', key: 'odd-a', owner: 'o', bytes: 10, secondaryBytes: 6, frame: 1 });
    const unalignedB = ledger.claim({ kind: 'mesh', key: 'odd-b', owner: 'o', bytes: 10, secondaryBytes: 6, frame: 1 });
    expect(unalignedA.ok && unalignedB.ok).toBe(true);
    if (unalignedA.ok && unalignedB.ok) {
      expect(unalignedB.value.offset % 4).toBe(0);
      expect(unalignedB.value.secondaryOffset % 4).toBe(0);
      expect(unalignedB.value.offset).toBeGreaterThanOrEqual(12);
      expect(unalignedB.value.secondaryOffset).toBeGreaterThanOrEqual(8);
    }

    const foreignHold = ledger.claim({ kind: 'page', key: 'held', owner: 'owner-a', bytes: 256, pinned: true, frame: 1 });
    expect(foreignHold.ok).toBe(true);
    expect(ledger.release('page', 'held', 2, 'wrong-owner').ok).toBe(true);
    expect(ledger.get('page', 'held')?.refCount).toBe(1);
    expect(ledger.get('page', 'held')?.pinned).toBe(true);

    const coarseLedger = new MemoryLedger(tinyBudget({ totalBytes: 1024, coarseReserveShare: 0.25, pageSlots: 4, pageSlotBytes: 256 }));
    expect(coarseLedger.claim({ kind: 'page', key: 'coarse-root', owner: 'a', bytes: 256, coarse: true, frame: 0 }).ok).toBe(true);
    expect(coarseLedger.claim({ kind: 'page', key: 'pin-1', owner: 'b', bytes: 256, pinned: true, frame: 0 }).ok).toBe(true);
    expect(coarseLedger.claim({ kind: 'page', key: 'pin-2', owner: 'b', bytes: 256, pinned: true, frame: 0 }).ok).toBe(true);
    expect(coarseLedger.claim({ kind: 'page', key: 'pin-3', owner: 'b', bytes: 256, pinned: true, frame: 0 }).ok).toBe(true);
    const fineDenied = coarseLedger.claim({ kind: 'page', key: 'fine-extra', owner: 'c', bytes: 256, frame: 10 });
    expect(fineDenied.ok).toBe(false);
    expect(coarseLedger.has('page', 'coarse-root')).toBe(true);
    const coarseAllowed = coarseLedger.claim({ kind: 'page', key: 'coarse-next', owner: 'c', bytes: 256, coarse: true, frame: 10 });
    expect(coarseAllowed.ok).toBe(true);
    expect(coarseLedger.has('page', 'coarse-root')).toBe(false);

    const { device } = fakeGpuDevice();
    const opened = ChipStore.open(device, tinyBudget({ totalBytes: 512, instanceBytes: 512 }));
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    const store = opened.value;
    expect(store.claimAndStage(
      { kind: 'instance', key: 'bad-align', owner: 'o', bytes: 6, frame: 1 },
      { kind: 'instance', key: 'bad-align', priority: 0, primaryData: new Uint8Array(6) },
    ).ok).toBe(false);
    expect(store.claimAndStage(
      { kind: 'instance', key: 'pending-a', owner: 'o', bytes: 256, frame: 1 },
      { kind: 'instance', key: 'pending-a', priority: 0, primaryData: new Uint8Array(256) },
    ).ok).toBe(true);
    expect(store.snapshot(1).pendingUploadItems).toBe(1);
    expect(store.claimAndStage(
      { kind: 'instance', key: 'pending-b', owner: 'o', bytes: 256, pinned: true, frame: 2 },
      { kind: 'instance', key: 'pending-b', priority: 0, primaryData: new Uint8Array(256) },
    ).ok).toBe(true);
    expect(store.claimAndStage(
      { kind: 'instance', key: 'pending-c', owner: 'o', bytes: 256, pinned: true, frame: 3 },
      { kind: 'instance', key: 'pending-c', priority: 0, primaryData: new Uint8Array(256) },
    ).ok).toBe(true);
    expect(store.ledger.has('instance', 'pending-a')).toBe(false);
    expect(store.snapshot(3).pendingUploadItems).toBe(2);
    expect(store.snapshot(3).pendingUploadBytes).toBe(512);
    store.destroy();
  });
});

it('joins a returned range to the unused end of each fixed mesh buffer, including after clear', () => {
  const ledger = new MemoryLedger(tinyBudget());
  for (let frame = 0; frame < 2; frame++) {
    const mesh = { kind: 'mesh', key: 'mesh', frame, owner: 'things', pinned: true } as const;
    expect(ledger.claim({ ...mesh, bytes: 512, secondaryBytes: 256 }).ok).toBe(true);
    expect(ledger.drop('mesh', mesh.key, frame).ok).toBe(true);
    expect(ledger.claim({ ...mesh, bytes: 1024, secondaryBytes: 512 })).toMatchObject({
      ok: true, value: { offset: 0, secondaryOffset: 0 },
    });
    ledger.clear();
  }
});

import type { Frame } from '../../../../core/physics/frames/coordinates';
import type { Answer } from '../../../../universe/address/faces';
import type { VolumeBoundRecord } from '../march/layout';
import type { LitBrick } from './samples';
import type { FlatTree } from '../tree/content';
import type { VtSlot } from '../tree/slots';
import { packSlotWord, VtNodeWord } from '../layout';

export type VolumeStore = Pick<FlatTree, 'tree' | 'res' | 'frames'>;

export class CloudSlots {
  private readonly systems: { store: VolumeStore; system: number }[] = [];
  private readonly leased: { store: VolumeStore; slot: VtSlot }[] = [];
  private hosts = new Map<string, VolumeStore>();
  private before = new Map<string, VolumeStore>();

  join(address: string, store: VolumeStore): boolean {
    this.hosts.set(address, store);
    return this.before.get(address) !== store;
  }
  over(system: Frame): string | undefined {
    for (let frame: Frame | null = system.parent; frame; frame = frame.parent) if (this.at(frame.id)) return frame.id;
  }
  at(address: string) { return this.hosts.get(address) ?? this.before.get(address); }

  hold(store: VolumeStore, system: number, frame: Frame) {
    store.frames[system] = frame;
    this.systems.push({ store, system });
  }

  pack(store: VolumeStore, node: number, fill: (slot?: number) => Answer<VolumeBoundRecord | LitBrick | undefined>) {
    const slot = store.res.pool.alloc('dust', false);
    const result = fill(slot?.slot);
    if (slot) {
      if (result.ok && result.value?.slot !== undefined) {
        store.tree.setWord(node, VtNodeWord.dust, packSlotWord(slot.slot, { resident: true }));
        this.leased.push({ store, slot });
      } else store.res.pool.free(slot);
    }
    return result;
  }

  clear() {
    for (const { store, slot } of this.leased) store.res.pool.free(slot);
    for (const { store, system } of this.systems.reverse()) {
      store.res.drop(system);
      store.tree.removeSystem(system);
      store.frames.pop();
    }
    this.leased.length = this.systems.length = 0;
    this.before = this.hosts;
    this.hosts = new Map();
  }
}

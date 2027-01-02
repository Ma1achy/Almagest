import type { Frame } from '../../../../core/physics/frames/coordinates';
import type { FlatTree } from '../tree/content';

export type VolumeStore = Pick<FlatTree, 'tree' | 'res' | 'frames'>;

// source: OURS, the boxes of clouds stand in the tree of their galaxy, and take none of its bricks: a cloud brings its own densities
export class CloudTrees {
  private readonly systems: { store: VolumeStore; system: number }[] = [];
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

  clear() {
    for (const { store, system } of this.systems.reverse()) {
      store.res.drop(system);
      store.tree.removeSystem(system);
      store.frames.pop();
    }
    this.systems.length = 0;
    this.before = this.hosts;
    this.hosts = new Map();
  }
}

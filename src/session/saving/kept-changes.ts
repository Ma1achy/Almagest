import type { ChangeMark } from '../../engine/render/frame/choice';
import { galaxyAddrKey, starAddrKey } from '../../names/change/address';
import { ChangeShelf } from '../../names/change/shelf';
import type { UniverseChanges } from '../../names/change/updates';
import { buildSave, openSave, type OpenSaveResult, type SaveResolvers, type UniverseSave } from '../../names/saving/write';
import { addressOf } from '../galaxy/scene';
import { bareChangeList, ChangeMarks, type BareChangeEntry } from './changes';
import type { BareSession } from '../index';

export class BareChanges {
  readonly shelf = new ChangeShelf();
  private readonly kept = new ChangeMarks();
  constructor(private readonly session: BareSession, private readonly seed: number) { this.shelf.clock = () => session.clock.now; }
  get store(): UniverseChanges { return this.shelf.of(this.seed, undefined, this.session.saveOf()); }

  marks(): ChangeMark[] {
    const { travel, address } = this.session, star = travel?.stars.address?.star;
    if (!address) return [];
    const system = travel && star && travel.stars.frame ? {
      star, frameId: travel.stars.frame.id, balls: () => travel.stars.balls(), scene: travel.stars.scene,
      knownFrameIds: travel.flightFrames().known.map(f => f.id),
    } : null;
    return this.kept.update(this.store, address, this.session.flightFrames().scene.id, () => addressOf(address), system);
  }

  list(): BareChangeEntry[] {
    return bareChangeList({ changes: this.store, flyToChange: key => this.flyTo(key), undoChange: key => this.undoChange(key) });
  }

  async flyTo(key: string): Promise<boolean> {
    const entry = this.store.entries().find(e => e.key === key), here = this.session.address;
    if (!here || !entry) return false;
    const { galaxy, star, body } = (entry.tile ?? entry.record!).address;
    if (galaxyAddrKey(galaxy) !== here) return false;
    if (!star) { this.session.leave(); return true; }
    const travel = await this.session.visit(), open = travel.stars.address?.star;
    if (!open || starAddrKey(galaxy, open) !== starAddrKey(galaxy, star)) travel.stars.open({ ...star, mass: 1, star: true });
    return travel.go(body ?? '');
  }

  private moved(done: boolean): boolean {
    if (done) this.session.changesMoved();
    return done;
  }
  undoChange(key: string): boolean { return this.moved(this.store.revert(key)); }
  undo(): boolean { return this.moved(this.store.undo()); }
  redo(): boolean { return this.moved(this.store.redo()); }

  save(): UniverseSave {
    const { session } = this, { camera, address, travel } = session;
    return buildSave({
      changes: this.store,
      moment: session.clock.now,
      ...(address ? {
        view: {
          scene: { galaxy: addressOf(address) },
          ...(travel?.stars.saved ? { system: travel.stars.saved } : {}),
          camera: {
            offset: [...(camera.flyPos ?? [0, 0, 0])] as [number, number, number],
            turn: [...(camera.flyQuat ?? [0, 0, 0, 1])] as [number, number, number, number],
            fov: camera.fovYDeg ?? 40,
            mode: camera.mode === 'fly' ? 'fly' : 'orbit',
          },
        },
      } : {}),
    });
  }

  open(input: UniverseSave | string | Uint8Array, resolvers?: SaveResolvers): OpenSaveResult | null {
    const result = openSave(input, resolvers);
    if (!result || result.changes.universe !== this.store.universe) return null;
    this.store.look(result.save.name ?? 'Save', result.save.changes, result.save.tiles);
    this.session.clock.now = result.save.moment;
    this.moved(true);
    return result;
  }
}

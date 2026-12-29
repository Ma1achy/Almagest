import type { ChangeMark } from '../../engine/render/frame/choice';
import { failed, succeeded, type Result } from '../../core/result';
import { commonIn } from '../../universe/common';
import { galaxyAddrKey, soundGalaxy, starAddrKey } from '../../names/change/address';
import { ChangeShelf } from '../../names/change/shelf';
import type { UniverseChanges } from '../../names/change/updates';
import { buildSave, openSave, type OpenSaveResult, type SaveResolvers, type UniverseSave } from '../../names/saving/write';
import { visitEye } from '../flight/eye';
import { eyeIn, savedView } from './view';
import { addressOf } from '../galaxy/scene';
import { bareChangeList, ChangeMarks, type BareChangeEntry } from './changes';
import type { BareSession } from '../index';

export class BareChanges {
  readonly shelf = new ChangeShelf();
  private readonly kept = new ChangeMarks();
  constructor(private readonly session: BareSession, private readonly seed: number) { this.shelf.clock = () => session.clock.now; }
  get store(): UniverseChanges { return this.shelf.of(this.seed, commonIn(this.session.obs), this.session.saveOf()); }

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
    const target = galaxyAddrKey(galaxy);
    if (target !== here) {
      const opened = await this.session.openAddress(target);
      if (!opened.ok) { this.session.notice(opened.error.message); return false; }
    }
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
    const { session } = this;
    return buildSave({
      changes: this.store, moment: session.clock.now, view: savedView(session),
      start: session.start === 'spiral' ? undefined : session.start,
    });
  }

  async open(input: UniverseSave | string | Uint8Array, resolvers?: SaveResolvers): Promise<Result<OpenSaveResult, OpenChangesFault>> {
    const result = openSave(input, resolvers), store = this.store, { session } = this;
    if (!result) return failed({ kind: 'damaged file' });
    if (result.changes.universe !== store.universe) {
      return failed({ kind: 'foreign universe', expected: store.universe, actual: result.changes.universe });
    }
    const { view, moment } = result.save, previous = session.clock.now, scene = view?.scene;
    if (scene && (!('galaxy' in scene) || !soundGalaxy(scene.galaxy) || !('cell' in scene.galaxy))) {
      return failed({ kind: 'saved scene', message: 'Choose a saved view of the catalogue' });
    }
    session.clock.now = moment;
    if (scene && 'galaxy' in scene) {
      const address = galaxyAddrKey(scene.galaxy);
      if (address !== session.address) {
        const visited = await session.openAddress(address);
        if (!visited.ok) {
          session.clock.now = previous;
          session.markDirty();
          return visited;
        }
      }
    }
    store.look(result.save.name ?? 'Save', result.save.changes, result.save.tiles);
    this.moved(true);
    if (view) {
      const restored = await visitEye(session, eyeIn(view));
      if (!restored.ok) return restored;
    }
    return succeeded(result);
  }
}

type OpenChangesFault =
  | { kind: 'damaged file' }
  | { kind: 'foreign universe'; expected: string; actual: string }
  | { kind: 'saved scene' | 'galaxy visit' | 'saved star' | 'saved frame' | 'body'; message: string };

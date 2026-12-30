import type { ChangeMark } from '../../engine/render/frame/choice';
import { failed, succeeded, type Result } from '../../core/result';
import { commonIn } from '../../universe/common';
import { galaxyAddrKey, soundGalaxy, starAddrKey, type ChangeAddress } from '../../names/change/address';
import { ChangeShelf } from '../../names/change/shelf';
import type { ChangeRecord, UniverseChanges } from '../../names/change/updates';
import type { GroundTileDiff } from '../../names/place/ground-tile';
import { buildSave, saveHash, saveToJson, type OpenSaveResult, type SaveResolvers, type UniverseSave } from '../../names/saving/write';
import type { AnswerFault } from '../../universe/address/faces';
import { HOME } from '../../universe/address/home';
import type { GalaxyAt } from '../../universe/address/index';
import type { Sight } from '../../universe/time/sight';
import { visitEye } from '../flight/eye';
import { eyeIn, savedView, sightInView } from './view';
import { addressOf } from '../galaxy/scene';
import { bareChangeList, ChangeMarks, type BareChangeEntry } from './changes';
import { designsInStore, removeDesign, saveDesign, type NewSavedDesign, type SavedDesign } from './designs';
import { applyGroundEdit, type GroundEditOptions, type GroundSampleEdit } from './ground-edit';
import { groupedChangeEntries, openSavedChanges, revertSavingKey } from './history';
import { removeRoute, routesInStore, saveRoute, type NewSavedRoute, type SavedRoute } from './routes';
import { encodeSight, saveSight, SIGHT_FIELD, sightInStore } from './sight';
import type { BareSession } from '../index';

export class BareChanges {
  readonly shelf = new ChangeShelf();
  private readonly kept = new ChangeMarks();
  constructor(private readonly session: BareSession, private readonly seed: number) { this.shelf.clock = () => session.clock.now; }
  get store(): UniverseChanges { return this.shelf.of(this.seed, commonIn(this.session.obs), this.session.saveOf()); }
  private anchorGalaxy(): GalaxyAt { return this.session.address ? addressOf(this.session.address) : HOME; }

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
    const entry = groupedChangeEntries(this.store).find(e => e.key === key)
      ?? this.store.entries().find(e => e.key === key);
    const here = this.session.address;
    if (!here || !entry) return false;
    const address = 'address' in entry ? entry.address : (entry.tile ?? entry.record!).address;
    const { galaxy, star, body } = address;
    const target = galaxyAddrKey(galaxy);
    if (target !== here) {
      const opened = await this.session.openAddress(target);
      if (!opened.ok) { this.session.notice(opened.error.message); return false; }
    }
    if (!star) { this.session.leave(); return true; }
    const travel = await this.session.visit(), open = travel.stars.address?.star;
    if (!open || starAddrKey(galaxy, open) !== starAddrKey(galaxy, star)) {
      travel.stars.open({ ...star, mass: 1, star: true });
      const dated = await travel.stars.ready;
      if (dated && !dated.ok) return false;
    }
    return travel.go(body ?? '');
  }

  private moved(done: boolean): boolean {
    if (done) this.session.changesMoved();
    return done;
  }
  undoChange(key: string): boolean { return this.moved(revertSavingKey(this.store, key)); }
  undo(): boolean { return this.moved(this.store.undo()); }
  redo(): boolean { return this.moved(this.store.redo()); }

  sight(galaxy = this.anchorGalaxy()): Result<Sight, AnswerFault> { return sightInStore(this.store, galaxy); }
  setSight(sight: Sight, galaxy = this.anchorGalaxy()): Result<Sight, AnswerFault> {
    const saved = saveSight(this.store, galaxy, sight);
    if (saved.ok) this.moved(true);
    return saved;
  }

  editGround(address: GroundTileDiff['address'], edits: readonly GroundSampleEdit[], options?: GroundEditOptions): Result<GroundTileDiff | undefined, AnswerFault> {
    const edited = applyGroundEdit(this.store, address, edits, options);
    if (edited.ok) this.moved(true);
    return edited;
  }

  routes(address?: string): Result<readonly SavedRoute[], AnswerFault> { return routesInStore(this.store, address); }
  saveRoute(route: NewSavedRoute): Result<SavedRoute, AnswerFault> {
    const saved = saveRoute(this.store, route);
    if (saved.ok) this.moved(true);
    return saved;
  }
  removeRoute(from: ChangeAddress, id: string): boolean { return this.moved(removeRoute(this.store, from, id)); }

  designs(address?: string): Result<readonly SavedDesign[], AnswerFault> { return designsInStore(this.store, address); }
  saveDesign(design: NewSavedDesign): Result<SavedDesign, AnswerFault> {
    const saved = saveDesign(this.store, design);
    if (saved.ok) this.moved(true);
    return saved;
  }
  removeDesign(address: ChangeAddress, id: string): boolean { return this.moved(removeDesign(this.store, address, id)); }

  save(): UniverseSave {
    const { session } = this;
    const currentSight = this.sight();
    return buildSave({
      changes: this.store, moment: session.clock.now,
      view: savedView(session, currentSight.ok ? currentSight.value : undefined),
      start: session.start === 'spiral' ? undefined : session.start,
    });
  }

  shareLink(): string { return saveHash(this.save()); }
  shareJson(): string { return saveToJson(this.save()); }

  async open(input: UniverseSave | string | Uint8Array, resolvers?: SaveResolvers): Promise<Result<OpenSaveResult, OpenChangesFault>> {
    const opened = openSavedChanges(input, resolvers), store = this.store, { session } = this;
    if (!opened.ok) return opened;
    const result = opened.value;
    if (result.changes.universe !== store.universe) {
      return failed({ kind: 'foreign universe', expected: store.universe, actual: result.changes.universe });
    }
    const { view, moment } = result.save, previous = session.clock.now, scene = view?.scene;
    if (scene && (!('galaxy' in scene) || !soundGalaxy(scene.galaxy) || !('cell' in scene.galaxy))) {
      return failed({ kind: 'saved scene', message: 'Choose a saved view of the catalogue' });
    }
    const viewSight = sightInView(view);
    if (!viewSight.ok) {
      return failed({ kind: 'saved sight', message: viewSight.error.kind === 'outside-law' ? viewSight.error.says : 'Saved sight could not be read' });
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
    const imported: ChangeRecord[] = [...result.save.changes];
    const hasSightChange = imported.some(record => record.field === SIGHT_FIELD);
    if (viewSight.value && viewSight.value.mode !== 'everywhere' && !hasSightChange) {
      const encoded = encodeSight(viewSight.value);
      if (encoded.ok) {
        const galaxy = scene && 'galaxy' in scene ? scene.galaxy : this.anchorGalaxy();
        const order = imported.reduce((max, rec) => Math.max(max, rec.order), 0) + 1;
        imported.push({ op: 'set', address: { galaxy }, field: SIGHT_FIELD, value: encoded.value, since: String(moment), order });
      }
    }
    store.look(result.save.name ?? 'Save', imported, result.save.tiles);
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
  | { kind: 'saved scene' | 'saved sight' | 'galaxy visit' | 'saved star' | 'saved frame' | 'body'; message: string };

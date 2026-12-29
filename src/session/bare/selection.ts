import { RADIATIVE_SPLAT_3D_FLOATS } from '../../makers/galaxy/types';
import type { BareAnswer, BareRequest } from '../../engine/bare-choice';
import type { BodyScene } from '../../engine/body/scene';
import { debugGeometry } from '../../engine/debug-overlay';
import { FlatScene } from '../../engine/flat-scene';
import { FlatStars } from '../../engine/flat-stars';
import { madeGalaxy } from '../../engine/galaxy-work';
import { StarSelection } from '../../engine/level-stars';
import { emptyWebSelection } from '../../engine/level-web';
import { ownerBytes } from '../../engine/owner-bytes';
import { makeFrame } from '../../engine/world-frame';
import type { FlatBodies } from './bodies';
import { CatalogueMarks } from './catalogue';
import { FlatFields } from './fields';
import type { FieldViews } from './field-view';
import type { OpenGalaxies } from './galaxies';
import { worldLevels, type BareShot, type Universe } from './levels';
import type { ByKind, FlatThings } from './things';

// source: the ground's room of 3,072 patches (ground.ts), and as many cells of stars, balls and rings beside them
const LIMITS = { errorPx: 1, budget: 8192 };

/** What is drawn round an eye, at every scale by the one choice of world-choice.ts. The bare picture's worker and the film's both ask it. */
export class BareSelection {
  out = new FlatScene();
  readonly catalogue = new CatalogueMarks();
  private stars?: FlatStars;
  private made?: Pick<BareRequest, 'params' | 'epoch'> & { scene: BareRequest['frames']['scene'] };
  private selection = new StarSelection();
  /** All there is, by its addresses. Without it the old session says which galaxy is near. */ universe?: Omit<Universe, 'galaxies'> & { galaxies: OpenGalaxies };
  private bodies: BodyScene | null = null;
  private previous?: BareAnswer;
  /** Whose stars the page was told last, to find one under the pointer. */ private told?: FlatStars;

  constructor(public ground?: FlatBodies, private readonly things?: FlatThings, public views?: FieldViews) {}

  get starCount() { return this.selection.marks; }

  memory(crew?: unknown) {
    const { out, catalogue, stars, bodies, ground, things, previous } = this;
    return ownerBytes({ workerRows: out, catalogue, tree: stars?.tree, stars, universe: this.universe, bodies, workerMaps: ground?.maps, ground, crew, things, selection: previous });
  }

  /** `coarse`: every galaxy as its mark, before the stars of any are made. */
  select(data: BareRequest, shot?: BareShot, coarse = false) {
    const { camera, debug, frames, params, epoch, address, time } = data;
    if (data.font) this.out = new FlatScene(data.font);
    if (params) { this.stars = undefined; this.made = { params, epoch, scene: frames.scene }; }
    if (data.catalogue) this.catalogue.clear(data.catalogue);
    if (data.publishCatalogue) this.catalogue.publish();
    if (data.bodies !== undefined) this.bodies = data.bodies;
    if (data.items) this.things?.set(data.items);
    const { out, catalogue, bodies, ground, things, universe, views } = this, selection = this.selection = new StarSelection();
    universe?.galaxies.begin();
    const model = () => this.stars ??= new FlatStars(this.made!.scene, madeGalaxy(this.made!.params!));
    const fields = shot && new FlatFields(), byKind: ByKind | undefined = shot && new Map(), web = emptyWebSelection();
    views?.begin(data, this.bodies);
    const made = worldLevels(data, { universe, model, selection, webSelection: web, catalogue, bodies, ground, things, patches: views?.patches }, shot && { ...shot, patches: fields!, byKind: byKind! });
    const world = views?.hang(made) ?? made;
    ground?.begin(data.ahead);
    const reading = makeFrame(world, { address, time, camera, frames }, coarse ? { ...LIMITS, errorPx: Infinity } : LIMITS, out, data.look);
    ground?.end();
    if (ground) reading.faults.push(...ground.faults);
    if (things) reading.faults.push(...things.faults);
    const { widest, visited } = selection, { tree, stats } = widest ?? {};
    if (universe?.galaxies.waiting) reading.late.push('galaxies');
    if (universe) reading.faults.push(...universe.galaxies.faults);
    /** What lies over the picture: the fields of the ground, the cells and their key. */
    const finish = () => {
      if (shot) fields!.draw(out, shot.view);
      views?.draw(out);
      debugGeometry(out, out.space(frames.scene), debug, tree ? { ...tree, cursor: null } : null, frames.scene.unitPc / 1000, !shot);
      web.finish?.();
      reading.bytes = out.groups.reduce((sum, rows) => sum + rows.bytes, 0);
    };
    return { reading, tree, stats, visited, open: selection.open, late: reading.late.length, groundLate: ground?.late ?? 0, error: reading.faults.join('\n'),
      count: things?.count ?? 0, patches: ground?.patches ?? 0, galaxies: web.drawnMarks, standsFor: web.standsFor, web,
      ground: fields, byKind, finish };
  }

  /** Nothing it is told of is new, and nothing is on its way. */
  private stands(data: BareRequest, last: BareAnswer) {
    return !(last.coarse || last.error || last.late || data.params || data.font || data.catalogue || data.publishCatalogue || data.viewChanged ||
      data.items || data.wake || data.look || data.bodies !== undefined) && data.epoch === last.epoch && data.address === last.reading.eye.address && data.time === last.reading.eye.time;
  }

  answer(data: BareRequest, coarse = false) {
    const start = performance.now(), last = this.previous;
    if (last && !coarse && this.stands(data, last)) {
      const ms = { clock: 0, eye: 0, ask: 0, choose: 0, make: 0, place: 0, draw: 0, count: 0 };
      return { result: { ...last, reading: { ...last.reading, allocatedRowBytes: 0, ms }, workerMs: performance.now() - start }, transfer: [] };
    }
    const { reading, tree, stats, late, error, count, visited, patches, galaxies, standsFor, web, finish } = this.select(data, undefined, coarse);
    finish();
    const transfer: ArrayBuffer[] = [], { out } = this, shown = this.selection.widest?.stars, stars = shown instanceof FlatStars ? shown : undefined, fresh = !!stars && stars !== this.told;
    if (stars) this.told = stars;
    const edits = out.take(transfer);
    const base = fresh ? stars.base.baseStars.slice() : undefined;
    const dynamic = stars && (fresh || data.viewChanged && stats?.splatsChanged) ?
      stars.dynamic.slice(0, (stats?.dynamicPrimCount ?? 0) * RADIATIVE_SPLAT_3D_FLOATS) : undefined;
    if (base) transfer.push(base.buffer);
    if (dynamic) transfer.push(dynamic.buffer);
    if (web.update) {
      if (web.update.spans) transfer.push(web.update.spans.buffer);
      if (web.update.words) transfer.push(web.update.words.buffer);
      transfer.push(web.update.drawn.buffer);
    }
    const result: BareAnswer = { epoch: data.epoch, coarse, reading: data.measure || data.look ? reading : { ...reading, choices: [] }, spaces: out.spaces, edits,
      stars: stats, tree, visited, structure: fresh ? stars.data.structureCtx : undefined, base, dynamic, galaxies, standsFor,
      web: web.update, patches, things: count, late, error,
      workerMs: performance.now() - start };
    this.previous = { ...result, edits: edits.map(() => undefined), web: undefined, structure: undefined, base: undefined, dynamic: undefined };
    return { result, transfer };
  }
}

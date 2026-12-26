import '../../makers/alien/ossar-code';
import { RADIATIVE_SPLAT_3D_FLOATS } from '../../makers/galaxy/types';
import type { BareAnswer, BareRequest } from '../../engine/bare-choice';
import type { BodyScene } from '../../engine/body/scene';
import { debugGeometry } from '../../engine/debug-overlay';
import { FlatScene, type FlatSpace } from '../../engine/flat-scene';
import { FlatStars } from '../../engine/flat-stars';
import { treePicture } from '../../engine/volume/scene-look';
import { treeBudget } from '../../engine/volume/tree-budget';
import { FlatBodies } from './bodies';
import { CatalogueMarks } from './catalogue';
import { FlatFields } from './fields';
import { FlatThings } from './things';

export interface BareShot {
  web?: FlatSpace;
  view: string;
  things: boolean;
}

export class BareSelection {
  out!: FlatScene;
  private stars!: FlatStars;
  private stats: BareAnswer['stars'];
  private tree: BareAnswer['tree'];
  private visited = 0;
  readonly catalogue = new CatalogueMarks();
  private bodies: BodyScene | null = null;
  private readonly worlds;
  private readonly things;
  starCount = 0;

  constructor(wake: ConstructorParameters<typeof FlatBodies>[0]) {
    this.things = new FlatThings(wake);
    this.worlds = new FlatBodies(wake, this.things.jobs);
  }

  select(data: BareRequest, shot?: BareShot) {
    const { camera, debug, frames, params, empty } = data;
    if (data.font) this.out = new FlatScene(data.font);
    if (params) this.stars = new FlatStars(frames.scene, params, data.epoch);
    if (data.catalogue) this.catalogue.clear(data.catalogue);
    if (data.publishCatalogue) this.catalogue.publish();
    if (data.bodies !== undefined) this.bodies = data.bodies;
    if (data.items) this.things.set(data.items);
    const { out, stars, worlds, things, bodies, catalogue } = this;
    out.clear();
    if (shot?.web) out.space(shot.web.frame, shot.web.cell);
    const frame = out.space(frames.scene);
    const channel = debug.octreeChannel;
    if (data.viewChanged) {
      if (empty) stars?.folded();
      const showStars = debug.showOctree && (channel === 'whole' || channel === 'stars');
      this.stats = empty ? undefined : stars.draw(out, frame, camera, showStars);
      this.starCount = out.marks.count;
      this.visited = empty ? 0 : stars.visited;
      this.tree = !empty && (debug.showOctree || shot) ? { ...treePicture(channel, stars.tree, stars.stars, treeBudget(stars.room, false, 0)),
        rootLevel: stars.tree.tree.roots[0]?.level ?? 0 } : undefined;
    } else out.marks.count = this.starCount;
    catalogue.draw(out, frame);
    const { tree, stats } = this;
    const ground = shot ? new FlatFields() : undefined;
    const byKind = shot && new Map<string, { count: number; colour: number }>();
    worlds.draw(out, camera, frames, bodies, ground);
    const placing = !shot || shot.things && !worlds.late;
    const count = placing ? things.draw(out, camera, frames, bodies, byKind) : 0;
    const missing = placing ? things.missing : 0;
    const late = worlds.late + (shot ? missing : Number(missing > 0));
    const error = worlds.error || (shot && things.failed ? 'Placement failed' : '');
    const finish = () => {
      if (shot) ground!.draw(out, shot.view);
      debugGeometry(out, frame, debug, tree ? { ...tree, cursor: null } : null, frames.scene.unitPc / 1000, !shot);
    };
    return { tree, stats, late, groundLate: worlds.late, error, count, visited: this.visited, patches: worlds.patches,
      galaxies: catalogue.count, ground, byKind, finish };
  }

  answer(data: BareRequest) {
    const start = performance.now();
    const { tree, stats, late, error, count, visited, patches, galaxies, finish } = this.select(data);
    finish();
    const transfer: ArrayBuffer[] = [], { out, stars } = this;
    const edits = out.take(transfer);
    const base = data.params ? stars.base.baseStars.slice() : undefined;
    const dynamic = (data.viewChanged && stats?.splatsChanged) || data.params ?
      stars.dynamic.slice(0, (stats?.dynamicPrimCount ?? 0) * RADIATIVE_SPLAT_3D_FLOATS) : undefined;
    if (base) transfer.push(base.buffer);
    if (dynamic) transfer.push(dynamic.buffer);
    const result: BareAnswer = { spaces: out.spaces, edits, stars: stats, tree, visited,
      structure: data.params && stars.data.structureCtx, base, dynamic, galaxies, patches,
      things: count, late, error, workerMs: performance.now() - start };
    return { result, transfer };
  }
}

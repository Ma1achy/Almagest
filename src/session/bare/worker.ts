import '../../makers/alien/ossar-code';
import { RADIATIVE_SPLAT_3D_FLOATS } from '../../makers/galaxy/types';
import type { BareAnswer, BareMessage, BareRequest } from '../../engine/bare-choice';
import type { BodyScene } from '../../engine/body/scene';
import { debugGeometry } from '../../engine/debug-overlay';
import { FlatBodies } from './bodies';
import type { News } from './parts';
import { FlatScene, Shape } from '../../engine/flat-scene';
import { FlatStars } from '../../engine/flat-stars';
import { FlatThings } from './things';
import { treePicture } from '../../engine/volume/scene-look';
import { treeBudget } from '../../engine/volume/tree-budget';

let out: FlatScene, stars: FlatStars, bodies: BodyScene | null = null;
let stats: BareAnswer['stars'], tree: BareAnswer['tree'];
let visited = 0, starCount = 0;
let catalogue: Float64Array = new Float64Array(0);
const worlds = new FlatBodies((page, map) => self.postMessage({ wake: true, news: { page, map } satisfies News } satisfies BareMessage));
const things = new FlatThings(() => self.postMessage({ wake: true } satisfies BareMessage));

self.onmessage = ({ data }: MessageEvent<BareRequest>) => {
  const start = performance.now();
  const { camera, debug, frames, params, empty } = data;
  if (data.font) out = new FlatScene(data.font);
  if (params) stars = new FlatStars(frames.scene, params, data.epoch);
  if (data.catalogue) catalogue = data.catalogue;
  if (data.bodies !== undefined) bodies = data.bodies;
  if (data.items) things.set(data.items);
  out.clear();
  const frame = out.space(frames.scene);
  const channel = debug.octreeChannel, cells = debug.showOctree && !empty;
  if (data.viewChanged) {
    if (empty) stars.folded();
    stats = empty ? undefined : stars.draw(out, frame, camera, cells && (channel === 'whole' || channel === 'stars'));
    starCount = out.marks.count;
    visited = empty ? 0 : stars.visited;
    tree = cells ? { ...treePicture(channel, stars.tree, stars.stars, treeBudget(stars.room, false, 0)),
      rootLevel: stars.tree.tree.roots[0]?.level ?? 0 } : undefined;
  } else out.marks.count = starCount;
  for (let i = 0; i < catalogue.length; i += 3) {
    out.mark(frame, catalogue[i]!, catalogue[i + 1]!, catalogue[i + 2]!, 0xff84d6ff, 4, 2, Shape.diamond);
  }
  worlds.draw(out, camera, frames, bodies);
  const count = things.draw(out, camera, frames, bodies);
  debugGeometry(out, frame, debug, tree ? { ...tree, cursor: null } : null, frames.scene.unitPc / 1000);
  const transfer: ArrayBuffer[] = [];
  const edits = out.groups.map(rows => {
    const edit = rows.take();
    if (edit) transfer.push(edit.spans.buffer, edit.data.buffer);
    return edit;
  });
  const base = params ? stars.base.baseStars.slice() : undefined;
  const dynamic = (data.viewChanged && stats?.splatsChanged) || params ? stars.dynamic.slice(0, (stats?.dynamicPrimCount ?? 0) * RADIATIVE_SPLAT_3D_FLOATS) : undefined;
  if (base) transfer.push(base.buffer);
  if (dynamic) transfer.push(dynamic.buffer);
  const result: BareAnswer = { spaces: out.spaces, edits, stars: stats, tree, visited,
    structure: params && stars.data.structureCtx, base, dynamic, galaxies: catalogue.length / 3, patches: worlds.patches,
    things: count, late: worlds.late + Number(things.late), error: worlds.error, workerMs: performance.now() - start };
  self.postMessage(result, { transfer });
};

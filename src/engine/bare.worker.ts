import '../makers/alien/ossar-code';
import { RADIATIVE_SPLAT_3D_FLOATS } from '../makers/galaxy/types';
import type { BareAnswer, BareMessage, BareRequest } from './bare-choice';
import type { BodyScene } from './body/scene';
import { debugGeometry } from './debug-overlay';
import { FlatBodies } from './flat-bodies';
import { FlatScene, Shape } from './flat-scene';
import { FlatStars } from './flat-stars';
import { FlatThings } from './flat-things';
import type { CellBounds } from './volume/flat-tree';
import type { VtDebugNode } from './volume/scene';

let out: FlatScene, stars: FlatStars, bodies: BodyScene | null = null;
let stats: BareAnswer['stars'], nodes: VtDebugNode[] | undefined, boxes: BareAnswer['boxes'];
let visited = 0, starCount = 0;
let bounds: CellBounds[] | undefined;
let catalogue: Float64Array = new Float64Array(0);
const worlds = new FlatBodies((page, map) => self.postMessage({ wake: true, page, map } satisfies BareMessage));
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
  const channel = debug.octreeChannel, whole = channel === 'whole', cellsOfStars = debug.showOctree && !empty && (whole || channel === 'stars');
  if (data.viewChanged) {
    if (empty) stars.folded();
    stats = empty ? undefined : stars.draw(out, frame, camera, cellsOfStars);
    starCount = out.marks.count;
    nodes = debug.showOctree && !empty && channel !== 'stars' ? [] : undefined;
    visited = empty ? 0 : stars.tree.select(camera, whole ? undefined : nodes);
    bounds = undefined;
    if (nodes && whole) ({ nodes, bounds } = stars.tree.whole());
    boxes = cellsOfStars ? stars.stars.getDebugOctreeBoxes() : undefined;
  } else out.marks.count = starCount;
  for (let i = 0; i < catalogue.length; i += 3) {
    out.mark(frame, catalogue[i]!, catalogue[i + 1]!, catalogue[i + 2]!, 0xff84d6ff, 4, 2, Shape.diamond);
  }
  const rootLevel = stars.tree.tree.roots[0]?.level ?? 0;
  worlds.draw(out, camera, frames, bodies);
  const count = things.draw(out, camera, frames, bodies);
  debugGeometry(out, frame, debug, { nodes: nodes ?? [], stars: boxes ?? [], bounds, rootLevel, cursor: null }, frames.scene.unitPc / 1000);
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
  const result: BareAnswer = { spaces: out.spaces, edits, stars: stats, boxes, nodes, rootLevel, visited,
    structure: params && stars.data.structureCtx, base, dynamic, galaxies: catalogue.length / 3, patches: worlds.patches,
    things: count, late: worlds.late + Number(things.late), error: worlds.error, workerMs: performance.now() - start };
  self.postMessage(result, { transfer });
};

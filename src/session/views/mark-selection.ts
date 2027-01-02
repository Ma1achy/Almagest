import type { MarkOverlay, MarkView } from '../../core/plugs/views';
import { anyVectorOverlayActive } from '../../engine/run/config/debug-overlay';
import { MarkCollection } from '../../engine/render/debug-picture/marks';
import type { FlatScene } from '../../engine/render/debug-picture/scene';
import type { BareRequest } from '../../engine/render/frame/choice';
import { pictureMode } from '../../engine/render/picture/mode';
import type { StarSelection } from '../../engine/render/star-life/level';
import type { TreePicture } from '../../engine/render/volume/scene/look';

const noMarks = new MarkCollection(false, []);
const allMarks = new MarkCollection(true, []);
const standalone = (marks: MarkView): MarkOverlay => ({ id: '', marks, strength: 1, through: false });

export const CAUSE_PANEL = 'cause-panel';

export function frameMarks({ debug, inquire, cause }: BareRequest) {
  const light = !!pictureMode(debug.system);
  const asked = light ? debug.overlays ?? [] : debug.markView ? [standalone(debug.markView)] : [];
  const axes = light && debug.showAxesAndDustBox && !asked.some(({ marks }) => marks.axes);
  const overlays = [...asked, ...axes ? [standalone({ axes: true })] : [],
    ...cause && (light || debug.markView) ? [{ id: CAUSE_PANEL, marks: { levels: [CAUSE_PANEL] }, strength: 1, through: true }] : []];
  const readsMarks = inquire?.of === 'what' || inquire?.of === 'galaxy' || inquire?.of === 'pixel';
  const all = !light && !debug.markView || !!readsMarks || !!debug.items;
  return overlays.length ? new MarkCollection(all, overlays) : all ? allMarks : noMarks;
}

type Geometry = typeof import('../../engine/render/views/debug/overlay.dev').debugGeometry;

export function vectorMarks(out: FlatScene, request: BareRequest, marks: MarkCollection, selection: StarSelection,
  geometry: Geometry, tree: TreePicture | undefined, legend: boolean) {
  const { debug, frames } = request;
  const scale = frames.scene.unitPc / 1000;
  const draw = (config: typeof debug, cells: TreePicture | undefined, key: boolean) =>
    geometry(out, out.space(frames.scene), config, cells ? { ...cells, cursor: null } : null, scale, key);
  out.markLayers = undefined;
  if (marks.all && anyVectorOverlayActive(debug)) draw(debug, tree, legend);
  for (const overlay of marks.rows) {
    const { channel, axes } = overlay.marks;
    if (!channel && !axes) continue;
    const before = out.groups.map(rows => rows.count);
    draw({ ...debug, showOctree: !!channel, showAxesAndDustBox: !!axes, octreeChannel: channel ?? debug.octreeChannel },
      channel ? selection.tree(channel) : undefined, false);
    marks.add(overlay, before, out.groups.map(rows => rows.count));
  }
}

import { picture, type DebugPicture } from './debug-picture';
import { viewByName } from './debug-views';
import { describeRow, marchPicture, marchWork } from './volume/march-view';
import type { RendererOwner } from './renderer-owner';

export interface Reading { image: DebugPicture; note: string; details?: unknown }

export function pointDemand(counts: Uint32Array, written: Uint32Array, dropped: boolean) {
  return Uint32Array.from(written, (n, i) => Math.max(0, counts[2 * i]! + counts[2 * i + 1]! - (dropped ? n : 0)));
}

export async function inspectView(renderer: RendererOwner, id: string, frame?: (id: string) => Promise<Reading>): Promise<Reading> {
  const view = viewByName(id);
  if (!view || view.mode !== undefined) throw new RangeError('Choose a snapshot from /view');
  id = view.id;
  if (id === 'passes' || id === 'writes') {
    if (!frame) throw new RangeError('A frame recorder is not in yet');
    return frame(id);
  }
  if (id === 'exposure') {
    if (!renderer.hasExposure) throw new RangeError('An exposure plan is not in yet');
    const [seconds, fNumber, luminance, iso, frames, black, white, stretch] = await renderer.readExposurePlan();
    const details = { seconds, fNumber, luminance, iso, frames, black, white, stretch };
    return { image: picture(id, 1, 1, Float64Array.of(seconds)), note: `${seconds} s · f/${fNumber} · ISO ${iso} · ${frames} frames`, details };
  }
  if (['balls', 'air', 'mist', 'bounces', 'part'].includes(id)) {
    const { width, height, values } = await renderer.inspectBody(id);
    return { image: picture(id, width, height, values), note: renderer.inspection.parts };
  }
  if (['length', 'turns', 'lens-steps', 'error', 'grid'].includes(id)) {
    const { pathView } = await import('./light/lens/path-view');
    return pathView(renderer, id);
  }
  if (id === 'corners' || id === 'triangles') {
    const { width, height, values, things } = await renderer.inspectSurface(id === 'corners');
    const top = things[0];
    if (!top) throw new RangeError('Surface draws are not in yet');
    return { image: picture(id, width, height, values), note: top.key + ' · ' + top.corners + ' corners', details: things };
  }
  if (id === 'points' || id === 'dropped') {
    const t = await renderer.readTileDiagnostics();
    if (!t.tilesX || !t.tilesY) throw new RangeError('Point lists are not in yet for this view');
    const values = pointDemand(t.counts, t.written, id === 'dropped');
    return { image: picture(id, t.tilesX, t.tilesY, values), note: t.requestedPairs + ' requests, ' + t.rejectedPairs + ' dropped' };
  }
  let stale: Uint8Array | undefined;
  if (id === 'reuse' || id === 'age' || id === 'motion' || id === 'faults') {
    const { at, width, height } = await renderer.raySources();
    const values = new Float64Array(width * height);
    stale = new Uint8Array(values.length);
    let any = false;
    for (let i = 0; i < values.length; i++) {
      const r = at(i % width, Math.floor(i / width));
      values[i] = id === 'reuse' ? r.source : id === 'motion' ? r.motionPx : r.age;
      stale[i] = +r.stale;
      any ||= Number.isFinite(values[i]);
    }
    if (!any && id !== 'faults') throw new RangeError(view.label + ' is not in yet for this view');
    if (id !== 'faults') return { image: picture(id, width, height, values), note: 'Current store' };
  }
  const rays = await renderer.inspectMarch({ timing: id === 'time' });
  const work = marchWork(rays), top = work.busiest;
  const note = work.slowest ? describeRow(work.slowest) : top ?
    `Most steps at ${top.x},${top.y} · ${top.steps} · ${top.kernel} · ${top.why} ${top.cause ?? ''}` : 'No rays';
  return { image: marchPicture(rays, id, work, stale), note: 'Phase 0 · ' + note, details: work };
}

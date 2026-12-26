import type { FrameRetention } from '../../engine/gpu/frame-retention';

type Snapshot = ReturnType<FrameRetention['inspect']>;
const names = {
  tiles: ['observer', 'optics', 'points', 'field stars', 'members', 'near groups', 'near list', 'flows', 'table', 'lines', 'bend',
    'pyramid', 'telescope', 'layers', 'slots', 'clear', 'cull pipeline', 'cull', 'prefix', 'scatter', 'short sort', 'sort', 'dust emission'],
  fields: ['observer', 'sky', 'field', 'local', 'cone', 'mean', 'tile field', 'field tests', 'field knots', 'sky cells'],
  layer: ['scene', 'clock', 'parts', 'shadows', 'land', 'gas', 'light', 'distance', 'transmission', 'edits', 'index', 'items', 'item light', 'item distance', 'item transmission'],
  front: ['observer', 'march', 'volume', 'clips', 'body front', 'dust emission', 'raster'],
};

export function reuseBetween(before: Snapshot, after: Snapshot) {
  const parts = (Object.keys(names) as (keyof typeof names)[]).map(part => {
    const old = before.inputs[part], current = after.inputs[part], reused = after[part];
    const reasons: string[] = [];
    if (!reused) {
      if (!current) reasons.push('Not retained');
      else if (!old) reasons.push('No retained inputs');
      else current.forEach((v, i) => { if (!Object.is(v, old[i])) reasons.push(names[part][i] ?? 'Input ' + i); });
      if (part === 'tiles' && after.lod) reasons.push('Detail changed');
      if (part === 'front' && !after.layer) reasons.push('Layer changed');
      if (part === 'front' && !after.tiles) reasons.push('Tiles changed');
      if (!reasons.length) reasons.push('Reason not in yet');
    }
    return { part, reused, reasons };
  });
  return { parts, marched: after.marched, deposited: after.deposited };
}

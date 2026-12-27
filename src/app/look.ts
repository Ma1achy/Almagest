import { broken } from '../core/result';
import { Engine } from '../ui/engine';
import { isSnapshot, viewByName } from '../engine/debug-views';
import { selectedView } from '../engine/view-choice';
import { environmentOf } from '../ui/commands';
import { readingOf, snapshot } from '../ui/commands-inspect';
import type { Digicam } from '../ui/digicam';
import { paintView } from '../ui/view-picture';
import { drawnOverlay, layOver } from './debug-overlay';

export function levelCounts(cells: Iterable<{ level: number; missing?: boolean }>) {
  const levels: Record<number, { count: number; missing: number }> = {};
  let count = 0;
  for (const { level, missing } of cells) {
    const row = levels[level] ??= { count: 0, missing: 0 };
    row.count++;
    row.missing += Number(!!missing);
    count++;
  }
  return { cells: count, levels };
}

/** The chosen view as a picture taken now has it: laid over the photograph where a canvas is given, and its numbers. */
export async function layView(m: Digicam, over?: CanvasRenderingContext2D) {
  const e = m.engine;
  if (!(e instanceof Engine)) return broken("The debug view needs the page engine");
  const s = e.session, view = viewByName(selectedView(s))!;
  const painted = document.getElementById('view-picture') as HTMLCanvasElement, lines = document.getElementById('debug-overlay') as HTMLCanvasElement;
  const lay = (canvas: HTMLCanvasElement) => { over?.drawImage(canvas, 0, 0, over.canvas.width, over.canvas.height); };
  let numbers: unknown;
  if (isSnapshot(view)) {
    await snapshot(e, environmentOf(m), view.id, false);
    const { note, details, image: { max, scale } } = readingOf(e)!;
    numbers = { note, max, scale, details };
    lay(painted);
  } else if (view.live) {
    numbers = await paintView(e, painted, fill => layOver(lines, s, () => null, fill));
    lay(view.flat ? lines : painted);
  } else if (view.channel) {
    const tree = s.renderer.getDebugOctree(view.channel);
    if (!tree) throw Error('Cells are not in yet');
    numbers = levelCounts(tree.nodes);
    if (over && !s.renderer.bare) {
      await drawnOverlay(lines, s, () => ({ ...tree, cursor: null }));
      lay(lines);
    }
  } else if (view.id === 'photometric') numbers = { bandWavelengthsUm: s.obs.bandWavelengthsUm };
  return { view: view.id, colours: view.scale, numbers };
}

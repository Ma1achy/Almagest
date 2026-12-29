import { WebTree } from '../engine/web-tree';
import { Namer } from '../names/name';
import { eyesAhead } from '../session/flight-ahead';
import { flightFrame } from '../session/flight-frame';
import { flightField } from '../session/flight-fields';
import { flightLabel, type Times } from '../session/flight-label';
import { cellBounds, loadWeb, webMarks, type Delivery, type Preparation } from '../session/flight-load';
import { webCentreMpc } from '../session/flight-web';
import { destination, universeFlight, type Route, type RouteStars } from '../session/universe-flight';
import { placeOf, type Sky } from '../universe/catalogue';

export async function prepareFlight(sky: Sky, width: number, height: number, fps: number, worker: string,
  nowMs: () => number, out?: Parameters<typeof webMarks>[0],
  progress?: (event: Preparation | Delivery) => void) {
  if (typeof document !== 'undefined') throw Error('Prepare the web in a worker');
  let before = nowMs();
  const preparation: Preparation[] = [];
  const { route: goal, stars } = await destination(sky, part => {
    const end = nowMs();
    const event = { part, worker, madeMs: end - before };
    preparation.push(event);
    progress?.(event);
    before = end;
  });
  const webTree = new WebTree(placeOf(webCentreMpc).cell);
  const cells = loadWeb(sky, worker, nowMs, (cell, rows) => {
    webTree.addTile(cell, rows);
    if (out) webMarks(out, goal.root, rows);
    progress?.(cell);
  });
  webTree.ensureBuilt();
  return flightFrames(sky, goal, stars, width, height, fps, cells, preparation, webTree);
}

export function flightFrames(sky: Sky, goal: Route, stars: RouteStars, width: number, height: number, fps: number,
  loads: readonly Delivery[], preparation: readonly Preparation[], webTree: WebTree) {
  if (sky.web.seed !== goal.seed) throw Error('Use the catalogue that supplied the flight');
  const path = universeFlight(goal, fps), opening = path.legs[0]!;
  const firstCell = opening.last / opening.views.length;
  const loaded = (frame: number) => Math.ceil(loads.length * Math.max(0, Math.min(1,
    (frame - firstCell + 1) / (opening.last - firstCell))));
  const cells = loads.map(key => ({ ...cellBounds(key), place: goal.root }));
  const namer = new Namer(sky, goal.seed), names = new Map<string, string | undefined>();
  const levels: Record<number, number> = {};
  const webSpace = { frame: goal.root, cell: placeOf(webCentreMpc).cell };
  let counted = 0;
  return {
    last: path.totalFrames, route: goal, sky, webTree, webSpace,
    ahead: eyesAhead(index => flightFrame(goal, path.step(index), width, height), fps),
    frame(index: number, times?: Times) {
      const step = path.step(index);
      const made = preparation[Math.floor(preparation.length * step.frame / firstCell)];
      const count = loaded(step.frame);
      const loading = loads[count - 1];
      const field = flightField(sky, stars, step);
      const label = flightLabel(goal.seed, step, field, loading, times, made);
      if (label.address && !names.has(label.address)) names.set(label.address, namer.name(step.target!, step.visit?.system)?.name);
      if (count < counted) { counted = 0; for (const level in levels) delete levels[level]; }
      while (counted < count) {
        const { level } = loads[counted++]!;
        levels[level] = (levels[level] ?? 0) + 1;
      }
      const row = { ...label, name: label.address && names.get(label.address), cells: count, galaxies: loading?.total ?? 0 };
      const boxes = step.view === 'tree levels' || step.view === 'web cells' ? cells.slice(0, count) : undefined;
      return { ...flightFrame(goal, step, width, height), row, field, boxes, webLevels: { ...levels }, galaxies: row.galaxies,
        deliveries: step.stage === 'load' && count ? loads.slice(loaded(step.frame - 1), count) : undefined };
    },
  };
}

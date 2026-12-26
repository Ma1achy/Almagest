import { cameraFocalPx } from '../core/camera';
import { ERROR_PX } from '../engine/choose';
import { layerDepth } from '../engine/level-depth';
import { things, type LevelView } from '../engine/debug-views';
import { liveView, whenLeft } from '../engine/view-choice';
import { thingMarks } from '../engine/surface/levels';
import { groundMarks } from '../kinds/planet/land/levels';
import { galaxyScale } from '../makers/galaxy/scene/units';
import { bodyMarks } from '../session/body-levels';
import { CatalogueView } from '../session/catalogue-view';
import type { RendererSession } from '../session/renderer-session';
import { levelView, type LevelFrame } from '../session/level-views';
import { starMarks, volumeMarks } from '../session/space-levels';
import { drawnFlat, type Fill } from './flat-canvas';
import { levelRows, paintLevels } from './level-picture';

type Session = Pick<RendererSession, 'universe' | 'camera' | 'params' | 'renderer' | 'flightFrames'>;
export function watchCatalogue({ universe: u }: Pick<Session, 'universe'>, magnitude?: number) {
  if (!u?.ready) throw Error('Open the catalogue sky before asking for its levels');
  const watch = new CatalogueView(u.stage.key, magnitude, u.seed);
  u.watch = watch;
  return watch;
}

export function readLevels(session: Session, name: string): LevelFrame {
  const view = levelView(name), { params } = session;
  const renderer = session.renderer.current, { items, body } = renderer, u = session.universe;
  const camera = renderer.previousCamera ?? session.camera, { width, height } = camera;
  const { marks, covers } = body.frame ? bodyMarks(view, body.frame, body) : { marks: [], covers: [] };
  const frame: LevelFrame = { name: view, width, height, marks, covers };
  if (view === 'universe' || view === 'galaxies') {
    if (!(u?.watch instanceof CatalogueView)) throw Error('Call watchCatalogue before the frame');
    frame.catalogue = u.watch.read(u);
    frame.marks = frame.catalogue.galaxies;
    if (u.empty) frame.covers = [];
    else if (view === 'universe') frame.marks = [...frame.marks, ...starMarks(renderer, camera, galaxyScale(params)), ...covers];
  } else if (view === 'stars') frame.marks = u?.empty ? [] : [...starMarks(renderer, camera, galaxyScale(params)), ...marks];
  else if (view === 'volume' || view === 'march') {
    const scene = renderer.dustVolume.vt?.scene;
    frame.marks = scene ? volumeMarks(renderer, camera, galaxyScale(params), view === 'march', scene.maxLevel) : [];
  }
  else if (view === 'ground') frame.marks = groundMarks(body.land);
  else if (things.some(t => t === view) && items.on) {
    frame.marks = thingMarks({ width, height, focal: cameraFocalPx(camera) }, view, items.draws.slice(0, items.state.drawn),
      items.points.drawn?.slice(0, items.state.points) ?? [], ERROR_PX * items.detail.used!);
  }
  return frame;
}

export async function levelFrame(session: Session, name: string, march?: LevelFrame['march']) {
  const frame = readLevels(session, name);
  if (march) frame.march = march;
  const { items, body } = session.renderer.current;
  if (body.frame && (frame.catalogue || frame.marks.some(m => m.label))) {
    frame.depth = await layerDepth(session.renderer.device!, items.layer.dist);
  }
  return frame;
}
const drawing = (session: Session, frame: LevelFrame): Fill => out => paintLevels(out, frame, session.camera.width);

/** The view on a canvas of its own: read it before anything else is waited for. */
export async function showLevels(session: Session, name: string, canvas: HTMLCanvasElement, march?: LevelFrame['march']) {
  const frame = await levelFrame(session, name, march);
  await drawnFlat(canvas, session.renderer.device!, session, drawing(session, frame));
  return frame;
}

/** The view as the page shows it: what it needs is switched on here and off again when another view is chosen. */
export async function showChosen(session: RendererSession, name: LevelView, lay: (fill: Fill) => Promise<void>) {
  const { universe: u } = session;
  if (name === 'universe' || name === 'galaxies') {
    if (!(u?.watch instanceof CatalogueView)) {
      watchCatalogue(session);
      whenLeft(session, () => { u!.watch = undefined; });
    }
    if (u!.pending || !(u!.watch as CatalogueView).ready) return { waiting: true };
  }
  const frame = await levelFrame(session, name), { marks, catalogue } = frame;
  if (liveView(session)?.levels === name) await lay(drawing(session, frame));
  return { marks: marks.length, rows: levelRows(marks), forms: catalogue?.counts, cells: catalogue?.levels };
}

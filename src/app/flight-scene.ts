import { UNIVERSE_CELL_PC, type Vec3 } from '../core/frames';
import { TURN_ROOM } from '../engine/bare-choice';
import { flatBox } from '../engine/flat-cells';
import { SCREEN, type BitmapFont, type FlatSpace } from '../engine/flat-scene';
import { heatColour, planetColour } from '../engine/level-system';
import { chooseFields } from '../search/field-list';
import { fieldService } from '../search/field-service';
import { fieldAsker, type AskField } from '../session/bare/field-ask';
import { FieldViews } from '../session/bare/field-view';
import { FlatBodies } from '../session/bare/bodies';
import { hasWorkers, work } from '../engine/work';
import { OpenGalaxies } from '../session/bare/galaxies';
import { OpenUniverse } from '../session/bare/universe';
import { pageMaker } from '../kinds/planet/land/page-maker';
import { SIDE } from '../session/bare/ground';
import { supplyKinds } from '../session/bare/kind-crew';
import { BareSelection } from '../session/bare/selection';
import { CROWN, LEAF, WOOD } from '../session/bare/skeletons';
import { FlatThings } from '../session/bare/things';
import { OpenWorlds } from '../session/plug/worlds';
import { makeDefaultDebugConfig } from '../session/defaults';
import { flightOverlay } from '../session/flight-label';
import { mpcOf } from '../universe/catalogue';
import type { flightFrames } from './flight-frames';
import { forms, webColour } from '../session/flight-marks';
import { flightPanel, type Reading } from './flight-panel';
import { FlightWait } from './flight-wait';

/** For galaxies between two pictures of a live flight, ms. */
const MAKE_MS = 4;
const FILM_FIELDS: Record<string, string> = { height: 'ground.height', warmth: 'ground.surfaceWarmth', rain: 'ground.rain', matter: 'ground.matter' };

function asker(): AskField {
  if (hasWorkers()) return fieldAsker();
  const service = fieldService();
  return async request => service(request);
}

type Film = ReturnType<typeof flightFrames>;
type Shot = ReturnType<Film['frame']>;
export type FlightRow = ReturnType<typeof counts>;

function counts(shot: Shot, selected: ReturnType<BareSelection['select']>, patchesByLevel: Record<number, number>, stars: number) {
  const { byKind, tree, patches, late, count, web } = selected;
  const { row, deliveries } = shot;
  const cellsByLevel: Record<number, number> = { ...web.levels };
  for (const { level } of tree?.nodes ?? []) cellsByLevel[level] = (cellsByLevel[level] ?? 0) + 1;
  const { galaxies, standsFor } = selected;
  return { ...row, address: row.address ?? null, deliveries, galaxies, standsFor, stars, cellsByLevel,
    cells: Object.values(cellsByLevel).reduce((sum, n) => sum + n, 0), patches, patchesByLevel,
    things: count, byKind: Object.fromEntries(byKind!), late };
}

export class FlightScene {
  private readonly selection;
  private readonly universe;
  private readonly galaxies;
  private previous?: Shot;
  private readonly views: FieldViews;
  private readonly wait = new FlightWait();
  private webEdges = 0;
  private readonly seen = new Set<string>();

  /** `live`: the page draws on with what it has, so nothing is waited for, and the choice reaches beyond the picture's edges. */
  constructor(private readonly film: Film, private readonly web: FlatSpace, private readonly font: BitmapFont, private readonly live = false) {
    const { wake } = this.wait;
    supplyKinds();
    if (hasWorkers()) work().open();
    this.views = new FieldViews(work, asker(), wake, true);
    const galaxies = this.galaxies = new OpenGalaxies(film.sky, film.route.root, work(), wake);
    this.universe = new OpenUniverse({ tree: film.webTree, space: web, sent: new Set() }, galaxies);
    this.selection = new BareSelection(new FlatBodies(wake, () => pageMaker(SIDE)), new OpenWorlds({ things: new FlatThings(work(), wake) }), this.views, this.universe);
  }

  private told = '';

  get out() { return this.selection.out; }

  async move(index: number, previous?: Reading) {
    const shot = this.film.frame(index);
    const { camera, frames, bodies, starCells, things, field, boxes } = shot;
    const { view } = shot.row;
    const debug = { ...makeDefaultDebugConfig(), fields: FILM_FIELDS[view] ? chooseFields(FILM_FIELDS[view]) : undefined, showAxesAndDustBox: false, showOctree: starCells,
      octreeChannel: starCells ? 'whole' : 'dust' } as const;
    const request = { address: shot.galaxyKey ?? 'web', seed: shot.row.seed, time: bodies?.time ?? 0n, camera, frames, bodies: bodies ?? null,
      font: this.previous ? undefined : this.font, viewChanged: true, debug,
      ...this.live ? { room: TURN_ROOM, ahead: this.film.ahead(index) } : { room: 0 } };
    const { universe, galaxies } = this, mode = { view, things };
    universe.deliveries = shot.row.cells;
    // A film waits for every galaxy that is open in it. Live there is time for one between two pictures.
    const pick = (asked: typeof request) => {
      let picked = this.selection.select(asked, mode);
      if (this.live) galaxies.make(MAKE_MS);
      else while (galaxies.make(Infinity)) picked = this.selection.select({ ...asked, font: undefined }, mode);
      return picked;
    };
    let selected = pick(request);
    if (selected.late && !this.live) {
      const repeat = { ...request, font: undefined, viewChanged: false };
      selected = await this.wait.settle(selected, () => pick(repeat));
    }
    if (selected.error) {
      if (!this.live) throw Error(selected.error);
      if (selected.error !== this.told) console.warn(this.told = selected.error);
    }
    if (!this.live) for (this.views.ask(this.out); this.views.waiting; this.views.ask(this.out)) {
      await this.wait.next();
      selected = pick({ ...request, font: undefined, viewChanged: false });
    }
    selected.finish();
    const out = this.out, row = counts(shot, selected, this.selection.ground!.levels, this.selection.starCount);
    if (boxes) {
      const space = out.space(this.web.frame);
      let first = this.previous?.boxes?.length ?? 0;
      if (boxes.length < first) { first = 0; this.seen.clear(); }
      if (first) out.lines.count = this.webEdges;
      for (let i = first; i < boxes.length; i++) {
        const { lo, edge, level } = boxes[i]!;
        flatBox(out, space, lo, [lo[0]+edge, lo[1]+edge, lo[2]+edge], webColour(level), false, this.seen);
      }
      this.webEdges = out.lines.count;
    } else if (this.seen.size) this.seen.clear();
    if (view === 'seed') {
      const route = this.film.route.web;
      const pc = (p: Vec3) => p.map((x, i) => (x - this.web.cell[i]!) * UNIVERSE_CELL_PC) as Vec3;
      for (const stretch of [route.filament, route.voidPath])
        out.line(0, pc(stretch.startMpc), pc(stretch.endMpc), 0xff86dfff);
      for (const stop of [route.cluster, route.group.galaxy])
        out.mark(0, ...pc(mpcOf(stop.place)), 0xffaff99a, 6);
    }
    flightOverlay(out, SCREEN, [], field, bodies?.frame);
    const key = view === 'galaxy forms' ? [...forms] : this.views.lines.flat()
      .map(({ text, colour }) => ({ label: text, colour: colour ?? 0xfff7f3eb }));
    if (view === 'orbits' || view === 'zones') {
      const sun = bodies?.spheres.find(s => s.albedo === undefined);
      if (sun) key.push({ label: 'Sun', colour: heatColour(sun.temperatureK) });
      key.push({ label: 'Planets and moons', colour: planetColour });
    }
    if (view === 'where things stand') key.push(...WOOD, LEAF, CROWN);
    flightPanel(out, camera, row, key, previous);
    this.previous = shot;
    return { camera, frames: { scene: frames.scene, known: frames.known }, row, web: selected.web.update, chosenWeb: selected.web.chosenCells };
  }
}

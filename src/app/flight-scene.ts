import { UNIVERSE_CELL_PC, type Vec3 } from '../core/frames';
import { TURN_ROOM } from '../engine/bare-choice';
import { flatBox } from '../engine/flat-cells';
import { SCREEN, type BitmapFont, type FlatSpace } from '../engine/flat-scene';
import { heatColour, planetColour } from '../engine/level-system';
import { FlatBodies } from '../session/bare/bodies';
import { hasWorkers, work } from '../engine/work';
import { pageMaker } from '../kinds/planet/land/page-maker';
import { SIDE } from '../session/bare/ground';
import { supplyKinds } from '../session/bare/kind-crew';
import { BareSelection } from '../session/bare/selection';
import { CROWN, LEAF, WOOD } from '../session/bare/skeletons';
import { FlatThings } from '../session/bare/things';
import { makeDefaultDebugConfig } from '../session/defaults';
import { flightOverlay } from '../session/flight-label';
import { mpcOf } from '../universe/catalogue';
import type { flightFrames } from './flight-frames';
import { forms, webColour } from './flight-marks';
import { flightPanel, type Reading } from './flight-panel';
import { FlightWait } from './flight-wait';

type Film = ReturnType<typeof flightFrames>;
type Shot = ReturnType<Film['frame']>;
export type FlightRow = ReturnType<typeof counts>;

const showsWeb = (shot: Shot) => !shot.galaxy || shot.row.view === 'galaxy forms' || shot.row.stage === 'leaving galaxy A';

function counts(shot: Shot, selected: ReturnType<BareSelection['select']>, stars: number, hasTree: boolean) {
  const { ground, byKind, tree, patches, late, count, web } = selected;
  const { row, webLevels, deliveries } = shot;
  const activeWeb = showsWeb(shot);
  const cellsByLevel: Record<number, number> = shot.galaxy ? {} : hasTree ? { ...web.levels } : webLevels;
  for (const { level } of tree?.nodes ?? []) cellsByLevel[level] = (cellsByLevel[level] ?? 0) + 1;
  const galaxies = activeWeb ? (hasTree ? selected.galaxies : shot.galaxies) : 0;
  const standsFor = activeWeb ? (hasTree ? selected.standsFor : shot.galaxies) : 0;
  return { ...row, address: row.address ?? null, deliveries, galaxies, standsFor, stars, cellsByLevel,
    cells: Object.values(cellsByLevel).reduce((sum, n) => sum + n, 0), patches, patchesByLevel: ground!.levels,
    things: count, byKind: Object.fromEntries(byKind!), late };
}

export class FlightScene {
  private readonly selection;
  private previous?: Shot;
  private epoch = 0;
  private readonly wait = new FlightWait();
  private webEdges = 0;
  private readonly seen = new Set<string>();
  private readonly webSent = new Set<number>();

  /** `live`: the page draws on with what it has, so nothing is waited for, and the choice reaches beyond the picture's edges. */
  constructor(private readonly film: Film, private readonly web: FlatSpace, private readonly font: BitmapFont, private readonly live = false) {
    const { wake } = this.wait;
    supplyKinds();
    if (hasWorkers()) work().open();
    this.selection = new BareSelection(new FlatBodies(wake, () => pageMaker(SIDE)), new FlatThings(work(), wake));
    if (live) for (const { frame, params } of [film.route.first, film.route.disc]) this.selection.prepare(frame, params);
  }

  private told = '';

  get out() { return this.selection.out; }

  async move(index: number, previous?: Reading) {
    const shot = this.film.frame(index);
    const { camera, frames, bodies, starCells, galaxy, things, field, boxes } = shot;
    const { view } = shot.row;
    const changed = galaxy && galaxy !== this.previous?.galaxy;
    if (changed) this.epoch++;
    const debug = { ...makeDefaultDebugConfig(), showAxesAndDustBox: false, showOctree: starCells,
      octreeChannel: starCells ? 'whole' : 'dust' } as const;
    const request = { address: shot.row.address ?? 'web', time: bodies?.time ?? 0n, camera, frames, bodies: bodies ?? null, params: changed ? galaxy : undefined,
      font: this.previous ? undefined : this.font, epoch: this.epoch, viewChanged: true, empty: !galaxy, debug,
      ...this.live ? { room: TURN_ROOM, ahead: this.film.ahead(index) } : { room: 0 } };
    const { webTree } = this.film;
    const mode = {
      view, things, web: this.web,
      webTree,
      webSent: webTree ? this.webSent : undefined,
      webDeliveries: showsWeb(shot) ? shot.row.cells : 0,
    };
    let selected = this.selection.select(request, mode);
    if (selected.late && !this.live) {
      const repeat = { ...request, params: undefined, font: undefined, viewChanged: false };
      selected = await this.wait.settle(selected, () => this.selection.select(repeat, mode));
    }
    if (selected.error) {
      if (!this.live) throw Error(selected.error);
      if (selected.error !== this.told) console.warn(this.told = selected.error);
    }
    selected.finish();
    const out = this.out, row = counts(shot, selected, this.selection.starCount, !!webTree);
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
    const key = view === 'galaxy forms' ? forms : selected.ground!.key;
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

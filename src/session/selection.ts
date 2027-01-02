import { cameraViewKey } from '../engine/render/camera/flight/state';
import { HomeMoves } from './inquiry/survey/homes';
import { timeLimitWords, type DarkTime } from '../universe/time/limit-words';
import { sayFault } from '../universe/address/faces';
import type { ForecastRequest } from '../engine/run/level/forecast';
import { ARRIVES_S, Passing } from '../engine/run/level/passing';
import type { WorkPort } from '../engine/run/memory/port';
import { connectWork, existingWork } from '../engine/run/jobs/index';
import { profileMs } from '../core/tape/profile';
import { STELLAR_POINT_FLOATS } from '../makers/cosmos/galaxy/types';
import { piecePart } from '../core/tape/pieces';
import { pieceTold } from '../engine/render/level/choice';
import type { BareAnswer, BareRequest, ChangeMark } from '../engine/render/frame/choice';
import type { SystemView } from '../engine/render/level/system';
import type { BodyScene } from '../engine/simulate/worlds/scene';
import { FlatScene } from '../engine/render/debug-picture/scene';
import { roomForHeldRows } from '../engine/render/debug-picture/rows/places';
import { settledNews } from '../engine/render/picture/volume-shelf';
import { FlatStars } from '../engine/render/debug-picture/points/stars';
import { StarSelection } from '../engine/render/star-life/level';
import { emptyWebSelection } from '../engine/render/level/web';
import { ownerBytes } from '../engine/run/memory/owner-bytes';
import { makeFrame } from '../engine/render/frame/world';
import type { FlatBodies } from './bodies';
import { drawCausePanel } from './inquiry/cause-panel';
import type { FieldViews } from './field/view';
import { worldLevels, type BareShot } from './levels';
import type { OpenUniverse } from './world';
import type { ByKind } from '../engine/render/level/open-world';
import { CAUSE_PANEL, frameMarks, vectorMarks } from './views/mark-selection';
import { GLYPHS } from '../engine/render/glyphs/dots';
import type { OpenWorlds } from './plug/worlds';

// source: the ground's room of 3,072 patches (ground.ts), and as many cells of stars, balls and rings beside them
const LIMITS = { errorPx: 1, budget: 8192 };
const UNLIT = { roots: [], levels: {} };

export class BareSelection {
  overlay?: typeof import('../engine/render/views/debug/overlay.dev').debugGeometry;
  out = new FlatScene();
  private selection = new StarSelection();
  readonly scenes = new Map<string, SystemView>();
  private readonly supplied = new Map<string, BodyScene>();
  private focus?: string;
  private changeMarks: readonly ChangeMark[] = [];
  previous?: BareAnswer;
  // source: OURS, pieces of the worker that makes every picture that took longer than this hold the picture up
  readonly longPieces = new Map<string, { times: number; mostMs: number }>();
  private selectionId = 0;
  private readonly passing = new Passing();
  readonly homes = new HomeMoves();
  private told?: FlatStars;

  constructor(public ground: FlatBodies | undefined, public worlds: OpenWorlds | undefined, public views: FieldViews | undefined, readonly around: OpenUniverse) {}

  get scene(): BodyScene | null { return this.focus ? this.supplied.get(this.focus) ?? null : null; }
  about(key: string) { return this.worlds?.about(key); }
  get reading() { return this.previous?.reading; }
  get underWay() { return this.around.passing || !!this.ground?.passing; }
  get starCount() { return this.selection.marks; }

  memory(crew?: unknown) {
    const { out, around, scenes, ground, worlds, previous } = this;
    return ownerBytes({ workerRows: out, universe: around.held, bodies: [scenes, this.supplied], workerMaps: ground?.maps, ground, crew, things: undefined, ...worlds?.held, selection: previous });
  }

  select(data: BareRequest & ForecastRequest, shot?: BareShot, coarse = false, timeFault?: DarkTime) {
    const { camera, debug, frames, address, time } = data, passing = data.nowS === undefined ? undefined : this.passing.frame(data.nowS, cameraViewKey(camera));
    data = { ...data, passing };
    this.homes.see(address);
    if (data.afresh) {
      this.out = new FlatScene(GLYPHS);
      this.around.resetLight();
      this.told = undefined;
      if (this.previous) for (const held of this.around.held) {
        if (held && 'sent' in held && held.sent && 'tree' in held) held.tree.noteSent(held.sent, 0, 0, true);
      }
    }
    this.out.litStars = !!data.litStars;
    const marks = this.out.markCollection = frameMarks(data);
    this.scenes.clear();
    for (const [id, scene] of this.supplied) {
      if (scene.time !== time && id !== this.focus || !frames.known.some(frame => frame.id === id)) this.supplied.delete(id);
    }
    if (data.bodies !== undefined) {
      this.focus = data.bodies?.frame.id;
      if (data.bodies) this.supplied.set(data.bodies.frame.id, data.bodies);
    }
    if (data.ahead && this.supplied.size) {
      data = { ...data, ahead: data.ahead.flatMap(view => view.bodies ? [view] :
        Array.from(this.supplied.values(), bodies => ({ ...view, bodies }))) };
    }
    if (data.changeMarks !== undefined) this.changeMarks = data.changeMarks;
    const { out, around, scene: bodies, ground, worlds, views } = this, selection = this.selection = new StarSelection();
    if (timeFault) {
      this.told = undefined;
      const reading = makeFrame(UNLIT, data, LIMITS, out);
      const error = timeLimitWords(timeFault);
      reading.faults.push(error);
      const web = emptyWebSelection();
      web.update = { drawn: new Uint32Array(0) };
      return { reading, tree: undefined, stats: undefined, visited: 0, open: selection.open, late: 0, groundLate: 0, error,
        count: 0, patches: 0, galaxies: 0, standsFor: 0, web, byKind: undefined, finish() {} };
    }
    const beginMs = profileMs();
    this.worlds?.begin(data);
    around.begin(data);
    const begunMs = profileMs();
    const byKind: ByKind | undefined = shot && new Map(), web = emptyWebSelection();
    web.catalogue = marks.all || marks.rows.some(({ marks }) => marks.catalogue);
    views?.begin(data);
    const made = worldLevels(data, { around, selection, webSelection: web, bodies, scenes: this.scenes, supplied: this.supplied, ground, worlds, patches: views?.patches, changeMarks: this.changeMarks }, shot && { ...shot, byKind: byKind! });
    const world = views?.hang(made) ?? made;
    ground?.begin(data.ahead, passing, data.frameMs, data.volumeBytes, out.reliefPlaces, data.othersBytes, data.freeRowsBytes, data.takesBytes);
    this.rowsBytes = ground?.rowsBytes;
    const reading = makeFrame(world, { seed: data.seed, passing: coarse ? undefined : passing, address, time, camera, frames }, coarse ? { ...LIMITS, errorPx: Infinity } : LIMITS, out, data.picture || data.look || debug.items || marks.rows.some(({ marks }) => marks.world));
    pieceTold(reading, 'picture begun', beginMs - begunMs + profileMs());
    const choiceMs = profileMs();
    ground?.end(this.scenes.values(), reading.eye.at, data.depthBar, data.search, reading.eye.focalPx);
    pieceTold(reading, 'ground ahead', choiceMs);
    if (ground) { reading.faults.push(...ground.faults); reading.feet = ground.feet; reading.opened = ground.opened; reading.raised = ground.raised; }
    if (worlds) { reading.late.push(...worlds.late); reading.faults.push(...worlds.faults); reading.leftOut = worlds.leftOut; }
    const { widest, visited } = selection, { tree, stats } = widest ?? {};
    reading.late.push(...around.late);
    reading.coming = around.coming ?? 0;
    reading.faults.push(...around.faults);
    if (ground?.sheets) for (let i = 1; i <= ground.sheets; i++) reading.late.push('ground detail ' + i);
    else if (ground?.refining) reading.late.push('ground detail');
    if (ground?.passing) { reading.late.push('ground passing to finer'); passing?.until(passing.nowS + ARRIVES_S); }
    if (ground?.loading) reading.late.push('globes');
    if (ground?.arriving) reading.late.push('ground that comes');
    for (const address of ground?.balls ?? []) reading.late.push('ground ' + address);
    for (const address of ground?.lacking ?? []) reading.late.push('ground pages of ' + address);
    const finish = () => {
      out.markLayers = marks.layersAt('');
      views?.draw(out);
      worlds?.draw(out, data, reading);
      if (data.cause) {
        out.markLayers = marks.layersAt(CAUSE_PANEL);
        const before = out.groups.map(rows => rows.count);
        drawCausePanel(out, camera, data.cause);
        marks.keep(CAUSE_PANEL, before, out.groups.map(rows => rows.count));
      }
      if (this.overlay) vectorMarks(out, data, marks, selection, this.overlay, tree, !shot);
      if (web.catalogue) web.finish?.();
      reading.bytes = out.soil.bytes + out.groups.reduce((sum, rows) => sum + rows.bytes, 0);
    };
    return { reading, tree, stats, visited, open: selection.open, late: reading.late.length, groundLate: ground?.late ?? 0, error: reading.faults.join('\n'),
      count: worlds?.count ?? 0, patches: ground?.patches ?? 0, galaxies: web.drawnMarks, standsFor: web.standsFor, web,
      byKind, finish };
  }

  private stands(data: BareRequest, last: BareAnswer) {
    return !(this.underWay || last.coarse || data.picture && !last.reading.made || last.error && !this.worlds?.onlyThrew(last.error) || last.late || data.afresh || data.systemRecords || this.worlds?.news(data) || data.viewChanged ||
      data.items || data.changeMarks !== undefined || data.wake || data.look || data.bodies !== undefined) &&
      data.address === last.reading.eye.address && data.time === last.reading.eye.time &&
      !(last.rowsHeld && roomForHeldRows(last.rowsHeld, data.nowS ?? 0, data.frameMs, data.othersBytes, data.freeRowsBytes));
  }

  private rowsBytes?: number;
  answer(data: BareRequest & WorkPort, coarse = false, timeFault?: DarkTime) {
    connectWork(data);
    const start = profileMs(), last = this.previous;
    const fullRows = !!last && data.rowsSeen !== undefined && data.rowsSeen !== last.reading.selectionId;
    if (data.volumesWanted) this.out.volumes.sendAgain(data.volumesWanted);
    if (last && !coarse && !timeFault && this.stands(data, last)) {
      const ms = { clock: 0, eye: 0, ask: 0, choose: 0, make: 0, place: 0, draw: 0, count: 0 };
      const transfer: ArrayBuffer[] = [];
      const edits = fullRows ? this.out.take(transfer, true) : last.edits, volumes = fullRows || data.volumesWanted ? this.out.volumes.take(transfer, fullRows) : last.volumes;
      return { result: { ...last, edits, volumes, reading: { ...last.reading, allocatedRowBytes: 0, ms, isWhole: fullRows }, workerMs: profileMs() - start }, transfer };
    }
    const { reading, tree, stats, count, visited, patches, galaxies, standsFor, web, open, finish } = this.select(data, undefined, coarse, timeFault);
    for (const [what, ms] of [['cells asked', reading.ms.ask], ['cells chosen', reading.ms.choose], ['levels made', reading.ms.make]] as const) piecePart(what, ms);
    const finishMs = profileMs();
    finish();
    pieceTold(reading, 'marks and worlds drawn', finishMs);
    const workMs = existingWork()?.shown();
    const transfer: ArrayBuffer[] = [], { out } = this;
    const lightMs = profileMs();
    const light = this.around.light(out, web, timeFault ? undefined : data.pictureBands, this.worlds?.universe?.how, data.nowS);
    pieceTold(reading, 'light of the web', lightMs);
    const webLight = light.ok ? light.value : null;
    if (this.around.lightLate) reading.late.push(this.around.lightLate);
    if (!light.ok) reading.faults.push(sayFault(light.error));
    if (webLight?.rows) transfer.push(webLight.rows.buffer);
    if (webLight?.bands) transfer.push(webLight.bands.rows.buffer);
    const addressed = open.find(g => g.galaxy.address === data.address);
    const stars = addressed?.stars instanceof FlatStars ? addressed.stars : undefined;
    const fresh = !!stars && stars !== this.told;
    if (stars) this.told = stars;
    reading.selectionId = ++this.selectionId;
    reading.isWhole = fullRows;
    const takenMs = profileMs();
    const edits = out.take(transfer, fullRows), spaces = out.takeSpaces(), volumes = out.volumes.take(transfer, fullRows);
    const solids = out.solidsOut.take();
    pieceTold(reading, 'rows taken', takenMs);
    for (const { what, ms } of reading.long ?? []) {
      const row = this.longPieces.get(what) ?? { times: 0, mostMs: 0 };
      this.longPieces.set(what, { times: row.times + 1, mostMs: Math.max(row.mostMs, ms) });
    }
    if (reading.soil) for (const item of reading.made!) if (item.packed) delete item.page;
    const base = fresh ? stars.base.baseStars.slice() : undefined;
    const starStats = addressed?.stats;
    const dynamic = stars && (fresh || starStats?.pointsChanged) ?
      stars.dynamic.slice(0, (starStats?.dynamicPrimCount ?? 0) * STELLAR_POINT_FLOATS) : undefined;
    if (base) transfer.push(base.buffer);
    if (dynamic) transfer.push(dynamic.buffer);
    if (web.update) {
      if (web.update.spans) transfer.push(web.update.spans.buffer);
      if (web.update.words) transfer.push(web.update.words.buffer);
      transfer.push(web.update.drawn.buffer);
    }
    const rowsHeld = timeFault ? undefined : this.ground?.rowsHeld;
    const result: BareAnswer & { workMs?: number } = { workMs, coarse, rowsBytes: this.rowsBytes, rowsHeld, epoch: this.around.epoch, timeFault, reading: data.measure || data.picture || data.look || data.debug.items ? reading : { ...reading, choices: [] }, spaces, edits, volumes, solids,
      stars: stats, tree, visited, structure: fresh ? stars.data.structureCtx : undefined, base, dynamic, galaxies, standsFor,
      web: web.update, webLight, patches, things: count, late: reading.late.length, coming: reading.coming, error: reading.faults.join('\n'),
      workerMs: profileMs() - start };
    this.previous = { ...result, edits: edits.map(() => undefined), volumes: settledNews(volumes), solids: undefined, web: undefined, webLight: undefined, structure: undefined, base: undefined, dynamic: undefined };
    return { result, transfer };
  }
}

import { LATE_MS } from '../picture/volume-shelf';
import { mark } from '../../../core/tape/start';
import { FrameWorker } from '../../run/jobs/frame';
import type { ChipHand } from '../../run/jobs/chip';
import type { WorkState } from '../../run/memory/port';
import type { TravelPlan, ForecastRequest } from '../../run/level/forecast';
import { PicturesStood, isUnderWay } from '../../run/level/passing';
import type { BandObservation } from '../../../makers/cosmos/galaxy/spectrum/observation';
import { profileMs } from '../../../core/tape/profile';
import { makeForecast } from './foresight';
import { overGround } from '../camera/flight/over-ground';
import { cameraViewKey, type CameraState } from '../camera/flight/state';
import { type FlightFrames } from '../../../core/physics/frames/flight';
import { noteFault } from '../../../core/workers/spawn';
import type { DebugOverlayConfig } from '../../../makers/cosmos/galaxy/types';
import { ASKED_ALONE, TURN_ROOM, type BareAnswer, type BareMessage, type BareParts, type BareRequest, type CauseChain, type ChangeMark, type GalaxyTime, type HeldQuestion, type Inquiry, type Opening, type WebOpening } from './choice';
import type { BodyScene, Sphere } from '../../simulate/worlds/scene';
import type { Awaited } from './hosts';
import { SystemRecords } from '../../run/worlds/records';
import type { LayerChoice } from '../debug-picture/draws';
import { FlatScene, WATER_TABLES } from '../debug-picture/scene';
import type { Ahead } from '../debug-picture/rows/ahead.gpu';
import { RowsAhead } from '../debug-picture/rows/ahead.gpu';
import { FreeRows, roomForHeldRows } from '../debug-picture/rows/places';
import { prepareRowTables, rowsNeedRoom } from '../debug-picture/rows/upload.gpu';
import { CopyBudget } from '../memory/room';
import { scatterOn } from '../memory/scatter.gpu';
import { SentBytes } from '../memory/sent.gpu';
import { BareQuestions } from './questions';
import { AsideQuestions, type AsideAsk } from './aside';
import { attempt } from '../../../core/result';
import type { ProceduralGalaxyParams } from '../../../makers/cosmos/galaxy/types';
import type { LuminousSpace } from '../volume/scene/radiance';
import type { FlatHost } from '../debug-picture/pass.gpu';
import type { FlatFrame, Hosts } from './hosts';
import { ownerBytes } from '../../run/memory/owner-bytes';
import { jobTimes } from '../../run/profile/job-times';
import { showFrame } from './show';
import type { FrameReading } from '../level/world';
import type { Moment } from '../../../universe/time/clock';
import type { GpuContext } from '../gpu/context.gpu';
import { LightPlace, snapshotCamera } from '../picture/reproject';
import { pictureExact, pictureInstrument, pictureMarched, pictureMode } from '../picture/mode';
import { lightStillComing } from './light-readiness';
import { bodiesOnTheWay } from '../level/bodies-in-sight';
import type { FrameTelemetry } from './telemetry';
import { StructureJoin, type StructurePiece } from './structure-pieces';

export interface Visit {
  camera: CameraState;
  debug: DebugOverlayConfig & LayerChoice;
  address: string;
  clock: { now: Moment };
  obs?: { universeSeed?: number };
  galaxyRecord?: ProceduralGalaxyParams;
  travel?: { obs: BandObservation; readonly target?: string; sphere?(id: string): Sphere | undefined };
  readonly awaited?: readonly Awaited[];
  workState?: WorkState;
  forecast?: TravelPlan<CameraState>;
  worldView?: { readonly depthBar?: number; readonly showCauses: boolean };
  causeChain?(): CauseChain | undefined;
  flightFrames(): FlightFrames;
  changeMarks?(): readonly ChangeMark[];
}

const LIGHT_NUMBERS = ['lightPixels', 'raySamples', 'lightEntries', 'lightEntriesLost', 'lightPointsLost', 'maxRaySamples', 'referenceWm2Sr', 'lightTiles', 'lightPasses',
  'lightBinDispatches', 'lightComposeDispatches', 'lightMaxPtSlots', 'lightStride', 'lightExact', 'lightSkyTiles', 'lightSkySeen', 'lightSkyMissing', 'lightSkyShown', 'lightSkyRays', 'lightSkyCoveredMs', 'lightSkyFinestMs', 'lightSkyLongestMs', 'lightSkyChipBytes', 'lightSkyPageBytes', 'lightSettled', 'lightRounds', 'lightRestarts', 'lightRenewals',
  'lightRaysThrown', 'lightThrownMs', 'lightRaysUnsound', 'lightRaysCut', 'lightRaysByMean', 'lightRaysFull', 'lightLooks', 'lightLooksOwed', 'lightSweepsSent', 'lightRaysSent',
  'lightRayMs', 'lightByWall', 'lightFramesWaited', 'lightOwedMs', 'lightBatchRays', 'lightBatchWaitMs', 'lightBatchHeldMs', 'lightLongestMs', 'lightEveryPixelMs', 'lightEveryPixelRayMs', 'lightSettledMs', 'lightPageMs', 'lightGatherMs',
  'lightPackMs', 'lightUploadMs', 'lightMatterUploadedBytes', 'lightPrimitiveCount', 'lightRestartsByEye', 'lightRestartsByProgram', 'lightRestartsByMatter',
  'lightRestartsByGround', 'lightRestartsByChoice', 'lightRestartsByRest', 'lightRestartsTorn', 'lightRestartsStood', 'lightStoodMs', 'lightStoodRayMs', 'lightStoodFrames', 'lightStoodFreeMs', 'lightEyeStep',
  'lightCoverMs', 'lightShownMixed', 'lightOpenRays', 'lightOpenSteps', 'lightSolidRays', 'lightSolidSteps', 'lightStepsBehind', 'lightBoundedRays', 'lightLeftAtMostWm2'] as const;

export interface MemoryByKind {
  readonly worker: Record<string, number>;
  readonly page: Record<string, number>;
  readonly chip: Record<string, number>;
}

export class BareRenderer {
  readonly scene = new FlatScene();
  readonly numbers = { framesPerSecond: 0, worstMs: 0, p99Ms: 0, late: 0, coming: 0, error: '', workerMs: 0, advanceMs: 0, prepareMs: 0, chooseMs: 0, receiveMs: 0, pageMs: 0, firstMs: null as number | null,
    answeredAtMs: 0, answerMs: 0,
    visited: 0, galaxies: 0, standsFor: 0, patches: 0, things: 0, requests: 0, replies: 0, movingFrames: 0, skipped: 0, wholeAnswers: 0,
    lightPixels: 0, lightEntries: 0, lightEntriesLost: 0, lightPointsLost: 0, raySamples: 0, maxRaySamples: 0, referenceWm2Sr: 0, lightTiles: 0, lightPasses: 0,
    lightBinDispatches: 0, lightComposeDispatches: 0, lightMaxPtSlots: 0,
    lightStride: 1, lightCoverMs: 0, lightShownMixed: 0, groundUnshaded: 0, groundUnshadedX: 0, groundUnshadedY: 0, groundUnshadedBehind: 0, lightOpenRays: 0, lightOpenSteps: 0, lightSolidRays: 0, lightSolidSteps: 0, lightStepsBehind: 0, lightBoundedRays: 0, lightLeftAtMostWm2: 0, lightExact: 0, lightSkyTiles: 0, lightSkySeen: 0, lightSkyMissing: 0, lightSkyShown: 0, lightSkyRays: 0, lightSkyCoveredMs: 0, lightSkyFinestMs: 0, lightSkyLongestMs: 0, lightSkyChipBytes: 0, lightSkyPageBytes: 0, lightSettled: 0, lightRounds: 0, lightRestarts: 0, lightRestartsByEye: 0, lightRestartsByProgram: 0, lightRestartsByMatter: 0, lightRestartsByGround: 0, lightRestartsByChoice: 0, lightRestartsByRest: 0, lightRestartsTorn: 0, lightRestartsStood: 0, lightStoodMs: 0, lightStoodRayMs: 0, lightStoodFrames: 0, lightStoodFreeMs: 0, lightEyeStep: 0, waterTriangles: 0, lightWaterTriangles: 0, lightLooks: 0, lightLooksOwed: 0, lightRenewals: 0, lightRaysThrown: 0, lightThrownMs: 0, lightRaysUnsound: 0, lightRaysCut: 0, lightRaysByMean: 0, lightRaysFull: 0, lightSweepsSent: 0, lightRaysSent: 0, lightRayMs: 0, lightByWall: 0, lightFramesWaited: 0, lightOwedMs: 0, lightBatchRays: 0, lightBatchWaitMs: 0, lightBatchHeldMs: 0, lightLongestMs: 0, lightEveryPixelMs: 0, lightEveryPixelRayMs: 0, lightSettledMs: 0, lightPageMs: 0, lightGatherMs: 0, lightPackMs: 0, lightUploadMs: 0, lightMatterUploadedBytes: 0, lightPrimitiveCount: 0,
    groundPages: 0, groundPagesUnbounded: 0, groundStripPagesUncut: 0, groundStripPages: 0, groundPieces: 0, groundPasses: 0 };
  readonly startup = { deviceMs: 0, openMs: 0, recordMs: 0, firstWorkerMs: 0, firstReceiveMs: 0, firstDrawMs: 0, detailMs: 0, firstLightMs: undefined as number | undefined };
  private readonly telemetry: FrameTelemetry = {
    backend: 'webgpu', baseStarCount: 0, activeMarkCount: 0, modelRebuilds: 0, cpuMs: 0, frameMs: 0, hasFloat32Blendable: false,
    hierarchy: { activeL0: 0, activeL1: 0, activeL2: 0, residentBlocks: 0, maxBlocks: 0,
      cacheHits: 0, cacheMisses: 0, spawnsThisFrame: 0, visibleBricks: 0, culledBricks: 0 },
    starfield: { baseStarCount: 0, dynamicPrimCount: 0, activeOctreeLevels: 0, cachedCells: 0, cellHits: 0, cellMisses: 0 },
  };
  private link?: FrameWorker<BareAnswer, Opening, WebOpening, { structurePiece: StructurePiece }>;
  workMs?: number;
  private plan?: TravelPlan<CameraState>;
  private readonly forecast = makeForecast();
  private readonly lightPlace = new LightPlace();
  private sent = '';
  private time?: Moment;
  private begun = false;
  private bodies?: BodyScene | null;
  private edits = -1;
  private marks?: readonly ChangeMark[];
  private busy = false;
  private queued?: Visit;
  private lastEye = '';
  private measure = false;
  look = false;
  private readonly questions = new BareQuestions(() => this.gpu.onOpticsReady?.());
  private readonly aside = new AsideQuestions();
  memory?: Record<string, number>;
  memoryByKind?: MemoryByKind;
  onGalaxyTime?: (address: string, time: GalaxyTime) => void;
  onWebOpen?: (opening: WebOpening) => void;
  onOpenFault?: (why: string) => void;
  onOpen?: (opening: Opening) => void;
  private readonly rowsAhead = new RowsAhead<BareAnswer | { structurePiece: StructurePiece }>(() => this.gpu.lease!.device, () => this.host.volumeBytes, () => this.host.laidTables, WATER_TABLES, edits => rowsNeedRoom(this.scene.tables, edits), true);
  private failed = false;
  private wake?: 'now' | 'behind';
  private behind = false;
  private closed = false;
  private receivedMs = 0;
  private askedMs = 0;
  private nowS = 0;
  private readonly pictures = new PicturesStood();
  private ahead: readonly Awaited[] = [];
  private goal?: Sphere;
  private othersBytes = 0;
  private readonly freeRows = new FreeRows();
  private coming: ReturnType<typeof this.forecast.next> = [];
  private passed = false;
  private pending = 0;
  private pendingBehind = 0;
  private undrawn = false;
  private readonly finished = () => {
    this.pending--;
    if (!this.closed && this.host.offscreen) this.onFree?.();
  };
  onFree?: () => void;
  private readonly intervals = new Float64Array(100);
  private previous?: number;
  private sample = 0;
  restFrameRate() {
    this.previous = undefined;
    this.sample = 0;
  }
  private rate(now: number) {
    if (this.previous !== undefined) {
      this.intervals[this.sample++] = now - this.previous;
      if (this.sample === this.intervals.length) {
        this.intervals.sort();
        let total = 0;
        for (let i = 0; i < this.sample; i++) total += this.intervals[i]!;
        this.numbers.framesPerSecond = 1000 * this.sample / total;
        this.numbers.p99Ms = this.intervals[98]!;
        this.numbers.worstMs = this.intervals[99]!;
        this.sample = 0;
      }
    }
    this.previous = now;
  }
  private started = profileMs();
  private base: Float32Array = new Float32Array(0);
  private dynamic: Float32Array = new Float32Array(0);
  structure?: BareAnswer['structure'];
  private readonly join = new StructureJoin();
  starFrame?: string;
  answer?: BareAnswer;

  constructor(readonly host: FlatHost, private readonly gpu: GpuContext, private readonly parts: BareParts,
    private readonly hosts: Pick<Hosts<FlatFrame>, 'prepare' | 'draw' | 'readings'> & { readonly counts?: Readonly<Record<string, number>> }, readonly chip?: ChipHand) {
    host.onPicture = () => this.gpu.onOpticsReady?.();
    host.onStir = () => this.gpu.onOpticsReady?.(true);
    this.telemetry.hasTimestampQuery = !!host.time;
    if (gpu.population) gpu.population.onChange = () => gpu.onOpticsReady?.();
  }

  inquire(ask: Inquiry) { return this.questions.ask(ask); }
  askAside(ask: AsideAsk) { return this.aside.ask(ask, request => attempt(() => { this.start().postMessage(request); }, () => ({ kind: 'frame-copy' }))); }

  // source: OURS, a held page sends no frame that a question could go with, so it goes alone, and what it reads is the last frame that the worker made
  inquireHeld(ask: Inquiry) {
    if (!this.link || !ASKED_ALONE.has(ask.of)) return this.inquire(ask);
    const told = this.questions.ask(ask), query = this.questions.last!, sent = this.link.ask({ question: ask, inquiryId: query.id } satisfies HeldQuestion);
    if (sent.ok) this.questions.sent(query.id);
    return told;
  }

  measureMemory() {
    this.measure = true;
    this.gpu.onOpticsReady?.();
  }
  openedAt(start: number) {
    this.startup.deviceMs = this.started - start;
    this.started = start;
  }

  start() {
    if (!this.link) this.resume(new FrameWorker(this.parts));
    return this.link!.worker;
  }

  detach() {
    const link = this.link;
    link?.detach();
    this.link = undefined;
    return link;
  }

  resume(link: FrameWorker<BareAnswer, Opening, WebOpening, { structurePiece: StructurePiece }>) {
    this.link = link;
    link.chip = this.chip;
    this.busy = link.draining;
    link.attach(message => {
      if (this.busy && !this.begun && !link.draining && 'wake' in message) {
        this.busy = false;
        this.sendQueued();
      }
      this.receive(message);
    });
  }

  private sendQueued() {
    if (this.busy || !this.queued) return;
    const next = this.queued;
    this.queued = undefined;
    this.ask(next, next.flightFrames(), profileMs());
  }

  control(state: WorkState) { this.link?.control(state); }

  get seenMs() { return this.nowS * 1000; }
  get ready() { return !!this.answer && !this.failed; }
  get waiting() { return !this.failed && (this.rowsAhead.holds || this.busy && !this.behind || !!this.queued || this.pending > this.pendingBehind || !this.answer || !!this.answer.rowsHeld || this.host.picture.waiting || this.host.lightWaiting || this.questions.awaiting); }
  get adapting() { return this.host.adapting; }
  get choosing() { return this.busy || !!this.queued || this.host.picture.making; }
  get saturated() { return this.pending >= 2; }
  private readonly records = new SystemRecords();
  *heldStars(address?: string) {
    if (address !== undefined && address !== this.starFrame) return;
    yield this.base;
    yield this.dynamic;
  }

  private refused(why: string) {
    this.failed = true; this.busy = false; this.numbers.error = why;
    this.questions.close(why);
    this.gpu.onOpticsReady?.();
  }
  private receive(data: BareMessage) {
    if (this.closed) return;
    const start = profileMs(), { startup } = this;
    let behind = false;
    if ('refused' in data) { noteFault(data.refused); this.refused(data.refused); return; }
    if ('webOpened' in data) {
      startup.openMs = start - this.started - startup.deviceMs;
      this.onWebOpen?.(data.webOpened);
      return;
    }
    if ('aside' in data) { this.aside.answer(data.aside, data.told); return; }
    if ('told' in data && !('reading' in data)) {
      this.questions.answer(data.inquiryId, data.told);
      return;
    }
    if ('structurePiece' in data) {
      if (!this.rowsAhead.holds || !this.rowsAhead.hold(data)) this.takePiece(data.structurePiece);
      return;
    }
    if ('openingFault' in data) { this.onOpenFault?.(data.openingFault); return; }
    if ('opened' in data) {
      mark('first galaxy told');
      if (!startup.openMs) startup.openMs = start - this.started - startup.deviceMs;
      startup.recordMs = data.opened.catalogueMs.record;
      this.onOpen?.(data.opened);
    } else if ('wake' in data) {
      if (data.news) this.parts.learn(data.news);
      if (this.wake !== 'now') this.wake = data.behind ? 'behind' : 'now';
      behind = !!data.behind;
    } else {
      if (this.rowsAhead.hold(data, 0, this.telemetry.stands)) {
        this.scene.moveSpaces(data.spaces);
        if (data.inquiryId !== undefined && data.told !== undefined) this.questions.answer(data.inquiryId, data.told);
        this.gpu.onOpticsReady?.(true);
        return;
      }
      behind = this.behind;
      this.take(data, start);
    }
    this.receivedMs += profileMs() - start;
    this.gpu.onOpticsReady?.(behind);
  }

  // source: OURS, an answer with more rows than a frame may send is shown once all of them lie on the chip, and the last one stands until then
  private bringRows(start: number, copies: CopyBudget, sent: SentBytes) {
    const take = () => this.rowsAhead.next(sent.inFrame, edits => {
      const ready = prepareRowTables(this.scene.tables, edits, copies, this.nowS);
      if (ready.changed) this.host.tablesMoved();
      if (ready.waiting) this.gpu.onOpticsReady?.(true);
      return !ready.waiting;
    });
    for (let next = take(); next; next = take()) {
      if ('laterRows' in next.news) {
        this.scene.applyRows(next.news.edits, next.ahead);
        this.gpu.onOpticsReady?.(true);
        break;
      }
      if (!('structurePiece' in next.news)) {
        this.take(next.news, start, next.ahead);
        this.gpu.onOpticsReady?.(this.behind);
        break;
      }
      this.takePiece(next.news.structurePiece);
    }
    if (this.rowsAhead.holds) this.gpu.onOpticsReady?.(true);
  }

  private takePiece(piece: StructurePiece) {
    const whole = this.join.add(piece);
    if (whole) this.takeStructure(whole, piece.address);
  }

  private take(data: BareAnswer, start: number, ahead?: readonly (Ahead | undefined)[]) {
    const { startup, numbers } = this;
    this.busy = data.coarse;
    numbers.answeredAtMs = start;
    numbers.answerMs = start - this.askedMs;
    if (data.spans) for (const span of data.spans) jobTimes.log?.note({ ...span, startMs: span.startMs - performance.timeOrigin });
    if (!data.coarse) numbers.replies++;
    if (!this.answer) startup.firstWorkerMs = data.workerMs;
    numbers.workerMs = data.workerMs;
    if (data.reading.isWhole) numbers.wholeAnswers++;
    numbers.error = data.error;
    this.accept(data, start, ahead);
    this.sendQueued();
    this.countLate();
  }

  private countLate(includeHost = true) {
    const { answer } = this;
    const hostLate = includeHost && (this.host.picture.waiting || this.host.lightWaiting);
    const workerLate = Math.max(answer?.late ?? 0, Number(!!answer?.rowsHeld));
    this.numbers.late = Number(this.busy && !this.behind || !!this.queued || !answer) + workerLate + Number(hostLate);
  }

  private takeStructure(structure: NonNullable<BareAnswer['structure']>, address: string) {
    this.structure = structure;
    this.starFrame = address;
    this.telemetry.modelRebuilds++;
  }

  private accept(data: BareAnswer, start: number, ahead?: readonly (Ahead | undefined)[]) {
    const time = data.galaxyTime, before = this.answer?.galaxyTime;
    if (data.timeFault || (time ? !time.ok || before?.ok && before.value.epoch !== time.value.epoch :
      this.answer && data.epoch !== this.answer.epoch)) {
      this.base = this.dynamic = new Float32Array(0);
      this.structure = this.starFrame = undefined;
    }
    if (time) this.onGalaxyTime?.(data.reading.eye.address, time);
    if ('workMs' in data && typeof data.workMs === 'number') this.workMs = data.workMs;
    this.answer = data;
    this.undrawn = true;
    this.lightPlace.answered();
    // source: OURS, what passes in the worker goes on only in answers that are asked for, and one more lets go of what has passed out
    const { passing } = data.reading.eye, passes = !!passing && isUnderWay(passing);
    if (passes || this.passed) this.wake = 'now';
    this.passed = passes;
    if (data.inquiryId !== undefined && data.told !== undefined) this.questions.answer(data.inquiryId, data.told);
    const { scene, numbers, telemetry } = this;
    scene.apply(data, ahead);
    if (data.web) {
      this.host.webMarks.receive(data.web, scene.marks.stride);
      if (data.web.growsUntilS !== undefined) this.host.passing.until(data.web.growsUntilS);
    }
    if (data.structure) this.takeStructure(data.structure, data.reading.eye.address);
    if (data.base) this.base = data.base;
    if (data.dynamic) this.dynamic = data.dynamic;
    if (data.memory) {
      const worker = { ...data.memory };
      const page = ownerBytes({
        pageRows: scene, view: this.host.view, heldStars: [this.base, this.dynamic, this.structure], reply: data,
        pageBodies: this.bodies, population: this.gpu.population, timing: this.intervals, ...this.parts.buffers?.(),
      });
      const chip: Record<string, number> = {};
      for (const host of this.hosts.readings) chip[host.name] = host.bytes;
      this.memoryByKind = { worker, page, chip };
      this.memory = { ...worker, ...page, ...chip };
    }
    if (data.stars) telemetry.starfield = data.stars;
    telemetry.baseStarCount = data.stars?.baseStarCount ?? 0;
    numbers.visited = data.visited; numbers.galaxies = data.galaxies; numbers.standsFor = data.standsFor ?? data.galaxies;
    numbers.patches = data.patches; numbers.things = data.things;
    if (numbers.firstMs === null) this.startup.firstReceiveMs += profileMs() - start;
  }

  private get lacksTables(): boolean { return this.scene.volumes.wanted.length > 0; }

  private ask(visit: Visit, frames: FlightFrames, atMs: number, eye = cameraViewKey(visit.camera), behind = false) {
    if (this.failed) return;
    // source: OURS, an answer that has not come for so long while the chip lacks a table of it counts as lost, and is asked for once more
    if (this.busy && !(this.lacksTables && atMs - this.askedMs >= LATE_MS)) {
      if (behind) return;
      if (this.queued && eye !== this.lastEye) this.numbers.skipped++;
      this.queued = visit;
      return;
    }
    const { camera, debug, address, clock: { now: time } } = visit;
    const { bodies, population: things } = this.gpu, edits = things?.edits ?? 0, systemRecords = this.records.changes(frames.known);
    const marks = visit.changeMarks?.(), newMarks = marks !== this.marks && !!(marks?.length || this.marks?.length);
    const picture = this.host.picture.needs('reading');
    const litMode = pictureMode(debug.system);
    const { depthBar, showCauses } = visit.worldView ?? {};
    const key = [address, eye, camera.flyVel, camera.goToFlight?.endPos, camera.goToFlight?.endQuat, debug.showOctree, debug.fillCells, debug.octreeChannel, debug.showAxesAndDustBox, debug.items, debug.system, JSON.stringify(debug.overlays), litMode ? this.host.light.revision : '', debug.fields && JSON.stringify(debug.fields), debug.without?.join(), depthBar, showCauses || undefined].join('/');
    const changed = key !== this.sent || this.plan !== visit.forecast;
    const frameMs = this.numbers.pageMs || undefined, held = this.answer?.rowsHeld;
    const rowsFit = held && roomForHeldRows(held, this.nowS, frameMs, this.othersBytes, this.freeRows.available(this.rowsAhead.waitingBytes));
    const query = this.questions.next, look = this.look || !!query;
    if (!this.measure && !look && !changed && !systemRecords && bodies === this.bodies &&
        edits === this.edits && time === this.time && !newMarks && !rowsFit && !this.lacksTables) {
      if (!this.wake) return;
      // source: MEASURED on the ground of spring-air (31 December 2026), its water takes seven frames to the chip and a page of ground came in each of them, so that ground and water were never of one moment
      if (litMode && (this.undrawn || this.host.lightGathers || this.host.lightTableComes)) { this.gpu.onOpticsReady?.(true); return; }
    }
    this.behind = behind && this.wake !== 'now' && !changed;
    const request: BareRequest & ForecastRequest = { address, time, nowS: this.nowS, viewChanged: changed, rowsSeen: this.answer?.reading.selectionId ?? 0,
      camera, room: TURN_ROOM, frames: { scene: frames.scene, known: frames.known }, debug, systemRecords };
    const volumesWanted = this.scene.volumes.askFor(atMs);
    if (volumesWanted.length) request.volumesWanted = volumesWanted;
    if (depthBar !== undefined) request.depthBar = depthBar;
    if (showCauses) request.cause = visit.causeChain?.();
    const ahead = this.forecast.next(camera, frames, this.nowS, request.viewChanged, this.workMs, visit.forecast);
    if (this.forecast.search) request.search = this.forecast.search;
    this.coming = ahead;
    if (ahead.length) request.ahead = ahead;
    if (picture || litMode) request.picture = true;
    if (debug.fields || picture || litMode) request.seed = visit.obs?.universeSeed;
    if (this.host.picture.needs('points') || litMode) request.litStars = true;
    if (frameMs !== undefined) request.frameMs = frameMs;
    if (this.othersBytes) request.othersBytes = this.othersBytes;
    if (this.gpu.lease) request.takesBytes = scatterOn(this.gpu.lease.device).mostBytes;
    request.freeRowsBytes = this.freeRows.take(this.rowsAhead.waitingBytes);
    if (litMode) { request.pictureBands = this.host.light.bands; request.volumeBytes = this.host.volumeBytes; }
    if (jobTimes.log) request.profile = true;
    if (this.measure) request.measure = true;
    if (this.wake) request.wake = true;
    if (look) request.look = true;
    if (query) { request.inquire = query.ask; request.inquiryId = query.id; }
    if (!this.begun) request.afresh = true;
    if (this.bodies !== bodies) request.bodies = bodies;
    if (newMarks) request.changeMarks = marks ? [...marks] : [];
    if (things && this.edits !== edits) request.items = { override: things.override,
      entries: Array.from(things.index.all(), ({ cell, kind, item }) => ({ cell, kind: kind.id, item })) };
    this.askedMs = atMs;
    this.start();
    const sent = this.link!.send(request, visit.workState);
    if (!sent.ok) return this.refused('Cannot send the view to the worker. ' + String(sent.error.cause));
    if (query) this.questions.sent(query.id);
    this.numbers.requests++;
    this.lightPlace.ask(snapshotCamera(camera, frames));
    this.plan = visit.forecast;
    this.sent = key; this.begun = true; this.bodies = bodies; this.edits = edits; this.time = time; this.marks = marks;
    this.busy = true;
    this.wake = undefined;
    this.measure = this.look = false;
    this.queued = undefined;
  }

  render(visit: Visit, force: boolean, began: number, behind = false) {
    const { camera } = visit, frames = visit.flightFrames(), shownFrom = overGround(camera, frames, this.answer?.reading.raised);
    const start = profileMs(), { numbers, telemetry } = this;
    numbers.prepareMs = start - began;
    this.nowS = began / 1000;
    this.goal = visit.travel?.target ? visit.travel.sphere?.(visit.travel.target) : undefined;
    this.ahead = visit.awaited ?? [];
    const { lease } = this.gpu, rowsLaid = lease && scatterOn(lease.device), copies = new CopyBudget(1000 * this.pictures.next(this.nowS), rowsLaid?.mostBytes);
    if (this.gpu.bodies || this.ahead.length) rowsLaid?.ask();
    const sent = lease && SentBytes.on(lease.device.queue);
    this.host.layers = visit.debug.layers;
    this.host.markOverlays = visit.debug.overlays;
    this.host.markView = visit.debug.markView;
    this.host.axes = visit.debug.showAxesAndDustBox;
    this.host.lightMode = pictureMode(visit.debug.system);
    if (this.host.catalogueMarks) this.host.webMarks.uploadReceived();
    telemetry.activeMarkCount = (this.host.catalogueMarks ? this.host.webMarks.count : 0) + this.scene.marks.count;
    this.host.lightExact = pictureExact(visit.debug.system);
    this.host.lightMarched = pictureMarched(visit.debug.system);
    const seenFrom = { camera: shownFrom, frames, galaxy: visit.address, bodies: this.gpu.bodies, record: visit.galaxyRecord, galaxyLit: (this.scene.spaces as LuminousSpace[]).some(({ light }) => light?.address === visit.address && light.parts.length > 0), moment: visit.clock.now, viewerS: this.nowS };
    if (this.host.see(visit.travel?.obs, pictureInstrument(visit.debug.system, camera.instrument), seenFrom)) this.host.redraw();
    this.host.view.allFar = !!visit.debug.allFar;
    const eye = cameraViewKey(camera);
    if (this.lastEye && eye !== this.lastEye) numbers.movingFrames++;
    this.ask(visit, frames, start, eye, behind);
    this.lastEye = eye;
    numbers.receiveMs = this.receivedMs;
    this.receivedMs = 0;
    numbers.chooseMs = profileMs() - start;
    const { answer } = this, left = !!answer && this.lightPlace.isLeft(snapshotCamera(camera, frames), frames), shown = !!answer && !left;
    numbers.coming = answer?.coming ?? 0;
    this.countLate(false);
    telemetry.stands = shown;
    telemetry.held = !shown;
    if (answer && !left && (frames.scene.kind !== 'universe' || !this.host.lightMode || this.scene.webLight?.count)) {
      const done = this.draw(this.scene, shownFrom, frames, force || !!this.onFree, start, answer.reading, !numbers.late, behind, copies);
      if (done && !answer.coarse) this.startup.detailMs ||= profileMs() - this.started;
    }
    this.undrawn = false;
    if (lease && sent) {
      const brought = attempt(() => this.bringRows(start, copies, sent), cause => ({ kind: 'row-device', cause }));
      if (!brought.ok) {
        lease.fail(new Error('Could not prepare the picture rows', { cause: brought.error.cause }));
        return telemetry;
      }
      this.othersBytes = sent.others();
      this.freeRows.frame(this.othersBytes, sent.rowsInFrame, this.answer?.rowsHeld);
    }
    Object.assign(numbers, this.hosts.counts);
    const lightStats = this.host.lightMode ? this.host.lightStats : undefined;
    for (const name of LIGHT_NUMBERS) numbers[name] = lightStats?.[name] ?? Number(name === 'lightStride');
    numbers.waterTriangles = this.scene.water.count / 3;
    numbers.lightWaterTriangles = this.host.picture.laidRows('water');
    const unshaded = this.host.picture.unshaded;
    numbers.groundUnshaded = unshaded?.pixels ?? 0;
    numbers.groundUnshadedX = unshaded?.x ?? 0;
    numbers.groundUnshadedY = unshaded?.y ?? 0;
    numbers.groundUnshadedBehind = Number(unshaded?.behind ?? false);
    Object.assign(numbers, this.chip?.numbers);
    this.countLate();
    telemetry.waiting = telemetry.unfinished = !!numbers.late;
    if (this.memory) {
      for (const host of this.hosts.readings) {
        this.memory[host.name] = host.bytes;
        if (this.memoryByKind) this.memoryByKind.chip[host.name] = host.bytes;
      }
    }
    telemetry.cpuMs = telemetry.frameMs = numbers.pageMs = profileMs() - start + numbers.receiveMs + numbers.prepareMs + numbers.advanceMs;
    if ((this.answer?.rowsHeld && !this.busy || this.lacksTables) && !this.failed) this.gpu.onOpticsReady?.(true);
    return telemetry;
  }

  draw(scene: FlatScene, camera: CameraState, frames: FlightFrames, force: boolean, start: number, reading?: FrameReading, whole = !this.numbers.late, behind = false, copies?: CopyBudget) {
    const drawn = showFrame(this.hosts, { scene, camera, frames, force, copies, bodies: [...new Set([...bodiesOnTheWay(this.gpu.bodies, [{ camera, frames }, ...this.coming]), ...this.goal ? [this.goal] : []])], ahead: this.ahead, reading: reading ?? this.answer?.reading }, reading);
    if (reading && !this.failed) this.numbers.error = reading.faults.join('\n');
    if (!drawn) return;
    if (!this.host.lightMode || this.host.lightShown) this.host.picture.firstShown();
    this.rate(start);
    if (this.startup.firstLightMs === undefined && this.host.lightShown && !lightStillComing(scene, (reading ?? this.answer?.reading)?.eye.address ?? '').length) {
      this.startup.firstLightMs = profileMs() - this.started;
    }
    if (this.numbers.firstMs === null) {
      this.numbers.firstMs = profileMs() - this.started;
      if (reading) this.startup.firstDrawMs = reading.ms.place + reading.ms.draw;
    }
    const done = this.gpu.lease!.device.queue.onSubmittedWorkDone();
    this.pending++;
    if (behind) this.pendingBehind++;
    const finished = () => { if (behind) this.pendingBehind--; this.finished(); };
    void done.then(finished, finished);
    this.gpu.submitted(done, true, whole && !this.host.picture.waiting && !this.host.lightWaiting);
    return done;
  }

  destroy() {
    this.closed = true;
    this.questions.close('Picture closed');
    this.aside.close();
    this.rowsAhead.close();
    for (const rows of this.scene.tables) rows.releaseAhead();
    this.link?.close();
    if (this.gpu.population) this.gpu.population.onChange = undefined;
  }
}

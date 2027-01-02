import { add, len, sub, unit } from '../../core/math/vec';
import { bandsOf } from '../../makers/shared/sound/wave/bands';
import { positionAt, type Vec3 } from '../../core/physics/frames/coordinates';
import { heard, noteFault } from '../../core/workers/spawn';
import { sayFault, type Answer } from '../../universe/address/faces';
import { WHOLE_UNIVERSE, type PlaceKey } from '../../universe/address/place-key';
import { steps, UniverseClock, type Moment } from '../../universe/time/clock';
import { cartesianCell } from '../../core/math/geometry/voxel';
import { work } from '../run/jobs';
import { requestSound, soundPlan, soundRequest } from './around/jobs';
import { ROOM_CELL_M, type Walker } from './around/here';
import { HEAD, Listener, type Soundscape } from './around/scene';
import { cueMake, type CueName } from './around/cue';
import { powerOf } from './emit';
import type { Sound } from './gives';
import { mediumNamed } from './medium/media';
import type { SoundScene, Source, Path } from './room/faces';
import { standingFrame } from './room';
import { SoundStage, type Doors } from './stage';

export interface Ear { readonly address: PlaceKey; readonly atM: Vec3; readonly forward: Vec3; readonly up: Vec3 }
export interface PageHears {
  ear(): Ear | undefined;
  sound(address: PlaceKey, moment: Moment): Promise<Answer<Pick<Sound, 'around' | 'universe' | 'missing'>>>;
}

const ASK_AFTER_S = 8, CUE_LASTS_S = 2.5, CUE_AWAY_M = 0.3, CUE_AHEAD_S = 0.03;
const HERE: Ear = { address: 'camera' as PlaceKey, atM: [0, 0, 0], forward: [1, 0, 0], up: [0, 0, 1] };


interface Cue { readonly source: Source; readonly path: Path; readonly until: number }

export class PageSound {
  private releaseDesk?: () => void;
  private readonly studio = typeof document !== 'undefined' && new URLSearchParams(location.search).get('sound') === 'studio';
  private readonly stage: SoundStage;
  private readonly listener = new Listener(0);
  private clock?: UniverseClock;
  private wall = 0;
  private world?: Soundscape;
  private asked?: { readonly atM: Vec3; readonly address: string; readonly wall: number; readonly walking: boolean };
  private stop?: AbortController;
  private heading?: Vec3;
  private pending?: Promise<void>;
  private cueWork = Promise.resolve();
  private cues: Cue[] = [];
  private count = 0;
  private last?: { readonly atM: Vec3; readonly wall: number };
  private speedMps = 0;
  why = 'waiting for a press on the page';

  constructor(private readonly page: PageHears, private readonly seed: number, private readonly now: () => Moment, doors?: Doors) {
    this.stage = new SoundStage(doors);
    if (this.studio) heard(import('./desk.dev').then(({ soundDesk }) => {
      this.releaseDesk = soundDesk(page, work(), seed, now);
    }), 'Opening the sound studio');
  }

  async press(): Promise<void> {
    if (this.studio || this.stage.state !== 'silent') return;
    const opened = await this.stage.press();
    if (!opened.ok) { this.why = opened.error.says; noteFault('The sound did not start', opened.error.says); return; }
    this.clock = new UniverseClock(this.now());
    if (this.asked && !this.pending) this.asked = { ...this.asked, wall: -Infinity };
    this.why = 'open';
  }

  hide(hidden: boolean): Promise<void> { return this.stage.hide(hidden); }
  close(): Promise<void> {
    this.releaseDesk?.();
    this.leave();
    return this.stage.close();
  }

  async settled(): Promise<void> { await Promise.all([this.pending, this.cueWork]); }

  private leave(): void {
    this.stop?.abort();
    this.stop = undefined;
    this.heading = undefined;
    this.asked = undefined;
    this.world = undefined;
    this.last = undefined;
    this.speedMps = 0;
    this.cues = [];
  }

  private medium(ear: Ear) {
    if (ear !== HERE) return this.asked?.address === ear.address ? this.world?.scene.medium ?? null : null;
    const air = mediumNamed('earth-air');
    if (!air.ok) { this.why = air.error.name; return null; }
    return air.value;
  }

  cue(name: CueName): void {
    if (this.stage.state !== 'open' || !this.clock) return;
    const ear = this.page.ear() ?? HERE, medium = this.medium(ear);
    if (!medium) return;
    const count = this.count++, start = this.clock.now;
    const made = cueMake(name, start + steps(CUE_AHEAD_S), this.seed + count);
    if (!made.ok) { noteFault('The camera made no sound', made.error.kind); return; }
    const play = (power: import('./mix/measure').Measured) => {
      if (!power.ok) { this.why = 'Camera sound failed, ' + power.error.kind; return; }
      const current = this.page.ear() ?? HERE;
      if (!this.clock || this.stage.state !== 'open' || current.address !== ear.address || !this.medium(current)) return;
      const atM = add(current.atM, unit(current.forward), CUE_AWAY_M);
      const address = `camera/${count}`;
      const events = made.value.events?.map(event => ({ ...event, at: event.at + (this.clock!.now - start) }));
      this.cues.push({ until: this.wall + CUE_LASTS_S * 1000,
        source: { address, kind: 'interface', place: positionAt(standingFrame(current.address), atM), velocity: [0, 0, 0], reach: 10, power: power.value, make: { ...made.value, events } },
        path: { from: address, delay: CUE_AWAY_M / medium.soundMps, gain: bandsOf(() => 1 / (4 * Math.PI * CUE_AWAY_M ** 2)), direction: unit(sub(atM, current.atM)), shift: 1, order: 0 } });
    };
    const measure = this.stage.measureOnWorker;
    if (!measure) { play(powerOf(made.value, medium, start)); return; }
    this.cueWork = this.cueWork.then(async () => {
      if (measure === this.stage.measureOnWorker) play(await measure({ make: made.value, medium, start }));
    });
    heard(this.cueWork, 'Measuring the camera sound');
  }

  frame(wallMs: number): void {
    if (this.studio) return;
    const passed = this.wall ? Math.min(0.2, (wallMs - this.wall) / 1000) : 0;
    this.wall = wallMs;
    if (this.stage.state === 'silent') {
      const ear = this.page.ear();
      if (ear && !this.asked) this.ask(ear, wallMs);
      if (this.asked && this.asked.address !== ear?.address) this.leave();
      return;
    }
    if (this.stage.state !== 'open' || !this.clock) return;
    this.clock.pass(passed, 1);
    const ear = this.page.ear();
    if (this.asked && this.asked.address !== ear?.address) this.leave();
    this.pace(ear, wallMs);
    if (ear) this.ask(ear, wallMs);
    this.cues = this.cues.filter(c => c.until > wallMs);
    this.stage.update(this.scene(ear ?? HERE), this.clock.now, 1);
  }

  private pace(ear: Ear | undefined, wallMs: number): void {
    if (!ear) { this.last = undefined; this.speedMps = 0; return; }
    const last = this.last;
    if (!last) { this.last = { atM: ear.atM, wall: wallMs }; return; }
    const seconds = (wallMs - last.wall) / 1000;
    if (seconds < 0.25) return;
    const speed = len(sub(ear.atM, last.atM)) / seconds;
    this.speedMps = speed < 10 ? speed : 0;
    this.heading = this.speedMps > 0.2 ? unit(sub(ear.atM, last.atM)) : undefined;
    this.last = { atM: ear.atM, wall: wallMs };
  }

  private ask(ear: Ear, wallMs: number): void {
    const had = this.asked, walking = this.speedMps > 0.2;
    const cell = (atM: Vec3) => cartesianCell(atM, ROOM_CELL_M).join();
    const stale = !had || had.address !== ear.address || cell(ear.atM) !== cell(had.atM) || wallMs - had.wall > ASK_AFTER_S * 1000 || walking !== had.walking && wallMs - had.wall > 1000;
    if (!stale || (this.pending && had && cell(ear.atM) === cell(had.atM) && had.walking === walking)) return;
    this.stop?.abort();
    this.stop = new AbortController();
    this.asked = { atM: ear.atM, address: ear.address, wall: wallMs, walking };
    const request = this.asked;
    this.pending = this.listen(ear, this.clock?.now ?? this.now(), this.stop.signal).finally(() => {
      if (request === this.asked) this.pending = undefined;
    });
    heard(this.pending, 'What sounds about could not be heard');
  }

  private async listen(ear: Ear, moment: Moment, signal: AbortSignal): Promise<void> {
    const request = this.asked;
    const current = () => this.asked === request && this.page.ear()?.address === ear.address;
    const walker: Walker = { atM: ear.atM, forward: ear.forward, up: ear.up, speedMps: this.speedMps };
    const face = await this.page.sound(WHOLE_UNIVERSE, moment);
    if (!current()) return;
    let local = face;
    let missingNote: string | undefined;
    if (face.ok && face.value.universe) {
      const universe = await face.value.universe(ear.address);
      if (!current()) return;
      if (!universe.ok) {
        if (universe.error.kind !== 'part-not-in-yet' || !this.clock) {
          this.world = undefined;
          this.cues = [];
          this.why = sayFault(universe.error);
          return;
        }
        missingNote = sayFault(universe.error);
        local = await this.page.sound(ear.address, moment);
        if (!current()) return;
      } else {
        const jobs = work(), query = soundRequest(universe.value, ear.address, moment, walker);
        const near = jobs.peek<Answer<Soundscape>>(soundPlan, 'near', query);
        if (near?.ok) this.admit(near.value);
        else {
          const sum = await requestSound(jobs, query, 'sum', false, signal);
          if (!current()) return;
          if (!sum.ok) { this.world = undefined; this.cues = []; this.why = sayFault(sum.error); return; }
          this.admit(sum.value);
          if (!sum.value.scene.medium) return;
        }
        if (this.heading) {
          const ahead = soundRequest(universe.value, ear.address, moment, { ...walker, atM: add(ear.atM, this.heading, ROOM_CELL_M) });
          heard(requestSound(jobs, ahead, 'sum', true, signal).then(reply => {
            if (!reply.ok && current()) this.why = sayFault(reply.error);
          }), 'Preparing sound ahead');
        }
        if (!near?.ok && this.clock) {
          const detail = await requestSound(jobs, query, 'near', false, signal);
          if (!current()) return;
          if (!detail.ok) { this.why = sayFault(detail.error); return; }
          this.admit(detail.value);
        }
        return;
      }
    }
    if (!this.clock) return;
    const here = local.ok ? await local.value.around(walker) : local;
    if (!current()) return;
    if (!here.ok) {
      this.world = undefined;
      this.cues = [];
      this.why = sayFault(here.error);
      return;
    }
    const world = await this.listener.prepare(here.value, this.stage.measure, current);
    if (!world || !current()) return;
    const localMissing = local.ok && local.value.missing?.length ? `missing: ${local.value.missing.join(', ')}` : undefined;
    this.admit(world, localMissing ?? missingNote);
  }

  private admit(world: Soundscape, note?: string): void {
    this.world = world;
    if (!world.scene.medium) this.cues = [];
    const base = world.scene.sources.length ? `${world.scene.sources.length} sounds about` : world.silent.map(s => s.why).join(', ');
    this.why = note ? (base ? `${base} (${note})` : note) : base;
  }

  private scene(ear: Ear): SoundScene {
    const medium = this.medium(ear), world = this.world?.scene;
    const frame = standingFrame(ear.address), atM = ear.atM;
    const ears = { place: positionAt(frame, atM), velocity: [0, 0, 0] as const, facing: { forward: unit(ear.forward), up: unit(ear.up) }, body: HEAD };
    if (!medium) return { sources: [], paths: [], tail: null, ears, medium };
    return { sources: [...world?.medium ? world.sources : [], ...this.cues.map(c => c.source)], paths: [...world?.medium ? world.paths ?? [] : [], ...this.cues.map(c => c.path)], tail: world?.tail ?? null, ears, medium };
  }
}


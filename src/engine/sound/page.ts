import { add, len, sub, unit } from '../../core/math/vec';
import { bandsOf } from '../../makers/shared/sound/wave/bands';
import { positionAt, type Vec3 } from '../../core/physics/frames/coordinates';
import { heard, noteFault } from '../../core/workers/spawn';
import type { Answer } from '../../universe/address/faces';
import type { PlaceKey } from '../../universe/address/place-key';
import { steps, UniverseClock, type Moment } from '../../universe/time/clock';
import { saidOf, type Walker } from './around/here';
import { Listener, type Soundscape } from './around/scene';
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
  sound(address: PlaceKey, moment: Moment): Promise<Answer<Sound>>;
}

const ASK_AFTER_M = 4, ASK_AFTER_S = 8, CUE_LASTS_S = 2.5, CUE_AWAY_M = 0.3, CUE_AHEAD_S = 0.03;
const HERE: Ear = { address: 'camera' as PlaceKey, atM: [0, 0, 0], forward: [1, 0, 0], up: [0, 0, 1] };
const HEAD = { headRadiusM: 0.0875, earDistanceM: 0.175 };

interface Cue { readonly source: Source; readonly path: Path; readonly until: number }

export class PageSound {
  private readonly stage: SoundStage;
  private readonly listener = new Listener(0);
  private clock?: UniverseClock;
  private wall = 0;
  private world?: Soundscape;
  private asked?: { readonly atM: Vec3; readonly address: string; readonly wall: number };
  private busy = false;
  private cues: Cue[] = [];
  private count = 0;
  private last?: { readonly atM: Vec3; readonly wall: number };
  private speedMps = 0;
  why = 'waiting for a press on the page';

  constructor(private readonly page: PageHears, private readonly seed: number, private readonly now: () => Moment, doors?: Doors) {
    this.stage = new SoundStage(doors);
  }

  async press(): Promise<void> {
    if (this.stage.state !== 'silent') return;
    const opened = await this.stage.press();
    if (!opened.ok) { this.why = opened.error.says; noteFault('The sound did not start', opened.error.says); return; }
    this.clock = new UniverseClock(this.now());
    this.why = 'open';
  }

  hide(hidden: boolean): Promise<void> { return this.stage.hide(hidden); }
  close(): Promise<void> { return this.stage.close(); }

  cue(name: CueName): void {
    if (this.stage.state !== 'open' || !this.clock) return;
    const made = cueMake(name, this.clock.now + steps(CUE_AHEAD_S), this.seed + this.count++);
    if (!made.ok) { noteFault('The camera made no sound', made.error.kind); return; }
    const air = mediumNamed('earth-air');
    if (!air.ok || !air.value) return;
    const power = powerOf(made.value, air.value, this.clock.now);
    if (!power.ok) { noteFault('The camera made no sound', power.error.kind); return; }
    const ear = this.page.ear() ?? HERE, atM = add(ear.atM, unit(ear.forward), CUE_AWAY_M);
    const address = `camera/${this.count}`;
    this.cues.push({ until: this.wall + CUE_LASTS_S * 1000,
      source: { address, kind: 'interface', place: positionAt(standingFrame(ear.address), atM), velocity: [0, 0, 0], reach: 10, power: power.value, make: made.value },
      path: { from: address, delay: CUE_AWAY_M / air.value.soundMps, gain: bandsOf(() => 1 / (4 * Math.PI * CUE_AWAY_M ** 2)), direction: unit(sub(atM, ear.atM)), shift: 1, order: 0 } });
  }

  frame(wallMs: number): void {
    const passed = this.wall ? Math.min(0.2, (wallMs - this.wall) / 1000) : 0;
    this.wall = wallMs;
    if (this.stage.state !== 'open' || !this.clock) return;
    this.clock.pass(passed, 1);
    const ear = this.page.ear();
    this.pace(ear, wallMs);
    if (ear) this.ask(ear, wallMs);
    else { this.world = undefined; this.asked = undefined; }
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
    this.last = { atM: ear.atM, wall: wallMs };
  }

  private ask(ear: Ear, wallMs: number): void {
    const had = this.asked, walking = this.speedMps > 0.2, stepping = this.world?.sounding.some(s => s.address.endsWith('/steps')) ?? false;
    const stale = !had || had.address !== ear.address || len(sub(ear.atM, had.atM)) > ASK_AFTER_M || wallMs - had.wall > ASK_AFTER_S * 1000 || walking !== stepping && wallMs - had.wall > 1000;
    if (!stale || this.busy || !this.clock) return;
    this.busy = true;
    this.asked = { atM: ear.atM, address: ear.address, wall: wallMs };
    heard(this.listen(ear, this.clock.now).finally(() => { this.busy = false; }), 'What sounds about could not be heard');
  }

  private async listen(ear: Ear, moment: Moment): Promise<void> {
    const face = await this.page.sound(ear.address, moment);
    if (!face.ok) { this.why = saidOf(face.error); return; }
    const walker: Walker = { atM: ear.atM, forward: ear.forward, up: ear.up, speedMps: this.speedMps };
    const here = await face.value.around(walker);
    if (!here.ok) { this.why = saidOf(here.error); return; }
    this.world = this.listener.hear(here.value);
    this.why = `${this.world.scene.sources.length} sounds about`;
  }

  private scene(ear: Ear): SoundScene {
    const air = mediumNamed('earth-air'), world = this.world?.scene;
    const frame = standingFrame(ear.address), atM = ear.atM;
    const ears = { place: positionAt(frame, atM), velocity: [0, 0, 0] as const, facing: { forward: unit(ear.forward), up: unit(ear.up) }, body: HEAD };
    const medium = world?.medium ?? (air.ok ? air.value : null);
    return { sources: [...world?.medium ? world.sources : [], ...this.cues.map(c => c.source)], paths: [...world?.medium ? world.paths ?? [] : [], ...this.cues.map(c => c.path)], tail: world?.tail ?? null, ears, medium };
  }
}


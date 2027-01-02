import type { Picture } from '../picture/target';
import type { Channels } from '../picture/bands';
import type { Clouded, LightScene } from '../picture/contract';
import type { LitBody } from '../picture/lit-bodies';
import type { GpuSurfaceHitTarget, GpuVolumeShaderPart, SurfaceHitEncodeStep } from '../picture/screen.gpu';
import { sayFault, type Answer, type AnswerFault } from '../../../universe/address/faces';
import type { DrawnMarks, HitTrace, ViewRows } from '../things/hits/trace.gpu';
import type { PointPass } from '../debug-picture/points/pass.gpu';
import type { SurfacePass } from '../matter/surface/picture.gpu';
import type { LightPart } from '../matter/surface/light-parts';
import { failed, succeeded, type Result } from '../../../core/result';
import { profileMs } from '../../../core/tape/profile';
import { heard } from '../../../core/workers/spawn';
import type { CameraState } from '../camera/flight/state';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import type { BareEnds } from '../debug-picture/draws';
import type { PictureEncoder, PicturePass } from '../debug-picture/passes.gpu';
import type { FrameReading } from '../level/world';
import type { StandingShade } from '../things/shade/binding.gpu';
import type { FlatScene } from '../debug-picture/scene';
import type { GroundWords } from '../views/ground/readings.gpu';
import type { Unshaded } from '../ground/unshaded/count.gpu';
import type { CopyBudget } from '../memory/room';
import type { Passing } from '../../run/level/passing';
import type { Sphere } from '../../simulate/worlds/scene';
import { hostAccess, orderHosts, resourceName, type SURFACE_HITS } from './order';

export type HostName = 'flat' | 'volume' | 'body' | 'surface' | 'water' | 'solid' | 'ball' | 'point' | 'lens' | 'telescope' | 'film' | 'photograph';
// source: OURS, what tells of a world which programs its light will need, known before anything of it stands in the scene
export type Awaited = Pick<Sphere, 'planet' | 'air' | 'ring'>;

export interface FlatFrame extends Partial<PicturePass> {
  readonly points?: PointPass;
  readonly surface?: SurfacePass;
  readonly surfaceHits?: GpuSurfaceHitTarget;
  standing?: StandingShade;
  readonly forLight?: boolean;
  readonly passing?: Passing;
  readonly copies?: CopyBudget;
  matterFor?(pass: PicturePass['pass']): PicturePass['bindMatter'];
  camera: CameraState;
  frames: FlightFrames;
  scene: FlatScene;
  readonly bodies?: readonly Sphere[];
  readonly ahead?: readonly Awaited[];
  force: boolean;
  readonly reading?: FrameReading & BareEnds;
}

type Need<F> = F extends unknown ? keyof F : never;

export interface HostState {
  readonly layings?: readonly Laying[];
  readonly laid: readonly string[];
  readonly coming: readonly string[];
  readonly refused: readonly string[];
  readonly shaders: Readonly<Record<string, 'ready' | 'coming' | { readonly why: string }>>;
  readonly counts: Readonly<Record<string, number>>;
  readonly forms?: readonly number[];
  readonly lacking?: readonly import('../things/state').Lacking[];
  readonly hits?: { readonly prepared: string; readonly laid?: string; readonly laidFrame?: number };
}

export interface Host<F> {
  readonly name: HostName;
  readonly needs: readonly (Need<F> | typeof SURFACE_HITS)[];
  readonly writes?: readonly Need<F>[];
  illuminate?(frame: F, picture: Picture, channels: Channels): Answer<void>;
  giveLight?(frame: F, scene: LightScene, channels: Channels): Answer<void>;
  // source: OURS, what this part would give were the picture laid now: the picture is laid anew when it changes, and what is not laid yet is told as late
  wouldLight?(frame: F): readonly LitBody[];
  lightStands?(): void;
  readonly surfaceRevision?: string;
  prepareSurfaceHits?(frame: F, step: SurfaceHitEncodeStep): Answer<void>;
  encodeSurfaceHits?(frame: F, step: SurfaceHitEncodeStep, preserve?: boolean): Answer<void | readonly string[]>;
  // source: OURS, hits that belong to the table of light that stands are laid with every laying, whatever the newest scene has ready; a laying without them would wipe them out
  readonly hitsStand?: boolean;
  // source: OURS, a part that lays no solid and only marks those that stand comes after all that lay them, for what it marks goes by which of the two is nearer
  readonly marksHits?: true;
  holdsHits?(frame: F): boolean;
  // source: OURS, the commands of the last laying are thrown away: nothing of it reaches the chip
  hitsAside?(): void;
  volumeShaderParts?(): readonly GpuVolumeShaderPart[];
  clouded?(): Clouded;
  expects?(body: Awaited): boolean;
  // source: later.ts, what opens the part itself, where it is asked for now
  comes?(frame: F, shown: boolean, lit: boolean): (() => Promise<Host<F>>) | undefined;
  prepare(frame: F): boolean;
  beforePass?(encoder: PictureEncoder, frame: F): void;
  submitted?(): void;
  readonly groundSeen?: { readonly identity: GPUTextureView; readonly sky: GPUTextureView };
  readonly unshaded?: Unshaded & { readonly behind: boolean };
  showPart?(part?: LightPart): void;
  openGround?(): Promise<Answer<void>>;
  readGround?(): Promise<Answer<GroundWords>>;
  draw(frame: F): boolean;
  destroy(): void;
  state?(): HostState;
  laying?(ready: boolean): LayingNote;
  probe?(views: ViewRows, at: readonly [number, number], part: number): Promise<object>;
  readonly drawnMarks?: DrawnMarks;
  readonly reusable?: boolean;
  readonly waiting?: boolean;
  readonly making?: boolean;
  readonly drawnRows?: number;
  readonly counts?: Readonly<Record<string, number>>;
  readonly bytes: number;
  readonly chipMs: number | null;
}

export interface HitsLack { readonly part: HostName; readonly says: string; readonly whole?: true; readonly coming?: true }
export interface LayingNote { readonly says: string; readonly laid: boolean; readonly draws?: number; counts?: Readonly<Record<string, number>> }
export interface Laying { readonly atMs: number; readonly again: boolean; readonly ready: boolean; readonly aside?: true; readonly note: LayingNote }
const LAYINGS_KEPT = 24;

export type HostFault = { kind: 'canvas' | 'setup'; message: string; cause?: unknown }
  | { kind: 'pass-dependencies'; hosts: readonly HostName[]; message: string; cause?: never };
export interface Guest<F> {
  name: HostName;
  attached?(): void;
  load(): Promise<Result<Host<F>, HostFault>>;
}

export interface HostReading {
  readonly name: HostName;
  readonly reads: readonly string[];
  readonly writes: readonly string[];
  drawn: boolean;
  prepareMs: number;
  drawMs: number;
  bytes: number;
  chipMs: number | null;
}

export class Hosts<F> {
  private readonly active: { host: Host<F>; ready: boolean; opening?: true }[] = [];
  private readonly layings = new Map<HostName, Laying[]>();
  // source: OURS, the one law of the solids in light: a laying that had to leave out what the scene holds is not whole, whichever part it was, and is asked for again
  hitsLack: readonly HitsLack[] = [];
  lookLack: readonly HitsLack[] = [];
  readonly readings: HostReading[] = [];
  private generation = 0;
  trace?: HitTrace;
  private shown = false;
  joined?: () => void;

  add(host: Host<F>) {
    const { reads, writes } = hostAccess(host);
    this.active.push({ host, ready: false });
    this.readings.push({ name: host.name, reads: reads.map(resourceName), writes: writes.map(resourceName),
      drawn: false, prepareMs: 0, drawMs: 0, bytes: 0, chipMs: null });
  }

  async open(guests: readonly Guest<F>[], enabled: ReadonlySet<HostName>): Promise<Result<void, HostFault>> {
    this.destroy();
    const generation = this.generation;
    let opened = false;
    try {
      const wanted = guests.filter(({ name }) => enabled.has(name)), loads = await Promise.all(wanted.map(guest => guest.load()));
      const failure = loads.find(loaded => !loaded.ok);
      if (failure || generation !== this.generation) {
        for (const loaded of loads) if (loaded.ok) loaded.value.destroy();
        return failure && !failure.ok ? failure : succeeded(undefined);
      }
      const found = loads.flatMap((loaded, index) => loaded.ok ? [{ host: loaded.value, guest: wanted[index]! }] : []);
      const order = orderHosts(found);
      if (!order.ok) {
        for (const { host } of found.reverse()) host.destroy();
        return order;
      }
      for (const { host, guest } of order.value) {
        this.add(host);
        guest.attached?.();
      }
      opened = true;
      return succeeded(undefined);
    } finally {
      if (!opened && generation === this.generation) this.destroy();
    }
  }

  illuminate(frame: F, picture: Picture, channels: Channels): Answer<void> {
    for (const { host } of this.active) if (host.illuminate) {
      const sent = host.illuminate(frame, picture, channels);
      if (!sent.ok) return sent;
    }
    return succeeded(undefined);
  }

  giveLight(frame: F, scene: LightScene, channels: Channels): Answer<void> {
    for (const { host } of this.active) if (host.giveLight) {
      const sent = host.giveLight(frame, scene, channels);
      if (!sent.ok) return sent;
    }
    return succeeded(undefined);
  }

  get counts(): Readonly<Record<string, number>> { return Object.assign({}, ...this.active.map(({ host }) => host.counts)); }

  lightStands() { for (const { host } of this.active) host.lightStands?.(); }

  get hasSurfaceLight() { return this.active.some(({ host }) => host.name === 'surface' && (host.illuminate || host.giveLight || host.encodeSurfaceHits)); }
  probe(name: HostName, views: ViewRows, at: readonly [number, number], part: number) { return this.active.find(({ host }) => host.name === name)?.host.probe?.(views, at, part); }
  laidRows(name: HostName) { const note = this.layings.get(name)?.filter(({ again, aside }) => !again && !aside).at(-1)?.note; return note?.laid ? note.draws ?? 0 : 0; }
  wouldLight(frame: F): readonly LitBody[] { return this.active.flatMap(({ host }) => host.wouldLight?.(frame) ?? []); }
  get hasLightGivers() { return this.active.some(({ host }) => !!host.giveLight); }
  get surfacesThere() { return this.active.map(({ host }) => host.surfaceRevision ? 1 : 0).join(''); }
  get surfaceRevision() { return this.active.map(({ host, ready }) => (host.surfaceRevision ?? 0) + (host.encodeSurfaceHits && !ready ? '-' : '')).join(','); }
  get hasSurfaceHitEncoders() { return this.active.some(({ host, ready }) => ready && !!host.encodeSurfaceHits); }

  encodeSurfaceHits(frame: F, step: SurfaceHitEncodeStep, again = false): Answer<void> {
    const sent = this.layHits(frame, step, again), atMs = profileMs();
    for (const { host, ready } of this.active) if (host.laying) {
      const kept = this.layings.get(host.name) ?? [];
      this.layings.set(host.name, kept);
      kept.push({ atMs, again, ready, note: sent.ok ? host.laying(ready || !!host.hitsStand) : { laid: false, says: 'the laying broke off: ' + JSON.stringify(sent.error) } });
      // source: OURS, the laying that is shown stays on record, however many after it were put aside
      if (kept.length > LAYINGS_KEPT) kept.splice(Math.max(0, kept.findIndex(({ again: looked, aside }) => looked || aside)), 1);
      if (!again && !kept.at(-1)!.note.laid) this.hitsLack = this.hitsLack.map(one => one.part === host.name ? { ...one, whole: true } : one);
    }
    return sent;
  }

  // source: OURS, a part of which the last laying drew nothing is none that the next can lose
  get unlaid(): readonly HitsLack[] {
    return [...this.layings].flatMap(([part, kept]) => { const note = kept.filter(({ again }) => !again).at(-1)?.note; return note && !note.laid ? [{ part, says: note.says, whole: true as const }] : []; });
  }

  hitsUnready(frame: F): readonly HitsLack[] {
    return this.active.flatMap(({ host, ready }) => host.encodeSurfaceHits && !ready && !host.hitsStand && host.holdsHits?.(frame) ? [{ part: host.name, says: 'not ready', whole: true as const, coming: true as const }] : []);
  }

  layingAside(look = false): void {
    if (!look) this.trace?.aside();
    for (const { host } of this.active) {
      host.hitsAside?.();
      const kept = this.layings.get(host.name), last = kept?.pop();
      if (kept && last) kept.push({ ...last, aside: true });
    }
  }

  private layHits(frame: F, step: SurfaceHitEncodeStep, again: boolean): Answer<void> {
    const lack: HitsLack[] = [...this.hitsUnready(frame)], refused: AnswerFault[] = [], lacks = ({ name: part }: Host<F>, error: AnswerFault) => { lack.push({ part, says: sayFault(error), whole: true }); refused.push(error); };
    const broken = new Set<Host<F>>();
    for (const { host, ready } of this.active) if (!again && ready && host.prepareSurfaceHits) {
      const sent = host.prepareSurfaceHits(frame, step);
      if (!sent.ok) { lacks(host, sent.error); broken.add(host); }
    }
    if (!again) this.trace?.begin();
    let preserve = 'hasPriorHits' in step.target && step.target.hasPriorHits === true;
    const target = { ...step.target, markWritten() { preserve = true; step.target.markWritten(); } };
    for (const { host, ready } of this.active) if (host.encodeSurfaceHits && !broken.has(host)) {
      if (!ready && !host.hitsStand) continue;
      const sent = host.encodeSurfaceHits(frame, { ...step, target, ...!again && this.trace && { note: (after: string, marks?: DrawnMarks) => this.trace?.note(step, after, marks) } }, preserve);
      if (!sent.ok) lacks(host, sent.error);
      else for (const says of sent.value ?? []) lack.push({ part: host.name, says });
      if (sent.ok && !again) this.trace?.note(step, host.name, host.drawnMarks);
    }
    this[again ? 'lookLack' : 'hitsLack'] = lack;
    return refused.length ? failed(refused[0]!) : succeeded(undefined);
  }

  volumeShaderParts(): readonly GpuVolumeShaderPart[] {
    const parts: GpuVolumeShaderPart[] = [];
    for (const { host } of this.active) if (host.volumeShaderParts) {
      for (const part of host.volumeShaderParts()) parts.push(part);
    }
    const asked = new Set(this.active.map(({ host }) => host.clouded?.()));
    if (asked.has('clouded')) return parts;
    const sky = asked.has('steamy') ? 'steamy' : 'cloudless';
    return parts.map(part => part[sky] ?? part);
  }

  expectedBodies(bodies: readonly Awaited[] = []): readonly (readonly GpuVolumeShaderPart[])[] {
    return bodies.map(body => this.active.flatMap(({ host }) => host.expects?.(body) ? host.volumeShaderParts?.() ?? [] : []));
  }

  showPart(part?: LightPart) { for (const { host } of this.active) host.showPart?.(part); }
  openGround(): Promise<Answer<void>> | undefined {
    for (const { host, ready } of this.active) if (ready && host.openGround) return host.openGround();
    return undefined;
  }
  readGround(): Promise<Answer<GroundWords>> | undefined {
    for (const { host, ready } of this.active) if (ready && host.readGround) return host.readGround();
    return undefined;
  }

  // source: OURS, the first picture waits for the parts that it draws and for no other
  get firstWaits() { return !this.shown && this.active.some(({ host }) => host.comes && host.waiting); }
  firstShown() { this.shown = true; }

  private call(part: Hosts<F>['active'][number], frame: F, lit: boolean): void {
    const open = part.host.comes?.(frame, this.shown, lit), { generation } = this;
    if (!open || part.opening) return;
    part.opening = true;
    heard(open().then(host => {
      if (generation !== this.generation) { host.destroy(); return; }
      part.host.destroy();
      part.host = host;
      this.joined?.();
    }), `The part ${part.host.name} of the picture could not open`);
  }

  prepare(frame: F) {
    for (let i = 0; i < this.active.length; i++) {
      const part = this.active[i]!, start = profileMs();
      this.call(part, frame, false);
      part.ready = part.host.prepare(frame);
      this.readings[i]!.prepareMs = profileMs() - start;
    }
  }

  prepareForLight(frame: F) {
    for (let i = 0; i < this.active.length; i++) {
      const part = this.active[i]!;
      this.call(part, frame, true);
      const participates = !!(part.host.giveLight || part.host.encodeSurfaceHits || part.host.volumeShaderParts);
      if (!participates) {
        part.ready = false;
        this.readings[i]!.prepareMs = 0;
        continue;
      }
      const start = profileMs();
      part.ready = part.host.prepare(frame);
      this.readings[i]!.prepareMs = profileMs() - start;
    }
  }

  beforePass(encoder: PictureEncoder, frame: F) {
    for (const { host, ready } of this.active) if (ready) host.beforePass?.(encoder, frame);
  }
  get groundSeen() { return this.active.map(({ host }) => host.groundSeen).find(found => found); }
  get unshaded() { return this.active.map(({ host }) => host.unshaded).find(found => found); }
  submitted() { for (const { host, ready } of this.active) if (ready) host.submitted?.(); }

  states(): Record<string, HostState> { return Object.fromEntries(this.active.flatMap(({ host }) => host.state ? [[host.name, { ...host.state(), layings: this.layings.get(host.name) ?? [] }]] : [])); }
  get reusable() { return this.active.every(part => part.host.reusable); }
  get waiting() { return this.active.some(part => part.host.waiting); }
  get making() { return this.active.some(part => part.host.making); }
  get ready() { return this.active.some(part => part.ready); }

  needs(field: Need<F>) { return this.active.some(part => part.host.needs.includes(field)); }

  draw(frame: F, upTo = Infinity, told?: (host: Host<F>) => void) {
    let drawn = false;
    for (let i = 0; i < this.active.length; i++) {
      const { host, ready } = this.active[i]!, reading = this.readings[i]!, start = profileMs();
      if (upTo <= 0) break;
      reading.drawn = ready && host.draw(frame);
      if (reading.drawn) {
        drawn = true;
        upTo--;
        told?.(host);
      }
      reading.drawMs = ready ? profileMs() - start : 0;
      reading.bytes = host.bytes;
      reading.chipMs = host.chipMs;
    }
    return drawn;
  }

  destroy() {
    this.generation++;
    this.shown = false;
    this.trace?.destroy();
    this.trace = undefined;
    while (this.active.length) this.active.pop()!.host.destroy();
    this.readings.length = 0;
  }
}

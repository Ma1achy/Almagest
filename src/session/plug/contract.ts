import type { AddressedVerbAsk } from '../../universe/address/verb';
import type { VisitTools } from '../agent-tools/controls';
import type { PlugCard } from '../../core/plugs/cards';
import type { ViewCard } from '../../core/plugs/views';
import type { Result } from '../../core/result';
import type { CameraState } from '../../engine/render/camera/flight/state';
import type { FlatFrame, Host, HostName } from '../../engine/render/frame/hosts';
import type { Lease } from '../../engine/render/gpu/context.gpu';
import type { PictureVisit } from '../../names/picture/gives';
import type { ChangeValue } from '../../names/change/record';
import type { Inquiry } from '../../engine/render/frame/choice';
import type { PictureReply } from '../../engine/render/frame/questions';
import type { JobPlan, JobSource } from '../../engine/run/jobs/queue';
import type { HostLevel, OpenWorld, WorldHost } from '../../engine/render/level/open-world';
import type { FinderCard } from '../../universe/address/find';
import type { Field, Science } from '../../search/field';
import type { Moment } from '../../universe/time/clock';
import type { Common, Law, OrderedLaw } from '../../universe/common';
import type { Answer, AnswerFault, FaceName, Faces, Take, UniverseAsked } from '../../universe/address/faces';
import type { Body, StarSystem } from '../../universe/systems/record';

export type Cause = Omit<Law, 'none'> & Partial<Pick<Law, 'none'>>;
export type TakeFor = (universe: UniverseAsked) => Take;

export interface Giving<F extends FaceName> {
  readonly from?: readonly FaceName[];
  open(take: Take, universe: UniverseAsked): Promise<Faces[F]>;
}
export type { ViewCard };
export type VerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };
export interface Live {
  readonly build?: string;
  measureHeap?(): () => { heapChangeBytes: number; allocatedHeapBytes: number | null; reclaimedHeapBytes: number };
  numbers(): Readonly<Record<string, number>>;
  layings?(host: string): readonly object[];
  failure(): string;
  lacks?(): readonly { readonly part: string; readonly says: string }[];
  holds?(): readonly string[];
  tables?(): readonly { readonly key: string; readonly megabytes: number }[];
  batches?(): readonly { readonly kind: string; readonly rays: number; readonly ms: number; readonly waitMs: number; readonly rayUs: number; readonly why: string; readonly counts: string }[];
  watchHolds?(starts: boolean): object | undefined;
  watchFirsts?(starts: boolean): import('../../engine/render/picture/shown/holds').FirstHolds['told'] | undefined;
  passes?(): boolean;
  refusal?(): import('../../engine/render/gpu/recovery/faults').Refusal | undefined;
  refused?(): { readonly count: number; readonly said: readonly string[] };
  ms(): number;
  turn(): Promise<void>;
  inquire(question: Inquiry): Promise<PictureReply>;
  aside?(question: import('../../engine/render/frame/aside').AsideAsk): Promise<Result<unknown, import('../../engine/render/frame/aside').AsideFault>>;
}
export interface Visit {
  readonly tools?: VisitTools;
  readonly pictures?: PictureVisit;
  worldView?(args: readonly string[]): Result<{ readonly showCauses: boolean; readonly depthBar: number }, VerbFault>;
  camera(): CameraState;
  look(camera: CameraState): void;
  seenThrough?(): object | undefined;
  setMoment(moment: Moment): void;
  go(address: string): Promise<Answer<void>>;
  change(address: string, key: string, value: ChangeValue): Promise<Answer<void>>;
}
export interface FaceRoom {
  listed(): readonly { readonly face: FaceName; readonly from: string; readonly system: string }[];
  elsewhere(seed: number): Take;
  png(width: number, height: number, rgba: Uint8Array): Promise<Result<string, { readonly kind: 'usage'; readonly say: string }>>;
}
export interface VerbAsk extends AddressedVerbAsk {
  readonly findEye?: import('../../universe/interface').Place;
  readonly findProgress?: (page: import('../../search/find/verb').FindPage) => void;
  readonly findStop?: AbortSignal;
  readonly room?: FaceRoom;
  readonly finders?: readonly { readonly card: FinderCard; readonly take: Take }[];
  readonly live?: Live;
  readonly how: Common;
  readonly bodies?: readonly Body[];
  readonly system?: StarSystem;
  readonly systemEyeM?: import('../../core/math/vec').Vector3;
  readonly spherePositions?: ReadonlyMap<string, { readonly position: import('../../core/math/vec').Vector3; readonly radiusM: number }>;
  page?(verb: string): Promise<Result<unknown, VerbFault>>;
  readonly visit?: Visit;
}
export interface VerbCard {
  readonly name: string;
  readonly order?: number;
  readonly words?: string;
  readonly help: string;
  readonly example: string;
  readonly needs?: string;
  readonly notOnBare?: string;
  readonly byTool?: true;
  readonly calculates?: true;
  readonly liveActions?: readonly string[];
  readonly readsAll?: true;
  readonly on?: readonly string[];
  readonly options?: readonly string[];
  readonly flags?: Readonly<Record<string, string>>;
  readonly inputs?: string;
  readonly actions?: Readonly<Record<string, readonly [least: number, most?: number]>>;
  readonly devices?: Readonly<Record<string, readonly string[]>>;
  readonly photographExample?: string;
  answer(ask: VerbAsk): Promise<Result<unknown, VerbFault>>;
}
export interface Change {
  readonly of: 'galaxy' | 'star' | 'body' | 'ground' | 'thing';
  readonly name: string;
  readonly unit: string;
  readonly range?: readonly [number, number];
  readonly usual?: ChangeValue;
}
export type Changes = Readonly<Record<string, Change>>;
export interface JobPlug {
  readonly fallback?: boolean;
  readonly topics?: readonly string[];
  readonly eager?: readonly string[];
  readonly first?: string;
  // source: OURS, a job whose code every hand loads once the first picture stands and a hand is free
  readonly later?: string;
  // source: OURS, the code that the faces of the first job load when they are asked
  reads?(): Promise<unknown>;
  readonly resting?: { readonly job: string; readonly estimateMs: number; readonly sector: number; readonly alone?: string };
  atRest?(): Promise<{ job: string; plan: JobPlan & { atRest: true; inPieces: true } }>;
  open(group?: 'eager' | 'rest', takeFor?: TakeFor): Promise<readonly JobSource[]>;
  news?(topic: string, value: unknown): Promise<void> | void;
}
export interface Plug extends PlugCard {
  readonly name: string;
  readonly ticket: string;
  readonly onlyWith?: string;
  readonly laws?: Readonly<Record<string, OrderedLaw>>;
  readonly causes?: Readonly<Record<string, Cause>>;
  readonly reads?: readonly FaceName[];
  readonly gives?: { readonly [F in FaceName]?: Giving<F> };
  readonly world?: {
    readonly under?: readonly HostLevel[];
    readonly prime?: true;
    readonly when?: { readonly earlyRedshift?: number; readonly pictureModes?: true };
    open(host: WorldHost): Promise<OpenWorld>;
  };
  readonly picture?: { readonly host: HostName; open(lease: Lease, take: Take, universe?: UniverseAsked): Promise<Host<FlatFrame>> };
  readonly finders?: readonly FinderCard[];
  readonly fields?: { readonly science?: Science; readonly order?: number; open(): Promise<readonly Field[]> };
  readonly views?: readonly ViewCard[];
  levelViews?(): Promise<readonly string[]>;
  readonly verbs?: readonly VerbCard[];
  readonly changes?: Changes | (() => Promise<Changes>);
  readonly jobs?: ((takeFor: TakeFor) => Promise<readonly JobSource[]>) | JobPlug;
}

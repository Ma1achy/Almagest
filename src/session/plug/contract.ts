import type { Result } from '../../core/result';
import type { Inquiry } from '../../engine/frame/choice';
import type { PictureReply } from '../../engine/frame/questions';
import type { JobSource } from '../../engine/jobs/queue';
import type { HostLevel, OpenWorld, WorldHost } from '../../engine/level/open-world';
import type { Field, Science } from '../../search/field';
import type { Moment } from '../../universe/time/clock';
import type { Common, Law } from '../../universe/common';
import type { FaceFault, FaceName, Faces, Take } from '../../universe/address/faces';
import type { Body, StarSystem } from '../../universe/systems/record';

export type Cause = Omit<Law, 'none'> & Partial<Pick<Law, 'none'>>;

export interface Giving<F extends FaceName> {
  readonly from?: readonly FaceName[];
  open(take: Take): Promise<Faces[F]>;
}
export interface ViewCard {
  readonly id: string;
  readonly label: string;
  readonly sentence: string;
  readonly scale: string;
}
export type VerbFault = FaceFault | { readonly kind: 'usage'; readonly say: string };
export interface Live {
  numbers(): Readonly<Record<string, number>>;
  failure(): string;
  ms(): number;
  turn(): Promise<void>;
  inquire(question: Inquiry): Promise<PictureReply>;
}
export interface VerbAsk {
  readonly live?: Live;
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly seed: number;
  readonly how: Common;
  readonly moment: Moment;
  readonly address: string | null;
  readonly bodies?: readonly Body[];
  readonly system?: StarSystem;
  readonly take: Take;
  page?(verb: string): Promise<Result<unknown, VerbFault>>;
}
export interface VerbCard {
  readonly name: string;
  readonly words?: string;
  readonly help: string;
  readonly example: string;
  readonly needs?: string;
  readonly options?: readonly string[];
  readonly flags?: Readonly<Record<string, string>>;
  readonly inputs?: string;
  readonly actions?: Readonly<Record<string, readonly [least: number, most?: number]>>;
  readonly photographExample?: string;
  answer(ask: VerbAsk): Promise<Result<unknown, VerbFault>>;
}
export interface Change {
  readonly of: 'galaxy' | 'star' | 'body' | 'ground' | 'thing';
  readonly name: string;
  readonly unit: string;
  readonly range?: readonly [number, number];
}
export interface Plug {
  readonly id: string;
  readonly name: string;
  readonly ticket: string;
  readonly onlyWith?: string;
  readonly causes?: Readonly<Record<string, Cause>>;
  readonly reads?: readonly FaceName[];
  readonly gives?: { readonly [F in FaceName]?: Giving<F> };
  readonly world?: { readonly under?: readonly HostLevel[]; open(host: WorldHost): Promise<OpenWorld> };
  readonly fields?: { readonly science?: Science; open(take: Take): Promise<readonly Field[]> };
  readonly views?: readonly ViewCard[];
  readonly verbs?: readonly VerbCard[];
  readonly changes?: Readonly<Record<string, Change>>;
  jobs?(): Promise<readonly JobSource[]>;
}

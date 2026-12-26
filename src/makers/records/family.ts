import type { Handles, Original, RecordKind } from './form';

export type Verdict<Body> = { readonly holds: true } | { readonly holds: false; readonly why: string; readonly mended?: Body };
export interface Law<Body> { readonly name: string; judge(body: Body, original: Body): Verdict<Body> }
export const HOLDS = { holds: true } as const;

export interface Family<Body = unknown, Built = unknown> {
  readonly name: string;
  readonly kind: RecordKind;
  readonly laws: readonly Law<Body>[];
  originals(): readonly (Original & { readonly body: Body })[];
  handles(body: Body): Handles;
  lent(body: Body, slot: string, donor: Body, donorSlot: string): Body;
  named(body: Body, id: string, name: string): Body;
  build(body: Body): Built;
  rough(body: Body): string;
}

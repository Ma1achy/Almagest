import type { CauseStep } from '../../engine/render/frame/choice';
import type { Named } from '../../names/name';
import type { Answer } from '../../universe/address/faces';

export interface Facts { readonly name: Named; readonly tags: readonly string[]; readonly numbers: readonly { readonly what: string; readonly value: number; readonly unit: string }[]; why(what: string): Answer<readonly CauseStep[]> }

declare module '../../universe/address/faces' {
  interface Faces { readonly facts: Face<Facts> }
}

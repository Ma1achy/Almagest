import type { Result } from '../core/result';
import type { AnswerFault } from '../universe/address/faces';
import type { News } from './keep';
import type { Leaf } from './open';
import type { Reading } from './record';
import type { Picture } from './seen';

export interface GuideUnavailable {
  readonly face: string;
  readonly fault: AnswerFault;
}

export interface GuideEntry {
  readonly id: string;
  readonly layer: string;
  readonly title: string;
  readonly found: boolean;
  readonly address?: string;
  readonly kind?: string;
  readonly group?: string;
  readonly truth?: 'known' | 'made';
  readonly readings?: readonly Reading[];
  readonly lines?: readonly { readonly needs: Reading; readonly text: string; readonly source?: string }[];
  readonly hint?: string | null;
}

export interface Guide {
  entries(layer?: string): readonly GuideEntry[];
  readonly address?: string;
  readonly unavailable?: readonly GuideUnavailable[];
  photograph?(picture: Picture): readonly News[];
  page?(id: string): Leaf | null;
  exportBook?(): string;
  importBook?(text: string): Result<number, { readonly kind: string }>;
}

declare module '../universe/address/faces' {
  interface Faces { readonly guide: Face<Guide> }
}

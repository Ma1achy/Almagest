import type { DayGrid } from './day/grid';
import type { PlaceFaces } from './faces';
import type { OpenGround } from './open-ground';
import type { MindChangeStore } from './memory/store';

export interface MindWorld extends Pick<PlaceFaces, 'climate' | 'ways' | 'happenings'> {
  readonly seed: number;
  readonly address: string;
  readonly ground: OpenGround;
  readonly grid: DayGrid;
  readonly store: MindChangeStore;
}
